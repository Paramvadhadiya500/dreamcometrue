-- Team players: the names of the players of both teams of ONE match, typed by the scorer (or admin) before the match.
-- Shown only (no stats). players = {"A": [{"shirt": 7, "name": "Rahul Sharma"}, ...], "B": [...]}, shirt may be null.
-- players_version goes up by 1 on every save, so a second phone cannot overwrite a newer list by mistake.
-- Not touched by the admin "edit match" save (it lists its columns one by one). Safe to run twice.
ALTER TABLE matches ADD COLUMN IF NOT EXISTS players JSONB NOT NULL DEFAULT '{"A": [], "B": []}'::jsonb;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS players_version INT NOT NULL DEFAULT 0;
