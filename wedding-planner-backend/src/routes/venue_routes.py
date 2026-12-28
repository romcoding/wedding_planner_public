import uuid
from fastapi import APIRouter, Request, Depends, HTTPException
from pydantic import BaseModel
from middleware import get_db
from entitlements import require_feature

_gate = require_feature("venue")

from db import row_to_dict, rows_to_list

router = APIRouter()


class VenueRequestBody(BaseModel):
    venue_id: str
    message: str | None = None


class VenueChatBody(BaseModel):
    role: str = "user"
    content: str


@router.get("")
async def list_venues(request: Request):
    """Public: list all active venues."""
    db = await get_db(request)
    result = await db.prepare("SELECT * FROM venues WHERE is_active = 1 ORDER BY name ASC").all()
    return rows_to_list(result)


# ---------------------------------------------------------------------------
# The couple's own shortlist (must stay above "/{venue_id}")
# ---------------------------------------------------------------------------

SHORTLIST_STATUSES = ("considering", "visit_planned", "visited", "booked", "rejected")
_SHORT_COLS = ("name", "location", "capacity", "price", "currency", "status",
               "visit_date", "contact", "website", "rating", "notes")


class ShortlistBody(BaseModel):
    name: str
    location: str | None = None
    capacity: int | None = None
    price: float | None = None
    currency: str | None = "CHF"
    status: str | None = "considering"
    visit_date: str | None = None
    contact: str | None = None
    website: str | None = None
    rating: int | None = None
    notes: str | None = None


def _shortlist_values(body: ShortlistBody) -> list:
    if not body.name.strip():
        raise HTTPException(400, "Name is required")
    if (body.status or "considering") not in SHORTLIST_STATUSES:
        raise HTTPException(400, f"status must be one of: {', '.join(SHORTLIST_STATUSES)}")
    if body.rating is not None and not 1 <= body.rating <= 5:
        raise HTTPException(400, "rating must be between 1 and 5")
    if (body.capacity or 0) < 0 or (body.price or 0) < 0:
        raise HTTPException(400, "capacity and price cannot be negative")
    site = (body.website or "").strip()
    if site and not site.lower().startswith(("http://", "https://")):
        site = f"https://{site}"
    if any(len(v or "") > 2000 for v in (body.name, body.location, body.contact, site, body.notes)):
        raise HTTPException(400, "Text is too long")
    return [body.name.strip(), body.location, body.capacity, body.price, (body.currency or "CHF")[:3].upper(),
            body.status or "considering", body.visit_date or None, body.contact, site or None, body.rating, body.notes]


@router.get("/shortlist")
async def list_shortlist(wedding: dict = Depends(_gate), request: Request = None):
    db = await get_db(request)
    return rows_to_list(await db.prepare(
        "SELECT * FROM wedding_venues WHERE wedding_id = ? ORDER BY created_at ASC, name ASC"
    ).bind(wedding["id"]).all())


@router.post("/shortlist", status_code=201)
async def add_to_shortlist(body: ShortlistBody, wedding: dict = Depends(_gate), request: Request = None):
    db = await get_db(request)
    vid = str(uuid.uuid4())
    await db.prepare(
        f"INSERT INTO wedding_venues (id, wedding_id, {', '.join(_SHORT_COLS)}) "
        f"VALUES (?, ?, {', '.join('?' for _ in _SHORT_COLS)})"
    ).bind(vid, wedding["id"], *_shortlist_values(body)).run()
    return row_to_dict(await db.prepare("SELECT * FROM wedding_venues WHERE id = ?").bind(vid).first())


@router.put("/shortlist/{item_id}")
async def update_shortlist(item_id: str, body: ShortlistBody, wedding: dict = Depends(_gate),
                           request: Request = None):
    db = await get_db(request)
    await db.prepare(
        f"UPDATE wedding_venues SET {', '.join(c + ' = ?' for c in _SHORT_COLS)}, "
        "updated_at = datetime('now') WHERE id = ? AND wedding_id = ?"
    ).bind(*_shortlist_values(body), item_id, wedding["id"]).run()
    row = row_to_dict(await db.prepare(
        "SELECT * FROM wedding_venues WHERE id = ? AND wedding_id = ?").bind(item_id, wedding["id"]).first())
    if not row:
        raise HTTPException(404, "Venue not found")
    return row


@router.delete("/shortlist/{item_id}")
async def remove_from_shortlist(item_id: str, wedding: dict = Depends(_gate), request: Request = None):
    db = await get_db(request)
    await db.prepare("DELETE FROM wedding_venues WHERE id = ? AND wedding_id = ?").bind(item_id, wedding["id"]).run()
    return {"message": "Venue removed"}


@router.get("/{venue_id}")
async def get_venue(venue_id: str, request: Request):
    db = await get_db(request)
    venue = await db.prepare("SELECT * FROM venues WHERE id = ?").bind(venue_id).first()
    if not venue:
        raise HTTPException(404, "Venue not found")
    return row_to_dict(venue)


