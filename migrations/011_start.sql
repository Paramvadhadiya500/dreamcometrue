-- START MATCH: the scorer may press it before the first score, so students see the match as LIVE (0-0).
-- Optional, shown only: it never changes a score. UNDO takes it back like any other entry.
-- Same list as 010_football.sql plus 'start'. Safe to run twice.
ALTER TABLE events DROP CONSTRAINT IF EXISTS events_type_check;
ALTER TABLE events ADD CONSTRAINT events_type_check
  CHECK (type IN ('point', 'undo', 'finish', 'ball', 'end_innings', 'toss', 'end_period', 'raid', 'court', 'break', 'raid_start',
                  'goal', 'card', 'penalty_start', 'penalty', 'period_start', 'extra_time', 'shootout_start', 'kick', 'remove',
                  'start'));
