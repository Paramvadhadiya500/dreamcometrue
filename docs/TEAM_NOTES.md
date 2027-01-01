# Team notes: things a new helper (or their AI assistant) must know

Written 2026-12-09 for a second team member who works on the code AND the server while the owner is away.
These notes come from the owner's past work with Claude Code (its private memory). The repo is PUBLIC:
no passwords, keys, IPs, bucket names or ping URLs here. Ask the owner for those in private.

Read in this order: `CLAUDE.md` (rules) -> this file -> `PROJECT_CONTEXT.md` -> top of `docs/CHANGELOG.md`.

## 1. Dates

- **Event: 29 December 2026 to 11 January 2027** (changed 2026-12-21; was 4-20 Jan) (sports month, about 10,000 students, 10+ matches live at once).
- **UI freeze: about 21 December 2026.** After that only bug fixes, no new looks or features.
- Site: https://spoural.in (also www.spoural.in, which redirects). Certificate valid to 2027-03-06.

## 2. How we work (same rules for everybody)

- All rules in `CLAUDE.md` apply to you too: simple English, read a file before editing, small changes,
  `node test.js` after engine/server changes, a `docs/CHANGELOG.md` entry (What / Why / Checked / Undo)
  for EVERY commit and for every change done by hand on the server or in AWS.
- **One branch: `main`.** Before you start: `git pull`. Push small commits often so nothing piles up.
- **A push is almost a deploy** (the server pulls from GitHub). Push only when the change is tested and
  CI (GitHub Actions: unit, integration, image, e2e) is expected to pass. Check CI after each push.
- Never edit an applied migration (`migrations/001..019`); add a new numbered one. 011 is taken.
- Never run `docker compose down -v` (deletes the database). Never run `npm audit fix --omit=dev`
  on a laptop (deletes dev packages; repair with `npm ci`).
- Deploy steps: `DEPLOY.md` section B (backup, `git pull`, `docker compose build`, `migrate.js`,
  `docker compose up -d`). Deploy only when no match is live. Write a changelog entry after.

## 3. Server and AWS: things learned the hard way

- **AWS security group:** ports 80 and 443 must stay open to everyone (0.0.0.0/0). Only SSH 22 may be
  "My IP". On 2026-12-02 port 443 set to "My IP" broke the site for all students.
  If the site "does not open" but EC2 runs: 443 TIMEOUT = security group / firewall problem.
- The owner STOPS the EC2 server when not in use and starts it before deploying. Containers showing
  "Up About a minute" after a start is normal. **Never stop it during the event.**
- Backups: hourly `scripts/backup.sh` by cron + copy to S3 + a heartbeat check (emails if backups stop).
  Settings live on the server in a private file, not in Git. Details: `docs/BACKUPS.md`.
- Before/after server changes run `./scripts/security-check.sh` (last result: 29 passed, 0 failed).
- Use your OWN SSH key / AWS user if possible, not a copy of the owner's key (easy to remove later).
- The owner has safe copies (3 places) of the server key, the server `.env` and the backup settings file
  (since 2026-12-21, see `DEPLOY.md`). If the server is lost, ask the owner for them.

## 4. Testing on a Windows laptop

- `node test.js` = unit tests (fast). Integration: `docker compose -f docker-compose.test.yml up -d --wait`
  then `node test-integration.js`. E2E: `npx playwright test` (needs the test compose up; server on port 3100).
- `e2e/reconnect.spec.js` is a known timing flake: if it fails once, run it alone with `--repeat-each=5`.
- Run test copies on port 3100, not 3000 (a dev server often uses 3000 and steals `localhost`).
- `docker run -v` with the repo path: run it from PowerShell, not Git Bash (path conversion breaks it).
- Full e2e runs use a lot of memory: run them one after another, not in parallel.
- `e2e/smoke.spec.js` still looks for an old "Sports Live" heading (site name is now "Spoural").
- Match ids must match `^[a-z0-9-]{1,40}$` (no `_`), or the scorer's join is silently ignored.
- The student pages have a strict CSP: no inline `style=""` or inline scripts, even inside SVG in innerHTML.
  Use classes. `e2e/csp.spec.js` catches it.

## 5. Known gap (fix AFTER the event, not before)

- Admin "New password" does NOT log out a phone that is already logged in (its token stays valid up to
  12 h), and it even re-enables a disabled scorer. **Event-day workaround:** if a phone or password leaks,
  press **Disable** for that scorer and give the new phone a NEW scorer name. Do not use only a reset.
  Planned fix later: a `token_version` column (new migration).

