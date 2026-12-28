import json
import uuid
from fastapi import APIRouter, Request, Depends, HTTPException
from pydantic import BaseModel
from middleware import get_db
from entitlements import require_feature

_gate = require_feature("seating")

from db import row_to_dict, rows_to_list

router = APIRouter()


class TableBody(BaseModel):
    name: str
    capacity: int | None = 10
    shape: str | None = "round"
    # The chart sends position_x / position_y; x / y stay accepted.
    x: float | None = None
    y: float | None = None
    position_x: float | None = None
    position_y: float | None = None

    @property
    def pos(self) -> tuple:
        return (self.position_x if self.position_x is not None else self.x,
                self.position_y if self.position_y is not None else self.y)


class AssignBody(BaseModel):
    guest_id: str | None = None
    attendee_name: str | None = None
    seat_number: int | None = None


def _names(raw) -> list[str]:
    try:
        val = json.loads(raw) if raw else []
    except (TypeError, ValueError):
        return []
    return [" ".join(str(n).split()) for n in val if str(n or "").strip()] if isinstance(val, list) else []


def household_members(guest: dict) -> list[str]:
    """Everyone of one guest entry who needs a seat.

    Declined entries need none. After an answer that names who is coming, only
    those people count; before that, the invited names. Unnamed plus-ones become
    "Anna Muster (+1)" so the head count is right.
    """
    if guest.get("rsvp_status") == "declined":
        return []
    primary = f"{guest.get('first_name') or ''} {guest.get('last_name') or ''}".strip()
    attending = _names(guest.get("attending_names"))
    if guest.get("rsvp_status") == "confirmed" and attending:
        return attending
    members: dict[str, str] = {}
    for n in [primary, *_names(guest.get("invitee_names"))]:
        if n:
            members.setdefault(n.casefold(), n)
    out = list(members.values())
    extra = 1
    while len(out) < min(int(guest.get("number_of_guests") or 1), 50):
        out.append(f"{primary} (+{extra})")
        extra += 1
    return out


