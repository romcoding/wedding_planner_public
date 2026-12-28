"""
Public demo data — no auth, no DB writes.

Returns a hardcoded sample wedding for `/demo` so prospects can experience the
admin dashboard before signing up.
"""
from datetime import date, timedelta

from fastapi import APIRouter

router = APIRouter()


@router.get("/overview")
async def demo_overview() -> dict:
    """Return a self-contained snapshot the demo page can render against."""
    # Always about eight weeks ahead, so the example never looks out of date.
    wedding_day = date.today() + timedelta(days=56)
    wedding_day += timedelta(days=(5 - wedding_day.weekday()) % 7)  # a Saturday

    def before(days: int) -> str:
        return (wedding_day - timedelta(days=days)).isoformat()

    guests = [
        {"id": "g1", "name": "Olivia & Marcus Bennett", "email": "o.bennett@example.com", "rsvp_status": "confirmed", "dietary": "vegetarian"},
        {"id": "g2", "name": "Aiko Tanaka", "email": "aiko@example.com", "rsvp_status": "confirmed", "dietary": "no-gluten"},
        {"id": "g3", "name": "Lukas Müller", "email": "lukas@example.com", "rsvp_status": "confirmed", "dietary": None},
        {"id": "g4", "name": "Priya Sharma + 1", "email": "priya@example.com", "rsvp_status": "confirmed", "dietary": "vegan"},
        {"id": "g5", "name": "Diego Alvarez", "email": "diego@example.com", "rsvp_status": "confirmed", "dietary": None},
        {"id": "g6", "name": "Camille Laurent", "email": "camille@example.com", "rsvp_status": "confirmed", "dietary": None},
        {"id": "g7", "name": "Henrik Olsen", "email": "henrik@example.com", "rsvp_status": "confirmed", "dietary": None},
        {"id": "g8", "name": "Mira Singh", "email": "mira@example.com", "rsvp_status": "confirmed", "dietary": "pescatarian"},
        {"id": "g9", "name": "Theo Reyes", "email": "theo@example.com", "rsvp_status": "confirmed", "dietary": None},
        {"id": "g10", "name": "Yuki Watanabe + 1", "email": "yuki@example.com", "rsvp_status": "pending", "dietary": None},
        {"id": "g11", "name": "Noor El-Sayed", "email": "noor@example.com", "rsvp_status": "pending", "dietary": "halal"},
        {"id": "g12", "name": "Greta Lindqvist", "email": "greta@example.com", "rsvp_status": "declined", "dietary": None},
    ]

    tasks = [
        {"id": "t1", "title": "Book venue", "status": "done", "due_date": before(300)},
        {"id": "t2", "title": "Send save-the-dates", "status": "done", "due_date": before(210)},
        {"id": "t3", "title": "Choose florist", "status": "done", "due_date": before(140)},
        {"id": "t4", "title": "Cake tasting", "status": "done", "due_date": before(85)},
        {"id": "t5", "title": "Confirm DJ playlist", "status": "pending", "due_date": before(35)},
        {"id": "t6", "title": "Finalize seating chart", "status": "pending", "due_date": before(20)},
        {"id": "t7", "title": "Pick up rings", "status": "pending", "due_date": before(9)},
        {"id": "t8", "title": "Rehearsal dinner", "status": "pending", "due_date": before(1)},
    ]

    costs = [
        {"id": "c1", "category": "Venue",        "name": "Seegut",                 "estimated": 9500.0, "actual": 9500.0},
        {"id": "c2", "category": "Catering",     "name": "Tafelrunde Catering",      "estimated": 14400.0, "actual": 14900.0},
        {"id": "c3", "category": "Photography",  "name": "Studio Lichtblick",       "estimated": 3200.0, "actual": 3200.0},
        {"id": "c4", "category": "Florals",      "name": "Blütenwerk",              "estimated": 1900.0, "actual": 1780.0},
        {"id": "c5", "category": "Music",        "name": "DJ Nachtfalter",          "estimated": 1600.0, "actual": None},
    ]

    return {
        "wedding": {
            "couple_names": "Sophie & Jonas",
            "wedding_date": wedding_day.isoformat(),
            "currency": "CHF",
            "location": "Seegut, Lake Zurich",
        },
        "guests": guests,
        "tasks": tasks,
        "costs": costs,
        "analytics": {
            "total_guests": len(guests),
            "confirmed": sum(1 for g in guests if g["rsvp_status"] == "confirmed"),
            "pending":   sum(1 for g in guests if g["rsvp_status"] == "pending"),
            "declined":  sum(1 for g in guests if g["rsvp_status"] == "declined"),
        },
    }
