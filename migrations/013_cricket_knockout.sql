-- Cricket Super Over: matches.config.knockout says if a tied match goes to a Super Over (quarter final, semi final,
-- final and the old "knockout" stage) or stays "Match tied" (group). New matches get it from the admin panel.
-- This gives it to every cricket match made before, from its stage. Data only, no new column.
-- Safe to run twice: only matches without the key are changed.
UPDATE matches
SET config = config || jsonb_build_object('knockout', stage IN ('quarter_final', 'semi_final', 'final', 'knockout'))
WHERE sport = 'cricket' AND NOT (config ? 'knockout');