@router.post("/requests", status_code=201)
async def create_venue_request(
    body: VenueRequestBody,
    wedding: dict = Depends(_gate),
    request: Request = None,
):
    db = await get_db(request)
    rid = str(uuid.uuid4())
    await db.prepare(
        "INSERT INTO venue_requests (id, venue_id, wedding_id, status, message, created_at, updated_at) "
        "VALUES (?, ?, ?, 'pending', ?, datetime('now'), datetime('now'))"
    ).bind(rid, body.venue_id, wedding["id"], body.message).run()
    rr = await db.prepare("SELECT * FROM venue_requests WHERE id = ?").bind(rid).first()
    return row_to_dict(rr)


@router.get("/{venue_id}/offers/categories")
async def list_offer_categories(venue_id: str, request: Request):
    db = await get_db(request)
    result = await db.prepare(
        "SELECT * FROM venue_offer_categories WHERE venue_id = ? ORDER BY name ASC"
    ).bind(venue_id).all()
    cats = []
    for c in (result.results or []):
        c = row_to_dict(c)
        offers_r = await db.prepare(
            "SELECT * FROM venue_offers WHERE category_id = ? AND is_active = 1"
        ).bind(c["id"]).all()
        c["offers"] = rows_to_list(offers_r)
        cats.append(c)
    return cats


@router.post("/{venue_id}/chat", status_code=201)
async def venue_chat(
    venue_id: str,
    body: VenueChatBody,
    wedding: dict = Depends(_gate),
    request: Request = None,
):
    """AI-assisted venue chat using venue documents as context."""
    db = await get_db(request)

    # Route through the same AI gate as ai_routes (plan + daily cap + counts
    # toward usage) so this Claude path is never an ungated free-tier bypass.
    from routes.ai_routes import _ai_gate
    await _ai_gate(db, wedding)

    # 10/min burst limit on top of the daily cap.
    try:
        env = request.scope["env"]
    except Exception:
        env = None
    from services import rate_limit
    if not await rate_limit.check(env, f"venue-chat:{wedding['id']}", 10, 60):
        raise HTTPException(429, "Too many requests. Please slow down and try again shortly.")

    chat_id = str(uuid.uuid4())
    await db.prepare(
        "INSERT INTO venue_chat_history (id, venue_id, wedding_id, role, content, created_at) "
        "VALUES (?, ?, ?, ?, ?, datetime('now'))"
    ).bind(chat_id, venue_id, wedding["id"], body.role, body.content).run()

    # Get venue info for context
    venue_raw = await db.prepare("SELECT * FROM venues WHERE id = ?").bind(venue_id).first()
    venue = row_to_dict(venue_raw)
    venue_name = venue.get("name") if venue else "this venue"

    # Get recent chat history
    history_r = await db.prepare(
        "SELECT role, content FROM venue_chat_history WHERE venue_id = ? AND wedding_id = ? "
        "ORDER BY created_at ASC LIMIT 20"
    ).bind(venue_id, wedding["id"]).all()
    history = [{"role": r.get("role"), "content": r.get("content")} for r in rows_to_list(history_r)]

    # Get venue document snippets for context
    docs_r = await db.prepare(
        "SELECT content_text FROM venue_documents WHERE venue_id = ? LIMIT 3"
    ).bind(venue_id).all()
    doc_context = "\n\n".join(
        d.get("content_text") for d in rows_to_list(docs_r) if d.get("content_text")
    )

    try:
        from services.ai_service import call_claude
        system = (
            f"You are a helpful assistant for {venue_name}. "
            "Answer questions about this venue based on the provided information. "
            "Be concise and helpful.\n\n"
        )
        if doc_context:
            system += f"Venue information:\n{doc_context}"

        messages_text = "\n".join(f"{m['role']}: {m['content']}" for m in history[-10:])
        reply = await call_claude(system, messages_text)
    except Exception as e:
        reply = f"I'm sorry, I couldn't process your request at this time."

    # Save assistant reply
    reply_id = str(uuid.uuid4())
    await db.prepare(
        "INSERT INTO venue_chat_history (id, venue_id, wedding_id, role, content, created_at) "
        "VALUES (?, ?, ?, 'assistant', ?, datetime('now'))"
    ).bind(reply_id, venue_id, wedding["id"], reply).run()

    return {"reply": reply, "history": history + [{"role": "assistant", "content": reply}]}


@router.get("/{venue_id}/chat")
async def get_chat_history(
    venue_id: str,
    wedding: dict = Depends(_gate),
    request: Request = None,
):
    db = await get_db(request)
    result = await db.prepare(
        "SELECT role, content, created_at FROM venue_chat_history "
        "WHERE venue_id = ? AND wedding_id = ? ORDER BY created_at ASC"
    ).bind(venue_id, wedding["id"]).all()
    return rows_to_list(result)
