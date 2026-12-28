"""Guest authentication routes — token-based passwordless auth for wedding guests."""
from fastapi import APIRouter, Request, HTTPException
from auth import decode_token
from middleware import get_db

from db import row_to_dict, rows_to_list

router = APIRouter()


async def _guest_from_token(request: Request) -> dict:
    """The guest row behind the bearer token of a personal invitation link."""
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(401, "Guest token required")
    try:
        payload = decode_token(auth[7:])
    except Exception:
        raise HTTPException(401, "Invalid token")
    sub = str(payload.get("sub", ""))
    if not sub.startswith("guest_"):
        raise HTTPException(401, "Guest token required")
    db = await get_db(request)
    guest = row_to_dict(await db.prepare("SELECT * FROM guests WHERE id = ?").bind(sub[6:]).first())
    if not guest:
        raise HTTPException(404, "Guest not found")
    return guest


async def published_site_slug(db, wedding_id: str) -> str | None:
    """Slug of the couple's published website, or None."""
    try:
        row = row_to_dict(await db.prepare(
            "SELECT slug FROM wedding_sites WHERE wedding_id = ? AND status = 'published'"
        ).bind(wedding_id).first())
    except Exception:
        return None  # website tables not migrated yet
    return (row or {}).get("slug")


@router.get("/page")
async def guest_page(request: Request):
    """Everything the personal guest page shows: the household, the wedding, the
    public part of the programme and the couple's website. Never notes, budget or
    other guests."""
    guest = await _guest_from_token(request)
    db = await get_db(request)
    wedding = row_to_dict(await db.prepare(
        "SELECT * FROM weddings WHERE id = ?").bind(guest["wedding_id"]).first()) or {}
    events = rows_to_list(await db.prepare(
        "SELECT id, name, description, location, start_time, end_time FROM events "
        "WHERE wedding_id = ? AND is_public = 1 AND is_active = 1 ORDER BY start_time ASC"
    ).bind(guest["wedding_id"]).all())
    from routes.guest_routes import _household, _stored_names
    household = _household(guest.get("first_name"), guest.get("last_name"),
                           _stored_names(guest.get("invitee_names")))
    return {
        "guest": {
            "first_name": guest["first_name"],
            "language": guest.get("language") or "en",
            "household": list(household.values()),
            "rsvp_status": guest.get("rsvp_status") or "pending",
            "attending_names": _stored_names(guest.get("attending_names")),
            "overnight_stay": bool(guest.get("overnight_stay")),
            "dietary_restrictions": guest.get("dietary_restrictions") or "",
            "special_requests": guest.get("special_requests") or "",
            "music_wish": guest.get("music_wish") or "",
        },
        "wedding": {k: wedding.get(k) for k in
                    ("partner_one_name", "partner_two_name", "wedding_date", "location")},
        "events": events,
        "website_slug": await published_site_slug(db, guest["wedding_id"]),
    }


@router.get("/profile")
async def guest_profile(request: Request):
    guest = await _guest_from_token(request)
    return {
        "id": guest["id"],
        "first_name": guest["first_name"],
        "last_name": guest["last_name"],
        "email": guest["email"],
        "rsvp_status": guest.get("rsvp_status"),
        "language": guest.get("language", "en"),
        "wedding_id": guest.get("wedding_id"),
    }
