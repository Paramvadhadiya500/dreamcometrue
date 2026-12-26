-- Points table for every sport (user 2026-12-26).
-- practice = true: a test / friendly match. Students see it (with the word "Practice") but it never counts in a table.
ALTER TABLE matches ADD COLUMN IF NOT EXISTS practice BOOLEAN NOT NULL DEFAULT FALSE;

-- Corrections typed by the admin. The table itself is always worked out from the finished matches; a row here is only
-- the DIFFERENCE to add ("+1 won"), so matches played later still add up. One row per team per table.
--   table_name  the title students see, e.g. "Badminton (Boys)"      team  one of the names in teams.js
CREATE TABLE IF NOT EXISTS points_corrections (
  table_name TEXT NOT NULL,
  team       TEXT NOT NULL,
  won        INT  NOT NULL DEFAULT 0,
  lost       INT  NOT NULL DEFAULT 0,
  drawn      INT  NOT NULL DEFAULT 0,
  reason     TEXT NOT NULL,
  by_user    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (table_name, team)
);
