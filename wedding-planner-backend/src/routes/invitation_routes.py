import uuid
import secrets
from fastapi import APIRouter, Request, Depends, HTTPException
from pydantic import BaseModel
from middleware import get_db
from entitlements import require_feature
from auth import require_couple_auth
from services.urls import frontend_url, rsvp_link

_gate = require_feature("invitations")

from db import row_to_dict, rows_to_list

router = APIRouter()


MAX_PER_REQUEST = 25      # each email is one outgoing request of the Worker
DAILY_EMAIL_LIMIT = 500   # per wedding; protects the sender reputation


class SendBody(BaseModel):
    kind: str = "invitation"          # invitation | reminder
    guest_ids: list[str]
    subject: str
    message: str
    button_label: str | None = None


class TemplateBody(BaseModel):
    name: str
    subject: str
    html_content: str
    is_default: bool | None = False


@router.get("")
async def list_recipients(wedding: dict = Depends(_gate), request: Request = None):
    """Every guest entry with what was sent to it, for the "Invitations" page."""
    db = await get_db(request)
    guests = rows_to_list(await db.prepare(
        "SELECT id, first_name, last_name, email, language, rsvp_status, unique_token, last_accessed "
        "FROM guests WHERE wedding_id = ? ORDER BY last_name, first_name"
    ).bind(wedding["id"]).all())
    sent = rows_to_list(await db.prepare(
        "SELECT guest_id, kind, MAX(sent_at) AS sent_at, COUNT(*) AS n FROM invitations "
        "WHERE wedding_id = ? AND status = 'sent' GROUP BY guest_id, kind"
    ).bind(wedding["id"]).all())
    by_guest: dict = {}
    for s in sent:
        by_guest.setdefault(s["guest_id"], {})[s["kind"]] = s
    base = frontend_url()
    out = []
    for g in guests:
        log = by_guest.get(g["id"], {})
        out.append({
            "guest_id": g["id"],
            "name": f"{g['first_name']} {g['last_name']}".strip(),
            "email": g.get("email") or "",
            "language": g.get("language") or "en",
            "rsvp_status": g.get("rsvp_status") or "pending",
            "rsvp_link": rsvp_link(base, g["unique_token"]),
            "opened_at": g.get("last_accessed"),
            "invited_at": (log.get("invitation") or {}).get("sent_at"),
            "reminded_at": (log.get("reminder") or {}).get("sent_at"),
            "reminders_sent": (log.get("reminder") or {}).get("n", 0),
        })
    return out


@router.post("/send")
async def send_to_guests(
    body: SendBody,
    wedding: dict = Depends(_gate),
    payload: dict = Depends(require_couple_auth),
    request: Request = None,
):
    """Email a couple-written invitation or reminder to selected guests.

    Reports per guest what happened: only an email the provider accepted is
    logged as sent. Reminders skip guests who have already answered.
    """
    if body.kind not in ("invitation", "reminder"):
        raise HTTPException(400, "kind must be invitation or reminder")
    subject, message = body.subject.strip(), body.message.strip()
    if not subject or not message:
        raise HTTPException(400, "Subject and message are required")
    if len(subject) > 200 or len(message) > 5000:
        raise HTTPException(400, "Subject or message is too long")
    ids = list(dict.fromkeys(body.guest_ids))
    if not ids:
        raise HTTPException(400, "Choose at least one guest")
    if len(ids) > MAX_PER_REQUEST:
        raise HTTPException(400, f"At most {MAX_PER_REQUEST} guests per request")

    db = await get_db(request)
    today = row_to_dict(await db.prepare(
        "SELECT COUNT(*) AS n FROM invitations WHERE wedding_id = ? AND status = 'sent' "
        "AND sent_at >= datetime('now', '-1 day')"
    ).bind(wedding["id"]).first()) or {}
    if (today.get("n") or 0) + len(ids) > DAILY_EMAIL_LIMIT:
        raise HTTPException(429, f"You can send up to {DAILY_EMAIL_LIMIT} emails a day. Please continue tomorrow.")

    sender = row_to_dict(await db.prepare(
        "SELECT email FROM users WHERE id = ?").bind(payload["sub"]).first()) or {}
    couple = " & ".join(n for n in (wedding.get("partner_one_name"), wedding.get("partner_two_name")) if n)
    marks = ",".join("?" for _ in ids)
    guests = {g["id"]: g for g in rows_to_list(await db.prepare(
        f"SELECT * FROM guests WHERE wedding_id = ? AND id IN ({marks})"
    ).bind(wedding["id"], *ids).all())}

    from services.email_service import send_guest_message_email
    base = frontend_url()
    sent, skipped, failed = [], [], []
    for gid in ids:
        g = guests.get(gid)
        if not g:
            skipped.append({"guest_id": gid, "reason": "not_found"})
            continue
        if not (g.get("email") or "").strip():
            skipped.append({"guest_id": gid, "reason": "no_email"})
            continue
        if body.kind == "reminder" and g.get("rsvp_status") != "pending":
            skipped.append({"guest_id": gid, "reason": "already_answered"})
            continue
        ok = await send_guest_message_email(
            email=g["email"].strip(),
            guest_name=g["first_name"],
            subject=subject,
            message=message,
            link=rsvp_link(base, g["unique_token"]),
            button_label=(body.button_label or "").strip()[:40] or "RSVP",
            couple_name=couple,
            reply_to=sender.get("email"),
        )
        if not ok:
            failed.append({"guest_id": gid, "reason": "not_delivered"})
            continue
        await db.prepare(
            "INSERT INTO invitations (id, wedding_id, guest_id, token, status, kind, sent_at, created_at) "
            "VALUES (?, ?, ?, ?, 'sent', ?, datetime('now'), datetime('now'))"
        ).bind(str(uuid.uuid4()), wedding["id"], gid, secrets.token_urlsafe(32), body.kind).run()
        sent.append(gid)
    return {"sent": sent, "skipped": skipped, "failed": failed}


@router.get("/track/open/{token}")
async def track_open(token: str, request: Request):
    db = await get_db(request)
    await db.prepare(
        "UPDATE invitations SET opened_at = datetime('now') WHERE token = ? AND opened_at IS NULL"
    ).bind(token).run()
    # Return 1x1 transparent GIF
    from fastapi.responses import Response
    gif = b"\x47\x49\x46\x38\x39\x61\x01\x00\x01\x00\x80\x00\x00\xff\xff\xff\x00\x00\x00\x21\xf9\x04\x00\x00\x00\x00\x00\x2c\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02\x44\x01\x00\x3b"
    return Response(content=gif, media_type="image/gif")


# Templates
@router.get("/templates")
async def list_templates(wedding: dict = Depends(_gate), request: Request = None):
    db = await get_db(request)
    result = await db.prepare(
        "SELECT * FROM invitation_templates WHERE wedding_id = ? ORDER BY created_at DESC"
    ).bind(wedding["id"]).all()
    return rows_to_list(result)


@router.post("/templates", status_code=201)
async def create_template(
    body: TemplateBody,
    wedding: dict = Depends(_gate),
    request: Request = None,
):
    db = await get_db(request)
    tid = str(uuid.uuid4())
    await db.prepare(
        "INSERT INTO invitation_templates (id, wedding_id, name, subject, html_content, is_default, "
        "created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))"
    ).bind(tid, wedding["id"], body.name, body.subject, body.html_content, int(body.is_default or 0)).run()
    t = await db.prepare("SELECT * FROM invitation_templates WHERE id = ?").bind(tid).first()
    return row_to_dict(t)