## 6. Still open (the owner has NOT decided: ask, do not choose yourself)

- **Links:** the owner still has to give the 5 links (admin page, Links tab). Chess: the website is not known yet, so any https link is allowed.
- **Basketball:** points-table tie-break (we use point difference; FIBA uses head-to-head) - ask the college.
  Scorer briefing still to write: press END QUARTER only when officials say so; one scorer per match.
- **Football:** points stay win 2 / draw 1 / loss 0 (3/1/0 was skipped; may come back).
- Performance idea not done (only after the mock event): WebSocket-first on the match page.
  (Student CSS/JS now have a 10-minute browser cache: after a deploy, open phones can use the old files for up to 10 minutes.)

## 7. Decided: do not change without asking

- START MATCH is optional (never a lock on score buttons); "Starting soon" never changes by itself.
- Viewers need no login.
- Points tables (owner, 2026-12-26): one per sport and category with the 17 student teams (faculty: 16 own teams, see `teams.js`); every match counts except practice
  matches; singles + doubles together; none for the link sports below. Test matches: tick "Practice match".
- **Badminton** (owner, 2026-12-29 and 30): the points table is team against team. Boys: up to 5 matches (S, S, D, S, D), first to win 3. Girls: up to 3
  (S, D, S), first to win 2. Male and Female Faculty: up to 3, all singles, first to win 2 (no Db column). The winner gets 2 points, the other 0. Columns: P = all singles + doubles played, S / Db = singles / doubles won. Same two teams + same
  stage = one meeting, so choose Singles / Doubles and the stage correctly for every match. A correction there changes only the team wins.
- **Kho-Kho** and every "Other sport" (owner, 2027-01-01): FINISH MATCH = the higher score wins, level = draw. For a walkover or a tie-break the scorer picks the winner
  with "Finish: ... wins". The score stays. No full engine.
- **Medals** (owner, 2027-01-01): gold, silver, bronze in a points table are set ONLY by the admin (Points tables tab), never by a match result. One team each, they do not
  change points or order. No total medal table. No medals for table tennis and the link sports (they have no points table).
- **Link sports** (owner, 2026-12-26): Cricket, Box Cricket, Chess, Valorant and BGMI show students ONLY a link (CricHeroes / chess site /
  YouTube): no tabs, no matches, no LIVE badge. Admin sets them in the Links tab. Cricket scoring code stays, but its matches are hidden from the sport page.
- Cricket: a tie goes to a Super Over (repeat until a winner); abandoned knockout = scorer picks winner + reason.
- Football (owner, 2026-12-27): a level group match waits for the scorer: DRAW (1 point each) or PENALTY SHOOTOUT (winner 2, loser 0). No extra time in a
  group match. Girls' halves stay 7 minutes on the site (the client's paper says 10; shown only). Second yellow: the scorer enters the red card by hand.
- Volleyball: best of 3; 3rd set to 25 (group/QF) or 15 (SF/final). Faculty and Shooting Volleyball: every set to 15, win by 2.
- **Table tennis** (owner, 2026-12-30): player against player (no teams, no doubles, no Mix), never live, no points table. The scorer types the points of every game once after the match. Best of 3 or 5.
- Pickleball: singles, Boys/Girls/Male Faculty/Female Faculty, knockout only, one game to 11, win by 2, no maximum; only the server scores.
- Badminton: best of 3 to 15, win by 2, cap 21. Faculty (2027-01-01): best of 3 sets to 11; from 10-10 the scorer ends the set with END SET. One admin match = the whole team meeting (Team match). Frisbee point cap 11. Kabaddi super tackle = 2 points.
- Team players: names only, no lock, shirt optional; no live player stats before the event.
- Student match page: no red except the LIVE text and real red cards. Light/dark button, light by default.
- Valorant bracket was removed on purpose: do not bring it back.

## 8. Before the event (not done yet)

- Admins read `docs/SCORER_HANDOVER.md`: what to do when a scorer cannot go on in the middle of a match.

- **Test 5 in `docs/PRE_EVENT_TESTS.md`: mock event with real phones** (3-5 friends as scorers, different
  sports, fast taps, Wi-Fi on/off, college Wi-Fi + mobile data, an admin change, a 2,000-student load test
  at the same time). Step-by-step guide is in that file. **Done** (the owner, 2027-01-01).
- Test 3: long run + restart in the middle.
- Repeat the restore drill (test 2) just before the event.
