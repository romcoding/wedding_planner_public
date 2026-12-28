import re
import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Request, Depends, HTTPException
from auth import require_couple_auth
from middleware import get_db, get_or_create_wedding
from pydantic import BaseModel
from entitlements import wedding_has_feature

from db import row_to_dict, rows_to_list

router = APIRouter()

MAX_TEXT_FIELD_LENGTH = 300

def _row_count(raw, key: str = "c") -> int:
    """Read an integer aggregate (e.g. SELECT COUNT(*) AS c) from a D1 row."""
    data = row_to_dict(raw)
    if not data:
        return 0
    try:
        return int(data.get(key) or 0)
    except (TypeError, ValueError):
        return 0


class QuickSetupBody(BaseModel):
    couple_names: str | None = None
    wedding_date: str | None = None
    wedding_location: str | None = None
    force_seed_events: bool | None = False
    force_seed_tasks: bool | None = False


def _clean_text(value) -> str:
    return (value or "").strip()[:MAX_TEXT_FIELD_LENGTH]


def _parse_wedding_date(raw_value):
    value = (raw_value or "").strip()
    if not value:
        # No date yet: count due dates from half a year ahead (never stored as the wedding date).
        return datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(days=180)
    normalized = value.replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(normalized).replace(tzinfo=None)
    except ValueError:
        raise HTTPException(400, "wedding_date must be ISO format, e.g. 2027-06-18T15:30:00")


def _build_event_template(wedding_date, wedding_location):
    return [
        ("Guest arrival & welcome drink", "Kick off the experience with music and a welcome toast.", wedding_date.replace(hour=15, minute=0), wedding_location),
        ("Ceremony", "The emotional centerpiece of the day.", wedding_date.replace(hour=16, minute=30), wedding_location),
        ("Dinner & speeches", "Dinner service, speeches and shared memories.", wedding_date.replace(hour=18, minute=0), wedding_location),
        ("Party & dance floor", "Open dance floor, DJ and celebration.", wedding_date.replace(hour=21, minute=0), wedding_location),
    ]


def _build_task_template():
    return [
        ("Choose your colours and style", "decoration", "high", 120),
        ("Finish the guest list and send invitations", "guests", "urgent", 90),
        ("Sign venue and catering contracts", "venue", "urgent", 80),
        ("Plan the day hour by hour with your vendors", "planning", "high", 45),
        ("Finish the seating plan", "guests", "medium", 14),
    ]


@router.get("/status")
async def onboarding_status(
    payload: dict = Depends(require_couple_auth),
    request: Request = None,
):
    """Return onboarding completion state for the authenticated user."""
    db = await get_db(request)
    user_id = payload["sub"]

    user = row_to_dict(
        await db.prepare("SELECT * FROM users WHERE id = ?").bind(user_id).first()
    )
    if not user:
        raise HTTPException(404, "User not found")

    wedding = None
    if user.get("current_wedding_id"):
        wedding = row_to_dict(
            await db.prepare(
                "SELECT * FROM weddings WHERE id = ?"
            ).bind(user["current_wedding_id"]).first()
        )

    has_wedding = wedding is not None
    has_guests = False
    if has_wedding:
        g = await db.prepare(
            "SELECT COUNT(*) as c FROM guests WHERE wedding_id = ?"
        ).bind(wedding["id"]).first()
        has_guests = _row_count(g) > 0

    return {
        "has_account": True,
        "has_wedding": has_wedding,
        "has_guests": has_guests,
        "wedding": wedding,
        "steps_complete": sum([has_wedding, has_guests]),
        "total_steps": 2,
    }


@router.post("/complete")
async def complete_onboarding(
    payload: dict = Depends(require_couple_auth),
    request: Request = None,
):
    """Mark onboarding as complete — no-op in this version, returns current status."""
    return await onboarding_status(payload=payload, request=request)


@router.post("/quick-setup")
async def quick_setup(
    body: QuickSetupBody,
    payload: dict = Depends(require_couple_auth),
    request: Request = None,
):
    """Seed starter tasks and a draft timeline for the current tenant.

    Details already saved are kept: only values sent in the body replace them,
    and nothing is ever filled with a placeholder. Timeline entries start
    private, because guests see public ones on their page.

    Resolves — and CREATES if necessary — the caller's wedding via
    ``get_or_create_wedding`` instead of the strict ``get_wedding``. This is the
    whole point of quick-setup: a brand-new or orphaned account (dead
    ``current_wedding_id`` and no owned wedding) must be able to recover here
    rather than deadlocking on the very wedding it is meant to create.
    """
    db = await get_db(request)
    wedding = await get_or_create_wedding(payload=payload, request=request)

    known_date = body.wedding_date or wedding.get("wedding_date")
    wedding_date = _parse_wedding_date(known_date)
    wedding_location = _clean_text(body.wedding_location) or wedding.get("location")
    p1, p2 = wedding.get("partner_one_name"), wedding.get("partner_two_name")
    names = re.split(r"\s+(?:&|and|und|et)\s+", _clean_text(body.couple_names), maxsplit=1)
    if names[0]:
        p1, p2 = names[0], (names[1] if len(names) > 1 else p2)
    await db.prepare(
        "UPDATE weddings SET partner_one_name = ?, partner_two_name = ?, wedding_date = ?, location = ?, "
        "updated_at = datetime('now') WHERE id = ?"
    ).bind(p1, p2, wedding_date.date().isoformat() if known_date else None, wedding_location, wedding["id"]).run()

    existing_events = _row_count(
        await db.prepare("SELECT COUNT(*) as c FROM events WHERE wedding_id = ?").bind(wedding["id"]).first()
    )
    created_events = 0
    if wedding_has_feature(wedding, "events") and (existing_events == 0 or body.force_seed_events):
        for name, description, start_time, location in _build_event_template(wedding_date, wedding_location):
            await db.prepare(
                "INSERT INTO events (id, wedding_id, user_id, name, description, location, start_time, is_public, is_active, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, datetime('now'), datetime('now'))"
            ).bind(str(uuid.uuid4()), wedding["id"], payload["sub"], name, description, location, start_time.isoformat(timespec="minutes")).run()
            created_events += 1

    existing_tasks = _row_count(
        await db.prepare("SELECT COUNT(*) as c FROM tasks WHERE wedding_id = ?").bind(wedding["id"]).first()
    )
    created_tasks = 0
    if existing_tasks == 0 or body.force_seed_tasks:
        for title, category, priority, days_before in _build_task_template():
            due_date = (wedding_date - timedelta(days=days_before)).date().isoformat()
            await db.prepare(
                "INSERT INTO tasks (id, wedding_id, user_id, title, category, priority, status, due_date, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, 'todo', ?, datetime('now'), datetime('now'))"
            ).bind(str(uuid.uuid4()), wedding["id"], payload["sub"], title, category, priority, due_date).run()
            created_tasks += 1

    return {
        "message": "Quick setup completed",
        "events": {"created": created_events, "existing": existing_events},
        "tasks": {"created": created_tasks, "existing": existing_tasks},
    }