def _table_out(t: dict, index: int = 0) -> dict:
    # Tables without a stored position are laid out in a grid, never on top of each other.
    t["position_x"] = t["x"] if t.get("x") is not None else 100 + (index % 4) * 460
    t["position_y"] = t["y"] if t.get("y") is not None else 100 + (index // 4) * 460
    return t


@router.get("/tables")
async def list_tables(wedding: dict = Depends(_gate), request: Request = None):
    db = await get_db(request)
    tables = rows_to_list(await db.prepare(
        "SELECT * FROM seating_tables WHERE wedding_id = ? ORDER BY name ASC"
    ).bind(wedding["id"]).all())
    seats = rows_to_list(await db.prepare(
        "SELECT sa.*, g.first_name, g.last_name FROM seat_assignments sa "
        "LEFT JOIN guests g ON sa.guest_id = g.id AND g.wedding_id = sa.wedding_id "
        "WHERE sa.wedding_id = ?"
    ).bind(wedding["id"]).all())
    by_table: dict = {}
    for s in seats:
        primary = f"{s.get('first_name') or ''} {s.get('last_name') or ''}".strip()
        s["display_name"] = s.get("attendee_name") or primary or "Guest"
        by_table.setdefault(s["table_id"], []).append(s)
    for i, t in enumerate(tables):
        _table_out(t, i)["assignments"] = by_table.get(t["id"], [])
    return tables


@router.get("/guests/unassigned")
async def list_unassigned(wedding: dict = Depends(_gate), request: Request = None):
    """People (not households) who still need a seat."""
    db = await get_db(request)
    guests = rows_to_list(await db.prepare(
        "SELECT * FROM guests WHERE wedding_id = ? ORDER BY last_name, first_name"
    ).bind(wedding["id"]).all())
    seated = {
        (s["guest_id"], (s.get("attendee_name") or "").casefold())
        for s in rows_to_list(await db.prepare(
            "SELECT guest_id, attendee_name FROM seat_assignments WHERE wedding_id = ?"
        ).bind(wedding["id"]).all())
    }
    out = []
    for g in guests:
        for i, name in enumerate(household_members(g)):
            # Seats saved before migration 010 have no name: they mean the first person.
            if (g["id"], name.casefold()) in seated or (i == 0 and (g["id"], "") in seated):
                continue
            out.append({"id": f"{g['id']}-{i}", "guest_id": g["id"], "attendee_name": name,
                        "display_name": name, "rsvp_status": g.get("rsvp_status"),
                        "dietary": g.get("dietary_restrictions") or g.get("allergies")})
    return out


@router.post("/tables", status_code=201)
async def create_table(
    body: TableBody,
    wedding: dict = Depends(_gate),
    request: Request = None,
):
    db = await get_db(request)
    tid = str(uuid.uuid4())
    await db.prepare(
        "INSERT INTO seating_tables (id, wedding_id, name, capacity, shape, x, y, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))"
    ).bind(tid, wedding["id"], body.name, body.capacity or 10, body.shape or "round", *body.pos).run()
    t = row_to_dict(await db.prepare("SELECT * FROM seating_tables WHERE id = ?").bind(tid).first())
    if t is None:
        print(f"[seating] post-insert re-select missed for {tid}")
        raise HTTPException(500, "Failed to create table")
    return _table_out(t)


@router.put("/tables/{table_id}")
async def update_table(
    table_id: str,
    body: TableBody,
    wedding: dict = Depends(_gate),
    request: Request = None,
):
    db = await get_db(request)
    t = await db.prepare(
        "SELECT id FROM seating_tables WHERE id = ? AND wedding_id = ?"
    ).bind(table_id, wedding["id"]).first()
    if not t:
        raise HTTPException(404, "Table not found")

    updates, binds = [], []
    for col, val in [("name", body.name), ("capacity", body.capacity), ("shape", body.shape), ("x", body.pos[0]), ("y", body.pos[1])]:
        if val is not None:
            updates.append(f"{col} = ?"); binds.append(val)
    if updates:
        binds.append(table_id)
        await db.prepare(f"UPDATE seating_tables SET {', '.join(updates)} WHERE id = ?").bind(*binds).run()

    updated = await db.prepare("SELECT * FROM seating_tables WHERE id = ?").bind(table_id).first()
    return _table_out(row_to_dict(updated))


@router.delete("/tables/{table_id}")
async def delete_table(
    table_id: str,
    wedding: dict = Depends(_gate),
    request: Request = None,
):
    db = await get_db(request)
    t = await db.prepare(
        "SELECT id FROM seating_tables WHERE id = ? AND wedding_id = ?"
    ).bind(table_id, wedding["id"]).first()
    if not t:
        raise HTTPException(404, "Table not found")
    await db.batch([
        db.prepare("DELETE FROM seat_assignments WHERE table_id = ?").bind(table_id),
        db.prepare("DELETE FROM seating_tables WHERE id = ? AND wedding_id = ?").bind(table_id, wedding["id"]),
    ])
    return {"message": "Table deleted successfully"}


@router.post("/tables/{table_id}/assign", status_code=201)
async def assign_seat(
    table_id: str,
    body: AssignBody,
    wedding: dict = Depends(_gate),
    request: Request = None,
):
    db = await get_db(request)
    table = row_to_dict(await db.prepare(
        "SELECT * FROM seating_tables WHERE id = ? AND wedding_id = ?"
    ).bind(table_id, wedding["id"]).first())
    if not table:
        raise HTTPException(404, "Table not found")
    if not body.guest_id:
        raise HTTPException(400, "guest_id is required")
    if body.seat_number is not None and not 1 <= body.seat_number <= (table.get("capacity") or 0):
        raise HTTPException(400, "This table has no such seat")

    # Never trust a client-supplied guest_id across weddings.
    guest = row_to_dict(await db.prepare(
        "SELECT * FROM guests WHERE id = ? AND wedding_id = ?"
    ).bind(body.guest_id, wedding["id"]).first())
    if not guest:
        raise HTTPException(404, "Guest not found")
    primary = f"{guest['first_name']} {guest['last_name']}".strip()
    attendee = " ".join((body.attendee_name or primary).split())[:200]

    # One seat per person and one person per seat, moved atomically.
    assign_id = str(uuid.uuid4())
    statements = [db.prepare(
        "DELETE FROM seat_assignments WHERE wedding_id = ? AND guest_id = ? "
        "AND lower(COALESCE(attendee_name, ?)) = lower(?)"
    ).bind(wedding["id"], body.guest_id, primary, attendee)]
    if body.seat_number is not None:
        statements.append(db.prepare(
            "DELETE FROM seat_assignments WHERE wedding_id = ? AND table_id = ? AND seat_number = ?"
        ).bind(wedding["id"], table_id, body.seat_number))
    statements.append(db.prepare(
        "INSERT INTO seat_assignments (id, table_id, wedding_id, guest_id, attendee_name, seat_number, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, datetime('now'))"
    ).bind(assign_id, table_id, wedding["id"], body.guest_id, attendee, body.seat_number))
    await db.batch(statements)
    return row_to_dict(await db.prepare("SELECT * FROM seat_assignments WHERE id = ?").bind(assign_id).first())


@router.delete("/assignments/{assignment_id}")
async def remove_assignment(
    assignment_id: str,
    wedding: dict = Depends(_gate),
    request: Request = None,
):
    db = await get_db(request)
    await db.prepare(
        "DELETE FROM seat_assignments WHERE id = ? AND wedding_id = ?"
    ).bind(assignment_id, wedding["id"]).run()
    return {"message": "Assignment removed"}
