"""Launch fixes for wedi.party: edition links, invitations, seating, shortlist, migration 010."""
import importlib
import pathlib
import sqlite3

import pytest

ROOT = pathlib.Path(__file__).parent.parent
WEDI = {"Origin": "https://wedi.party"}


def _guest(world, w, first="Anna", last="Muster", **kw):
    r = world.client.post("/api/guests", headers=w.h, json={"first_name": first, "last_name": last, **kw})
    assert r.status_code == 201, r.text
    return r.json()["guest"]


# --------------------------------------------------------------- edition links
@pytest.mark.parametrize("headers,expected", [
    ({"Origin": "https://wedi.party"}, "https://wedi.party"),
    ({"Origin": "https://wedi.romanhess1994.workers.dev"}, "https://wedi.party"),
    ({"Host": "wedi.party"}, "https://wedi.party"),  # same-origin GET sends no Origin
    ({"Origin": "https://wedding-planner-frontend.romanhess1994.workers.dev"},
     "https://wedding-planner-frontend.romanhess1994.workers.dev"),
    ({"Origin": "https://evil.example", "Host": "evil.example"}, "https://app.example"),
])
def test_links_follow_the_edition_and_ignore_unknown_hosts(world, monkeypatch, headers, expected):
    monkeypatch.setenv("FRONTEND_URL", "https://app.example")
    w = world.wedding("a@example.com")
    _guest(world, w)
    link = world.client.get("/api/guests", headers={**w.h, **headers}).json()[0]["rsvp_link"]
    assert link.startswith(expected + "/rsvp/")


def test_password_reset_mail_uses_wedi_link_and_name(world, monkeypatch):
    world.wedding("a@example.com")
    mails = []

    async def fake(to, subject, html, **kw):
        mails.append((to, subject, html))
        return True
    monkeypatch.setattr(importlib.import_module("services.email_service"), "_send_via_resend", fake)
    assert world.client.post("/api/auth/forgot-password", headers=WEDI, json={"email": "a@example.com"}).status_code == 200
    to, subject, html = mails[0]
    assert subject == "Reset your Wedi password" and "https://wedi.party/reset-password?token=" in html


# ------------------------------------------------------------------ sign-up
def test_signup_starts_unverified_and_link_can_be_opened_twice(world):
    body = {"email": "new@example.com", "password": "Hochzeit2027!", "password_confirmation": "Hochzeit2027!",
            "partner_one_first_name": "Anna", "partner_one_last_name": "",
            "partner_two_first_name": "Luca", "partner_two_last_name": ""}
    assert world.client.post("/api/auth/couple/register", json=body).status_code == 201
    login = {"email": "new@example.com", "password": "Hochzeit2027!"}
    assert world.client.post("/api/auth/login", json=login).status_code == 403
    token = world.db.rows("SELECT token FROM email_verifications")[0]["token"]
    for _ in range(2):
        assert world.client.post("/api/auth/verify-email", json={"token": token}).status_code == 200
    assert world.client.post("/api/auth/login", json=login).status_code == 200


# ------------------------------------------------------------------- guests
def test_guest_without_email(world):
    w = world.wedding("a@example.com")
    assert _guest(world, w)["email"] == ""
    csv = "first_name,last_name,email\nOma,Rosa,\nOma,Rosa,\nLuca,Meier,l@example.com\n"
    r = world.client.post("/api/guests/import", headers=w.h, content=csv.encode()).json()
    assert r["created"] == 2 and len(r["skipped_duplicates"]) == 1


# -------------------------------------------------------------- invitations
@pytest.fixture()
def outbox(world, monkeypatch):
    mails = []

    async def fake(to, subject, html, **kw):
        mails.append({"to": to, "subject": subject, "html": html, **kw})
        return to != "bounce@example.com"
    monkeypatch.setattr(importlib.import_module("services.email_service"), "_send_via_resend", fake)
    return mails


def _send(world, w, ids, kind="invitation", **kw):
    return world.client.post("/api/invitations/send", headers={**w.h, **WEDI}, json={
        "kind": kind, "guest_ids": ids, "subject": "Hallo {guest_name}",
        "message": "Liebe {guest_name}\n\n<b>Kommst du?</b>", **kw})


