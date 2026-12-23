# When a scorer cannot go on: hand the match to someone else

For the admins on event day. Nothing to install: everything below is already in the app.
Practised on a laptop test copy on 2026-12-23 (owner's demo). Not yet tried with real phones (see Test 5 in
`docs/PRE_EVENT_TESTS.md`).

## Why the score is never lost

- The score lives on the **server** (every tap is saved in the database), not on the phone.
- On **every tap** the server checks: "Is this person still a scorer of this match, and not disabled?"
- So when the admin moves a match to another scorer, the new scorer continues from the exact score,
  and the old phone's taps are refused ("not allowed"), even if it is still logged in.

## Typical reasons

Battery dead, phone broken or lost, scorer has to leave, scorer is scoring badly, no network at that ground.

## Steps (admin page, about 1 minute)

1. **Decide who takes over:** a spare scorer near the ground, or an admin (an admin may score any match).
2. Admin page -> **Matches** -> the match -> **Edit**.
   A yellow note says scoring has started: the sport is locked, but **scorers can still be changed**.
3. Under **Scorers for this match**: **untick the old scorer** and **tick the new one** -> **Save**.
   - Always REPLACE. Do not leave both ticked (see "Traps" below).
4. The new scorer **refreshes** the scorer page (or logs in). The match is now in their list.
5. The new scorer **checks the score against the real game** (referee / score sheet) before the next tap.
   If taps are missing, enter them. If something is wrong, use UNDO.
6. **Phone lost or stolen, or password leaked?** Also: admin page -> **Scorers** -> **Disable** the old scorer.
   This blocks that login on all their matches. Give the new phone a NEW scorer name.
   (Do not rely on "New password" only: it does not log out an old phone, and it re-enables a disabled scorer.
   See `docs/TEAM_NOTES.md` section 5.)

## Same phone, new person

If the phone works but another person takes over, they can log out and log in with their own name on the SAME phone
(the new person must be ticked as scorer of the match first, step 3).
If the old scorer had taps still waiting to be sent, the page shows them with two buttons:
- **Send them as me**: the waiting taps are sent under the new login (use this when they are correct).
- **Discard**: they are not counted (they stay in a "not counted" list, so they can be entered again by hand).

## Traps

- **Two scorers ticked = both phones count.** If the old and the new phone both tap a goal, the goal counts twice.
  One scorer per match. If it happened: UNDO the extra entry.
- **The old phone comes back online.** Taps made offline wait on that phone and are sent when it gets network again.
  - Old scorer removed or disabled: those taps are **refused**. The old phone shows a red box
    "REJECTED ... NOT counted" (the scorer taps "OK, I saw it"). Good: nothing late sneaks in.
  - Old scorer still ticked: those taps are **counted late**. So always untick the old scorer.
- **Do not delete the old scorer during the match.** The app refuses it anyway while that scorer is on a live match.
  Untick or Disable instead.

## What the app does NOT do (on purpose, the UI freeze is on)

- No warning when two phones score the same match.
- No "hand over" button: the admin uses Edit -> scorers, as above.
