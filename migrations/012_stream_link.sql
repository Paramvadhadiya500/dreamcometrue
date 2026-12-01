-- Valorant and BGMI: no scoring, only a YouTube live-stream link per match (set and edited in the admin panel).
-- Empty for every other sport. Safe to run twice.
ALTER TABLE matches ADD COLUMN IF NOT EXISTS stream_url TEXT NOT NULL DEFAULT '';