def test_send_invitation_logs_only_delivered_mail(world, outbox):
    w = world.wedding("couple@example.com", plan="premium")
    a = _guest(world, w, email="a@example.com")
    none = _guest(world, w, first="Oma")
    bad = _guest(world, w, first="Bo", email="bounce@example.com")
    r = _send(world, w, [a["id"], none["id"], bad["id"]]).json()
    assert r["sent"] == [a["id"]]
    assert r["skipped"] == [{"guest_id": none["id"], "reason": "no_email"}]
    assert r["failed"] == [{"guest_id": bad["id"], "reason": "not_delivered"}]
    m = outbox[0]
    assert m["subject"] == "Hallo Anna" and m["reply_to"] == "couple@example.com"
    assert f"https://wedi.party/rsvp/{a['unique_token']}" in m["html"]  # the token the RSVP page accepts
    assert "<b>" not in m["html"] and "&lt;b&gt;" in m["html"]
    rows = {g["guest_id"]: g for g in world.client.get("/api/invitations", headers=w.h).json()}
    assert rows[a["id"]]["invited_at"] and not rows[bad["id"]]["invited_at"]


def test_reminder_skips_answered_and_foreign_guests(world, outbox):
    w, other = world.wedding("c@example.com", plan="premium"), world.wedding("o@example.com", plan="premium")
    done = _guest(world, w, email="d@example.com", rsvp_status="confirmed")
    foreign = _guest(world, other, email="f@example.com")
    r = _send(world, w, [done["id"], foreign["id"]], kind="reminder").json()
    assert [s["reason"] for s in r["skipped"]] == ["already_answered", "not_found"] and not outbox


def test_invitations_need_premium(world, outbox):
    w = world.wedding("free@example.com")
    assert _send(world, w, ["x"]).status_code == 403


# ------------------------------------------------------------------ seating
def test_seating_lists_people_and_moves_them(world):
    w = world.wedding("a@example.com", plan="premium")
    g = _guest(world, w, invitee_names=["Anna Muster", "Ben Muster"], number_of_guests=3)
    _guest(world, w, first="Nein", rsvp_status="declined")
    api, h = world.client, w.h

    def open_names():
        return [p["display_name"] for p in api.get("/api/seating/guests/unassigned", headers=h).json()]
    assert open_names() == ["Anna Muster", "Ben Muster", "Anna Muster (+1)"]

    t1, t2 = (api.post("/api/seating/tables", headers=h, json={
        "name": n, "capacity": 2, "position_x": 300, "position_y": 50}).json() for n in ("T1", "T2"))
    assert (t1["position_x"], t1["position_y"]) == (300, 50)

    def seat(table, name, no):
        return api.post(f"/api/seating/tables/{table['id']}/assign", headers=h,
                        json={"guest_id": g["id"], "attendee_name": name, "seat_number": no}).status_code
    assert seat(t1, "Anna Muster", 1) == 201 and seat(t1, "Ben Muster", 2) == 201
    assert open_names() == ["Anna Muster (+1)"]
    assert seat(t2, "Anna Muster", 1) == 201            # moves, does not duplicate
    assert seat(t1, "Ben Muster", 3) == 400             # no such seat
    tables = {t["name"]: [a["display_name"] for a in t["assignments"]]
              for t in api.get("/api/seating/tables", headers=h).json()}
    assert tables == {"T1": ["Ben Muster"], "T2": ["Anna Muster"]}
    assert seat(t2, "Ben Muster", 1) == 201             # replaces who sat there
    assert "Anna Muster" in open_names()


# ---------------------------------------------------------------- shortlist
def test_venue_shortlist_is_private_to_the_wedding(world):
    a, b = world.wedding("a@example.com", plan="premium"), world.wedding("b@example.com", plan="premium")
    api = world.client
    v = api.post("/api/venues/shortlist", headers=a.h, json={"name": "Seegut", "price": 9500, "website": "seegut.ch"})
    assert v.status_code == 201 and v.json()["website"] == "https://seegut.ch"
    vid = v.json()["id"]
    assert api.get("/api/venues/shortlist", headers=b.h).json() == []
    assert api.put(f"/api/venues/shortlist/{vid}", headers=b.h, json={"name": "x"}).status_code == 404
    api.delete(f"/api/venues/shortlist/{vid}", headers=b.h)
    assert api.put(f"/api/venues/shortlist/{vid}", headers=a.h,
                   json={"name": "Seegut", "status": "booked", "rating": 5}).json()["status"] == "booked"
    assert api.post("/api/venues/shortlist", headers=a.h, json={"name": "x", "status": "nope"}).status_code == 400


