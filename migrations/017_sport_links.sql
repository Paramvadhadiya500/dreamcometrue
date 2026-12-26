-- Sports that students only see as ONE link (user 2026-12-26): Cricket and Box Cricket (CricHeroes), Chess (another site),
-- Valorant and BGMI (YouTube live). The admin sets the link in the "Links" tab. No row = "The link will come soon."
--   sport = the sport's page on the student site, e.g. "box-cricket" (LINK_SPORTS in public/js/home-logic.js)
-- Safe to run twice.
CREATE TABLE IF NOT EXISTS sport_links (
  sport      TEXT PRIMARY KEY,
  url        TEXT NOT NULL,
  by_user    TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
