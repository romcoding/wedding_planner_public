-- Migration 010: launch fixes for wedi.party
-- Apply AFTER 004, 005 and 006 (the live database was missing those three):
--   npx wrangler d1 execute wedding-planner-db --remote --file=migrations/004_website.sql
--   ... 005_wedi_usage.sql, 006_site_versioning.sql, 010_launch_fixes.sql
-- Only adds columns and tables; no existing row is changed or removed.
-- Each ALTER raises "duplicate column name" if already applied: safe to ignore.

-- 1. Email confirmation and password reset write these columns; the live users
--    table never had them, so both failed. Nullable on purpose: existing accounts
--    stay NULL and can keep logging in. Only 0 blocks a login, and registration
--    writes 0 explicitly.
ALTER TABLE users ADD COLUMN email_verified INTEGER;
ALTER TABLE users ADD COLUMN email_verified_at TEXT;

-- 2. Seating: seat every person of a household, not just the household.
ALTER TABLE seat_assignments ADD COLUMN attendee_name TEXT;

-- 3. Invitations log: tell invitations and reminders apart.
ALTER TABLE invitations ADD COLUMN kind TEXT NOT NULL DEFAULT 'invitation';

-- 4. A couple's own venue shortlist (the old `venues` table is a global catalogue
--    without an owner, so couples could never add to it).
CREATE TABLE IF NOT EXISTS wedding_venues (
  id TEXT PRIMARY KEY,
  wedding_id TEXT NOT NULL REFERENCES weddings(id),
  name TEXT NOT NULL,
  location TEXT,
  capacity INTEGER,
  price REAL,
  currency TEXT NOT NULL DEFAULT 'CHF',
  status TEXT NOT NULL DEFAULT 'considering',
  visit_date TEXT,
  contact TEXT,
  website TEXT,
  rating INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_wedding_venues_wedding ON wedding_venues(wedding_id);