# ---------------------------------------------------------------- migration
def test_migrations_bring_the_live_database_up_to_date():
    """The live DB (checked 28 Dec 2026) had no website tables and no email_verified."""
    db = sqlite3.connect(":memory:")
    db.executescript((ROOT / "schema.sql").read_text())
    want = {t: {r[1] for r in db.execute(f"PRAGMA table_info({t})")}
            for (t,) in db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
    for t in ("site_rsvp_responses", "site_revisions", "wedding_sites", "wedi_site_usage",
              "wedi_generation_log", "wedding_venues"):
        db.execute(f"DROP TABLE {t}")
    for t, c in (("users", "email_verified"), ("users", "email_verified_at"),
                 ("seat_assignments", "attendee_name"), ("invitations", "kind")):
        db.execute(f"ALTER TABLE {t} DROP COLUMN {c}")
    db.execute("INSERT INTO users (id, email, password_hash, name) VALUES ('u', 'old@example.com', 'x', 'Old')")
    for m in ("004_website.sql", "005_wedi_usage.sql", "006_site_versioning.sql", "010_launch_fixes.sql"):
        db.executescript((ROOT / "migrations" / m).read_text())
    have = {t: {r[1] for r in db.execute(f"PRAGMA table_info({t})")} for t in want}
    assert {t: want[t] - have[t] for t in want if want[t] - have[t]} == {}
    # An existing couple must still be able to log in: only 0 blocks.
    assert db.execute("SELECT email_verified FROM users").fetchone()[0] is None


# --------------------------------------------------------------- guest page
def test_guest_page_shows_only_this_household_and_public_events(world):
    w = world.wedding("a@example.com", plan="premium")
    g = _guest(world, w, invitee_names=["Luca Muster"], notes="private note")
    for name, public in (("Ceremony", True), ("Surprise", False)):
        r = world.client.post("/api/events", headers=w.h, json={
            "name": name, "start_time": "2027-06-19T14:00", "is_public": public})
        assert r.status_code == 201, r.text
    token = world.db.rows("SELECT unique_token FROM guests")[0]["unique_token"]
    access = world.client.post(f"/api/guests/token/{token}/auth").json()["access_token"]
    h = {"Authorization": f"Bearer {access}"}
    page = world.client.get("/api/guest-auth/page", headers=h).json()
    assert page["guest"]["household"] == ["Anna Muster", "Luca Muster"]
    assert [e["name"] for e in page["events"]] == ["Ceremony"]
    assert "private note" not in str(page) and page["website_slug"] is None
    assert world.client.put("/api/guests/update-rsvp", headers=h, json={
        "rsvp_status": "confirmed", "attending_names": ["Luca Muster"]}).status_code == 200
    assert world.client.get("/api/guest-auth/page", headers=h).json()["guest"]["attending_names"] == ["Luca Muster"]
    assert world.client.get("/api/guest-auth/page", headers=w.h).status_code == 401
    assert g["id"]


# --------------------------------------------------------------- quick setup
def test_quick_setup_keeps_saved_details_and_starts_private(world):
    w = world.wedding("a@example.com", plan="premium")
    world.client.put("/api/weddings/current", headers=w.h, json={"wedding_date": "", "location": "Zürich"})
    world.client.put("/api/weddings/current", headers=w.h, json={"wedding_date": "2027-06-19"})
    before = world.db.rows("SELECT partner_one_name, partner_two_name FROM weddings")[0]
    body = world.client.post("/api/onboarding/quick-setup", headers=w.h, json={}).json()
    assert body["events"]["created"] == 4 and body["tasks"]["created"] == 5
    after = world.db.rows("SELECT partner_one_name, partner_two_name, wedding_date, location FROM weddings")[0]
    assert (after["wedding_date"], after["location"]) == ("2027-06-19", "Zürich")
    assert after["partner_one_name"] == before["partner_one_name"]
    assert after["partner_two_name"] == before["partner_two_name"]
    assert {e["is_public"] for e in world.db.rows("SELECT is_public FROM events")} == {0}


# ----------------------------------------------------------- published website
def test_published_site_has_no_empty_sections_and_a_readable_date():
    renderer = importlib.import_module("services.site_renderer")
    html = renderer.render_site({"version": 1, "blocks": [
        {"type": "hero", "enabled": True, "data": {"coupleNames": "Anna & Luca", "date": "2027-06-19"}},
        {"type": "story", "enabled": True, "data": {"title": "Our Story", "body": ""}},
        {"type": "venue", "enabled": True, "data": {"title": "Venue", "venueName": "Seegut"}},
    ]}, "classic", "anna-luca", "https://wedi.party")
    assert "19 June 2027" in html and "Seegut" in html
    assert "Our Story" not in html
    assert "noindex" in html
