-- Faculty volleyball (user 2026-12-26): best of 3, EVERY set to 15, lead of 2. New matches get it from the admin panel.
-- This gives it to faculty matches that were planned before and have no scoring entry yet. A started match keeps the
-- points it was made with. Data only, no new column. Safe to run twice.
UPDATE matches m
SET config = '{"bestOf": 3, "setPoints": 15, "decidingPoints": 15, "winBy": 2}'::jsonb
WHERE m.sport = 'volleyball' AND m.category IN ('male_faculty', 'female_faculty')
  AND NOT EXISTS (SELECT 1 FROM events e WHERE e.match_id = m.id);
