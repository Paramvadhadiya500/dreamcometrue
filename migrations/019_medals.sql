-- Medals in the points tables (user 2027-01-01): gold, silver and bronze, one team each. Only the admin sets them
-- ("Points tables" tab); they never change the points or the order of a table.
--   table_name  the title students see, e.g. "Football (Boys)"      team  one of the names in teams.js
-- No row = no medal yet. Safe to run twice.
CREATE TABLE IF NOT EXISTS medals (
  table_name TEXT NOT NULL,
  medal      TEXT NOT NULL CHECK (medal IN ('gold', 'silver', 'bronze')),
  team       TEXT NOT NULL,
  by_user    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (table_name, medal),
  UNIQUE (table_name, team)
);
