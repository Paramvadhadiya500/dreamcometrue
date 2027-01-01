-- Faculty badminton (user 2026-12-30 and 2027-01-01): best of 3 sets to 11; from 10-10 the scorer ends the set.
-- New matches get it from the admin panel. This gives it to single faculty matches that were planned before and have no
-- scoring entry yet. A started match keeps the rule it was made with. "doubles" is kept. Data only, no new column. Safe to run twice.
UPDATE matches m
SET config = m.config || '{"bestOf": 3, "gamePoints": 11, "winBy": 2, "cap": 21, "openEnd": true}'::jsonb
WHERE m.sport = 'badminton' AND m.category IN ('male_faculty', 'female_faculty')
  AND NOT EXISTS (SELECT 1 FROM events e WHERE e.match_id = m.id);
