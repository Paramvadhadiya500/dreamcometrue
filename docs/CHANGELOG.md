# Changelog: what changed, why, and how to undo it

Newest first. One entry per change: code (with its commit) AND changes made by hand on the server or in AWS.
Rule (also in `CLAUDE.md`): after every change, add an entry here. Never write secrets here
(no passwords, no keys, no ping URLs, no bucket name: this repo is public).
Older history (before 2026-11-10): `git log 84620c3`.

Each entry: **What** / **Why** / **Checked** / **Undo**.

---

## 2027-01-01 - Kho-Kho: the scorer picks the winner (walkover or tie-break) (NOT deployed yet)

- **What:** two new buttons under FINISH MATCH: "Finish: (team) wins". The score stays; students see "ECE won on tie-break (2-2)" or "CSE won (walkover)". The points table counts a win, not a draw.
  FINISH MATCH works as before (higher score wins, level = draw), but at a level score its question now warns about the DRAW. Every "Other sport" match has this (same scoring). No migration.
  Files: engines/simple.js, public/scorer.html, tests, e2e/scorer-kho-kho.spec.js (new), PROJECT_CONTEXT.md, docs/TEAM_NOTES.md, docs/PRE_EVENT_TESTS.md (the owner says test 5, the mock event, is done).
- **Why:** the owner's decision (2027-01-01): a knockout tie or walkover could not show the right winner.
- **Checked:** `node test.js`, `node test-integration.js` and all 178 browser tests (3 parts at the same time, each with its own database and Redis) passed. NOT tested: a real phone, the real server.
- **Good to know:** Kho-Kho scorers reload the page after the deploy. If the picked team was behind, or the score is 0-0, the page says "walkover"; level with points says "tie-break".
- **Undo:** `git revert` the commit, only before a winner was picked this way: the old code ignores the pick and shows the score's winner or a draw.

---

## 2027-01-01 - Points tables: gold, silver and bronze, set by the admin (NOT deployed yet)

- **What:** admin page, "Points tables" tab: a new "Medals" box under the chosen table (Gold, Silver, Bronze: a team or "None", then "Save medals"). One team cannot get two medals
  in one table. Students see the medal before the team name. Medals never come from a match result and never change points or order. No medals for table tennis and the link sports
  (no points table), no total medal table. Migration `019_medals.sql` (new table `medals`), new route `PUT /api/admin/medals` (admins only).
  Files: admin.js, home.js, pointsTables.js, public/ admin.html, js/admin.js, js/home.js, css/home.css, tests, PROJECT_CONTEXT.md, docs/TEAM_NOTES.md.
- **Why:** the owner's decision (2027-01-01).
- **Checked:** `node test.js` and `node test-integration.js` passed. Browser tests (3 parts at the same time): 175 of 177 passed. The 2 that failed then passed alone: `reconnect` (known timing flake)
  5 of 5, and "all buttons: frisbee on a laptop" (stopped at its time limit, reason not found) 2 of 2. New tests: only admins, same team twice refused, swap, two admins at once,
  points and order unchanged, a 360 px phone. NOT tested: a real phone, the real server.
- **Good to know:** run `migrate.js` BEFORE the new code starts (normal deploy order): without the table the home page cannot load. Students with an open page may need up to 10 minutes
  (browser cache) before they see medals.
- **Undo:** `git revert` the commit and deploy again; the `medals` table can stay (the old code does not use it).

---

## 2027-01-01 - Badminton: one team match holds all its small matches; faculty sets to 11 (NOT deployed yet)

- **What:** the admin makes ONE badminton match for two teams ("Kind of match: Team match", chosen by default). Inside: Girls single, double, single; Male and Female Faculty
  3 singles (first to win 2); Boys single, single, double, single, double (first to win 3). When a team has won, the rest is not played. Every small match is best of 3 sets:
  to 15 (win by 2, maximum 21); faculty to 11: 11 wins while the other side has 9 or less, from 10-10 the scorer ends the set with the new button END SET.
  Scorer: a blue box says which match is on; "Player names" has boxes for every match (1 name for singles, 2 for doubles); the Finish buttons end only the match being
  played (walkover). Students: the match and set being played big with the player names, then every match with its sets and who won; the home card says
  "Match 2 of 3 · Set 1 · Matches 1-0"; the search finds the player names. Points table: one team match = the whole meeting, counted when it is finished; separate small matches
  still count as before, but the two ways never mix for the same two teams in one stage (the admin sees a message). One singles / one doubles match is still possible (Mix: only doubles).
  Migration `018_faculty_badminton.sql` (data only): separate faculty matches planned before, without a scoring entry, get sets to 11; a started one keeps its rule.
  Files: engines/badminton.js, server.js, admin.js, players.js, home.js, pointsTables.js, cardScore.js, categories.js, audit.js, public/ scorer.html, admin.html, match.html,
  js/ admin, match, match-logic, home-logic, css/match.css.
- **Why:** the owner's decision (2027-01-01): easier for the admin and for students than 3 or 5 separate matches.
- **Checked:** `node test.js` and `node test-integration.js` passed. Browser tests: 176 of 177 passed with 3 parts at the same time; `reconnect` (known timing flake) then passed
  5 of 5 alone. New tests: the whole team match on a 360 px phone (admin, scorer, student), END SET, walkover, UNDO, points table. NOT tested: a real phone, the real server.
- **Good to know:** deploy when no badminton match is being played; every badminton scorer and admin must then reload the page. Matches that were already made separately stay as they are:
  to change a planned one, edit it to "Team match" and delete the other small matches of the same two teams. After the end of a small match the phone needs internet to open the next one.
- **Undo:** `git revert` the commit, only before a team match was scored: the old code does not know it (it would stop after the first small match).

---

## 2027-01-01 - Handball: penalty shootout of 5 shots each instead of 3 (NOT deployed yet)

- **What:** level after extra time: now 5 shots each (was 3). Still level: 1 shot each until one team leads after the same number of shots, as before. It still ends
  early when a team cannot catch up. Shootouts already saved with 3 shots keep 3, so old results do not change. Football is not changed. No migration.
  Files: engines/handball.js, public/scorer.html, public/admin.html, loadtest-event.js, PROJECT_CONTEXT.md and the handball tests.
- **Why:** the owner's decision (2027-01-01).
- **Checked:** `node test.js` and `node test-integration.js` passed (new tests: old 3-shot results stay the same); the handball and football browser tests (10) and the "all buttons" browser tests (32) passed.
  The faculty badminton work was also in the folder during these runs. NOT tested: a real phone, the real server.
- **Good to know:** deploy when no handball match is being played; handball scorers then reload the page (an old page still says 3, but the server uses 5).
- **Undo:** `git revert` the commit, only before a shootout of 5 shots was played: the old code would count it as 3 shots.

---

## 2027-01-01 - Smaller server for the 3-day event break: m7i-flex.xlarge -> t3.medium (by hand)

- **What:** by hand, by the owner, in the AWS console: main server stopped, changed from `m7i-flex.xlarge` (4 vCPU, 16 GB) to `t3.medium`
  (2 vCPU, 4 GB) and started again. No code change. Only for Friday 1 to Sunday 3 January.
- **Why:** no event on these days and almost no visitors (at most about 200 expected); saves about 11 USD.
- **Checked:** by the owner: `/ready` ok with nothing failed; `free -m` 3831 MB total, 697 used, 3133 available, swap 2047 with 0 used.
  NOT tested: a load test with 200 users on this size.
- **Undo (MUST be done on Sunday evening 3 January, before the event goes on):** backup, Stop, Change instance type to `m7i-flex.xlarge`, Start,
  then check `/ready`, `nproc` (4) and `free -m`. The 10,000 student test passed only on that size.

---

## 2026-12-31 - DEPLOYED 2bf8c83: table tennis final result, search boxes, badminton team table, handball extra time (by hand)

- **What:** the owner deployed `main` (2bf8c83) at night with no live match. Brings 2bf8c83, 70f7c1e (badminton points table) and ce70cc5 (handball extra time
  and shootout). No new migration. The faculty badminton work is not in it.
- **Why:** needed for the matches of 31 December.
- **Checked:** by Claude from outside: `/ready` ok; all 13 student, scorer and admin page files are the same as in 2bf8c83; no table tennis points table; badminton team format on; the 57
  older matches still there. GitHub CI had not started (queued), so the same tests, and a Docker image build, were run on the laptop: all passed.
- **Undo:** `git checkout <the commit before>` and `docker compose up -d --build`, only before results of the new kind are entered.

---

## 2026-12-31 - Badminton: search by team or player (deployed 2026-12-31)

- **What:** the badminton page has the same search box as table tennis, on Live, Schedule and Results (not on Points): team, player or category. It looks in the
  names of the match; the two players of a doubles match (typed by the scorer) are not searched. Files: public/js/home-logic.js, public/js/home.js, public/css/home.css.
- **Why:** many small matches in a day; nobody wants to scroll through all of them (owner, 2026-12-31).
- **Checked:** `node test.js` and the home page browser tests passed, with a new badminton test in `e2e/table-tennis-search.spec.js`. NOT tested: a real phone, the real server.
- **Undo:** `git revert` the commit (no data is changed).

---

## 2026-12-30 - Table tennis: only the final result, player against player (deployed 2026-12-31)

- **What:** students never see a live score or LIVE for table tennis. After the match the scorer types the points of every game and presses SAVE RESULT once
  (UNDO takes it back; two walkover buttons). Students then see games won big (1 : 2), every game (11-9, 3-11, 2-11) and who won. Only the Schedule and Results
  tabs, with a message on top ("Table Tennis has no live score", with links to Schedule and Results); a match without a result is not clickable (names and time only); a search box on both tabs (player, department or category); no points table (students and admin). Admin: Player A / Player B, singles only, best of 3 or 5, no Mix, no Team players box, no START MATCH.
  No migration: the result is one `finish` entry with the games in it. Matches that were finished point by point keep their result.
  Files: new public/js/tt-result.js (the rules, used by server and scorer page), engines/tableTennis.js, engine.js, server.js, players.js, categories.js, cardScore.js,
  pointsTables.js, audit.js, admin.js, public/scorer.html, public/admin.html, public/js/ admin, home, home-logic, match, match-logic; both load test tools.
- **Why:** the owner's decision (2026-12-30): table tennis is played by single players, not teams, and only the final result is wanted.
- **Checked:** `node test.js` and `node test-integration.js` passed; all 172 browser tests passed in one full run (2026-12-30), with the new `e2e/scorer-table-tennis.spec.js`. The faculty
  badminton work below was also in the folder during these runs. NOT tested: a real phone, the real server.
- **Good to know:** deploy only when no table tennis match is being played; every table tennis scorer must then reload the page (an old page is refused with
  "reload this page"). A table tennis match that is half scored at the deploy shows no score until its final result is entered.
- **Undo:** `git revert` the commit. Results saved the new way are then not understood by the old code (those matches look unfinished), so do not undo after results are in.

---

## 2026-12-30 - Badminton: points table is team against team (deployed 2026-12-31)

- **What:** two teams meet in several small matches. Boys: up to 5 (3 singles, 2 doubles), first to win 3. Girls: up to 3 (2 singles, 1 double), first to win 2.
  Male and Female Faculty: up to 3, all singles, first to win 2. The winner gets 2 points, the other 0 (before: 2 points for every single match).
  Columns: Team, P (matches played), S (singles won), Db (doubles won; not for faculty), Pts, with a short explanation above. Same two teams + same stage =
  one meeting. Equal points: more S + Db, then game difference, then name. A match too many, or a faculty doubles match, does not count; the admin sees it in the
  Points tables tab. A correction in these four tables changes only the team wins. Table tennis and all other sports: as before.
  No migration. Files: pointsTables.js, home.js, public/js/home.js, public/css/home.css, public/admin.html, public/js/admin.js.
- **Why:** the college plays badminton as team against team (owner, 2026-12-29 and 30).
- **Checked:** `node test.js` and `node test-integration.js` passed. Browser tests: 169 of 170 passed in the full run; `scorer-frisbee` failed because the
  laptop went to sleep for 87 s in the middle of it (Windows log), and passed when run again. NOT tested: a real phone, the real server.
- **Good to know:** finished badminton matches are counted again with the new rule at the deploy: check old corrections in the four tables first. Singles / Doubles and the
  stage must be right on every match. Who may play which match is not checked by the site. Keep the laptop awake during a full browser test run.
- **Undo:** `git revert` the commit (no data is changed).

---

## 2026-12-29 - Handball: extra time and penalty shootout when the match is level (deployed 2026-12-31)

- **What:** level after half 2: extra time (one period, no half time, started with THROW-OFF). Still level: penalty shootout, 3 shots each, then 1 shot each until one
  team leads. The site ends the match by itself. In a GROUP match the scorer may also choose DRAW, at full time and after extra time; a knockout
  match has no draw. The "Finish: Team wins" buttons still work. Students see extra time and every shot, and the score at each break
  in full words, one per line ("Half time: 1-1", "Full time: 2-2", "After extra time: 3-3") instead of "HT 1-1 · FT 2-2". A goal of normal time cannot be removed
  after the extra time throw-off. Football uses the same shootout code on the pages as before, now shared with handball. No migration.
  Files: engines/handball.js, cardScore.js, audit.js, admin.js (comment), loadtest-event.js, public/scorer.html, admin.html, match.html, js/match.js, js/match-logic.js.
- **Why:** the owner decided the rule on 2026-12-29 (before: the scorer typed the winner of a level knockout match, and a level group match was always a draw).
- **Checked:** `node test.js` passed; `node test-integration.js` passed (SIGTERM case skipped on Windows); all 169 browser tests passed. An earlier run, stopped
  halfway, had one timeout in `e2e/admin.spec.js` ("a scored match"); it passed in the full run. NOT tested: a real phone, the real server.
- **Good to know:** old level group matches stay a draw (their stored END HALF has no "ask"). After the deploy every handball scorer must reload the scorer page.
- **Undo:** `git revert` the commit. Do it only when no handball match is in extra time or a shootout: the old code does not know those entries.

---

## 2026-12-28 - 10,000 student load test on the 4 vCPU server: the site passes (by hand)

- **What:** by hand, by the owner, on the night of 27-28 December: `loadtest-event.js` from 2 load machines, 3,500 + 3,500 students first (over 3 minutes), then
  1,500 + 1,500 more over 30 seconds. Main server `m7i-flex.xlarge`. No code change.
- **Why:** to see if the bigger server carries 10,000 students and a sudden group of 3,000.
- **Checked (owner's output, read by Claude):** about 1,157,000 page requests with 7 errors, pages p95 6-7 ms (p99 13 ms), 0 failed connects and 0 unexpected
  drops in about 95,500 live connections, scores p95 13 ms (slowest 159 ms), 0 missed updates, 0 of 2,737 taps refused, 4,888 students ran to
  the final, 0 test matches left. After the test: no container restarted, 14 GB memory available, swap 0, no error or timeout lines in the app log.
  One load machine says FAIL only because it was busy itself for a moment (549 ms).
  Server CPU (CloudWatch graph, 5-minute averages): highest 39.8% of the 4 CPUs, down to about 10% at the end. `finalSeconds` was 90 on load machine 1.
- **NOT known:** short CPU peaks (a 5-minute average hides them) and the CPU of the app alone. The app uses one CPU only, so it can be full while
  the whole server shows a low number and the 60% alarm stays quiet: look at `app` in `docker stats` (100% = full).
  NOT tested: all 10,000 arriving in 1 minute, many hours, real phones on the college Wi-Fi.
- **Undo:** nothing to undo.

---

## 2026-12-27 - Bigger server for the event: m7i-flex.large -> m7i-flex.xlarge (by hand)

- **What:** by hand, by the owner, in the AWS console: AWS account moved from the Free plan to the Paid plan, then the main server stopped, changed
  from `m7i-flex.large` (2 vCPU, 8 GB) to `m7i-flex.xlarge` (4 vCPU, 16 GB) and started again. No code change.
- **Why:** in the load tests a sudden rush of students filled both CPUs (Caddy used almost all of them). The Free plan does not allow this size.
- **Checked:** output from the server: `nproc` 4, 15 GiB memory, all 4 containers up by themselves, db and redis healthy,
  `security-check.sh` 29 passed, 0 warnings, 0 failed. NOT done yet: a load test on this size; a look at Billing -> Bills after one day
  (AWS support wrote that the credits also pay on the Paid plan).
- **Cost:** 0.2015 USD per hour (about 4.84 USD a day), before: 0.1008.
- **Undo:** after the event (12 January): backup, Stop, Change instance type to `m7i-flex.large`, Start. The Paid plan cannot be undone.

---

## 2026-12-27 - Crash practice and a full server image (AMI), by hand

- **What:** by hand, by the owner: broke the site on purpose and brought it back (the suggested way was `docker compose stop app`, then
  `docker compose up -d`), and made a server image (AMI) in the AWS console. No code change.
- **Why:** to be ready if the site goes down during the event (29 Dec - 11 Jan).
- **Checked:** by the owner: "everything works good". Claude did not see the server or the console.
- **Undo:** nothing to undo for the practice. After the event: EC2 -> AMIs -> deregister the image, then delete its snapshot (it costs a little).

---

## 2026-12-27 - CloudWatch alarm (by hand): early warning email when server CPU is above 60 %

- **What:** by hand, by the owner, in the AWS console (Mumbai), following Claude's steps: detailed monitoring (CPU data every 1 minute) turned on for the main
  server, and a second alarm `livescore-cpu-warning-60`: EC2 `CPUUtilization`, Average, period 1 minute, greater than 60, 2 of 2 datapoints; email through
  the existing SNS topic `livescore-alerts`. The 80 % alarm `livescore-cpu-high` stays as the "serious" one. No code change.
- **Why:** to know early when sudden traffic comes. In the load tests 8,000 students used about 50 % CPU and 10,000 used 72-80 %.
- **Checked:** by the owner: the test email arrived. Claude did not see the console. NOT confirmed: that the threshold is back to 60 after the test,
  and the cost (expected $0, inside the CloudWatch free limit; look at Billing → Bills in a day or two).
- **Limits:** the email comes about 2-4 minutes after the CPU goes up; a rush shorter than 2 minutes may send nothing. It does not watch memory (RAM).
- **When the email comes:** open the site; on the server `./scripts/watch-load.sh 5` and `docker stats --no-stream`; never block the college's own public IP.
- **Undo:** CloudWatch → Alarms → delete `livescore-cpu-warning-60`; EC2 → the server → Manage detailed monitoring → turn off. Keep the SNS topic
  (the 80 % alarm uses it).

---

## 2026-12-27 - DEPLOYED 8dd9709: new site icon (by hand)

- **What:** by hand, by the owner: `git pull` to `8dd9709`, `docker compose build`, `migrate.js` ("Database is up to date"), `docker compose up -d`.
  The first try did not start the new code (the app container was still the old one); the build and `up -d` were run again.
- **Why:** Google needs the icon as a real file to show it in search results.
- **Checked:** CI green for `8dd9709`. Owner's output: all four containers up, db and redis healthy, `/ready` = ok. From outside: the three icon files on
  https://spoural.in are the same as in the repo, and the home and match pages point to them. `security-check.sh` 29 passed, 0 failed, but that run was BEFORE
  the new code started. NOT checked: a real phone, Google, the backup before the deploy (not in the output).
- **Lesson:** `security-check.sh` and `/ready` do not show which version runs. Check that `docker compose ps` shows the app as just created.
- **Undo:** on the server: `git checkout 64f68e1`, `docker compose build`, `docker compose up -d`. Later `git checkout main` for the new version.

---

## 2026-12-27 - New site icon (orange S) that Google can show in search results

- **What:** new icon, an orange S on blue, as real files: `public/favicon.ico` (16, 32, 48), `public/icon-192.png`, `public/apple-touch-icon.png` (180, iPhone
  home screen). `index.html` and `match.html` point to them; the old icon written inside the HTML is gone. Phones keep the icons 10 minutes, like the
  student CSS and JS (`server.js`). Tests changed: `e2e/smoke.spec.js`, `test-integration.js`. No new migration.
- **Why:** the owner wants a logo next to the site in Google search. Google needs an image file with its own address; `/favicon.ico` gave 404.
- **After deploy:** open https://spoural.in/favicon.ico, then Search Console: URL Inspection of the home page, Request indexing. Google can take days or weeks
  and does not promise to show the icon.
- **Checked:** `node test.js` and all integration tests passed; browser tests `smoke` and `csp` passed (18). The other browser tests were NOT run on the laptop.
  NOT tested yet: a real phone, the live server, Google.
- **Undo:** `git revert` this commit.

---

## 2026-12-27 - DEPLOYED 64f68e1: football draw or penalties in a level group match (by hand)

- **What:** by hand, by the owner: `git pull` to `64f68e1`, `docker compose build`, `migrate.js` ("Database is up to date"), `docker compose up -d`.
- **Why:** the client's rules decide a level football match by penalties; the event starts on 29 December.
- **Checked (owner's output, read by Claude):** all four containers up, db and redis healthy, `/ready` = ok. CI green for `64f68e1`. From outside, the live
  site serves the new scorer page and match page. NOT checked: a practice match on a real phone; the backup before the deploy (not in the output).
- **Undo:** on the server: `git checkout 410b7e6`, `docker compose build`, `docker compose up -d`. Later `git checkout main` for the new version.

---

## 2026-12-27 - Football: a level group match can go to penalties

- **What:** when a football GROUP match is level at full time, the scorer now chooses DRAW (1 point each) or PENALTY SHOOTOUT (winner 2 points, loser 0). Before, it
  ended as a draw by itself. UNDO takes the choice back. No extra time in a group match. Quarter final, semi final and final did not change. Files:
  `engines/football.js`, `public/scorer.html`, `public/js/match-logic.js`, `audit.js`. No new migration: matches already planned get it too.
- **Why:** the client's rules say a level match is decided by 3 penalties each, then sudden death. The owner wants both choices.
- **Old matches:** a group match that already ended level stays a draw (tested).
- **Scorers must know:** a level group match stays LIVE, with no points, until they tap DRAW or finish the shootout.
- **Checked:** `node test.js` passed, all integration tests passed, all 166 browser tests passed (laptop, real server and test database). NOT tested yet: a real phone, the live server.
- **Undo:** `git revert` this commit. Careful: with the old code a group match that was decided by penalties shows as a draw again.

---

## 2026-12-27 - DEPLOYED 410b7e6: new look of the kabaddi, football and handball match page (by hand)

- **What:** by hand, by the owner: deployed `410b7e6` (the 5 commits `5996ea9` to `410b7e6`: simple rows, shirt numbers in a small shirt, the fix for long
  team names on phones with "reduce motion", and two test fixes). No new migration.
- **Why:** the match page was crowded and hard to understand for viewers; the event starts on 29 December.
- **Checked:** CI green for `410b7e6`. The owner says it is deployed and looks good on the phone. Claude did not see the server output.
- **Undo:** on the server: `git checkout 4c50039`, `docker compose build`, `docker compose up -d`. Later `git checkout main` for the new version.

---

## 2026-12-27 - Test fix: football edge-case test waits until every tap is sent; its clean-up no longer hides the real error

- **What:** only `e2e/football-edge-cases.spec.js`: before END HALF it waits for "All entries sent" (3 places). The clean-up closes the scorer page first,
  deletes again when a last entry came in between, and only prints a clean-up problem. No website code.
- **Why:** CI for `9975917` failed (164 of 165). The recording from GitHub shows: the test tapped END 2ND HALF while the last goal was still being sent. The scorer
  page correctly warned "1 entries are still waiting to be sent", but the test expected the "level match" text. Then the clean-up error (foreign key) hid this.
- **Checked:** with every message of the scorer page 0.4 s late: old test 0 of 3 pass (same message as on GitHub), new version 12 of 12. Normal speed: 18 of 18.
- **Undo:** `git revert` this commit.

---

## 2026-12-27 - Test fix: badminton doubles test waits for the match on the home list

- **What:** only `e2e/doubles.spec.js`: it waits until `/api/home` has the new match before it opens the home page. No website code.
- **Why:** it failed about 1 time in 3, also on old code. The server keeps the home list for 3 s; a page opened inside those 3 s with nothing live asks again
  only after about 60 s (by design), but the test waited 20 s.
- **Checked:** 12 of 12 runs pass.
- **Undo:** `git revert` this commit.

---

## 2026-12-27 - Match page: simple plain rows for kabaddi, football and handball, shirt numbers in a small shirt (look only)

- **What:** `match.html`, `match.css`, `match.js`, `match-logic.js`. The cards of the two entries below are replaced by plain rows with a thin line between them.
  - Kabaddi: "Points by type" first, then "Big moments" ("Super raid +6", team, "5 out + bonus", score after it). Players on court = one number per team, no circles.
  - Football: "Goal (shirt 9) Param", the team under it, the score on the right. Own goal says "Goal for ECE". Shootout: a tick or cross per kick and the goals
    as a number, no circles; "PENALTY SHOOTOUT" is not written twice.
  - Handball: the cards in the same rows.
  - A shirt number is drawn inside a small shirt, no "#" on the screen (rows, the big pop-up, the 2-minute countdown). The scorer page still shows "#".
  - Fix (older bug): on a phone with "reduce motion", long team names could lie over the big score, on every sport with names beside the score. `base.css` gives every
    element a 0.01 ms transition there, so `fitNames()` measured the old size. No transition on that row now.
  - No change to the engines, scoring, server, database or scorer page.
- **Why:** the owner found the cards childish and wants it simple; circles and "#" were not clear for viewers.
- **Checked:** `node test.js`; full browser suite 165 of 165 (in 4 parts at the same time); pictures at 320 to 430 px, light and dark, long names, shirt 999.
  Not tested on a real phone. Not deployed.
- **Undo:** `git revert` this commit (the cards come back; revert the two commits below too for the old text lines).

---

## 2026-12-27 - Match page: football match events as easy cards (look only)

- **What:** `match.css`, `match.js`, `match-logic.js`: every goal, penalty and card is a card like the kabaddi ones: icon (or a real yellow / red card
  shape), title, team, one easy sentence ("#7 Ravi · from a free kick", "#4 of CSE put it in their own goal"), and the score after a goal. The penalty
  shootout has its own soft box with bigger marks. No change to the engine, scoring, server, database or scorer page.
- **Why:** the owner: the events were small crowded lines, hard to understand for viewers.
- **Checked:** `node test.js` passes. Full browser suite in 4 parts at the same time: 162 of 163 pass. The one failure is `doubles.spec.js` (badminton
  card on the home page): run 6 times each, it fails 2 of 6 with this change AND 2 of 6 on the old code `4c50039`, so it is not from this change; its
  cause is not known yet. Pictures at 320 to 430 px, light and dark. Not tested on a real phone. Not deployed.
- **Undo:** `git revert` this commit. After a deploy, open phones can keep the old files for up to 10 minutes.

---

## 2026-12-27 - Match page: kabaddi big moments as easy cards (look only)

- **What:** `match.html`, `match.css`, `match.js`, `match-logic.js`: each big moment is a card (icon, title, team, one easy sentence such as
  "5 players out + 1 bonus point", points, score after it) under "2nd half" / "1st half". "Players on court" is its own box. "Points by type" is below the
  moments, with more space. "H1 3-1" is now "1st half 3-1". No change to the engine, scoring, server, database or scorer page.
- **Why:** the owner: one crowded line ("SUPER RAID · IT-CSPIT +6 (5 out + bonus) · H1 · 1-7") was hard to understand for viewers. The owner
  agreed to change the look after the UI freeze (21 Dec).
- **Checked:** `node test.js`; `e2e/scorer-kabaddi.spec.js`; new `e2e/match-cards.spec.js` (long names, 320 / 360 / 390 / 430 px, light and dark);
  pictures looked at. Not tested on a real phone. Not deployed.
- **Undo:** `git revert` this commit. After a deploy, open phones can keep the old files for up to 10 minutes.

---

## 2026-12-27 - DEPLOYED 4c50039 and second 8,000 student test: the site passes with a 90 second rush (by hand)

- **What:** by hand, by the owner: deployed `4c50039` (CI green), checked on phones, then `loadtest-event.js` with 2,600 + 2,700 + 2,700 students from about
  09:12 UTC. On the load machines only, `finalSeconds` was 90 (not 20): the owner expects a slower rush at the real event.
- **Why:** the first 8,000 test today failed at the final (about 4,500 students in 20 s, old code).
- **Checked (owner's output, read by Claude):** 3,861 students ran to the final in 90 s. CPU never reached 95% (0 "CPU FULL" lines). Highest: Caddy 98%, app 87%
  (100% = one of the 2 cores). Pages p95 9 ms, 5 errors in about 946,000 requests, 0 failed connects, 0 unexpected drops, scores p95 19 ms (slowest 229 ms),
  0 of 2,729 taps refused, 0 missed updates, 0 test matches left. Two load machines say FAIL only because they were busy themselves for a moment (518 and 618 ms).
  NOT known: how much came from the new code and how much from the slower rush. NOT tested with the new code: a 20 second rush, 10,000 students, many hours.
- **Undo:** deploy: check out `cb3ebf7`, build, `up -d`.

---

## 2026-12-27 - Test fix: "network blocks WebSocket" waits for the connection first

- **What:** only `e2e/match-websocket.spec.js`: the test waits until the page is connected (up to 10 s), then the point must arrive within 3 s. No website code.
- **Why:** CI for `75d36f5` failed on this one test (158 of 159 passed). The page shows "0" also before it is connected, so the test did not wait for
  the connection; the wait plus the random pause before the next try can take about 3 s, the same as the limit.
- **Checked:** the 3 tests of this file 12 times each on the laptop: 36 of 36 pass. With the fallback taken out of the page, the 2 blocked-network tests
  fail, as they must. `node test.js` passes. The CI failure itself could not be repeated on the laptop.
- **Undo:** `git revert <this commit>` (nothing to deploy).

---

## 2026-12-27 - Match page: live connection directly with WebSocket, and its library is kept 10 minutes

- **What:** `public/js/match.js` opens the live connection with WebSocket directly (before: web requests first, then a switch). After a failed try the
  next try starts the other way, so a network that blocks WebSocket still gets the score (if it blocks without an answer: after about 20 s).
  `match.html` loads the library from the new address `/js/socket.io.min.js` (`server.js`, same file, kept 10 minutes by phones).
  `loadtest-event.js` connects the same way. The scorer page is not changed. No migration.
- **Why:** 8,000 and 10,000 students: the CPU is full when thousands open the final together. Measured on the laptop: ~3.3 ms app CPU per phone before,
  ~0.9 ms with WebSocket directly.
- **Checked:** the owner saw WebSocket working (101) on mobile data and on the college Wi-Fi. `node test.js` and `node test-integration.js` pass. Browser tests
  158 of 159, with 3 new ones (`e2e/match-websocket.spec.js`); `home-tabs.spec.js:15` failed because the tests were split over empty databases (it needs
  a match made by an earlier test; it also fails alone on an empty database, and passes 5 of 5 on a filled one). Load tool: leader + `--join` pass on the laptop.
  Tested and NOT used: the library's own `tryAllTransports`: it never connects when WebSocket is blocked without an answer.
  NOT checked: the server, real phones, and if this is enough for the rush.
- **Undo:** `git revert <this commit>`, build, `up -d`.

---

## 2026-12-27 - 8,000 student load test: calm part good, the rush to the final still fills the CPU (by hand)

- **What:** by hand, by the owner: `loadtest-event.js` with 2,600 + 2,700 + 2,700 students, 22 live matches (code `cb3ebf7`). No change on the server.
- **Why:** 10,000 failed at the final on 2026-12-26; check if 8,000 fits.
- **Checked (owner's output, read by Claude):** all 8,000 on the site, before the final: CPU ~48-54%. The final began about 05:17 UTC: 53% to 99% in
  about 15 s, then full until 05:23:12. Load 3 was stopped at about 05:21; the CPU was normal again (59%, then 44%) at 05:23:20 with about 5,300 students.
  Not known: if it would recover by itself with all 8,000. Highest: Caddy 192%, app 94% (100% = one core). Memory fine (4.3 GB or more free), swap 0.
  Pages p95 5-6 s, some 502 answers, drops ~4-8%, scores p95 3.7 s (slowest 12 s). 0 of 2,596 taps refused (45 had no answer and were sent again).
  219 test matches deleted, 0 left. Result: FAIL.
- **Undo:** nothing to undo.

---

## 2026-12-26 - DEPLOYED cb3ebf7 and third 10,000 load test: database errors gone, the final rush still fills the CPU (by hand)

- **What:** by hand, by the owner: deployed `cb3ebf7`, then `loadtest-event.js` again: 3,000 at 17:54 UTC, +3,500 at 18:02, +3,500 at 18:07.
- **Why:** check if one database query per match is enough for the rush to the final.
- **Checked (owner's output, read by Claude):** 3,000: CPU ~26%; 6,500: ~50-55%; "connection timeout" in the app log: 0 (before: many).
  The final began about 18:09:20, while load 3's students were still arriving: 77%, then 99-100% from 18:09:53 until load 3 (about 18:13)
  and load 2 (about 18:16:40) were stopped. Pages 6-12 s, drops and failed connects above 1%. 0 taps refused, 0 test matches left.
  Measured on the laptop afterwards: one phone that opens the live connection costs the app ~3.3 ms CPU with the steps used now (polling first, then
  WebSocket) and ~0.9 ms with WebSocket directly (1,500 phones, 3 runs each).
- **Undo:** deploy: check out `046d7cc`, build, `up -d`.

---

## 2026-12-26 - Many students open one match together: one database query, not thousands

- **What:** `/api/match/:id` in `server.js`: when no saved copy exists, the first request reads the database and all others wait for that answer.
  Same answer as before for students. No migration.
- **Why:** in the second 10,000 test the final made thousands of queries at once; the log shows database "connection timeout" errors.
  Saving scores uses the same database connections.
- **Checked:** on the laptop, 1,000 requests together: 1 query (was 1,000). New integration test 1c; `node test.js` and `node test-integration.js` (27) pass.
  Browser tests: 155 of 156 passed; `home-tabs.spec.js:15` timed out once while everything ran in parallel, then the whole file passed
  5 times alone. NOT checked: the server, and if this is enough for the rush.
  Also measured: Nginx did not clearly use less CPU than Caddy for the same work (laptop, 2 rough runs), so Caddy stays.
- **Undo:** `git revert <this commit>`, build, `up -d`.

---

## 2026-12-26 - Second 10,000 load test: 10,000 students fit, the rush to the final does not (by hand)

- **What:** by hand, by the owner: `loadtest-event.js` again on the server with `046d7cc`: 3,000 at 16:15 UTC, +3,500 at 16:21, +3,500 at 16:26.
- **Why:** repeat after the tool fix and the 10-minute cache.
- **Checked (owner's output, read by Claude):** CPU 3,000: ~26% (first test 30-35%). 6,500: ~53% (~62%). All 10,000: 72-80% (96-100%).
  At 16:30:42, when the final started (the tool sends 60% of all students to one match within 20 s), the CPU went to 100% and stayed there
  until load 3 (16:33) and load 2 (16:34:50) were stopped: pages 5-12 s, 502 errors, failed connects and drops above 1%. Caddy up to 167%, app up to 90% of
  one core. Then normal again at 3,000. 0 taps refused, 0 test matches left. Memory OK (3.2 GB free at the lowest).
  App memory jumped to 1.1 GB for a moment, and fell from 470 to 58 MB after the test: not a restart (`docker inspect`: 0 restarts).
- **Undo:** nothing to undo (a test).

---

## 2026-12-26 - DEPLOYED: 10-minute cache for student CSS and JS, up to 046d7cc

- **What:** the owner deployed `046d7cc` on the server (`DEPLOY.md` section B). No new migration.
- **Why:** less work for the server before the second 10,000 test.
- **Checked:** GitHub checks green. From outside: `/ready` ok, `match.js`, `home.js`, `base.css`, `analytics.js` have `max-age=600`, `match.html`,
  `scorer.html` and `admin.js` still `max-age=0`, 3 files compared equal to Git. NOT checked: a real phone.
- **Undo:** on the server check out `6e55af0`, `docker compose build`, `docker compose up -d`.

---

## 2026-12-26 - Phones keep the student CSS and JS files for 10 minutes

- **What:** `server.js` sends `Cache-Control: public, max-age=600` for the 9 CSS/JS files of the student pages. Before, a phone asked about each
  file on every page it opened. The next match page now needs 3 requests instead of 10. Not changed: the pages (.html), scorer and
  admin files, live scores and `/api`. `loadtest-event.js` does the same as a phone. No migration.
- **Why:** the CPU was full at 9,000-10,000 fake students; this is less work for Caddy and Node. The owner approved it after the UI freeze.
- **After a deploy** an open phone can use the old CSS/JS for up to 10 minutes: deploy only when no match is live.
- **Checked:** on the laptop: `node test.js`, `node test-integration.js` (26, with a new cache test), all 156 browser tests, a short
  leader + join run. NOT checked: a real phone, the server, how much CPU it saves.
- **Undo:** `git revert <this commit>`, build, `up -d`.

---

## 2026-12-26 - Load test tool: fake students connect like a real browser

- **What:** `loadtest-event.js`: the live connection now uses the page's own connections again. One student opens 2 HTTPS connections for the
  first match page (was 6) and 1 more after a network drop or for the next match (was 5).
- **Why:** in the 10,000 test Caddy (HTTPS) used almost both CPU cores, partly because of these extra connections.
- **Checked:** connections counted over HTTPS on the laptop, before and after; leader + join run, server restart and hard kill + `--cleanup` again
  (0 left; the only FAIL was "no tug of war taps", the run was too short for it). NOT checked: the real server.
- **Undo:** `git revert <this commit>`.

---

## 2026-12-26 - Load test 10,000 on the real server: too full at 9,000-10,000; Ubuntu updates moved to the night (by hand)

- **What:** (1) by hand, by the owner: `loadtest-event.js` from 3 load machines (3,000 leader + 3,500 + 3,500; a 4th was refused, AWS limit 8 vCPU).
  (2) On the server `apt-daily.timer` now runs at 03:00 and `apt-daily-upgrade.timer` at 03:30 India time (+10 / +15 min), with
  `override.conf` files in `/etc/systemd/system/<timer>.d/`.
- **Why:** last capacity check before the event; the updates used one CPU core for about 4 minutes after the server was started.
- **Checked (owner's output, read by Claude; start times worked out from the logs):** 3,000 with the final: CPU 30-35%, pages ~10 ms, scores ~20 ms.
  About 6,500: CPU ~62%. About 9,000-10,000: CPU 96-100% (Caddy up to 193% of 200%, app up to 94% of one core), pages 5-10 s,
  drops and failed connects. After load 3 stopped it stayed full ~3 min, and recovered when load 2 stopped too. Memory fine (4 GB free, swap 0).
  0 taps refused, 0 test matches left. `list-timers` shows the new times (21:37 and 22:13 UTC).
  The tool opened too many HTTPS connections (entry above), so the real limit is probably higher: repeat the test.
- **Undo:** timers: `sudo rm` the two `override.conf` files, `sudo systemctl daemon-reload`, restart both timers.

---

## 2026-12-26 - New load test: fake students use all 11 scored sports like on event day

- **What:** new `loadtest-event.js` (one leader machine + `--join` machines) and its guide, test 6 in `docs/PRE_EVENT_TESTS.md`.
  No app code changed; `loadtest-real-fixed.js` stays.
- **Why:** the old tool scores only cricket, which students now see only as a link, and it never opened a sport's Schedule or Results
  tab or loaded the pages' CSS and JS files. The owner's friends are busy, so fake students first.
- **Checked:** on the laptop with a throwaway database: 300 complete matches of each sport through the real engines, no tap refused; leader + join
  runs with 200-300 students each; server restart in the middle (scorers continued, no double entries); closed SSH window (cleans up by
  itself); hard kill, then `--cleanup` (0 left). `node test.js` passes. NOT checked: the real server, 2,500 students per machine.
- **Undo:** `git revert <this commit>`.

---

## 2026-12-26 - DEPLOYED: points tables, faculty rules, link sports, up to 6e55af0

- **What:** the owner deployed `6e55af0` on the server (`DEPLOY.md` section B). New on the live site: points tables with corrections, faculty
  teams and volleyball sets, Shooting Volleyball, faculty pickleball, Box Cricket, and the link pages with the admin Links tab.
  Migrations 015, 016 and 017 applied.
- **Why:** needed before the event starts on 29 December.
- **Checked:** `migrate.js` printed "applied" for all three; all four containers run, db and redis healthy; `/ready` = ok; from outside,
  spoural.in serves the new page code, the points tables and the (still empty) links. NOT checked: a real phone, real links.
- **Undo:** on the server check out the commit from before the deploy, `docker compose build`, `docker compose up -d`. The new tables can stay.

---

## 2026-12-26 - Cricket, Box Cricket, Chess, Valorant, BGMI: students see only a link

- **What:** (1) New sport card Box Cricket. (2) These 5 sports show one sentence and one button (CricHeroes / chess site / YouTube): no tabs,
  no matches, no LIVE badge. Before a link is set: "The link will come soon." (3) Cricket, Box Cricket, Valorant and BGMI are the last cards on
  the home page. (4) New admin tab "Links": one link per sport, checked (https only, right site), changed without a deploy.
  **Migration 017** adds the table `sport_links`: run `migrate.js` BEFORE the new code starts, or the home page has no data.
- **Why:** the college scores cricket on CricHeroes and chess in other software; Valorant and BGMI are only YouTube live streams.
- **Checked:** `node test.js`, `node test-integration.js` and all browser tests on the laptop. NOT checked: a real phone, the server, real links.
- **Undo:** `git revert <this commit>` (the table can stay). Cricket scoring and old matches were not deleted.

---

## 2026-12-26 - Faculty: own 16 teams, volleyball sets to 15, Shooting Volleyball, pickleball

- **What:** (1) Male and Female Faculty tables show the 16 faculty teams; the admin form offers them after choosing the category. Mix keeps
  the 17 student teams. (2) Faculty volleyball: best of 3, every set to 15, win by 2 (Boys / Girls unchanged). (3) Shooting Volleyball: a
  choice in the volleyball form (Male Faculty, knockout only), shown on the Volleyball page with its own table. (4) Pickleball allows Male
  and Female Faculty. Team names up to 60 letters. **Migration 016** gives planned, not started faculty volleyball matches the new sets.
- **Why:** the owner gave the faculty team list and the Shooting Volleyball rules, and said the 15-point sets are for both faculty games.
- **Checked:** `node test.js`, `node test-integration.js` and all browser tests on the laptop. NOT checked: a real phone, the server.
- **Undo:** `git revert <this commit>`. Matches made with sets to 15 keep them.

---

## 2026-12-26 - Points page: every category has its own table from the start

- **What:** the tables of the owner's list (e.g. Tug of War: Boys, Girls, Male Faculty, Female Faculty, Mix) always show, with 0 before
  the first match. Buttons above the table choose the category. Box Cricket has no table (like cricket). A match without a category
  does not count; admin shows a warning.
- **Why:** a table came only with the first match of its category, so the owner saw only Mix in Tug of War.
- **Checked:** `node test.js`, `node test-integration.js` and the home, points, admin, CSP, accessibility and theme browser tests on the
  laptop. NOT checked: a real phone, the server.
- **Undo:** `git revert <this commit>`.

---

## 2026-12-26 - Points page: no Diff column

- **What:** the Diff column and its explanation are gone from the student points tables. The score difference still decides the order of
  teams with the same points and wins, and the admin page still shows it.
- **Why:** the owner found it confusing for students.
- **Checked:** `node test.js` and the points, CSP, accessibility and tab browser tests on the laptop. NOT checked: a real phone, the server.
- **Undo:** `git revert <this commit>`.

---

## 2026-12-26 - Points page: the guide box is shorter

- **What:** the guide above the points tables is now a few short lines (no title, no last sentence), and says what Diff is:
  own score minus opponents' score.
- **Why:** the owner found it too long, and Diff was not clear.
- **Checked:** `node test.js` and the points, CSP, accessibility and tab browser tests on the laptop. NOT checked: a real phone, the server.
- **Undo:** `git revert <this commit>`.

---

## 2026-12-26 - Points page: a guide that explains P, W, L, D, Pts and Diff

- **What:** a "How to read the table" box above the points tables: Played, Won = 2 points, Lost = 0, Draw = 1, Points, Difference.
  It replaces the small text below the tables.
- **Why:** the owner asked for it: students did not know what the short letters mean.
- **Checked:** `node test.js` and the browser tests of the home page (360 px phone, light and dark) on the laptop. NOT checked: a real phone, the server.
- **Undo:** `git revert <this commit>`.

---

## 2026-12-26 - Points table for each sport: 17 teams, practice matches, admin correction

- **What:** one points table per sport and category (Boys, Girls, ...) with all 17 teams, updated by itself when a match ends (also after
  UNDO or delete). Every match counts, also knockout and final; singles and doubles together; pickleball has a table too. No table and no
  Points tab for cricket, chess, Valorant, BGMI. Admin: "Practice match" box (never counts, students see "Practice"), a "Points tables" tab
  to correct won / lost / draw with a reason, and a warning when a team name is not one of the 17. The home list reads up to 1000 matches
  (was 500), so late matches are not missing. **Migration 015** (matches.practice, points_corrections).
- **Why:** the owner asked for an IPL-style table and gave the 17 names and the rules. After the UI freeze, so no scoring engine was touched.
- **Checked:** `node test.js`, `node test-integration.js` and all browser tests on the laptop, with new tests for this. NOT checked: a real
  phone, the server.
- **Undo:** `git revert <this commit>`, build, `up -d`. The new column and table may stay in the database (old code ignores them).

---

## 2026-12-26 - Deployed up to edbbbc6: Pickleball (done by hand)

- **What:** the owner deployed `edbbbc6` on the server (`DEPLOY.md` section B). New on the live site: Pickleball (`2a84664`, `edbbbc6`)
  and the home banner "Charusat Spoural" (`ee63719`). No new database migration.
- **Why:** pickleball is needed for the event (29 Dec).
- **Checked:** all 4 GitHub checks green. On the server: app, caddy, db and redis up, `/ready` = ok. From outside: spoural.in serves the new pages.
  Later on 2026-12-26 the owner reported that everything works on the live site (Claude did not see the test itself).
- **Undo:** delete pickleball matches in admin, then on the server `git checkout 2ec0c38`, `docker compose build`, `docker compose up -d`.

---

## 2026-12-25 - Pickleball scorer page: separate buttons for point and serve change + player names box

- **What:** a "SERVING NOW" banner (player, right / left side, in the player's colour), a green POINT +1 button (always the server's point) and
  a yellow SERVE CHANGES button (always no point, the other player serves next). "SERVING" is also under the score. A double tap counts once.
  Pickleball also has the "Team players" box now, like cricket: the scorer types the names, students see them under "Teams".
  Admin: Team A / Team B can be a team (CSE) or a player name.
  The names stay right without internet, also after UNDO. The saved entries and the rules are the same as before.
- **Why:** the owner tried it: one button per player meant a point one time and a serve change the next, so the scorer could not see what happens;
  and viewers must see who is playing.
- **Checked:** `node test.js`, `node test-integration.js`, all browser tests (152 passed) on the laptop. NOT checked: a real phone, the server.
- **Undo:** `git revert <this commit>` (the old one-button-per-player page comes back; saved matches stay right).

---

## 2026-12-25 - New sport: Pickleball (singles, Boys / Girls, knockout)

- **What:** new `engines/pickleball.js`: one game to 11, win by 2, no maximum, only the server scores. The scorer picks who serves
  first, then taps who won each rally; the app gives the point or only changes the serve, and shows who serves and from
  which side (right = even score, left = odd). Students see the score and "Serving: ...". Own icon and colour on the home page.
  Admin: knockout only, with a "Knockout round" stage for pickleball (before the Quarter Final). No database migration.
- **Why:** the college added pickleball; the owner gave the rules and approved the plan. New after the UI freeze (21 Dec), so
  the scoring code of the other sports was not touched; their pages only got small additions.
- **Checked:** `node test.js`, `node test-integration.js` and all browser tests (152 passed) on the laptop, with new pickleball tests in each
  page test. NOT checked: a real phone, and the server (not pushed, not deployed).
- **Undo:** delete the pickleball matches in admin first (the old code does not know the sport), then `git revert <this commit>`.

---

## 2026-12-25 - Load test: 7,500 fake students + about 10 real scorers; server is now 8 GiB (by hand)

- **What:** by hand, by the owner: main server changed from `c7i-flex.large` (4 GiB) to `m7i-flex.large` (8 GiB, still
  2 vCPU; date of the change not recorded). Load test from three load machines, 2,500 students each, `--ramp 180
  --hold 1800 --procs 3`: machines 1 and 2 with `--scorers 10` (fake cricket), machine 3 with `--watch-ratio 1 --spike
  --matches <11 real test matches>`. About 10 people scored on real devices.
  Docs: this entry, `docs/ARCHITECTURE.md` section 9, `docs/PRE_EVENT_TESTS.md` test 5 status.
- **Why:** last big check before the event (29 Dec), with more people watching live than in the older tests.
- **Checked (owner's terminal output, read by Claude):** about 7,450 students and 4,470 live connections, about 16 min at full
  size. In every line received: web errors 0.0%, drops 0; score to phones usually 7-10 ms, slowest 237 ms. CPU about 79% for
  about 20 s at the rush, 30-35% after. About 2.8 GB used, 5 GB available, swap 0. App memory still grew about 1.6 MB/min at
  the end. The owner reports no real phone problems and that the real scores matched.
  CPU was about 80% again at 16:46-16:47 UTC: Ubuntu's `apt-daily.service` (65 s of CPU), not the site.
- **NOT checked:** the test stopped after about 19 of 33 min (the owner's internet dropped and closed SSH), so there is no final
  result from the script and drops during the rush were not seen.
  No restart under load, no 1-hour run. `watch-load.sh` printed `connections 0` for the whole test (wrong, not fixed).
- **Cleaned up:** the script died before its own cleanup, so the owner deleted the 20 LOADTEST matches and disabled their 20 `lt...`
  scorers with a small one-time script on a load machine (its check afterwards: 0 left).
- **Undo:** server size: stop, change the instance type back, start. Docs: `git revert <this commit>`.

---

## 2026-12-23 - Guide: hand a match to another scorer

- **What:** new `docs/SCORER_HANDOVER.md` (admin steps when a scorer cannot go on: Edit -> untick old scorer,
  tick new one, Disable a lost phone, traps: two scorers ticked = double count, old phone's offline taps).
  `docs/TEAM_NOTES.md` section 8 points to it. Docs only, no app code changed.
- **Why:** the owner asked what happens when a scorer cannot update a match; the app already supports it,
  but the steps and traps were not written down for event day.
- **Checked:** owner ran the steps on a laptop test copy (port 3100, own Docker project, removed afterwards,
  volume deleted). Texts in the guide checked against `public/admin.html` and `public/scorer.html`.
  Not tried with real phones yet (Test 5). No tests run (no code changed).
- **Undo:** delete `docs/SCORER_HANDOVER.md` and the line in `docs/TEAM_NOTES.md` section 8.

---

## 2026-12-21 - Keep private showcase diagrams out of Git

- **What:** `.gitignore` now also ignores the `showcase/` folder (owner's architecture diagrams for a college project showcase).
- **Why:** private preparation material; the repo is public.
- **Checked:** `git check-ignore showcase/diagrams.html` prints it; `git status` is clean apart from this commit. No app code changed, so no tests run.
- **Undo:** remove the `showcase/` line from `.gitignore`.

---

## 2026-12-21 - Keep private showcase notes out of Git

- **What:** `.gitignore` now ignores `win.md` (owner's private notes for a college project showcase).
- **Why:** the repo is public; these notes are personal preparation and should stay on the laptop only.
- **Checked:** `git status` no longer lists `win.md`; `git check-ignore win.md` prints it. No app code changed, so no tests run.
- **Undo:** remove the `win.md` line from `.gitignore`.

---

## 2026-12-21 - Deployed up to 2ec0c38 + sitemap submitted (done by hand)

- **What:** by hand, by the owner: deploy of `a4a9fc8`, `2fe30bf`, `2ec0c38` (DEPLOY.md section B; no new migration).
  Google Search Console: sitemap `https://spoural.in/sitemap.xml` submitted (a Domain property needs the full
  address; only `sitemap.xml` gave "Invalid sitemap address").
- **Why:** CHARUSAT title/description/banner, robots.txt, sitemap and new event dates live before the event.
- **Checked:** from outside: `/sitemap.xml` 200 application/xml, `/robots.txt` 200 text/plain, banner shows the new
  text. Search Console says "Success". `ee63719` (banner "Charusat Spoural") is NOT deployed yet.
- **Undo:** `git revert` the commits, push, deploy again. Search Console: Sitemaps -> remove the sitemap.

---

## 2026-12-21 - Banner text: "Charusat Spoural"

- **What:** `public/index.html` banner "CHARUSAT Spoural" -> "Charusat Spoural" (owner's choice). The tab title and
  meta description keep "CHARUSAT" (Google search does not care about upper/lower case).
- **Why:** owner prefers this spelling on the banner.
- **Checked:** `node test.js` = All tests passed. Not checked on a real phone.
- **Undo:** `git revert <this commit>`, then deploy.

---

## 2026-12-21 - Banner dates: 29 Dec - 11 Jan

- **What:** `public/index.html` banner date "4 Jan – 20 Jan 2027" -> "29 Dec – 11 Jan" (short form the owner asked for).
  `docs/TEAM_NOTES.md`: event dates updated.
- **Why:** the event dates changed: 29 December 2026 to 11 January 2027 (owner).
- **Checked:** `node test.js` = All tests passed; the page shows the new dates. Not checked on a real phone.
- **Undo:** `git revert <this commit>`, then deploy.

---

## 2026-12-21 - Google search: CHARUSAT in title/banner, robots.txt, sitemap.xml

- **What:** `public/index.html`: tab title `Spoural – CHARUSAT Sports Live Scores`, "CHARUSAT" in the meta
  description, blue banner text "College Sports Month" -> "CHARUSAT Spoural". `public/js/home.js`: the home view
  sets the same title (it used to reset it to "Spoural"). New `public/robots.txt` (scorer/admin pages kept out of
  search, points to the sitemap) and `public/sitemap.xml` (home page only). The "Sports Live" logo stays (owner's choice).
- **Why:** `site:spoural.in` was still empty after 2 weeks; the word CHARUSAT was nowhere on the site, so
  "charusat sports" could not match. Search Console asks for a sitemap. CHARUSAT is the official organiser (owner).
- **Checked:** `node test.js` = All tests passed. Test copy on port 3100: `/robots.txt` 200 text/plain,
  `/sitemap.xml` 200 application/xml, home page shows the new title, description and banner.
  NOT checked: e2e/CSP tests (no inline code added), the banner on a real phone, Google's reaction (takes days).
- **After deploy (owner):** Search Console -> Sitemaps -> add `sitemap.xml`.
- **Undo:** `git revert <this commit>`, then deploy.

---

## 2026-12-21 - Safe copies of the server key and server settings (done by hand)

- **What:** by hand, by the owner: the server SSH key, the server `.env` and `~/.livescore-backup` copied
  (with `scp`, read-only on the server) to 3 private places: laptop, a private cloud folder, an offline USB drive.
  Docs: `DEPLOY.md` (status under "Values to keep in a PRIVATE note"), `docs/TEAM_NOTES.md` section 3. No code changed.
- **Why:** the key was only in one laptop folder (Downloads); AWS gives a key only once, so losing it means
  losing SSH access. The two server files are not in Git (they hold passwords) and are needed to rebuild fast.
- **Checked:** the owner logged in to the server with the new key copy; the owner says all copies work.
  No secrets, file contents or exact locations are written in the repo.
- **Undo:** nothing to undo on the server (nothing changed there). Docs: `git revert <this commit>`.

---

## 2026-12-09 - Mock event (pre-event test 5) written step by step

- **What:** `docs/PRE_EVENT_TESTS.md` test 5 rewritten as a 20-step guide (A day before, B setup on the day,
  C the test, D after: terminate the load machine, delete TEST matches, disable test scorers). All load test
  commands now use `https://spoural.in` instead of the old bare IP address. `docs/TEAM_NOTES.md`: who runs it.
  No code changed.
- **Why:** the owner will run the mock event (date not decided, before the ~21 Dec freeze) and wanted exact steps;
  the site moved to the domain on 2026-12-05, so the old IP commands were out of date.
- **Checked:** read through; no secrets (admin password is read with `read -s`, never typed in the command).
  The guide itself is not run yet.
- **Undo:** `git revert <this commit>`.

---

## 2026-12-09 - docs/TEAM_NOTES.md for a second team member

- **What:** new `docs/TEAM_NOTES.md` (dates, team rules, server/AWS lessons, test tips, known gap,
  open decisions, things already decided, pre-event tests left). `CLAUDE.md`: one line telling the AI
  assistant to read it. No code changed.
- **Why:** a team member now works on the code and the server (same `main` branch) while the owner is away
  for 3-4 days. Their AI assistant cannot see the owner's private Claude memory, so the important parts
  are now in the repo. No secrets in it (public repo).
- **Checked:** read through for secrets (none: no IPs, keys, bucket names, URLs with tokens). No tests needed (docs only).
- **Undo:** `git revert <this commit>`.

---

## 2026-12-07 - DEPLOYED: scorer page redesign, sport/match cards, fade, "Spoural" title, up to 2f92b69

- **What:** done by hand on the server by the user (DEPLOY.md section B): backup, `git pull` to 2f92b69,
  `docker compose build`, `migrate.js` (no new migration), `docker compose up -d`. Brings 68b96a6, 115a5ea,
  938e3d5, b77c891, 8de1344 (scorer page), 919a1fb (sport page cards), 6de905e (fade), 916f5d5 (card press),
  2701c57 (title "Spoural" + meta description), plus changelog commits. No Redis flush (new `undoable` field
  in the state; cached states expire after 60 s).
- **Why:** user wants the redesign live and the new title for Google search.
- **Checked:** the user says it works fine. NOT seen by me: the server output (`/ready`, `docker compose ps`),
  Google results (takes days).
- **Undo:** on the server `git checkout af5337e && docker compose build && docker compose up -d`
  (no database change to undo).

---

## 2026-12-07 - Site name "Spoural" in the titles + short description for Google

- **What:** `public/index.html`: `<title>` "Sports Live" -> "Spoural", and a new
  `<meta name="description">` (live scores of college sports). `public/js/home.js`: the titles it sets
  ("Spoural", "Cricket – Spoural" etc.). `public-errors/down.html`: title and header "Spoural".
  No other code changed.
- **Why:** user 2026-12-07: searching "spoural" on Google / Safari does not show the site. The page title is
  one of the main things Google matches; the description is the text shown under the link. The user is also
  adding the site to Google Search Console + Bing Webmaster Tools (by hand, DNS TXT record, not in this repo).
- **Checked:** `node test.js` all passed. NOT checked: Playwright E2E (`e2e/smoke.spec.js` looks for a
  "Sports Live" heading, which the home page no longer has since the redesign; this change did not touch
  headings), a real phone, Google results (takes days, needs a deploy).
- **Undo:** `git revert 2701c57`.

---

## 2026-12-07 - Match cards: small "pressed" feel on a tap

- **What:** `public/css/home.css`: `a.card` gets `transition: transform 0.12s` and `a.card:active { transform: scale(0.98); }`,
  like the sport cards (`a.sport:active`, 0.97). The old fade of "Tap for live score" on a tap stays. "Reduce motion"
  phones: base.css makes the shrink instant. Scorer page unchanged (user: nothing for the scorer).
- **Why:** user 2026-12-07 (UX ideas list, #2): the card should show at once that the tap counted, before the
  match page fades in.
- **Checked:** `node test.js` all passed. Braces of home.css balanced. Playwright (test DB): home-redesign, home-states,
  home-tabs, home-updates, home-polling, theme, match-board: 39 passed, 1 failed once (home-tabs.spec.js:15, the
  Back test) and then passed 5 + 20 times in a row: a timing flake, not this change. NOT checked: a real phone,
  Safari / iPhone, the full E2E suite.
- **Undo:** `git revert 916f5d5`.

---

## 2026-12-07 - Home page <-> match page: smooth fade instead of a blink (option A)

- **What:** `public/css/base.css`: `@view-transition { navigation: auto; }` inside
  `@media (prefers-reduced-motion: no-preference)`. Both student pages load base.css, so opening a match from the
  home page (and Back) cross-fades instead of a white blink. Chrome / Android and Safari 18.2+; other browsers
  ignore the rule (same as before). Phones set to "reduce motion": no fade. Sport pages unchanged (no page change).
  Option B (match page draws the home card's score at once) NOT done: user decides after trying A on a phone.
- **Why:** user 2026-12-07: home -> sport page is instant, but home -> match page "looks like a refresh, strange".
  Cause: match.html is a separate page (new page load + new live connection + "Loading..." until the first score).
- **Checked:** `node test.js` all passed. Chromium (Playwright) reads the rule (`CSSViewTransitionRule` supported,
  rule found in base.css). Braces of base.css balanced. NOT checked: the fade itself on a real phone, Safari / iPhone,
  Playwright E2E suite.
- **Undo:** `git revert 6de905e`.

---

## 2026-12-07 - Sport page: "Tap for live score" link on match cards, simpler LIVE, badge CSS fix

- **What:** `public/js/home.js` (card()) + `public/css/home.css` (.go): a LIVE match card now ends with blue text on
  the right "Tap for live score ›" (Valorant / BGMI: "Tap to watch live ›"); a FINISHED card: "See full score card ›".
  Text only, no background (user tried a full-width strip, then a pill: both "looked strange"). Coming matches keep
  the small grey arrow. The link is inside the card's link, so the whole card still opens the match page.
  On a match card LIVE is now red text with a red dot, no red box (the small LIVE on a sport card keeps its box).
  On a match card ONLY LIVE is red: the live detail line ("2nd half", "Need 9 from 68 balls", every sport) is now
  navy (`--brand-text`: navy in light mode, light blue in dark mode), it was red.
  No ground name (pin + "Main ground") on match cards any more (user: everyone knows it); the match page still shows
  it. Removed from card(), CARD_FIELDS (home-logic.js), the unused "pin" icon and the .venue CSS; test.js checks
  that a ground change does not redraw a card.
  Scores stay on the cards; refresh stays every 15 s; no "updated ... ago".
  Bug fix: an extra `}` in home.css (since d3ca76b, 2026-12-02, so also on the live site) made browsers skip the
  `.badge` rule: LIVE / STARTING SOON / FINISHED badges had no round shape, no padding and no dot. Removed.
  `e2e/home-states.spec.js`: new test for the three kinds of card.
- **Why:** user 2026-12-07: most students never knew a card opens the match page, where the score is instant (the
  sport page can be up to ~20 s behind: 15 s refresh +-20 % plus the server's 3 s cache). User wants a simple card.
- **Checked:** `node test.js` all passed. Playwright, 15 home/match/theme spec files: 74 passed (the new test fails
  on the old code: no link). Braces of all 4 CSS files counted (balanced). Screenshots (360 px) light + dark: live,
  starting soon, finished cards and the home sport cards look right.
  NOT checked: the full E2E suite (scorer specs not run), a real phone, Firefox / Safari.
- **Undo:** `git revert 919a1fb`.

---

## 2026-12-07 - Scorer page: buttons wait for the server after an END that may finish the match (CI e2e fix)

- **What:** `public/scorer.html`:
  basketball after END QUARTER 4 / END OVERTIME and kabaddi after END HALF 2 (or Finish) still waiting on the phone:
  the scoring buttons are replaced by "Waiting for the server: does the match end?" until the answer comes (UNDO
  stays). Football: UNDO of a PENALTY closes its form; its Cancel only cancels a penalty that is really waiting.
  Kabaddi "Players on court" +1 / -1 grey at 7 / 1. Cricket "End innings" grey before the first ball of the innings.
  `e2e/scorer-all-buttons.spec.js`: really different taps each run (the old seed lost precision: every run had the
  same taps), always fills text boxes, new option SLOW_NET=400 (every network answer 400 ms late).
  `test-scorer-page.js`: tests 4d / 4e and checks for the court and End innings buttons.
- **Why:** GitHub CI e2e failed on b77c891: "all buttons: basketball on a laptop" tapped +2 right after END QUARTER 4,
  before the server's "match finished" arrived (slower machine) -> "match already finished", NOT counted. A scorer on
  weak mobile internet could hit the same. The slow-network runs then found the football, court and cricket cases.
- **Checked:** `node test.js` all passed (the basketball test fails if the fix is switched off); full Playwright
  suite 148 passed; `SLOW_NET=400` tap test 28 passed. NOT tested: a real phone; GitHub CI runs after the push.
  Known limit: with taps every 0.12 s on a slow network right after an UNDO, the server can still refuse an entry
  (the score stays right; the scorer sees the red box). A person does not tap that fast.
- **Undo:** `git revert` this commit (page and tests only, no server or database change).

---

## 2026-12-07 - Scorer page: buttons that the server would refuse are grey; test that taps every button

- **What:** new `e2e/scorer-all-buttons.spec.js`: for all 14 sport kinds (table tennis, badminton singles + doubles,
  volleyball, basketball, kabaddi, football group + knockout, handball, frisbee, tug of war, cricket, simple,
  Valorant), on a 360 px phone and a 1366 px laptop, it taps ~70 random visible buttons (pop-ups mostly OK, sometimes
  Cancel), then Finish. It fails on any JS error, console error, refused entry, stuck entry, error line or sideways scroll.
  Its first run found 3 kinds of buttons that could be tapped but were then refused ("NOT counted" red box):
  UNDO with nothing to undo (every sport), a correction bigger than the score (basketball -1/-2/-3, kabaddi
  "Take 1 point away"), kabaddi "Cancel raid" after a timeout / break / END HALF had already ended the raid. Fixed:
  `engine.js` `undoableCount`; `server.js` sends `undoable` in the score state; `public/scorer.html` greys UNDO out
  when nothing can be undone (counting entries still waiting on the phone), greys corrections bigger than the score
  (only when nothing waits on the phone; otherwise the server decides), shows "Cancel raid" only while a raid goes on.
  An old saved state without `undoable` (Redis cache right after the deploy) keeps UNDO usable: the server decides.
- **Why:** user: make sure every scorer page and every button works, with no error.
- **Checked:** `node test.js` all passed (new: undoableCount, UNDO grey with waiting entries, corrections, kabaddi
  Cancel after a timeout); `npm run test:integration` all passed; full Playwright suite 148 passed (28 new).
  NOT tested: a real phone. The new test adds about 6 minutes to the e2e job on GitHub.
- **Undo:** `git revert` this commit (no database change; the extra `undoable` field is ignored by older pages).

---

## 2026-12-06 - Scorer page: score card, status badge, full team names, players box folded

- **What:** `public/scorer.html` only (no server or database change).
  Score card: each team's FULL name and score side by side in the team colours (blue / orange, like the buttons);
  table tennis / badminton show games, volleyball sets, tug of war "pulls". Cricket and live streams keep their own lines.
  The match name heading is hidden when the card (or the cricket "A vs B" line before the toss) already shows the teams.
  Status badge next to the game line: LIVE (green), NOT STARTED YET (grey), FINISHED (dark blue).
  Team-name buttons show the full name (no more "Compu…"): +1 buttons, toss, finish, abandon; big ones 20 px and
  break between words. "Simple" sport: team name row + "+1 +2 +3" buttons (like basketball).
  Team players box: folded also before the match (user 2026-12-06, was open before the start), so the toss / START
  buttons are near the top on a phone; still folds itself when the match starts; stays open while names are not saved.
  Tests: `test-scorer-page.js` (card, badge, cricket heading, players box), `e2e/scorer-players.spec.js`,
  `e2e/doubles.spec.js` and `e2e/scorer-layout.spec.js` updated for the folded box and the card.
- **Why:** user: make the scorer page better for phone and laptop.
- **Checked:** `node test.js` all passed; full Playwright suite 120 passed (one earlier run: 1 timing failure in
  `football-edge-cases` 9-12, it passed 5 times after, not related: it reads a pop-up right after a click);
  screenshots at 360 px and 1366 px of volleyball, cricket, kabaddi, basketball looked right.
  NOT tested: a real phone (iPhone Safari / Android Chrome).
- **Undo:** `git revert` this commit.

---

## 2026-12-06 - Scorer page: phone + laptop layout, "last entry" line, Log out in a menu

- **What:** `public/scorer.html` only (no server or database change).
  Top bar that stays on screen: connection, the last entry ("✓ Counted: +3 for CSE", "⏳ Sending", "⏳ Saved on
  phone, will send", "✗ NOT counted"), and on a phone a small score once the big score has scrolled away.
  Log out and "Logged in as" moved behind a ☰ menu button next to the match list (bigger list, 18 px).
  One centred column up to 560 px; from 900 px (laptop) score/status on the left (stays in view), buttons on the right.
  Every button at least 48 px tall. New tests: `test-scorer-page.js` 4b, `e2e/scorer-layout.spec.js` (360 px + 1366 px).
- **Why:** user: make the scorer page easier, for phones and laptops (some scorers use a laptop).
- **Checked:** `node test.js` all passed; full Playwright suite 120 passed (incl. every sport's scorer test at 360 px);
  screenshots at 360 px and 1366 px looked right. NOT tested: a real phone (iPhone Safari / Android Chrome), tablets.
- **Undo:** `git revert` this commit.

---

## 2026-12-06 - Scorer page: shows which game the match is (sport, category, doubles, round)

- **What:** `server.js` `listMatchesFor` (login + `/api/my-matches`) now also sends `label`, e.g.
  "Badminton (Boys) · Doubles · Final" (same words as the student pages). `public/scorer.html`: the match list
  shows "label: match name", and a yellow line above the match name shows the label. No migration.
- **Why:** user: the scorer had no idea which game they were adding a score to.
- **Checked:** `node test.js` all passed (includes scorer page tests); `npm run test:integration` all passed on the
  throwaway test DB. NOT tested: on a real phone / in a browser (look and long names in the list).
- **Undo:** `git revert` this commit (no database change).

---

## 2026-12-06 - DEPLOYED: visitor counting (admin "Watching now" + Cloudflare Web Analytics), up to af5337e

- **What:** done by hand on the server (DEPLOY.md section B without migrate: no new migration): backup, `git pull`
  to af5337e, `docker compose build`, `docker compose up -d`. Brings 687beb1 ("Updated ... ago" line removed),
  73fb5f5 (admin "Watching now") and af5337e (Cloudflare Web Analytics on spoural.in). No Redis flush.
- **Why:** user wants to see how many people use the site.
- **Checked:** `/ready` = `{"ok":true,"failed":[]}`; `security-check.sh` 29 passed, 0 warnings, 0 failed.
  NOT yet reported: phone check, visits showing in the Cloudflare dashboard, "Watching now" on the live admin page.
- **Undo:** on the server `git checkout 186ce79 && docker compose up -d --build` (no database change to undo).

---

## 2026-12-06 - Student pages: Cloudflare Web Analytics (visitor counting)

- **What:** new `public/js/analytics.js` adds Cloudflare's script (with the site token from the Cloudflare
  dashboard; the token is public by design, it is in every page's source) ONLY when the address is spoural.in or
  www.spoural.in, so the laptop, tests and demo copies send no fake visits. Loaded by `public/index.html` and
  `public/match.html` (not admin.html, not scorer.html). `server.js`: the student pages' CSP now also allows
  `script-src https://static.cloudflareinsights.com` and `connect-src https://cloudflareinsights.com`; the admin
  page's CSP is unchanged (nothing from other sites). `e2e/csp.spec.js`: new test per page (student pages allow
  Cloudflare, admin does not, no beacon off spoural.in).
- **Why:** user wants to see how many people visit the site (part B; part A = admin "Watching now").
  Dashboard: dash.cloudflare.com -> Web Analytics -> spoural.in. Ad blockers hide some visits.
- **Checked:** `node test.js` all passed; integration all passed; full E2E 118 passed. Scratch check: Chrome with
  spoural.in mapped to the local test server: the real Cloudflare script loads (200) on home and match page, tries
  to send to cloudflareinsights.com (caught by the check, never sent), zero CSP violations. NOT tested: the real
  server, real phones, data showing up in the Cloudflare dashboard (check after deploy).
- **Undo:** `git revert` this commit.

---

## 2026-12-06 - Admin page: live "Watching now" count

- **What:** `server.js`: new `GET /api/admin/viewers` (admins only, `no-store`) gives the number of STUDENT phones
  with a match page open right now, in total and per match (scorer/admin phones not counted). `public/admin.html`,
  `public/js/admin.js`, `public/css/admin.css`: a "Watching now: N phones on match pages" line above "+ New match"
  and "N watching now" on each match. It is refreshed every 15 s while logged in and the tab is visible.
  Tests: `test-integration.js` case 9l, `e2e/admin.spec.js` "live viewer count".
- **Why:** user wants to see how many people use the site (part A; part B = Cloudflare Web Analytics, not done yet).
- **Limits:** the home page has no live connection, so it is NOT counted (Cloudflare will count visits). The count
  is for this one app process: right while the server runs one app container.
- **Checked:** `node test.js` all passed; integration all passed (incl. 9l; SIGTERM case 10 skipped on Windows as
  usual); full E2E 115 passed. NOT tested: real phones, the real server.
- **Undo:** `git revert` this commit (no migration, no database change).

---

## 2026-12-06 - Student pages: "Updated just now / ... ago" line removed

- **What:** `public/index.html` (the line under the header), `public/js/home.js` (`showUpdated`, `lastOk`, its 5 s
  timer), `public/js/home-logic.js` (`agoText`), `public/css/home.css` (`.bar`, `.updated`; its space moved into
  `main`'s top padding so nothing else moves), `test.js` (the `agoText` test). Gone from all sports AND sport pages.
  The red "Connection problem. Showing the last scores." bar stays. E2E tests that waited for "Updated" now wait
  for "Loading..." to go away.
- **Why:** user asked to remove the line from the home page.
- **Checked:** `node test.js` all passed; full E2E 114 passed; screenshots at 390 px (all sports + a sport page).
  NOT tested: real phones.
- **Undo:** `git revert` this commit.

---

## 2026-12-06 - Student pages: the phone's Back goes match -> sport page -> all sports -> out

- **What:** `public/js/home.js`: a sport card adds one history step; the 4 tabs (Live / Schedule / Results / Points)
  now REPLACE the address (no new step); the "‹ Sports" pill works like the phone's Back. A sport page opened
  straight (shared link, QR code) puts "all sports" under itself, so Back still goes there first.
  `public/js/match.js`: the back pill on a match opened from a QR code / link now replaces the match step.
  E2E: `home-tabs.spec.js` (old test "Back goes through the tabs" changed to the new rule, 2 new checks) and
  `back-link.spec.js` (2 new tests for the full Back chain).
- **Why:** user: Back (finger swipe) walked through every old tab. Wanted: score page -> sport page (the tab they
  came from, e.g. Schedule) -> home -> leave the site.
- **Checked:** `node test.js` all passed; full E2E 114 passed. NOT tested: real phones (Android swipe / iPhone
  Safari swipe), and a match page opened straight from a QR code with the phone's Back (it leaves the site at once,
  because the match is the first page in that tab).
- **Undo:** `git revert` this commit.

---

## 2026-12-06 - Home page: football, kabaddi and tug of war icons show the game itself

- **What:** `public/js/home.js` `SPORT_ICONS`, three icons redrawn so the game is clear without its name:
  football = a real football pattern like the user's reference picture (white body, pentagons and seams in the
  sport's color; made by a small throwaway script from a truncated icosahedron, only the half facing us; ~1.2 KB,
  not traced from the picture); kabaddi = a raider reaching across the dashed middle line toward a crouching
  defender; tug of war = two people leaning back, pulling a rope, with the centre marker hanging from it.
  `home.css`: `.spi .wb` (white body = `--surface`, so dark in dark mode) and `.w06` line width. The dashed line
  uses the SVG attribute `stroke-dasharray` (an attribute, not `style=""`, so the Content-Security-Policy allows it).
- **Why:** user: someone who sees the picture should know the game without reading its name; football should be
  a ball like volleyball and basketball, with the classic football design.
- **Checked:** `node test.js` all passed; full E2E 111 passed (CSP test included: nothing blocked). Looked at each
  icon big and at card size, light and dark, and the home grid at 390 px. NOT tested: real phones.
- **Undo:** `git revert` this commit.

## 2026-12-06 - Home page redesign: colorful sport icons, big centered sport cards, small LIVE badge

- **What:** `public/js/home.js`: 15 new hand-drawn FILLED sport icons (`SPORT_ICONS`, `sportIcon()`), each sport its
  own color in a soft colored square (colors in `home.css`, `[data-sport]`, light and dark values; no red: red is
  only LIVE). The old line icons of the sports were removed (pin, chevron, calendar, trophy kept). Each sport card
  now shows ONLY the big icon (80 px square, 68 px on 320 px phones) and the sport's name (17-20 px), CENTERED,
  every card the same size (room for a 2-line name like "Table Tennis"). No other text: "0 live" / "0 today" are gone.
  A live sport gets a SMALL LIVE badge on the corner (9 px, so the eye sees the name first). Nothing next to
  "All Sports". The sport page header icon is now the colorful one. Icon parts use CSS classes, not `style=""`
  (the Content-Security-Policy blocks inline styles).
  Tried and removed again the same day (user decisions, not in this commit): a "Live now" strip with scores, and
  a status line per card ("Next · 3:30 PM", "See results", ...).
- **Why:** user asked for better sport pictures and a cleaner home page, staying lightweight: colorful icons (not
  photos / emoji), only the sport's name and LIVE, icon and name bigger so no card looks empty, centered.
- **Checked:** `node test.js` all passed. New `e2e/home-redesign.spec.js` (4 tests: a card is only name + LIVE,
  no other text, no strip, colorful icons; at 320 / 390 / 1280 px every card the same size, icon and name centered,
  icon square >= 64 px, LIVE text <= 2/3 of the name's size, no sideways scroll). Updated 4 older tests that read
  the removed "live" / "today" text or `.ico` (smoke and phone-size now wait for "Updated ..." instead).
  Full E2E: 111 passed. Icon contrast on its square: all >= 4.1 : 1 (light and dark). Size (gzip): about
  +1.8 KB in total (home.js +0.75 KB, home.css +1 KB); no images, no library. Screenshots checked by eye
  (320/390/1280 px, light + dark). NOT tested: real phones, Safari/Firefox, `color-mix()` fallback on very old
  browsers (then the square is grey and ball seams are not cut out).
- **Undo:** `git revert` this commit.

## 2026-12-06 - Domain spelling fixed back to spoural.in; certificate check done

- **What:** `docs/DOMAIN_SETUP.md` and a `Caddyfile` comment now say `spoural.in` (26 + 1 places).
  `docs/PRE_EVENT_TESTS.md` test 1: marked done with the result below.
  `docs/ROADMAP.md`: "Real domain name" moved from Now to Done (the user changed the UptimeRobot monitor to
  `https://spoural.in/ready`, by hand, 2026-12-06).
  **Note:** the entries below from 2026-12-05 and 2026-12-06 that say `sporual.in` mean `spoural.in` (wrong
  spelling in the notes; the server, DNS and certificates always used `spoural.in`). Commit 471b7e2 "fixed" the
  spelling the wrong way round.
- **Why:** the certificate check was run with `-servername sporual.in` and got no certificate (Caddy serves only
  `spoural.in` and `www.spoural.in`). The user pointed out the real name.
- **Checked:** from the laptop: DNS `spoural.in` and `www.spoural.in` -> the server IP; `sporual.in` has no DNS
  record. `https://spoural.in/ready` = 200. Certificates read with .NET SslStream: `CN=spoural.in` and
  `CN=www.spoural.in`, both valid 2026-12-06 to 2027-03-06 11:44, Let's Encrypt (after the 4-20 Jan event).
  Server: `docker compose ps` all 4 Up; Caddy log: "enabling automatic TLS certificate management" for both names,
  no errors.
- **Undo:** `git revert` this commit (docs and a comment only, nothing on the server changed).

## 2026-12-06 - Student pages: light / dark mode button (light is the default)

- **What:** new `public/js/theme.js` (loaded in `<head>` of `index.html` and `match.html`, so no white flash):
  a pill button at the top right of the home page, the sport page and the match page: "☾ Dark" in light mode,
  "☀ Light" in dark mode. A tap sets `data-theme="dark"` on `<html>` and saves the choice on the phone
  (localStorage key `theme`); every student page uses it, also on the next visit. `base.css`: a
  `[data-theme="dark"]` block with dark values for the color tokens (from the old dark set of 2e54ad8, updated),
  2 new tokens `--brand-text` (blue as text) and `--wicket` (cricket W ball), the button style (44 px tall, smaller
  padding under 360 px). Home: "Updated just now" moved under the blue banner (the button took its place).
  Match page: "‹ Cricket" and the button in one row. Admin and scorer pages unchanged (always light).
- **Why:** user asked for a light/dark button, light by default, easy to understand, fit for phone and laptop.
  User decisions: button on home AND match page, remember the choice, icon + word.
- **Checked:** `node test.js` all passed. New `e2e/theme.spec.js` (6 tests: default light also on a phone set to
  dark, tap -> dark, remembered after reload and on sport/match page, back to light, script in `<head>`, button
  fits at 320 / 390 / 1366 px and does not cover the logo or the back pill). 3 keyboard tests now press Tab once
  more (the button is a new Tab stop). Full E2E: 107 passed. Dark contrast measured: all text >= 4.5 : 1
  (37 pairs). Screenshots checked by eye at 360 and 1280 px. NOT tested: real phones, Firefox/Safari, every
  sport's match board in dark (only a simple live score was looked at; the colors are tokens, contrast checked).
- **Undo:** `git revert` this commit (a phone that saved "dark" just shows light again: nothing else reads the key).

## 2026-12-06 - DEPLOYED: www.sporual.in redirects to sporual.in (by hand)

- **What:** GoDaddy DNS: added `CNAME www -> sporual.in` (600 s). Server: `./scripts/backup.sh`, `git pull`
  (865bddd -> 471b7e2; no app code, no migration, so no build/migrate), `.env`: `WWW_DOMAIN=www.sporual.in`,
  `docker compose up -d caddy`.
- **Why:** people type `www.`; it showed a certificate error before.
- **Checked:** Caddy log: certificate obtained for `www.sporual.in` (http-01). From the laptop:
  `https://www.sporual.in/` = 301 -> `https://sporual.in/`, `/match.html?id=1` keeps path and query,
  `http://www...` -> https, `https://sporual.in/ready` = 200, home = 200. www certificate valid to 5 Mar 2027.
  Note: the app container was not rebuilt; it still runs the 865bddd image (same app code).
- **Undo:** remove `WWW_DOMAIN` from `.env`, `docker compose up -d caddy`, delete the `www` DNS record.

## 2026-12-06 - Optional `www` name: redirect to the main domain (WWW_DOMAIN)

- **What:** `Caddyfile` serves `{$DOMAIN} {$WWW_DOMAIN}`; a request for the www name gets a 301 to
  `https://DOMAIN` with the same path and query. `docker-compose.yml` passes `WWW_DOMAIN` (default empty) to Caddy;
  `.env.example` explains it. `docs/DOMAIN_SETUP.md`: spelling fixed to `sporual.in` (the bought name), new
  section 7b with the steps. Nothing changes on a server whose `.env` has no `WWW_DOMAIN`.
- **Why:** many people type `www.`; without this, `https://www.sporual.in` shows a certificate error.
- **Checked:** `caddy validate` (caddy:2 image) passes for DOMAIN `:80`, an IP + shortlived, the domain alone, and
  domain + WWW_DOMAIN. A throwaway Caddy (DOMAIN=localhost, WWW_DOMAIN=www.localhost): www gave
  `301 -> https://localhost/match.html?id=5`, the main name was not redirected. NOT tested yet: on the real server
  with a real `www` certificate (DOMAIN_SETUP.md 7b). `node test.js` not run (no app code changed).
- **Undo:** remove `WWW_DOMAIN` from the server `.env` and `docker compose up -d caddy`; or `git revert` this commit.

## 2026-12-05 - Server switched from the IP address to the domain sporual.in (by hand)

- **What:** GoDaddy DNS: parked A record for `@` changed to the server's Elastic IP, `www` record deleted,
  forwarding off. Server `.env`: `DOMAIN=sporual.in`, `ACME_PROFILE=classic`, then `docker compose up -d caddy`
  (DOMAIN_SETUP.md sections 3-6).
- **Why:** the IP address only gets 6-day certificates; a domain gets 90-day ones and is easy for posters and QR codes.
- **Checked:** user did all checks in DOMAIN_SETUP.md section 6 (passed). From the laptop on 2026-12-06:
  `https://sporual.in/ready` = 200, certificate valid until 5 Mar 2027 (after the 4 Jan event), `www.sporual.in`
  has no DNS record (as planned).
- **Undo:** on the server `.env`: old `DOMAIN` (the IP) and `ACME_PROFILE=shortlived`, `docker compose up -d caddy`.

## 2026-12-05 - DEPLOYED to the server: games-big layout, long names, doubles (up to 865bddd)

- **What:** done by hand on the server (DEPLOY.md section B: backup, git pull, build, migrate, up -d, ready check,
  security check). Brings 1ea7d7e (table tennis / badminton / volleyball: game now big; long names fit),
  9f79535 + 865bddd (tests only), and the earlier not-yet-deployed 278716d (Singles / Doubles), 97d0096 (badminton
  match page), 622e0b2 (frisbee match page). No new migration (last is 014, applied 2026-12-03).
- **Why:** user wanted the new score layout live before the event.
- **Checked:** CI green on 865bddd (unit, integration, image, e2e). User checked on a phone after the deploy: works.
- **Undo:** on the server `git checkout 0a3643f` then `docker compose up -d --build` (no database change to undo).

## 2026-12-05 - Fix the second CI e2e failure: long-name test depended on the font (test only)

- **What:** `e2e/match-board.spec.js` "long names" test no longer requires "no break inside a word" (`.squeeze`).
  It now checks what is true with every font: both names made smaller (`fs1x`), they fit their column, same size;
  a short name stays 17 px. No app code changed.
- **Why:** CI run for 9f79535 failed only this test: GitHub's Linux `system-ui` font is wider, so "Communication"
  did not fit even at 11 px with 12 : 10 and broke inside the word. User decision 2026-12-05: in that rare case
  breaking anywhere is OK (not names-above, not a hyphen). Android (Roboto) / iPhone fonts are narrower.
- **Checked:** match-board spec 9 passed in Linux (Playwright 1.64.1 image) and on Windows. GitHub's own font
  could not be reproduced on the laptop.
- **Undo:** `git revert` this commit (CI then fails again on GitHub's font).

## 2026-12-05 - Fix the CI e2e failure after 1ea7d7e (test only)

- **What:** `e2e/match-flash.spec.js` table tennis test updated to the new layout: a point now flashes the BIG
  numbers (`sB`, not `pB`), a new game flashes `sA` + `sB` (back to 0-0), and "CSE leads 1-0" is in `#gameLead`.
  No app code changed.
- **Why:** CI run for 1ea7d7e: unit, integration, image passed, e2e FAILED on this one old test (missed when 1ea7d7e
  updated the other tests).
- **Checked:** full e2e suite in Linux like CI (Playwright 1.64.1 Docker image, fresh test DB): 100 passed + this one
  failed before the fix; after the fix match-flash 5 passed in Linux and on Windows.
- **Undo:** `git revert` this commit (then CI fails again on 1ea7d7e's layout).

## 2026-12-05 - Table tennis, badminton, volleyball: the game being played now is big

- **What:** new score layout for these 3 sports (user decisions 2026-12-05: compact line, no target points,
  games won big when finished, home cards too).
  - Match page while live: "GAME 2 OF 3" (or "SET 3 OF 3") above the BIG points of the game / set being played now,
    then "ECE leads 1-0" ("Level at 1-1") in a light navy box (`#gameLead`, "1-0" never splits), then each finished
    game on its own line. No "to 15 / to 25".
  - Long team names (EVERY sport, the shared score row): break only between words, never inside a word. `match.js`
    `fitNames()` steps both names down together 17 -> 11 px (`.fs16`..`.fs11`); if still too wide, the big numbers get
    smaller (`.duel.tight`, `.tighter`); only a single word too wide even then breaks inside (`.squeeze`). Classes,
    not inline styles (CSP). Re-measured when names, number length or screen width change.
  - Match page when finished: games / sets won big ("2 : 1", "games" under it), then one row per game.
  - Home / sport page cards while live: the points of the game now big, detail "Game 2 of 3 · Games 1-0";
    finished cards unchanged (games big, "15-13, 15-0").
  - Files: `public/js/match-logic.js` `gameLines(s)` (replaces `badmintonLines`; badminton screen-reader sentence
    now says "Game 1 of 3"), `public/js/match.js` `showGames`, `public/match.html` `#gameNow`, `public/css/match.css`,
    `cardScore.js` `bestOf`, `engine.js` table tennis state now also has `bestOf` (an old cached state without it
    shows "Game 2"). Tests: `test.js`, `test-badminton.js`, `test-card-score.js`, `e2e/match-board.spec.js`,
    `e2e/scorer-badminton.spec.js`.
- **Why:** students mostly want the score of the game being played now; the games won are still shown in the line under it.
- **Checked:** `node test.js` all passed. Playwright (laptop, test DB): match-board (new test: long names fit, same
  size, no word break at 12-10 and 100-99), scorer-badminton, scorer-kabaddi, csp specs all passed. Screenshots on a
  360 px screen (badminton live, volleyball 3rd set, table tennis finished, very long names with 2- and 3-digit scores).
  NOT checked: the full e2e suite, a real phone, the server.
- **Undo:** `git revert` this commit (frontend + one extra state field; no migration, no data change).

## 2026-12-05 - Badminton and table tennis: Singles or Doubles

- **What:** a new admin choice **Singles / Doubles** for badminton and table tennis, stored as `config.doubles = true`
  (no migration; old matches and every other sport are singles). Scoring is NOT changed: the engines count points
  per side, so doubles uses exactly the singles rules (badminton best of 3 to 15, win by 2, cap 21; table tennis best of).
  - `categories.js`: `DOUBLES_SPORTS`, `isDoubles(sport, config)`.
  - `admin.js` parseMatch: `body.doubles` (true/false, only these 2 sports); badminton **Mix only for doubles**;
    singles <-> doubles may change after scoring started (only a label). Overview sends `config.doubles`.
  - `players.js` `hasPlayers(sport, config)`: badminton DOUBLES has the Team players box (the 2 names); `server.js`
    passes the config (match details + players routes) and sends `formatLabel: "Doubles"` in /api/match/:id.
  - `standings.js` `tableOf`: doubles has its own points table, "Badminton Doubles (Boys)" (user: separate for now).
    `home.js`: `formatLabel` and `table` per match; `public/js/home.js` filters the sport's points tables by `table`.
  - Pages: match page title line and home card "Badminton (Boys) · Doubles · Quarter Final" (`public/js/match.js`,
    `public/js/home.js`, `home-logic.js` CARD_FIELDS). Admin form: `#dbGroup` select, labels "Team A" for badminton
    doubles, Mix hint, "Doubles" in the match list (`public/admin.html`, `public/js/admin.js`, `public/css/admin.css`).
  - Tests: `test.js` (flag, parseMatch, Mix, same engine result, points tables, players), `e2e/doubles.spec.js` (new),
    `e2e/scorer-badminton.spec.js`, `e2e/admin.spec.js`.
- **Why:** user 2026-12-05: badminton and table tennis doubles with the same rules as singles. Answers: team name +
  2 players in the Team players box; Mix allowed for doubles; separate points table for now (not final); "Doubles" in
  the title line.
- **Checked:** `node test.js` -> "All tests passed"; `npx playwright test` -> 100 passed (test database via
  `docker-compose.test.yml`, stopped again with plain `down`). PowerShell, laptop. NOT checked: on the server; on a
  real phone.
- **Undo:** `git revert` this commit. Matches saved as doubles then show as singles (the extra `doubles` key is ignored).

## 2026-12-05 - Badminton match page: only the game number and scores

- **What:** `public/js/match-logic.js` `badmintonLines`: the line over the current points is only "Game 1" / "Game 2" /
  "Game 3" (no "to 15 (max 21)", no "... serves", no "Deciding game"); finished games are "Game 1: 15-6 · Game 2: 12-15"
  (was "Games: 15-6, 12-15"). The `serve` field is gone; the screen-reader sentence follows. `public/js/match.js`
  `showBadminton` uses only `lines.now`. Kept: big games won + "games (best of 3)", "Game 1: waiting for the first serve"
  before the first point. Scorer page NOT changed (it still shows "to 15 (win by 2, max 21)" and who serves).
  Tests: `test-badminton.js`, `e2e/scorer-badminton.spec.js`.
- **Why:** user 2026-12-05 (answers: Game 1/2/3, "Game 1: 15-6 · ..." format, keep "best of 3", student page only).
- **Checked:** `node test.js` -> "All tests passed" (PowerShell, laptop). NOT checked: Playwright e2e not run (test
  database not running); not looked at in a browser or on a phone.
- **Undo:** `git revert` this commit.

## 2026-12-05 - Frisbee match page: no "Match events" list

- **What:** `public/match.html`: the frisbee `frEventsTitle` / `frEvents` list is removed; `public/js/match.js`
  `showFrisbee` no longer fills it. Still shown: the score, "HT 3-2" (and FT), "2nd half · game to 11",
  HALF TIME / TIME UP banner, the timeout countdown, the short GOAL pop-up. `MatchLogic.frisbeeLines` still builds
  `events` (tested in test.js), so it is easy to bring back.
- **Why:** user 2026-12-05: on the frisbee score card only the current score and the half-time score.
- **Checked:** `node test.js` -> "All tests passed" (PowerShell, laptop). No e2e test looks at the frisbee events list.
  NOT checked: Playwright e2e not run (test database not running); not looked at in a browser or on a phone.
- **Undo:** `git revert` this commit.

## 2026-12-05 - Student match page: navy instead of red (red only for LIVE and real red cards)

- **What:** `public/css/match.css`: kabaddi "RAIDING NOW" box (border + title) and the "SUPER TACKLE on!" line, cricket
  "MATCH TIED · SUPER OVER" banner -> navy (`--brand` #1e3a8a). Cricket W ball circle -> dark navy (`--text`) with a gold
  ring, so it is not the same as the 6 circle (navy). `public/css/base.css`: `--alert` ("Reconnecting..." bar) -> navy.
  Unchanged: "● LIVE" text, football/handball RED CARD marks (a real red card), the home page, the scorer page.
  `e2e/match-board.spec.js`: the Super Over banner colour check now expects navy.
- **Why:** user 2026-12-05: red looks like danger; on the student match page only LIVE (and red cards) stay red.
- **Checked:** `node test.js` -> "All tests passed" (PowerShell, laptop). NOT checked: Playwright e2e (the test database
  was not running: ECONNREFUSED 127.0.0.1:55432); not looked at in a browser or on a phone.
- **Undo:** `git revert` this commit.

## 2026-12-05 - Cricket: a tie goes to a Super Over in EVERY match (group too, all categories)

- **What:** `engines/cricket.js`: a level match now goes on with a Super Over in every match, not only quarter final /
  semi final / final. Same Super Over rules as before (1 over, 2 wickets, repeat until a winner). `config.knockout`
  now only decides the abandon rule (knockout: the scorer picks winner + reason; group: "no result", unchanged).
  Group points: the Super Over winner gets the win (2 points); net run rate still uses the main match runs only.
  `public/js/admin.js`: the admin form hint "A tie goes to a Super Over" shows for every stage.
  Tests updated: `test.js` (old "Match tied" checks now expect a Super Over; group Super Over win in the points data),
  `test-cricket-super-over.js` (group tie -> Super Over, win, 2nd Super Over, abandon = no result),
  `e2e/admin.spec.js` (group hint). Comments in `admin.js`, `add-match.js`, `PROJECT_CONTEXT.md`.
  No migration, no page change (the scorer and match pages already show any Super Over from the state).
- **Why:** user's decision 2026-12-05: every tied cricket match, in every category, is decided by a Super Over.
- **Checked:** `node test.js` -> "All tests passed" (PowerShell, laptop). NOT checked: the e2e tests (Playwright) were
  not run; not on the server; not on a real phone. Note: an old TEST group match that already ended "Match tied" will
  reopen as "Super Over" after deploy (the result is computed from the events).
- **Undo:** `git revert` this commit.

## 2026-12-05 - Football match page: only "1st half", events split per half, no scorers under the score

- **What:** student match page, football only (`public/js/match-logic.js` `footballLines`, `public/js/match.js`,
  `public/match.html`, `public/css/match.css`):
  - the line under the score is only the half ("1st half", "2nd half", "Extra time 1st half"); the
    "6-a-side, 2 x 15 min" text is gone, and before kick-off that line is hidden ("Kick-off soon" is still shown).
  - "Match events" has a small heading per half (newest half on top, newest moment first). Each line:
    what happened · team · player · score, e.g. `GOAL · dd · #3 manaav · 1-0`, `Red card · ECE · #4 Amit`.
    All events are shown (before: the newest 20).
  - the small "⚽ #3 manaav" lists under each team's score are removed (goals are in Match events).
  - The scorer page is not changed (it still shows the format). A card given at half time is listed under the
    2nd half (the engine is already in period 2 then; engine not changed).
  - Tests: `test.js` football board cases, `e2e/football-edge-cases.spec.js`, `e2e/scorer-football.spec.js`.
- **Why:** the user wants a clean football board: only the half, and the match history split per half.
- **Checked:** `node test.js` -> All tests passed. `npx playwright test` -> 98 passed + 1 failed (my new check
  forgot the half-time yellow card); test fixed, the 2 football files rerun -> 7 passed. Not checked on a real
  phone; not deployed.
- **Undo:** `git revert 919a1fb`.

---

## 2026-12-05 - Match page Teams: side by side on phones too

- **What:** `public/css/match.css`: the Teams card always has 2 columns (before: 1 column under 480 px). Under
  480 px the names are a bit smaller (14 px), the gap and the shirt column narrower, so both teams fit on a phone.
  Long names still wrap. `e2e/match-players.spec.js`: at 360 px it now expects the teams side by side and no
  sideways scroll.
- **Why:** the user wants the two teams side by side on every device; on a phone dd1 was under dd.
- **Checked:** `npx playwright test` -> 99 passed. CSS only, so `node test.js` not needed. Not checked on a real
  phone; not deployed.
- **Undo:** `git revert 919a1fb`.

---

## 2026-12-05 - Revert "Schedule tab: newest date first" (today on top again)

- **What:** `git revert` of `aac6db4` (code + its test). Schedule is back to soonest first: today's next match at
  the top, then the later days; matches with no time at the bottom. New e2e test that checks this order.
- **Why:** Schedule has only matches still to come (finished ones are in Results), so "newest date first" put the
  furthest day on top and today at the bottom. The user wants today on top.
- **Checked:** `public/js/home.js` is the same as at `8fc19c2`. `node test.js` -> All tests passed.
  `npx playwright test` -> 99 passed. The new test FAILED on the `aac6db4` home.js. Not checked on a real phone;
  not deployed.
- **Undo:** `git revert 919a1fb`.

---

## 2026-12-05 - Schedule tab: newest date first

- **What:** `public/js/home.js`: the Schedule tab now lists the newest date first (latest match at the top, then
  older days). Matches with no time yet ("Time to be announced") stay at the bottom. New e2e test for the order
  in `e2e/home-updates.spec.js`.
- **Why:** user decision: show the newest date first, then the older ones (same direction as the Results tab).
- **Checked:** `node test.js` -> All tests passed. `npx playwright test` -> 99 passed. The new test FAILED on the
  old `home.js` (git stash). Not checked on a real phone; not deployed.
- **Undo:** `git revert 919a1fb`.

---

## 2026-12-05 - Schedule tab: only matches still to come (no repeats with Live / Results)

- **What:** `public/js/home.js`: the Schedule tab now shows only "upcoming" and "starting soon" matches (still by
  day, oldest first). Live matches stay on the Live tab, finished ones only on the Results tab (newest first, unchanged).
  Empty Schedule says "No upcoming matches.". `e2e/home-updates.spec.js`: new test for this; the "switching tabs"
  test now uses an upcoming match (a live one is no longer on Schedule).
- **Why:** user decision: Schedule listed every match, so finished ones were shown twice and pushed the next
  matches down. Now each match is in one place and both lists stay short.
- **Checked:** `node test.js` -> All tests passed. `npx playwright test` -> 98 passed. The new test FAILED on the
  old `home.js` (proved with git stash). Not checked on a real phone; not deployed.
- **Undo:** `git revert 919a1fb`.

---

## 2026-12-05 - Plan for the domain spoural.in (docs only)

- **What:** new file `docs/DOMAIN_SETUP.md`: buying on GoDaddy, the DNS record, switching the server `.env`
  (`DOMAIN`, `ACME_PROFILE`), checks, undo, the list of things that change, optional Cloudflare later.
- **Why:** the bare-IP HTTPS certificate lasts only 6 days; a domain gets a 90-day one and an easy address.
- **Checked:** read `Caddyfile`, `docker-compose.yml`, `.env.example`, `scripts/security-check.sh`, `server.js` CSP:
  no code change is needed for a new address. Nothing done on the server; the domain is not bought yet.
- **Undo:** delete `docs/DOMAIN_SETUP.md`.

---

## 2026-12-04 - Fix a timing bug in the team players e2e test (CI failed on 2160eb5)
- **What:** `e2e/scorer-players.spec.js`: the second scorer phone now waits for LIVE and the folded box
  ("... Tap to edit") before it taps the box open. Test only; no app change.
- **Why:** GitHub CI e2e failed on `2160eb5` (the log needs a login, so not read). Reproduced in the same Linux
  browser image (`mcr.microsoft.com/playwright:v1.64.1-noble`): it failed EVERY time, also on `c1988da` (CI was green
  there, so it fails only sometimes on GitHub). Cause, seen with a debug copy of the test: before the score
  arrives the scorer page thinks "not started" and shows the box OPEN; the test's tap then CLOSED it and it waited
  30 s to type into a hidden box. For scorers this is harmless (the box may be open for a blink, then folds; once
  they type it stays open).
- **Checked:** Linux image, fresh test database: `npx playwright test` -> 97 passed (was 1 failed). Windows:
  97 passed; `node test.js` -> All tests passed.
- **Undo:** `git revert 919a1fb`.

## 2026-12-03 - SERVER: deployed the UI redesign (c1988da) and the sport card fix (2160eb5)
- **What (done by hand on the server, DEPLOY.md section B):** first `c1988da` (redesign: sport cards, per-team
  scores, bottom tabs, new match page), then `2160eb5` (names not cut inside a word, "today" counts live):
  backup, `git pull`, `docker compose build`, `docker compose up -d`. No migration, no Redis flush.
- **Why:** user wanted the new look live before the mock event and the event (4 Jan 2027).
- **Checked:** user: works on their phone (after `2160eb5`, names fit on one line). CI was green for `c1988da`.
  NOT checked by me on the server: `/ready`, `security-check.sh` output (not shared with me).
- **Undo:** on the server: `git checkout 15431f9 && docker compose up -d --build` (the code before the redesign;
  no database change to undo). Or only the fix: `git checkout c1988da && docker compose up -d --build`.

## 2026-12-03 - Sport cards: names never cut inside a word; "today" also counts live matches
- **What:** `public/css/home.css`: sport names no longer break inside a word (was `overflow-wrap: anywhere`); the
  name size follows the phone width (14-16 px) and the icon box is smaller under 420 px (40 px) and 360 px (34 px).
  `public/js/home-logic.js` sportCounts: "today" = on today's date OR live now. Tests: test.js (today rules),
  `e2e/phone-size.spec.js` (no word cut on 320 / 340 / 360 / 375 / 390 / 412 / 430 px).
- **Why:** user's phone screenshot (360 px, deployed `c1988da`): "Basketba / ll", "Badminto / n", and a live match
  showed "1 live, 0 today". User chose: fix both; keep scores on the cards; no background photos for now.
- **Checked:** `node test.js` -> All tests passed; `npx playwright test` -> 97 passed; the new e2e check FAILS with
  the old CSS ("Badminton" at 320 px), so it really tests it. Measured with Arial Bold (about as wide as Android's
  Roboto, not installed here): at least 13 px spare after the longest name on every width. NOT checked: a real phone.
- **Undo:** `git revert 919a1fb`.

## 2026-12-03 - UI redesign from the user's 5 photos: sport cards, per-team scores, bottom tabs, new match page
- **What:** home page: 2 sport cards per row (icon box, "1 live", "4 today", red LIVE corner badge) instead of the
  circles, "10 live now" next to "All Sports", "Featured event" banner. Sport page: "‹ Sports" pill, no category chips
  (every category together; each card says "Cricket (Boys)"), tab bar fixed at the BOTTOM, "Live Now · 1".
  Match cards: one row per team with its OWN score (loser grey when finished), a short line (red while live,
  "Need 9 from 68 balls · 0.4 ov"), grey FINISHED badge. Match page (all sports): "‹ Cricket" pill with the sport's
  name, white rounded card, "● LIVE"; cricket: "This over" as coloured circles, the chase in a royal blue banner
  under the card. SERVER: new `cardScore.js` (pure, one score per team for every sport); `/api/home` now also sends
  `scoreA`, `scoreB`, `detail`, `winner` (the old `headline` stays, for pages still open from before).
  Tests: `test-card-score.js` (new), test.js (today count, ball kinds), 11 e2e files updated to the new design.
- **Why:** user, 2026-12-03: change the UI to the look of the 5 photos; answers: server change yes, cards, keep
  Athletics/Throwball removed, add "live now" + "today", tabs at the bottom, NO category chips, all sports, Claude builds.
- **Checked:** `node test.js` -> All tests passed; `node test-integration.js` -> All integration tests passed;
  `npx playwright test` -> 97 passed. Screenshots at 390 px and 320 px looked like the photos. NOT checked: a real
  phone (iPhone safe area under the bottom bar), the live server.
- **Undo:** `git revert <this commit>` (no migration, no data change; no Redis flush needed).

## 2026-12-03 - SERVER: deployed team players (014) + volleyball college rule + home page circles
- **What (done by hand on the server, DEPLOY.md section B):** backup, `git pull` to `90e870f`, `docker compose build`,
  `migrate.js` applied `014_players.sql`, `docker compose up -d`. This also put live the commits that were pushed
  but not deployed before: `d8a0851` (volleyball college rule) and `1ae6871` (home page: 3 circles removed).
- **Why:** user: team players should be live before the mock event and the event (4 Jan 2027).
- **Checked:** user: migration applied, works on a phone (scorer box saves, students see the Teams card).
  CI was green for `90e870f` before the deploy. NOT checked by me on the server: `/ready` and `security-check.sh`
  output were not shared with me.
- **Undo:** on the server: `git checkout 1ae6871 && docker compose up -d --build` (code before team players; the two
  new columns can stay, the old code ignores them). Or restore the backup taken just before the deploy.

## 2026-12-03 - Team players, part 4 of 4: docs (scorer notes, mock-event check)
- **What:** `docs/PRE_EVENT_TESTS.md` test 5: new step 7 (type players in 2 matches, change one during the match,
  Wi-Fi off while saving, two scorers on one match, students see the card live), a pass condition, and short
  "what to tell scorers" notes. `PROJECT_CONTEXT.md`: team players in section 6 (how it works, what is NOT supported)
  and the two new columns in section 7.
- **Why:** last part of the team players plan (user, 2026-12-03): volunteers need the steps, and the mock event must try it.
- **Checked:** docs only; `node test.js` -> All tests passed (nothing else changed).
- **Undo:** `git revert 919a1fb`.

## 2026-12-03 - Team players, part 3 of 4: "Teams" section on the match page (students)
- **What:**
  - `public/match.html` + `public/css/match.css`: a "Teams" card under the score card: each team's name, then its
    players (`#7 Rahul Sharma`). One team under the other on a phone, side by side from 480 px. A team with a shirt
    number for anyone gets a shirt column, so names line up. An empty team says "Not added yet". The whole card is
    hidden while no team has players (and always for badminton / Valorant / BGMI).
  - `public/js/match-logic.js`: new `teamsLines()` (pure, never throws on missing or broken data).
  - `public/js/match.js`: shows the list from the match details, updates it LIVE on `players:update` (no reload),
    follows team renames from score updates, and after a reconnect asks again (a save made while the phone was
    offline is not missed). Each list has a version: an older one never replaces a newer one. Names go in with
    `textContent` only: a typed "name" with HTML stays text.
  - `server.js`: `/api/match/:id` also sends `playersVersion`.
  - Tests: `test-players.js` (teamsLines), `test-integration.js` 9k (playersVersion), new `e2e/match-players.spec.js`.
- **Why:** part 3 of the team players plan (user, 2026-12-03): students see the players of both teams.
- **Checked:** `node test.js` -> All tests passed. `node test-integration.js` -> All integration tests passed.
  `npx playwright test` -> 97 passed (new: hidden until saved, appears live, shirts, "Not added yet", HTML name stays
  text and does not run, fits 360 px with a 40-letter name, side by side at 640 px, new list after a reconnect,
  hides when emptied, none for badminton). Screenshots at 360 px and 700 px looked right (Hindi name too).
  NOT tested: a real phone, the real server.
- **Undo:** `git revert 919a1fb`. No database change.

## 2026-12-03 - Team players, part 2 of 4: the box on the scorer page
- **What:**
  - `public/scorer.html`: a "Team players" box under the match name: two text boxes (one per team, labelled with
    the team names), SAVE PLAYERS, a message line. Open before the match starts; folded after the start
    ("Team players: CSE 11, IT 9. Tap to edit"), the scorer can open it any time (no lock). Hidden for badminton,
    Valorant and BGMI (the server says so). Saved straight to the server, NOT through the score queue.
    Messages: "Not saved yet", "Saved ✓ 10:42", the server's error ("IT line 1: ..."), "no network" (the typed text
    always stays). Someone else saved: the list is reloaded, or, while this phone has unsaved typing, a
    "Load the saved list" button (asks first). A double tap sends one save. Changing the match or closing the page
    with unsaved names asks first. Not loaded because offline: it loads when the phone is back online.
  - `server.js`: the `players:update` message now also carries the version, so a phone ignores its own save.
  - Tests: `test-scorer-page.js` cases 15 + 16 (fake page; `makeWorld` takes a `fetchFn`), new
    `e2e/scorer-players.spec.js` (real browser, 360 px phone), `test-integration.js` 9k updated.
- **Why:** part 2 of the team players plan (user, 2026-12-03): the scorer types the teams before the match.
- **Checked:** `node test.js` -> All tests passed (a deliberate break of the "own save" check made case 15 fail, then
  restored). `node test-integration.js` -> All integration tests passed. `npx playwright test` -> 96 passed
  (new: type, bad line refused with text kept, saved + cleaned list in the database, folded after start and still
  saves, second phone refused and loads the new list, no box for badminton, page fits 360 px).
  NOT tested: a real phone (iPhone / Android keyboard), the real server. Students do not see the names yet (part 3).
- **Undo:** `git revert 919a1fb`. No database change.

## 2026-12-03 - Team players, part 1 of 4: database + server (no page shows them yet)
- **What:**
  - `migrations/014_players.sql`: two new columns on `matches`: `players` (JSON, both teams' lists, empty by default)
    and `players_version` (goes up by 1 on every save).
  - `players.js` (new): reads the typed text, one player per line, shirt number optional at the start
    (`7 Rahul`, `#7 Rahul`, `7. Rahul`). At most 30 players per team, names up to 40 letters, shirt 1-999 and not
    twice in one team, empty lines skipped, hidden control / text-direction characters removed (Hindi / Gujarati
    joiners kept). No players for badminton, Valorant, BGMI.
  - `server.js`: `GET /api/match/:id/players` and `PUT /api/match/:id/players`: only the scorer assigned to the match
    or an admin (same check as scoring). No lock: allowed before, during and after the match. A save must send the
    version it loaded; if someone saved in between it is refused (409, "Reload"), so an old list never overwrites a
    newer one. After a save: the 10 s match cache is cleared and open match pages get a small `players:update`
    message. `/api/match/:id` now also returns `players`. The score update sent on every point is NOT changed.
    The log says who saved, which match and how many players; names are not logged.
  - Tests: `test-players.js` (new, called from `test.js`), `test-integration.js` case 9k. `PROJECT_CONTEXT.md` updated.
- **Why:** user (2026-12-03): show the player names of both teams on the match page; teams change right before a match,
  so the scorer types them. Decisions: no lock, shirt optional, full names, 30 per team, all sports except
  badminton / Valorant / BGMI. Player stats (batting, bowling, raids) are NOT part of this.
- **Checked:** `node test.js` -> All tests passed. `node test-integration.js` (docker-compose.test.yml) -> All
  integration tests passed (23 cases, new 9k: who may read/save, live message, 409 on an old version, bad lists,
  save after scoring started, admin "edit match" keeps the players, badminton refused).
  NOT tested: Playwright e2e (no page changed yet), the real server, the migration on the real database.
- **Deploy note:** needs migration 014 on the server: build, then `docker compose run --rm app node migrate.js`
  (must print "applied 014_players.sql"), then `up -d` (DEPLOY.md order). New code on the old database would fail
  every `/api/match/:id` (the `players` column would be missing).
- **Undo:** `git revert 919a1fb`. The two columns stay in the database (harmless, nothing reads them);
  never edit 014: to remove them, add a new migration.

## 2026-12-03 - Home page: Athletics, Throwball, Table Football circles removed (frontend only)
- **What:** `public/js/home-logic.js`: the three sports are out of the fixed circle list (14 circles now, plus "Other"
  when needed). `public/js/home.js`: their icons removed (the runner drawing stays, Kho-Kho uses it).
  `test.js`: the list test and the name tests updated.
- **Why:** user: these games are not played at this event, so they should not show on the home page.
- **Checked:** `node test.js` -> All tests passed; `node --check` on both files. NOT tested: the page in a browser, e2e tests.
- **Notes:** a match made as "Other sport" named e.g. "Athletics ..." is not lost: it shows in the "Other" circle.
- **Undo:** `git revert 919a1fb`.

## 2026-12-03 - Volleyball: college rule from the stage (3rd set to 25, or 15 in semi final / final), best of 5 removed
- **What:**
  - `engines/volleyball.js`: new `collegeDecidingPoints(stage)` and `collegeConfig(stage)`. Every match: best of 3,
    sets to 25, win by 2 with no top limit (deuce goes on). The 3rd set is to 15 only in the semi final and final;
    group, quarter final (and the old "knockout" stage) play the 3rd set to 25. Scoring code itself is unchanged.
  - `admin.js`: the server sets the volleyball settings from the stage and ignores what the page sends (like basketball /
    kabaddi). A started match keeps the settings it was made with; changing its stage is refused only if that
    would change the 3rd-set points. The overview sends `volleyballDeciding` (stage -> points) for the form hint.
  - `public/admin.html`, `public/js/admin.js`: the "best of 3 / 5" select is gone; a hint shows the rule for the chosen stage.
  - `add-match.js`: volleyball is always a best-of-3 group match (3rd set to 25); `--bestof` is refused for volleyball.
  - `test.js`: new engine tests (group 3rd set 15-13 still live, 25-23 ends, deuce 27-29; final 15-12 ends, 15-14 live,
    18-20 ends) and admin `parseMatch` tests for every stage. `PROJECT_CONTEXT.md` updated.
- **Why:** user's college rules: no best of 5; non-final matches play all 3 sets to 25; semi final / final 25-25-15; deuce to a 2-point lead.
- **Checked:** `node test.js` -> All tests passed. `node --check` on the changed JS files. NOT tested: the admin page
  in a browser and the Playwright e2e tests (no server run for this change).
- **Notes:** volleyball matches ALREADY in the database keep their saved settings (3rd set to 15, maybe best of 5).
  A match that has not started gets the new rule when it is opened and saved in admin. The engine still reads old
  best-of-5 settings, so an old match's score does not change.
- **Undo:** `git revert 919a1fb`. No database change.

## 2026-12-02 - Student pages: "Royal Bright" colors, light mode only, more space between sport circles (frontend only)
- **What:**
  - `public/css/base.css`: royal blue `#1e3a8a` (header, chosen tab, icons) fading to `#2f56c9`; new `--gold #f5b301`
    (decoration only: logo underline, line under the chosen tab, header runner) and `--gold-icon` (small icons).
    Also fixed: green FINISHED label was 4.1 : 1, now `--done #137a53` on `#eaf6ef` (4.8 : 1).
  - LIGHT ONLY (user decision): the dark-mode block is removed, `color-scheme: light`, one `theme-color` meta
    (`public/index.html`, `public/match.html`; also the tab icon color). A phone set to dark gets the light page.
  - `public/css/home.css`: sport circles 18 px apart (columns) and 40 px (rows); the count "3 Live · 8 Total" moved
    UNDER the circle (user choice: inside, it touched the circle's edge on "Table Football" and small phones);
    LIVE badge on the ring, not over the icon; 320 px phones: smaller icon/name, header runner hidden (it covered the title).
  - Tests: `e2e/smoke.spec.js` (dark phone -> light page; 1 theme-color meta), `e2e/phone-size.spec.js` (count under its
    circle, clear of the next row). Admin and scorer pages unchanged (they do not use base.css).
- **Why:** the user chose "Royal Bright" from palette previews, wants no dark mode, and more space between sports on phones.
- **Checked:** all text/background pairs measured from base.css: text >= 4.5 : 1, icons/edges >= 3 : 1. Fake-data check
  at 320/360/390/412 px: no sideways scroll, every name/icon inside its circle, counts under their circle and clear of
  neighbours, light page on a dark phone. `node test.js` all passed; E2E 95 passed; the 2 new checks fail on the old CSS.
  NOT checked: real phones in sunlight, the match page by eye (only by tests).
- **Undo:** `git revert <this commit>` (frontend only).

## 2026-12-02 - Home page: an "Other sport" match also finds its circle by its match name (frontend only)
- **What:** `public/js/home-logic.js` `sportOf`: for an "Other sport" (simple) match, when the Competition name fits no
  sport, the START of the match name decides ("Kabaddi: E vs F" -> Kabaddi). Competition still wins over the name;
  sports with their own scoring are never moved by a name. The "Other" circle stays, hidden unless a match fits nothing
  (user decision 2026-12-02: keep it as a safety net). New cases in `test.js`.
- **Why:** on the dev server an old match "Kabaddi: E vs F" (sport "Other sport (simple score)", Competition empty, so the
  server names it "Other") showed an "Other" circle instead of being under Kabaddi.
- **Checked:** `node test.js` all passed; E2E 94 passed; the dev server's `/api/home` (26 matches, read only):
  0 matches in "Other" now, Kabaddi 2. Note: that match still uses simple +1 scoring; real Kabaddi matches must be
  created with sport "Kabaddi" in the admin form.
- **Undo:** `git revert <this commit>` (frontend only).

## 2026-12-02 - Match page "← Back" goes back to the sport page (frontend only)
- **What:** `public/match.html` (link text "← All matches" -> "← Back", id `back`, loads `/js/home-logic.js`),
  `public/js/match.js` (the link's address = the match's sport page, e.g. `/#cricket/live`, from `HomeLogic.sportOf`;
  a click when the student came from our home page = the browser's Back), `public/js/home.js` (remembers the scroll
  position per address in sessionStorage when leaving and puts it back after the first render; refresh when the page
  comes back from the back/forward cache). New `e2e/back-link.spec.js` (4 tests).
- **Why:** after the redesign, "← All matches" went to the all-sports page; the user wants to return to the sport
  (e.g. Cricket) and the exact tab, category and scroll position (user choices 2026-12-02: text "← Back", exact place).
- **Checked:** `node test.js` all passed. E2E 94 passed. The 4 new tests fail on the old match page and pass on the new
  one (the old page fails them early on the link text, so that run does not prove the scroll part by itself).
  NOT checked: real phones, Safari/Firefox (their back/forward cache and referrer rules can differ).
- **Undo:** `git revert <this commit>` (frontend only).

## 2026-12-02 - Student home page redesign: sport circles + one page per sport (frontend only)
- **What:** `public/index.html`, `public/js/home.js`, `public/css/home.css`, `public/js/home-logic.js`, `public/css/base.css`
  (new navy palette, light + dark), `public/match.html` (only the icon and browser-bar color = new navy). No server,
  database or API change. The home page now has 2 views in one page:
  - `/` = "Sports Live" header, "College Sports Month · 4 Jan – 20 Jan 2027", "All Sports" with one circle per sport
    (icon, "3 Live · 8 Total", red LIVE badge when a match is live); 3 per row on a phone, 4 from 640 px.
  - `/#cricket` = back arrow, sport name, category chips (All / Boys / Girls / ...), tabs Live / Schedule / Results / Points
    (`/#cricket/schedule`, `/#cricket/points/girls`). Live tab: "Live Matches (n)", "Starting Soon", "Coming Up" (next 5).
    Cards: competition · round, LIVE / STARTING SOON / FINISHED badge, "CSE vs MECH", the server's score line, venue,
    time box for coming matches, winner's name in green.
  - User decisions 2026-12-02: fixed list of 17 circles (the 14 of the design + Frisbee, Valorant, BGMI); Chess, Athletics,
    Throwball, Kho-Kho, Table Football = an "Other sport" match whose Competition name starts with that name; an extra
    "Other" circle only when a match fits no circle; one score line (no per-team score rows: that would need a server
    change); dates in the HTML; no bell.
  - The sport dropdown is gone (replaced by circles + category chips). Old links `/#live`, `/#points`, ... open the home page.
  - Design red #e94444 is only used for edges/dots: as text or under white text it is 3.9 : 1, so text and the LIVE badge
    use #d42f2f (4.9 : 1). Muted text #5a687c instead of #64748b (4.4 : 1 on the page background).
- **Why:** the user wants a professional, mobile-first look before the UI freeze (21 Dec), from a reference picture.
- **Checked:** `node test.js` all passed (new tests: sport of a match, counts, categories, addresses). E2E: 90 passed
  (tests moved to the new addresses `/#other`, `/#football`, `/#badminton/results`, ...; new: circle -> sport page -> back,
  old links, 3 / 4 circles per row, 44 px circles, CSP with the inline SVG icons). Screenshots at 360 px light + dark and
  1024 px with fake data: no sideways scroll, no console error. NOT checked: real phones, Safari/Firefox, a screen reader.
- **Undo:** `git revert <this commit>` (frontend files only; nothing to undo on the server or in the database).

## 2026-12-02 - Pre-event test 1 (certificate check): PASS (read-only, nothing changed)
- **What:** on the server (user): `openssl s_client ... | openssl x509 -noout -dates` -> notBefore 2026-12-02 08:36 UTC,
  notAfter 2026-12-09 00:36 UTC; `docker compose logs --since 168h caddy | grep ...` -> "certificate renewed successfully"
  at 2026-12-02 09:34 UTC, no failed renewal. Also read from the laptop (same dates, issuer Let's Encrypt).
  `docs/PRE_EVENT_TESTS.md` test 1 updated.
- **Why:** the bare-IP certificate lasts only ~6 days; a failed renewal would break HTTPS for every phone.
- **Checked:** the log shows Caddy was stopped from 12-01 18:11 UTC to 12-02 09:34 UTC, so it missed the renewal window
  (12-02 00:40-03:51 UTC) and renewed 8 s after it started. Next window 12-05 15:30-18:40 UTC: check again on 12-06.
  The "[ERROR] ... tls: protocol is shutdown" log line (info level) is a closed visitor connection, harmless.
- **Undo:** nothing to undo (read-only checks).

## 2026-12-02 - Pushed + deployed ac610d8: Cricket Super Over and Frisbee cap 11 (by hand)
- **What:** `git push` (asked by the user) of `0c56c56` (changelog), `0ee47dc` (Frisbee cap 11), `5774b04`, `bd6c728`, `ac610d8`
  (Cricket Super Over parts 1-3). On the server (by the user): backup, `git pull`, `docker compose build`,
  `docker compose run --rm app node migrate.js` -> "applied 013_cricket_knockout.sql", `docker compose up -d`.
- **Why:** the user wants the Super Over for tied knockout cricket matches and the Frisbee cap 11 live for the event.
- **Checked:** GitHub CI run 46852011070 for `ac610d8`: unit, integration, image, e2e all success. After the deploy, from the
  laptop: `https://<server IP>/api/matches` -> 200; the live `js/match-logic.js` has `cricketLines` and the live `scorer.html`
  has the knockout abandon box (new code is served). NOT confirmed: the Redis `state:*` clean-up (optional, keys expire in
  60 s), the quick check with a test Semi Final on the real server, real scorer phones (mock event, PRE_EVENT_TESTS test 5).
- **Undo:** on the server `git checkout 0c56c56`, `docker compose build`, `docker compose up -d`. Migration 013 needs no undo
  (the old code ignores `config.knockout`).

## 2026-12-02 - AWS Security Group: HTTPS (443) open to everyone again (by hand)
- **What:** in the AWS Console, the EC2 security group inbound rule for port 443 (HTTPS) had source "My IP" only;
  the user changed it to `0.0.0.0/0`. Port 80 (HTTP, Caddy redirects to HTTPS) was already open to everyone.
- **Why:** the website did not open for anyone else: port 80 answered `308` (Caddy -> https), but port 443 timed out,
  so browsers waited and failed. Students must reach HTTPS.
- **Checked:** from the laptop: before, port 443 "connection timed out", port 80 `308` from Caddy; after,
  `https://<server IP>/api/matches` -> `200` in 0.28 s. The user says the site works.
- **Undo:** set the 443 rule source back to "My IP" (this blocks every student; do not do it before or during the event).
- **Lesson:** "My IP" rules break when the home IP changes, and for 443/80 they lock out every visitor.
  Keep "My IP" only for SSH (22). Consider adding this check to `scripts/security-check.sh` / PRE_EVENT_TESTS.

## 2026-12-02 - Cricket Super Over, part 3 of 3: match page, admin hint, tests, docs
- **What:** `public/js/match-logic.js`: new `cricketLines(s)` (board lines; a tied knockout match shows its Super Over:
  banner "MATCH TIED · SUPER OVER 2", the Super Over innings, "0.3 / 1 over · 2 wickets end it", the chase, "Match tied: ... ·
  Super Over 1: ... · ECE batted: ...") and a Super Over sentence for screen readers. `public/js/match.js` uses it;
  `public/match.html` + `public/css/match.css`: the banner (`#crSuper`, white on dark red, readable in both themes).
  `public/js/admin.js`: the cricket hint says "A tie goes to a Super Over" for quarter final / semi final / final.
  Tests: `test.js` (cricketLines, sentences), `test-integration.js` case 9j (migration 013 from the stage, safe twice, a
  match that has the key is not touched; tie -> Super Over -> winner through the real server; knockout abandon refused
  without a winner, stored cleaned), new `e2e/cricket-super-over.spec.js` (admin makes a Semi Final, scorer phone ties it,
  Super Over, win, student phone sees it live; knockout abandon box), `e2e/match-board.spec.js` + `e2e/match-states.js`
  (Super Over state, dark theme colours), `e2e/admin.spec.js` (hint). Docs: `PROJECT_CONTEXT.md` (cricket Super Over,
  frisbee cap 11, migration 013).
- **Why:** part 3 of the Super Over plan (user's decisions 2026-12-02).
- **Checked:** `node test.js`: All tests passed. `node test-integration.js`: All integration tests passed (9j included; migration
  013 ran on the test database). `npx playwright test`: 88 passed. NOT checked: real phones (mock event, PRE_EVENT_TESTS test 5).
- **Deploy (later, user, Ubuntu bash):** the usual order; `node migrate.js` must print "applied 013_cricket_knockout.sql";
  then delete the Redis `state:*` keys (the cricket state shape changed). Deploy parts 1-3 together.
- **Undo:** `git revert` the 3 Super Over commits. Migration 013 needs no undo (the old code ignores `config.knockout`).

## 2026-12-02 - Cricket Super Over, part 2 of 3: scorer page (commit bd6c728)
- **What:** `public/scorer.html`: in a tied knockout match the cricket view shows a red "MATCH TIED · SUPER OVER" banner
  ("SUPER OVER 2" for the next one), the Super Over innings (score, "0.3 / 1 over   2 wickets end it", the chase), and a line
  "Match tied: CSE 120/5, ECE 120/8 · Super Over 1: ... · ECE batted: ...". Same ball buttons. "Abandon match" in a knockout
  match opens a box: who goes through (two team buttons) + decided by (Toss / College decision) + a confirm, then sends
  `finish {winner, reason}`. Group matches: the old "no result" question. Tests: `test-scorer-page.js` section 9b.
- **Why:** part 2 of the Super Over plan (user's decisions 2026-12-02).
- **Checked:** `node test.js`: All tests passed. NOT checked on a real phone or in a browser yet (part 3 adds the e2e test).
- **Undo:** `git revert 919a1fb`.

## 2026-12-02 - Cricket Super Over, part 1 of 3: engine + server + migration 013 (commit 5774b04)
- **What:** `engines/cricket.js`: a KNOCKOUT match (stage quarter final, semi final, final, old "knockout") that ends level goes
  on with a Super Over at once, scored ball by ball with the same events (1 over, 2 wickets; the team that batted second bats
  first; a level Super Over -> another one with the order swapped, until a winner). New config key `knockout` (default false),
  new state fields `knockout`, `mainTied`, `superOver`, `superOvers`; `freeHit` follows the innings being played. An abandoned
  knockout match needs `finish {winner A|B, reason toss|college}` ("Match abandoned. CSE won (toss)"); a group match keeps
  "no result" and refuses a winner. Result: "CSE won the Super Over (match tied 120-120)"; points data keeps the match runs only.
  `admin.js` parseMatch: `knockout` from the stage (locked once scoring started by the existing settings check).
  `add-match.js`: `knockout: false`. `audit.js`: history line shows the reason. New `migrations/013_cricket_knockout.sql`
  (data only, safe twice): sets `config.knockout` from the stage on every cricket match that has no such key.
  Tests: new `test-cricket-super-over.js` (called from `test.js`, includes 400 random knockout games), `test.js` config + parseMatch + history.
  The scorer page and match page do NOT show the Super Over yet (parts 2 and 3): do not deploy part 1 alone.
- **Why:** user's decision 2026-12-02: a tied knockout match is decided by a Super Over (ball by ball, repeated if level);
  an abandoned knockout match gets a winner picked by the scorer (toss / college decision).
- **Checked:** `node test.js`: All tests passed. NOT run: integration tests and e2e (need Docker); migration 013 not run on any database yet.
  Note: an old TEST cricket match in a knockout stage that is already tied will reopen as "Super Over" after migration 013.
- **Undo:** `git revert 919a1fb`. Migration 013 only adds a key to `matches.config`; the old code ignores it, so no database undo is needed.

## 2026-12-02 - Frisbee: point cap 11 (college rule decided) (commit 0ee47dc)
- **What:** the default Frisbee point cap is now 11 (was 9): `engines/frisbee.js` (`DEFAULT_CONFIG`, comments),
  `public/admin.html` (box value), `public/js/admin.js` (new-match value, hint "College rule: point cap 11"),
  comments in `admin.js` and `add-match.js`. Tests: `test-frisbee.js` (default 11, first to 11 wins, college example
  10-7 at time up -> game to 11, a match without settings plays to 11), `test.js` (server default 11, empty box -> 11,
  9 still allowed), `e2e/scorer-frisbee.spec.js` (form shows 11 and the new hint). The admin can still change the cap
  before scoring starts. No migration.
- **Why:** the user decided the cap is 11. The college example "10-7 at time up -> game ends at 11" now fits the rule.
- **Checked:** `node test.js`: All tests passed. NOT run: integration tests and the e2e browser tests (need Docker).
  Matches already saved keep their stored cap (for example 9); the admin can edit it only before scoring starts.
- **Undo:** `git revert 919a1fb`. No migration to undo.

## 2026-12-01 - Deployed efa0888 on the server (by hand): Ultimate Frisbee
- **What:** on the server: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js`
  (nothing new: Frisbee has no migration), `docker compose up -d`. No Redis flush (new sport).
- **Why:** the user wants Frisbee live for the event.
- **Checked:** the user says it works on the server. NOT checked: Frisbee with real scorer phones during a real match
  (part of the mock event, PRE_EVENT_TESTS test 5); the point cap rule is still a placeholder (editable, default 9).
- **Undo:** delete any Frisbee matches in the admin panel (after a backup), then `git checkout 7e78828` (or revert the 3 Frisbee
  commits), `docker compose build`, `docker compose up -d`. No migration to undo.

## 2026-12-01 - Pushed 56715e6..efa0888 (Frisbee)
- **What:** `git push` (asked by the user) of `7d36da0`, `7e78828` (changelog only) and the Frisbee commits `59a2519`, `c17cc27`, `efa0888`.
- **Why:** the user asked to push Frisbee and how to deploy it.
- **Checked:** GitHub Actions run 46710397867: unit, integration, image, e2e all green.
- **Undo:** see the Frisbee entries below (`git revert` the 3 commits). No migration.

## 2026-12-01 - New sport: Ultimate Frisbee, part 3 of 3 (match page + browser test + docs)
- **What:** student match page (`public/match.html`, `js/match.js`, `js/match-logic.js`): score, "1st half · game to 9",
  HALF TIME / "TIME UP · first to 6 wins" banner, the timeout countdown (redrawn every second only while one runs, corrected with
  the server time from the Date header), the newest moments, a pop-up for a NEW goal / timeout / time up / winning goal,
  screen-reader sentence. New browser test `e2e/scorer-frisbee.spec.js` (admin form with cap 3 -> scorer on a 360 px phone ->
  student page). PROJECT_CONTEXT.md section 6 "frisbee".
- **Why:** last part of the Frisbee plan (user's choices of 2026-12-01).
- **Checked:** `node test.js` -> All tests passed (new frisbeeLines / frisbeePop cases). `npx playwright test` (throwaway test DB)
  -> 85 passed. `node test-integration.js` passed in part 1. NOT checked: real phones, a real match, the server (not deployed).
  The point cap rule is still a placeholder (editable, default 9).
- **Undo:** `git revert <this commit>` (and parts 2 and 1 for the whole sport). No migration; no server change.

## 2026-12-01 - New sport: Ultimate Frisbee, part 2 of 3 (admin form + scorer page)
- **What:** admin form: "Ultimate Frisbee" option + settings box with the point cap (default 9, locked once scoring started),
  warning when the category is not Boys / Girls / Mix, "game to 9" in the match list (`public/admin.html`, `js/admin.js`,
  `css/admin.css`). Scorer page (`public/scorer.html`): START 1st / 2nd HALF, GOAL +1 under each team (full names, 1.5 s lock
  against a double tap, the goal that wins asks first), TIMEOUT per team (asks, greyed "TIMEOUT used" for the rest of the half),
  2-minute timeout countdown with the server clock, HALF TIME and TIME UP (asks and says the new target), "Fix a mistake"
  list, walkover, words for waiting entries. Tests: `test-scorer-page.js` section 14, `e2e/admin.spec.js` settings box list.
- **Why:** part 2 of the Frisbee plan (user's choices of 2026-12-01: buttons only, GOAL +1 only, timeouts with a countdown).
- **Checked:** `node test.js` -> All tests passed (incl. the new scorer-page section). `npx playwright test e2e/admin.spec.js`
  -> 13 passed. NOT checked: the student match page (part 3), real phones, the server (not deployed).
- **Undo:** `git revert 919a1fb`. No migration; no server change.

## 2026-12-01 - New sport: Ultimate Frisbee, part 1 of 3 (engine + server)
- **What:** new `engines/frisbee.js` (Boys, Girls, Mix): START 1ST / 2ND HALF, GOAL +1, HALF TIME, TIME UP (target becomes
  highest score + 1, never above the cap), TIMEOUT (1 per team per half, 2-minute countdown from the server time of the entry),
  remove a wrong goal / timeout, walkover. First team to the point cap wins; no draws. Point cap = match setting, default 9
  (admin can change it before scoring starts). Wired into `engines/index.js`, `admin.js` (prefix `fr`, Boys/Girls/Mix only,
  cap locked once scoring started), `engine.js` (no START MATCH), `add-match.js`, `standings.js`, `audit.js`.
  New `test-frisbee.js`; cases in `test.js` and `test-integration.js` (9i). No migration (uses existing event types; `break` = timeout).
- **Why:** the user wants Frisbee (college rules of 2026-12-01). The college point cap is NOT clear (rules say 9, their example
  goes to 11): user said "remind me later", so the cap is editable for now.
- **Checked:** `node test.js` -> All tests passed. `node test-integration.js` (throwaway test DB) -> All integration tests passed.
  NOT checked: admin form / scorer page / match page (parts 2 and 3), real phones, the server (not deployed).
- **Undo:** `git revert 919a1fb`. No migration; no server change.

## 2026-12-01 - Deployed 56715e6 on the server (by hand): Handball
- **What:** on the server: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js`
  (nothing new: Handball has no migration), `docker compose up -d`. No Redis flush (new sport).
- **Why:** the user wants Handball live for the event.
- **Checked:** the user says it works perfectly on the server. NOT checked: Handball with real scorer phones during a real match
  (part of the mock event, PRE_EVENT_TESTS test 5); the knockout tie rule is still a placeholder (winner buttons).
- **Undo:** delete any Handball matches in the admin panel (after a backup), then `git checkout e9c4bba` (or revert the 3 Handball
  commits), `docker compose build`, `docker compose up -d`. No migration to undo.

## 2026-12-01 - Pushed e9c4bba..56715e6 (Handball); all 4 CI jobs green
- **What:** `git push` (asked by the user) of `f9496c8`, `fb02732` (changelog only) and the Handball commits `91b3478`, `a200dfe`, `56715e6`.
  NOT deployed yet.
- **Why:** the user asked to push Handball and how to deploy it.
- **Checked:** GitHub Actions run 46704872742: unit, integration, image, e2e all green.
- **Undo:** see the Handball entries below (`git revert` the 3 commits). No migration.

## 2026-12-01 - New sport: Handball, part 3 of 3 (match page + browser test + docs)
- **What:** student match page (`public/match.html`, `js/match.js`, `js/match-logic.js`, `css/match.css`): score, the half,
  HALF TIME / FULL TIME banners, "ECE plays short: 6 on court" and each 2-minute suspension with a countdown (redrawn every second
  only while one runs, stopped at half time, corrected with the server time from the Date header of /api/match), the cards list
  newest first (blue mark for 2 minutes), a pop-up for a NEW 2 MINUTES / RED CARD (goals only flash the score), screen-reader sentence.
  New browser test `e2e/scorer-handball.spec.js` (admin form -> scorer on a 360 px phone -> student page). PROJECT_CONTEXT.md section 6.
- **Why:** last part of the Handball plan (user's rules of 2026-12-01).
- **Checked:** `node test.js` -> All tests passed (new handballLines / handballPop cases). `npx playwright test` (throwaway test
  DB): 83 passed, 1 failed = `e2e/reconnect.spec.js` (the known timing flake); run alone with `--repeat-each=5` -> 5 passed.
  `node test-integration.js` passed in part 1. NOT checked: real phones, a real match next to the referee's clock (the countdown
  is approximate: it does not stop for team timeouts), the server (not deployed).
- **Undo:** `git revert <this commit>` (and parts 2 and 1 for the whole sport). No migration; no server change yet.

## 2026-12-01 - New sport: Handball, part 2 of 3 (admin form + scorer page)
- **What:** admin form: "Handball" in the sport list, a settings box (2 x 15 min, warning rule, tie rule) and a warning when the
  category is not Boys / Girls. Scorer page (`public/scorer.html`): THROW-OFF, GOAL +1 and CARD under each team (full names),
  card form WARNING / 2 MIN / RED + shirt number + optional name; the summary says when a card counts as 2 MIN (warning limit)
  or RED (3rd 2 MIN), also counting cards still waiting on the phone; a disqualified player gets no SAVE. END HALF asks and says what
  happens (goals waiting on the phone counted). Level knockout: winner buttons (referee / Sports Committee). Fix a mistake = remove
  list. The 2-minute countdown and "On court: CSE 6" tick every second; the phone uses the server time (Date header of
  /api/my-matches), so a wrong phone clock does not matter. No START MATCH for handball (THROW-OFF does it).
- **Why:** part 2 of the Handball plan (user's rules of 2026-12-01).
- **Checked:** `node test.js` -> All tests passed (new scorer page section 13: forms, warning limit, countdown, half time stop,
  server clock, END HALF texts, tie winner, remove, reset on match change). NOT checked yet: a real browser / phone (e2e comes in part 3).
- **Undo:** `git revert 919a1fb`. Nothing on the server or in the database.

## 2026-12-01 - New sport: Handball, part 1 of 3 (engine + server; no pages yet)
- **What:** new `engines/handball.js` (IHF + college rules 1-9): THROW-OFF / END HALF (2 x 15 min, shown only), +1 goals, cards
  (warning, 2 min, red) with shirt number 1-999 + optional name, "remove" a wrong goal or card, walkover. Rule 7: one warning per
  player and three per team; a warning beyond that counts as a 2-minute suspension. IHF 16:6: the 3rd 2 min of a player = red.
  Red = disqualified, team short for 2 minutes. Suspension time runs only while a half is played; the state has what is left
  (`suspensions`, `onCourtA/B`, `clockAt`, `clockRunning`). Level group match = draw; level KNOCKOUT match = the scorer enters
  the winner (placeholder: the college tie rule is not decided yet). Registered in `engines/index.js`; admin.js (Boys/Girls only,
  config from the stage, prefix hb), add-match.js, standings.js label, audit.js words; START MATCH refused (THROW-OFF does it).
  `server.js` now also reads `created_at` of the events (other engines ignore it). No migration: all event types already exist.
- **Why:** the user wants Handball for the college event (rules pasted 2026-12-01). User's choices: warning limit -> 2 min
  automatically, countdown on the pages; tie rule "remind me later".
- **Checked:** `node test.js` -> All tests passed (new test-handball.js + admin + history cases). `node test-integration.js`
  (throwaway test DB) -> All integration tests passed, new case 9h. NOT checked: admin form, scorer page, match page (parts 2 and 3).
- **Undo:** `git revert 919a1fb`. No migration to undo. No handball match can exist yet (the admin form has no option).

## 2026-12-01 - Deployed e9c4bba on the server (by hand): Badminton
- **What:** deploy of `e9c4bba` by the user on the server (backup, `git pull`, `docker compose build`, `migrate.js` (nothing new), `docker compose up -d`). No Redis flush.
- **Checked:** the user reports it works fine. (Claude did not see the server output.)
- **NOT checked:** Badminton with real scorer phones during a real match (part of the mock event, PRE_EVENT_TESTS test 5).
- **Undo:** delete any Badminton matches in the admin panel (after a backup), then `git revert e9c4bba`, `docker compose build`, `docker compose up -d`. No migration to undo.

## 2026-12-01 - Pushed 5944456..e9c4bba (Badminton); all 4 CI jobs green
- **What:** `git push` (asked by the user) of `e0b70fc`, `9b1e145` (changelog only) and `e9c4bba` (new sport Badminton). The user confirmed the cap of 21 before the commit. NOT deployed yet.
- **Checked:** GitHub Actions run 46693211401 for `e9c4bba`: success; `unit`, `integration`, `image` and `e2e` all green (read from the GitHub API).
- **Next (by hand, when the user decides):** deploy the usual way. No migration (`migrate.js` should apply nothing new). No Redis flush.
- **Undo:** see the Badminton entry below.

## 2026-12-01 - New sport: Badminton (singles, best of 3 games to 15)
- **What:** new sport `badminton` for Boys, Girls, Male Faculty and Female Faculty (Mix is refused). College rule, not editable: best of 3 games, a game is won at 15 points with a lead of 2, with a cap at 21 (20-20 -> the first to 21 wins). Before the first point the scorer must pick **who serves first** (stored as a `toss` event with `{server}`; the server refuses a point before it). After that the rally winner serves, and the game winner serves first in the next game. The scorer page and the match page show who serves. Walkover / retired buttons ("Finish: X wins"). The admin form says "Player A / Player B (name + institute)"; pools go in the Competition box (e.g. "Badminton Pool A"). On the scorer page the badminton buttons show full names that wrap (never cut off on a 360 px phone). **No migration** (toss, point, finish, start are already allowed). Files: `engines/badminton.js` (new), `engines/index.js`, `admin.js`, `audit.js` ("First serve: X" in the history), `standings.js`, `add-match.js`, `public/admin.html`, `public/js/admin.js`, `public/css/admin.css`, `public/scorer.html`, `public/js/match.js`, `public/js/match-logic.js`, `PROJECT_CONTEXT.md`; tests `test-badminton.js` (new, called from `test.js`), `test-scorer-page.js`, `e2e/scorer-badminton.spec.js` (new), `e2e/admin.spec.js`.
- **Why:** the user wants Badminton for the college event (rules: individual event, pools A-E, best of 3, games of 15, international rules). User's choices: win by 2 with cap 21 (confirmed by the user), game 3 also to 15, "Name (Institute)" in the team boxes, show who serves, walkover button, the scorer picks the first server.
- **Checked:** `node test.js` -> All tests passed (new badminton tests: 15-13, 14-14 -> 16-14, 20-20 -> 21-20 cap, 2-0 and 2-1, deciding game, server rules incl. new game, point before the pick refused, pick twice refused, UNDO of the pick, walkover / retired, points table per pool, history text, page sentences, 400 random matches against a simple model; scorer page: serve box, offline serving, walkover). `node test-integration.js` -> All integration tests passed. `npx playwright test` -> 83 passed, including the new badminton test (admin form + Mix refused, server refuses an early point, 360 px phone: buttons not cut off and tall enough, serving follows the rally, UNDO, 15-13 + 15-0, student page + home card).
- **NOT checked:** a real phone; the server (not deployed).
- **Undo:** delete any Badminton matches in the admin panel (after a backup), then `git revert <this commit>`. No migration to undo.

## 2026-12-01 - Deployed 5944456 on the server (by hand): START MATCH + Valorant/BGMI
- **What:** deploy of `2953571` + `5944456` by the user on the server (backup, `git pull`, `docker compose build`, `migrate.js` (011_start.sql and 012_stream_link.sql), `docker compose up -d`). No Redis flush.
- **Checked:** the user reports everything works perfectly. (Claude did not see the server output.)
- **NOT checked:** START MATCH with real scorer phones during a real match, and a real YouTube live stream during the event (part of the mock event, PRE_EVENT_TESTS test 5).
- **Undo:** delete any Valorant / BGMI matches in the admin panel and run `DELETE FROM events WHERE type = 'start';` (after a backup), then `git revert 5944456 2953571`, `docker compose build`, `docker compose up -d`. Leave migrations 011 and 012 applied.

## 2026-12-01 - Pushed f12ac3e..5944456 (START MATCH + Valorant/BGMI); all 4 CI jobs green
- **What:** `git push` of `2953571` (START MATCH + "Starting soon", migration 011) and `5944456` (Valorant / BGMI live link, migration 012). NOT deployed yet.
- **Checked:** GitHub Actions run 46677873720 for `5944456`: success; `unit`, `integration`, `image` and `e2e` all green (read from the GitHub API).
- **Next (by hand, when the user decides):** deploy. `migrate.js` must apply BOTH 011_start.sql and 012_stream_link.sql before `docker compose up -d`. No Redis flush.
- **Undo:** see the two entries below.

## 2026-12-01 - New sports Valorant and BGMI: YouTube live link only
- **What:** two new sports, `valorant` and `bgmi`, with no scorer and no score. The admin creates the match in the admin panel with a **YouTube live link** (new column `matches.stream_url`, migration `012_stream_link.sql`) and a start time (required). Students see it as **LIVE** from the start time (by the clock) until the admin **deletes** the match. The home card says "Watch live on YouTube". The match page shows only a "Watch live on YouTube" button that opens YouTube (no video inside our page, so the CSP is unchanged). Before the start time it shows UPCOMING. Boys only. The link can be edited. It is checked on the server (`engines/stream.js checkStreamUrl`: https, youtube.com / www.youtube.com / m.youtube.com / youtu.be only, no user/password/port, at most 300 characters) and again in the page (`MatchLogic.safeStreamUrl`). Every scoring action, START MATCH and UNDO is refused for these matches. Any scorer assignment is removed. They never count in the points table. Scorer page: an admin who opens one sees "Live stream only: no scoring" and no buttons. `add-match.js` refuses them (it has no link option). Files: `migrations/012_stream_link.sql`, `engines/stream.js` (new), `engines/index.js`, `engine.js`, `admin.js`, `server.js` (/api/match/:id has `streamUrl`), `home.js`, `standings.js` (names "Valorant", "BGMI"), `add-match.js`, `public/admin.html`, `public/js/admin.js`, `public/css/admin.css`, `public/match.html`, `public/js/match.js`, `public/js/match-logic.js`, `public/css/match.css`, `public/scorer.html`, `PROJECT_CONTEXT.md`; tests in `test.js`, `test-scorer-page.js`, `test-integration.js` (case 9g), `e2e/stream.spec.js` (new).
- **Why:** the user wants Valorant and BGMI on the site as a live-stream link only. User's choices: LIVE ends when the admin deletes the match; a button that opens YouTube (no embed); the link may be edited; Boys only.
- **Checked:** `node test.js` -> All tests passed (link check with 20 bad links, status by clock, no scoring, admin form rules, page pill). `node test-integration.js` (test database) -> All integration tests passed, including 9g (admin API create/edit/delete, wrong link and Girls refused, scorers removed, home LIVE then upcoming after a time change, all scoring refused). `npx playwright test` -> 82 passed, including the new stream test (admin form, LIVE card, match page button with the right link, `target=_blank`, `rel=noopener noreferrer`, board stays hidden, delete).
- **Checked by the user:** tried it on the laptop and reports it works perfectly.
- **NOT checked:** a real YouTube live link opening the YouTube app on a real phone; the server (not deployed).
- **Deploy (when the user decides):** the usual order. `migrate.js` must print "applied 012_stream_link.sql" (and 011 if START MATCH is not deployed yet) BEFORE `docker compose up -d`. No Redis flush needed.
- **Undo:** before commit: `git restore .` and delete `migrations/012_stream_link.sql`, `engines/stream.js`, `e2e/stream.spec.js`. After deploy: delete the Valorant / BGMI matches in the admin panel first, then `git revert <commit>`, `docker compose build`, `docker compose up -d`. Leave migration 012 applied (an unused column does no harm).

## 2026-12-01 - START MATCH button (optional) + "Starting soon" on the home page (committed, NOT pushed, NOT deployed)
- **What:** (A) The scorer page has an optional **START MATCH** button before the first entry. It works for every sport except cricket (the toss does this) and football (KICK-OFF does this). It saves a new entry type `start` (migration `011_start.sql`, which adds 'start' to the events type list). Students then see the match as LIVE (0-0). It never changes a score: `engine.js scoringEvents()` removes it before any sport engine runs (server.js buildState, admin.js matchIsLive, audit.js). The server refuses it after the first entry ("match already started"), for cricket ("record the toss to start") and for football ("press KICK-OFF to start"). UNDO takes it back like any other entry. The state has a new field `started` (false = nothing counts yet). (C) On the home page a match whose start time has passed but has nothing entered yet shows **STARTING SOON** (new status `soon`, orange). The Live tab lists it under "Starting soon". It is never shown as LIVE by the clock alone, and it never changes by itself (if a match never happens, the admin deletes or moves it). Everything undone again = back to soon/upcoming. The match page pill says **NOT STARTED YET** until the scorer begins. While a match is "soon", home pages ask every 15 s (like live), not every 60 s. Files: `migrations/011_start.sql`, `engine.js`, `server.js`, `admin.js`, `audit.js`, `home.js`, `public/js/home.js`, `public/css/home.css`, `public/js/match-logic.js`, `public/js/match.js`, `public/css/match.css`, `public/scorer.html`, tests in `test.js`, `test-scorer-page.js`, `test-integration.js` (case 9f).
- **Why:** before this, a match became LIVE only at its first score, so students could not tell whether a 6:55 pm match had started. The user chose A + C, START optional (if the button had a bug, scoring still works without it), undo by the scorer's normal UNDO, no automatic change after a long wait.
- **Checked:** `node test.js` -> All tests passed. `node test-integration.js` (throwaway test database, port 55432) -> All integration tests passed, including the new 9f (START stored, refused twice, UNDO, home page soon -> live -> soon, cricket refused). `npx playwright test` -> 81 passed. The first e2e run had 1 failure (wide-screen) caused by a match with a start time that case 9f left in the shared test database. 9f now deletes its match, the leftover row was removed from the TEST database only, and the rerun passed 81/81.
- **Checked by the user:** tried it on the laptop and reports it works perfectly.
- **NOT checked:** on a real scorer phone and on the server (not pushed, not deployed).
- **Notes:** a START pressed and undone still counts as "scoring began" for the admin (settings locked, delete needs DELETE, scorer delete refused), the same as a point that was undone. The removed bracket work on branch `backup-brackets` also used the number 011 (`011_brackets.sql`): if it is ever brought back, renumber it.
- **Deploy (when the user decides):** the usual order: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (must print "applied 011_start.sql"), `docker compose up -d`. The migration must run BEFORE `up -d`. No Redis flush needed: an old cached state has no `started` and is shown as before (LIVE).
- **Undo:** before commit: `git restore .` and delete `migrations/011_start.sql`. After deploy: take a backup, then delete the START rows first (the old code would hand them to the sport engines): `DELETE FROM events WHERE type = 'start';`, then `git revert <commit>`, `docker compose build`, `docker compose up -d`. Leave migration 011 applied (never edit or remove an applied one; the extra allowed type does no harm).

## 2026-12-01 - Tournament brackets (Valorant) built, then REMOVED at the user's request (never pushed)
- **What:** the bracket feature (5 local commits a5f25c4..d35583a: migration 011, brackets API, admin Brackets tab with logos, scorer page, student page, home Brackets tab) was removed from `main` with `git reset --hard 26b4fb3`. It was never pushed and never deployed: GitHub and the server never had it. A copy is kept on the local branch `backup-brackets` (delete it with `git branch -D backup-brackets`).
- **Why:** the user decided they do not want the Valorant bracket.
- **Laptop database (by hand, user said yes):** the user had run migration 011 on the laptop. The 4 tables `brackets`, `bracket_teams`, `bracket_scorers`, `bracket_events` were dropped and the `011_brackets.sql` row removed from `schema_migrations` (one transaction; a script that refuses anything but localhost; host checked: localhost). After: 0 bracket tables. Server database: never had them.
- **Checked:** `node test.js` after the removal -> All tests passed (exit 0). The Tug of War work (d102844) and its 2 changelog commits are unchanged.
- **Undo:** `git reset --hard backup-brackets` (brings the 5 commits back, then this entry would need updating).

## 2026-12-01 - Deployed d102844 on the server (by hand): Tug of War
- **What:** deploy of `d102844` by the user on the server (backup, `git pull`, `docker compose build`, `migrate.js` (no new migration), `docker compose up -d`). No Redis flush.
- **Checked:** the user reports it is deployed and works fine. (Claude did not see the server output.)
- **NOT checked:** a full Tug of War match with real scorer phones (part of the mock event, PRE_EVENT_TESTS test 5).
- **Undo:** delete any Tug of War matches in the admin panel first, then `git revert d102844`, `docker compose build`, `docker compose up -d`.

## 2026-12-01 - Pushed 8345a75..d102844 (Tug of War + 2 changelog commits); all 4 CI jobs green
- **What:** `git push` of `3c141cc`, `897c64c` (changelog: SSH rule, CloudWatch alarm) and `d102844` (Tug of War). NOT deployed yet.
- **Checked:** GitHub Actions run 46642656941 for `d102844`: success; `unit`, `integration`, `image` and `e2e` all green (read from the GitHub API).
- **Next (by hand, when the user decides):** deploy at a quiet time: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (nothing new: "up to date"), `docker compose up -d`. No Redis flush.
- **Undo:** see the entry below.

## 2026-12-01 - New sport: Tug of War (best of 3 pulls, every category)
- **What:** new engine `engines/tugOfWar.js` (sport key `tug_of_war`, match ids `tw-...`). Rules: best of 3 pulls for Boys, Girls, Male Faculty, Female Faculty and Mix, every stage; first to 2 pulls wins; no draws. The scorer taps the team that WON each pull (a `point` event with `data.pull` = 1, 2 or 3; the server refuses a pull number that is already recorded, so a double tap or a second scorer can never count a pull twice). `finish {winner}` = walkover (before pull 1) or referee decision (after a pull). Points table: win 2 / loss 0, difference = pulls. Wired into: `engines/index.js`, `admin.js` (id prefix), `standings.js` (label "Tug of War"), `audit.js` ("Pull 2 won by CSE"), `add-match.js`, admin form (`public/admin.html`, `public/js/admin.js`, `public/css/admin.css`: sport option + rule text), scorer page (`public/scorer.html`: two big buttons with full team names, a question before each pull, 1.5 s lock after a tap, pull number follows entries waiting offline, Finish buttons), match page (`public/js/match.js`, `public/js/match-logic.js`: pulls big, "Pull 2 of 3" / "Deciding pull", who won each pull, a pop-up "CSE WIN PULL 2!"). `public/queue.js`: `pending()` now also copies `team` (the scorer page counts waiting pulls by team; other sports ignore it). **No migration** (uses the existing `point` and `finish` event types), no Redis flush needed.
- **Why:** the user asked for Tug of War with its own engine and the college rule (best of 3) for all 5 categories.
- **Also fixed (found by the new e2e test, old bugs for EVERY sport):** on a 360 px phone a long match name made the scorer page 551 px wide (the match list `<select>` had no width limit) -> `public/scorer.html` `#match { max-width: 100% }`; on the student home page a long sport name in the list ("E2E Tug ... (Female Faculty)") pushed "Updated just now" off the screen (377 px) -> `public/css/home.css` the list may shrink (`.bar select { min-width: 0 }`).
- **Checked:** `node test.js` -> All tests passed (new `test-tug-of-war.js`: rules, double tap / old pull refused, walkover, referee decision, undo, headline, points table per category, admin history, match page sentence and pop-up, 500 random matches; new scorer-page block in `test-scorer-page.js`). Playwright e2e: **81 passed** (all, including the new `e2e/scorer-tug-of-war.spec.js`: admin form creates a Female Faculty semi final, scorer on a 360 px phone with long team names, a second scorer's pull 1 refused, UNDO, 2-1 result, student page live + pop-up, Results card, no sideways scrolling). `node test-integration.js` -> All integration tests passed. NOT done: a test on a real phone; the Node 22.23 run (CI does it); not committed, not pushed, not deployed.
- **Undo:** before deploy: `git checkout -- .` and delete the 3 new files. After deploy: `git revert <commit>`, `docker compose build`, `docker compose up -d` (delete any tug of war matches first in the admin panel; old ones would show "unknown sport").

## 2026-12-01 - CloudWatch alarm (by hand): email when server CPU is above 80 % for 5 minutes
- **What:** in the AWS console (Mumbai), CloudWatch alarm `livescore-cpu-high`: EC2 `CPUUtilization`, Average, period 5 minutes, greater than 80, 1 of 1 datapoints; action: email through a new SNS topic `livescore-alerts` (subscription confirmed by the user). No email address written here.
- **Why:** an early warning for an attack, a stuck process or a much bigger crowd; at 10,000 students the server was at 40-50 % CPU (load tests 2026-11-28/29).
- **Checked:** test by the user: threshold set to 0.1 for a moment, the alarm went to "In alarm" and the email arrived; threshold set back to 80. (CloudShell could not be used: the account's verification was still in progress.) Claude did not see the console.
- **NOT done:** the optional second alarm on `StatusCheckFailed`.
- **When the email comes:** open the site; on the server `./scripts/watch-load.sh 5` and `docker stats --no-stream`; never block the college's own public IP.
- **Undo:** CloudWatch → Alarms → delete `livescore-cpu-high`; SNS → delete topic `livescore-alerts`.

## 2026-12-01 - AWS security group (by hand): SSH only from the owner's IP
- **What:** the user changed the inbound rule for port 22 (SSH) of the server's security group so that only their own IP may connect. Ports 80 and 443 stay open for everybody.
- **Why:** fewer ways in; part of the DDoS/safety steps (no CloudFront/WAF before the event; SQL already uses placeholders everywhere).
- **Checked:** the user reports it is done. (Claude did not see the console.)
- **Watch out:** if the owner's home or mobile IP changes, SSH stops working until the rule is updated in the AWS console (EC2 → Security groups → Inbound rules → My IP). The website is not affected.
- **Undo:** edit the SSH rule back to the earlier source.

## 2026-11-30 - Deployed 8345a75 on the server (by hand): home refresh 15 s
- **What:** deploy of `8345a75` by the user on the server (`./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose up -d`). No migration, no Redis flush.
- **Checked:** the user reports it is deployed and works. (Claude did not see the server output.)
- **NOT checked:** the server CPU saving (would show in the next load or spike test).
- **Undo:** `git revert 8345a75`, `docker compose build`, `docker compose up -d`.

## 2026-11-30 - Pushed 57f93e3..8345a75 (home refresh 15 s + docs); all 4 CI jobs green
- **What:** `git push` of `57f93e3`, `c9c056e`, `15d1bdc`, `8345a75` (`6b39978..8345a75`). NOT deployed yet.
- **Checked:** GitHub Actions run 46431348115 for `8345a75`: success; `unit`, `integration`, `image` and `e2e` all green (read from the GitHub API).
- **Next (by hand, when the user decides):** deploy at a quiet time: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose up -d`. No migration, no Redis flush.
- **Undo:** see the entry below.

## 2026-11-30 - Home page refresh while a match is live: 10 s -> 15 s
- **What:** `public/js/home-logic.js`: `LIVE_MS` 10000 -> 15000. So the student home page asks `/api/home` every 15 s (+-20 %, 12-18 s) while a match is live; 60 s when nothing is live (unchanged). The same number starts the back-off after errors: now 15, 30, then 60 s at most (was 10, 20, 40, 60). Tests: `test.js` (expected waits), `e2e/home-polling.spec.js` (expected waits, hidden-tab limit 13 s -> 19 s), a comment in `e2e/home-updates.spec.js`. `PROJECT_CONTEXT.md`: 15 s, and section 12 points to the real-server results. Server, scorer page, admin page, match page and database: unchanged.
- **Why:** the laptop CPU profile (2026-11-30) showed `/api/home` at 14-21 % of Node's work in calm times; one third fewer home requests is a safe, small saving. The user chose this (option B) and the gentler error back-off (15/30/60).
- **Checked:** laptop. `node test.js`: All tests passed. Throwaway test DB: the 12 home tests passed, then the full e2e suite: 80 passed (1.5 min).
- **NOT checked:** the server (not deployed); a real phone; how much CPU it saves on the server (only estimated, about 5-7 % of Node's work); that the updated tests fail on the old value (not tried).
- **Side effect:** home page scores can be up to about 21 s old (18 s wait + 3 s server cache) instead of about 15 s; the "Updated ... ago" line shows the real age. Open pages keep the old 10 s until they are reloaded.
- **Deploy (when the user decides, after push):** Ubuntu server, bash: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose up -d`. No migration, no Redis flush.
- **Undo:** `git revert <this commit>`, then build and `up -d` again; phones get 10 s on their next page load.

## 2026-11-30 - Spike test on the real server (by hand): 10,000 students with --spike
- **What (by the user, 2026-11-29 ~18:35 UTC):** `docs/PRE_EVENT_TESTS.md` test 4. Two load machines, each `loadtest-real-fixed.js --users 5000 --ramp 240 --hold 300 --scorers 5 --procs 4 --spike` (40% of each machine's students arrive within 15 s). Server watched with `watch-load.sh` and the fixed CPU log. Docs: status row in `docs/PRE_EVENT_TESTS.md`.
- **Why:** check what happens when everybody opens the site at once (a final starts).
- **Checked (user's output, read by Claude):** web errors 0.00%, home p95 17-18 ms, p99 71-81 ms (no spike: 28 ms), score p95 63 ms, slowest 169 ms, missed updates 0.00%, scorer rejects/timeouts 0. Failed first connects 0.44% / 0.52% (no spike: 0%). Unexpected drops 0.88% / 1.10% (34 + 42; machine 2 FAILED the 1% check; no spike: 0). CPU at the spike (18:35:39-18:36:00 UTC): `app` up to 109%, 95%, 93%, 88% and `caddy` up to 107%, 93%, 85% at the same moments, so both cores were full for about 20 s. During the hold: whole server 41-51% CPU, about 2,690 MB used, about 1,120 MB available, swap 0. Load machines: "not overloaded" FAILED again (pauses 701 / 525 ms at 47% CPU).
- **Meaning:** the server survives a 10,000 spike without errors or lost scores, but it is at its CPU limit during the spike; a few phones need a second try or reconnect by themselves. Not shown: whether the drops came from the full server CPU or from the load machine pauses (the timing points to the server CPU).
- **Undo:** nothing changed on the server (test matches deleted by the script).

## 2026-11-29 - Pre-event checks on the server (by hand): certificate and restore drills
- **What (by the user, on the server, read-only checks):** `docs/PRE_EVENT_TESTS.md` test 1 (certificate) and test 2 (restore drill). `./scripts/backup.sh` (new backup, copied to S3), `./scripts/restore-drill.sh` on it, and `./scripts/restore-drill.sh` on a backup downloaded from S3 through the AWS console and copied to the server with `scp` (removed afterwards).
  **Docs (this commit):** `docs/BACKUPS.md` section 7 gets step 3b (run `migrate.js` after a real restore); `docs/PRE_EVENT_TESTS.md` status updated.
- **Why:** prove HTTPS renews by itself and that backups (also the off-server copy) really restore.
- **Checked:**
  - Certificate: `notAfter` 2026-12-05 09:46 UTC; Caddy log shows "certificate renewed successfully" on 2026-11-28 18:45 UTC (during the 10,000-student test) and the next renewal window 2026-12-02 00:40-03:51 UTC. Caddy was stopped from 2026-11-28 19:06 to 2026-11-29 17:16 UTC: the user stopped the server on purpose (not a crash).
  - Restore drill, today's backup: PASS, backup = live (users 50, matches 9, match_scorers 9, events 173, migrations 10).
  - Restore drill, S3 copy from 2026-11-11: PASS (users 47, matches 7, events 63, migrations 4; lower than live, as expected for an older backup).
- **NOT checked:** certificate renewal after 2026-12-02 (step 3 of test 1); a real restore (`restore.sh`), which was not run on purpose. Note: restoring an OLD backup for real brings back an old schema, so `docker compose run --rm app node migrate.js` is needed after it (the backup from 11 Nov has 4 of 10 migrations).
- **Undo:** nothing changed on the server (the drill uses a scratch database that it deletes).

## 2026-11-29 - Load tests on the real server (2,000 / 5,000 / 10,000 students); docs updated
- **What (by hand, by the user, 2026-11-28):** load tests on the production server (`c7i-flex.large`, 2 vCPU, 4 GiB, 2 GiB swap) with `loadtest-real-fixed.js` from load machines in Mumbai (ap-south-1), at a quiet time. 2,000: one machine `--procs 3`. 5,000: one machine. 10,000: two load machines (`m7i-flex.large` or `c7i-flex.large`) with `--users 5000 --ramp 240 --hold 300 --scorers 5 --procs 4` each, started together. Server watched with `./scripts/watch-load.sh 5` and a `docker stats` loop. Test matches (competition LOADTEST) were deleted by the script; load machines to be terminated by the user.
  **Docs (this commit):** `docs/ARCHITECTURE.md` section 9 (measured results), `docs/ROADMAP.md` (load-test rows), new `docs/PRE_EVENT_TESTS.md` (the tests still to do and what to re-run after adding a new sport).
- **Why:** the 10,000-student number was only calculated; the user wanted to know if the real server holds it.
- **Checked (numbers from the user's terminal output, read by Claude):**
  - 2,000: all 9 checks PASS; errors 0.00%, home p95 5 ms, score to phones p95 15 ms, slowest 22 ms.
  - 5,000: server checks PASS (errors 0.00%, home p95 7 ms, score p95 23 ms, slowest 52 ms); the "load machine not overloaded" check FAILED (test machine paused 611 ms at 51% CPU). Server: CPU 21-25% (both cores), memory used about 1,705 MB, available about 2,105 MB.
  - 10,000 (two machines): server checks PASS on both (errors 0.00% / 0.03%, home p95 10 ms, p99 28-29 ms, score p95 47-51 ms, slowest 145 ms, 0 drops, 0 scorer rejects or timeouts, about 195,000 score updates delivered); "load machine" check FAILED on both (pauses 624 / 637 ms at 35-40% CPU, a test-tool limit). Server: CPU 40-50% (both cores), memory used about 2,660 MB, available about 1,150 MB, swap 0 MB used. Caddy about 1.8 GiB, app about 290 MiB.
  - After the tests: idle memory used 761 MB, available 3,049 MB; Caddy back to 127 MiB by itself (same container, no restart).
- **NOT checked:** exact peak `app` CPU at 10,000 (the CPU-log command Claude gave put the time on the `app` line only, so the sort read the wrong column); `--spike`; a long run; a restart under load; real phones; sports other than cricket under load. See `docs/PRE_EVENT_TESTS.md`.
- **Undo:** nothing to undo on the server (test data was deleted). Docs: `git revert <this commit>`.

## 2026-11-28 - PROJECT_CONTEXT: football is live; table points stay 2/1/0
- **What:** `PROJECT_CONTEXT.md` only: "Last updated" line, status (football live on the server since 2026-11-28, migration 010), to-do (one practice football match with a real scorer phone instead of "deploy football"), football points line (user chose to keep win 2 / draw 1 / loss 0; 3/1/0 skipped for now).
- **Why:** football was deployed and the user decided about the points.
- **Checked:** read the changed lines; no code changed.
- **Undo:** `git revert 919a1fb`.

## 2026-11-28 - Deployed football on the server (by hand): migration 010
- **What:** deploy of `199876c` by the user on the server (backup, `git pull`, `docker compose build`, `migrate.js` for 010_football.sql, `docker compose up -d`).
- **Checked:** the user reports it is deployed and "everything works perfectly". (Claude did not see the server output.)
- **NOT checked:** a full football match with a real scorer phone during the event.
- **Undo:** `git checkout 3db62ee` (or revert `199876c`, `893314e`, `945d284`), `docker compose build`, `docker compose up -d`. Migration 010 can stay (it only allows more event types). Not during a live football match.

## 2026-11-28 - Football (945d284, 893314e, 199876c) pushed; all 4 CI jobs green
- **What:** `git push` of `945d284`, `893314e`, `199876c` (`3db62ee..199876c`). NOT deployed yet.
- **Checked:** GitHub Actions run 46137362879 for `199876c`: success; `unit`, `integration`, `image` and `e2e` all green (job results read from the GitHub API).
- **Next (by hand, when the user decides):** deploy WITH a migration: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (must print "applied 010_football.sql"), `docker compose up -d`; hard reload; scorers reload the scorer page.
- **Undo:** see the entries below (revert the 3 football commits; migration 010 can stay).

## 2026-11-28 - Football 3/3: the students' match page feels live
- **What:** `public/js/match-logic.js`: `footballLines(s)` (the half and format, "HT 0-1 · FT 1-1 · ET HT · AET" line, banner: Kick-off soon / HALF TIME / FULL TIME level / PENALTY SHOOTOUT, "PENALTY TO CSE!", scorers per team "#9 Rahul", "#7 (fk)", "(og)", "(pen)", every goal / penalty / card newest first, shootout rows), `footballPop(prev, next)` (the newest NEW moment by seq: "GOAL! CSE #9 Rahul · 1-0", OWN GOAL!, FREE-KICK GOAL!, PENALTY GOAL!, PENALTY SAVED!, PENALTY MISSED!, RED CARD!, Yellow card, shootout "ECE SCORES! (penalty 2)" / "SAVED! ..." + "... WIN ON PENALTIES!"; nothing on page open, for a resent state, an UNDO or a removed goal), screen-reader sentence for football. `public/match.html` + `public/js/match.js` + `public/css/match.css`: the pop-up box shared with kabaddi (6 s), a blinking "PENALTY TO CSE!" box, scorers under each team, the shootout as rows of marks (green = scored, X = saved/missed, empty = to come; with an aria-label), "Match events" with yellow/red card marks. No inline script (CSP unchanged). `PROJECT_CONTEXT.md`: football section, lists, status.
- **Why:** part 3 of the football plan: students must feel the match live (user's wish).
- **Checked:** laptop. `node test.js`: All tests passed (new: footballLines for every phase, footballPop for every kind and for "nothing new" cases, the screen-reader sentence). Throwaway test DB: `npx playwright test` 74 passed (the football test now has a second 360 px phone as a student watching live: Kick-off soon, FREE-KICK GOAL! pop-up and scorer under the team, PENALTY TO ... box then PENALTY SAVED!, RED CARD! and the red mark, the removed goal disappears, HALF TIME + "HT 0-1", FULL TIME level, the shootout marks, "... WIN ON PENALTIES!", the result, no sideways scrolling; csp.spec still passes). Screenshots light and dark looked at by Claude.
  New `e2e/football-edge-cases.spec.js` (the scorer test list given to the user, scorer + student phone, 6 tests): kick-off first; goal, own goal, penalty saved, red card, remove, double END, card at half time, draw; knockout extra time (only extra-time goals removable), level after extra time = shootout only, 3-kick early end, double tap on a kick; sudden death 3-3 -> 4-3; wrong shirts / names / missing colour refused on the phone AND by the server; a scored penalty needs the shirt; UNDO with no pop-up; offline order + waiting after END 2nd half; reload while a penalty waits; walkover. Full suite: 80 passed. Then (user's wish) shirt numbers go up to 999 (was 99): `engines/football.js` SHIRT_MAX 999, scorer page box 3 characters and the same check; tests updated (999 accepted, 0 / 000 / 1000 refused by the phone and the server). Stored data is not changed (old numbers 1-99 stay valid). The box takes 3 characters, so "1000" becomes "100" (the "Will send" line shows it before SAVE). `reconnect.spec.js` (not football) failed once in a mixed run, then passed 5/5 alone and in the same mixed run again: the known timing flake.
- **NOT checked:** a real phone; the server (migration 010 not applied there).
- **Deploy (when the user decides, after push):** Ubuntu server, bash: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (must print "applied 010_football.sql"), `docker compose up -d` (do not forget this one), hard reload; scorers reload the scorer page. No Redis flush needed (new sport only).
- **Undo:** `git revert <this commit>` (the match page then shows only the football score); parts 1-2 can stay.

## 2026-11-28 - Football 2/3: admin form + scorer page (360 px)
- **What:** `public/admin.html`, `public/js/admin.js`, `public/css/admin.css`: sport "Football", hint "College rule: 6-a-side, 2 halves of 15 minutes" (Girls 5 / 7), warning for other categories, match list shows "6-a-side, 2 x 15 min". `public/scorer.html` football screen: score, half, HALF TIME / FULL TIME banner, "PENALTY TO ..." line, halves, last goals. Buttons: KICK-OFF (each half), GOAL / PENALTY / CARD under each team (full name above), a small form (goal kind normal / free kick / own goal; SCORED / SAVED / MISSED; YELLOW / RED; shirt number 1-99, optional name up to 20) with a "Will send: ..." line and SAVE (closes at once, so a double tap sends once). PENALTY sends "penalty started" at once (students see it), "Cancel penalty" takes it away; a penalty started on another phone opens its form. END HALF asks first and says what happens (half time, draw, win, extra time or shootout). Level knockout: EXTRA TIME, or PENALTY SHOOTOUT (3 or 5 kicks, who kicks first). Shootout: "Next kick: <team>" in its colour, SCORED / SAVED / MISSED; the buttons lock for 1.5 s after a kick (a double tap would otherwise become the OTHER team's kick). "Fix a mistake" lists what the server still allows to remove (asks first). The phone follows its own waiting entries (kick-off, end half, extra time, kicks); when only the server can know what comes next (end of the 2nd half, a decided shootout) the buttons wait for it. `public/queue.js`: `pending()` now also returns a copy of each entry's data (football needs the waiting kicks); `waitingItems()` in the scorer page.
- **Why:** part 2 of the football plan. Found while testing: the "Fix a mistake" button was 41 px tall (now 48); long team names broke inside the shootout buttons (now the team is a coloured line above short buttons); a saved penalty could re-open its form from the old state (fixed: the phone remembers it handled that penalty).
- **Checked:** laptop. `node test.js`: All tests passed (new scorer-page section 12: kick-off, every form and its errors, own goal, penalty start/cancel/picked up, card colour required, remove list, END HALF questions, double taps, extra time, shootout turn and lock, offline order with half numbers, match change; queue `pending()` data copy). Throwaway test DB: `npx playwright test` 74 passed (new: `e2e/scorer-football.spec.js` at 360 px with long names: every button fits and is 44+ px, goal with name stored cleaned, penalty, red card, remove, END 1st HALF refused twice, level semi final -> 3-kick shootout, double tap ignored, winner; `admin.spec.js` football hints and Mix refused). Screenshots at 360 px looked at by Claude.
- **NOT checked:** a real phone; the students' match page for football (part 3: today it shows nothing special); the server.
- **Undo:** `git revert <this commit>` (part 1 can stay: the server then accepts football but the scorer page has no football buttons).

## 2026-11-28 - Football 1/3: engine + server (goals, penalties, cards, extra time, shootout); migration 010
- **What:** new `engines/football.js` (+ one line in `engines/index.js`). College format (user): Boys 6-a-side 2 x 15 min, Girls 5-a-side 2 x 7 min, every stage the same, display only (no clock, no match minute). Events (team inside data): `period_start` (KICK-OFF of each half; goals and END HALF need it), `goal {team, kind normal|free_kick|own_goal, shirt 1-99, name?}`, `penalty_start {team}|{cancel}` (live "PENALTY!" banner; a normal undoable entry), `penalty {team, outcome scored|saved|missed, shirt?, name?}` (scored = goal kind penalty), `card {team, color yellow|red, shirt, name?}` (shown only, nothing automatic), `end_period {period 1..4}` (double press refused), `extra_time`, `shootout_start {kicks 3|5, first}`, `kick {team, outcome}` (in turn; ends by itself: early when one side cannot catch up, then sudden death), `remove {seq}` (take out a wrong goal/penalty of the same phase, or any card; never at a level full time or in the shootout), `finish {winner}` (walkover). Group level = draw; knockout level = the scorer chooses extra time or the shootout; level after extra time = shootout. State: goals (player, kind, half, score after), cards, penalties, highlights (pop-ups), penaltyNow, breakNow (half_time | extra_time_half_time | full_time), shootout {A, B, next, suddenDeath, scoreA, scoreB}, removable, resultText ("Team B won 4-3 on penalties (2-2)", "... after extra time", "Draw 1-1"). New `migrations/010_football.sql` (9 more event types). `admin.js`: football only for Boys/Girls, settings from the category + stage (the page cannot change them), group <-> knockout locked after scoring, `footballFormat` for the form. `standings.js` label "Football" (points stay win 2 / draw 1 / loss 0: user decides 3/1/0 later). `audit.js` words ("GOAL CSE #9 Rahul (free kick)", "Shootout kick ECE: saved"). `add-match.js` accepts football.
- **Why:** the user wants football that feels live (scorer, penalties, cards, shootout). Rules checked in the IFAB Laws (Law 3, 7, 10); the user's answers replace them where they differ. KICK-OFF was added during the build (not in the plan): without it the HALF TIME banner would stay up for a goalless 2nd half.
- **Checked:** laptop. `node test.js`: All tests passed (new `test-football.js`: every action and error, double END HALF, draw vs decision, extra time, shootout early end with 3 and 5 kicks, sudden death, wrong kicker, remove rules, UNDO of each kind, broken rows, points table, 400 random matches checking score == goals listed and halves add up; admin parse rules; history words with seq as text like Postgres). Throwaway test DB: `npm run test:integration` all passed (new 9e: every new type accepted after migration 010, cleaned data stored, remove with the real seq, knockout -> extra time -> shootout -> winner).
- **NOT checked:** the scorer page and the match page (parts 2 and 3, not built yet); the laptop's own database (010 not applied there); the server.
- **Undo:** `git revert 919a1fb`. Migration 010 can stay (it only allows more event types).

## 2026-11-28 - Deployed do-or-die + RAID STARTED on the server (by hand): migration 009
- **What:** deploy of `3cbc6bf` by the user on the server (backup, `git pull`, `docker compose build`, `migrate.js` for 009_raid_start.sql, `docker compose up -d`).
- **Checked:** the user reports it is deployed and "works fine". (Claude did not see the server output this time.)
- **NOT checked:** a full kabaddi match with do-or-die on a real scorer phone during an event.
- **Undo:** `git checkout 9f4593c` (or revert `3cbc6bf`), `docker compose build`, `docker compose up -d`. Migration 009 can stay. Not during a live kabaddi match (stored raid starts would become undoable with the old code).

## 2026-11-28 - Do-or-die + RAID STARTED (3cbc6bf) pushed; all 4 CI jobs green
- **What:** `git push` of `cabe708`, `3cbc6bf` (`9f4593c..3cbc6bf`). NOT deployed yet (the server runs `9f4593c`).
- **Checked:** GitHub Actions run 46128554321 for `3cbc6bf`: success; `unit`, `integration`, `image` and `e2e` all green (job results read from the GitHub API).
- **Next (by hand, when the user decides):** deploy WITH a migration: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (must print "applied 009_raid_start.sql"), `docker compose up -d`; hard reload; scorers reload the scorer page.
- **Undo:** see the entry below.

## 2026-11-28 - Kabaddi: do-or-die raid and RAID STARTED (live "raiding now"); migration 009
- **What:** `engines/kabaddi.js`: DO-OR-DIE (Pro Kabaddi rule; used at an AKFI-run 2026 event; NOT found in the AKFI text): after 2 empty raids in a row by a team (nobody scored; a caught raider is not empty), its next raid is do-or-die. Empty again = raider OUT, defenders +1 and one back (ALL OUT if he was the last), never a super tackle; a touch or a bonus saves it; a tackle is a normal tackle; per team; restarts every half. State: emptyRaidsA/B, doOrDieA/B, lastRaid.doOrDie/doOrDieOut, pointsBy.doOrDie, moments do_or_die / do_or_die_out. New event `raid_start{data:{team}|{cancel:true}}` -> state.raidingNow {team, doOrDie, superTackleChance, defenders}, ended by the raid, END HALF, a break or Cancel. New `migrations/009_raid_start.sql`. `engine.js`: `effectivePoints` never lets UNDO take back a `raid_start` (it takes back the newest other entry; other sports unchanged), new `canUndo()`; `server.js` uses it for "nothing to undo"; `audit.js` same rule + words ("Raid started: ECE", "Raid cancelled"). `public/scorer.html`: step 1 is now "Raid started" (the same tap sends raid_start at once; the same team again sends nothing), "Cancel raid", empty-raid line ("Empty raids: CSE 2 (next raid DO-OR-DIE) · ECE 1"), do-or-die summary ("DO-OR-DIE, no point: raider OUT, ECE +1"), a question before saving an empty do-or-die raid, a raid started on another phone is picked up; phone-side UNDO counting skips raid starts. Match page: a red "CSE RAIDING NOW" box (blinks; still with "reduce motion") with DO-OR-DIE RAID / SUPER TACKLE CHANCE (ECE 3 on court) badges, "DO-OR-DIE SUCCESS! CSE +2" / "DO-OR-DIE OUT! ECE +1" pop-ups and moments, "Do-or-die out" table row (only when used), screen-reader sentence "ECE raiding now, do-or-die raid.".
- **Why:** the user asked for the do-or-die raid and a live "raid started" with do-or-die and super tackle chance. User's choices: failed do-or-die = raider out + defenders +1 + one back; a bonus saves it; the count restarts at half time; RAID STARTED is the same tap as step 1; UNDO skips raid starts; moments for success and fail.
- **Checked:** laptop. `node test.js`: All tests passed (new: do-or-die rules, raid start, UNDO skipping raid starts (also for other sports: unchanged), 400 random games with raid starts and many empty raids checking after every event that do-or-die happens exactly when it should; history words; scorer page; match page). Throwaway test DB: `node test-integration.js` all passed (new 9d: raid_start stored after migration 009, "nothing to undo" with only a raid start, UNDO takes back the raid not the start, do-or-die out). `npx playwright test` 72 passed (kabaddi test now also: RAIDING NOW live on the student page, Cancel raid, 4 empty raids, the DO-OR-DIE badge, the question, DO-OR-DIE OUT pop-up and moment). Screenshots light and dark looked at by Claude.
- **NOT checked:** a real phone; the server (migration 009 not applied there).
- **Deploy (when the user decides):** `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (must print "applied 009_raid_start.sql"), `docker compose up -d` (do not forget this one), then hard reload; scorers reload the scorer page. An old open scorer page works (it sends no raid starts).
- **Undo:** `git revert <this commit>` and deploy. Migration 009 can stay. Stored raid starts are then ignored by the old engine, but the old effectivePoints would let UNDO take them back: avoid reverting during a live kabaddi match.

## 2026-11-28 - Deployed kabaddi on the server (by hand): migration 008
- **What:** deploy of `9f4593c` by the user on the server: `./scripts/backup.sh` (saved and copied to S3), `git pull` (`7196b5c..9f4593c`), `docker compose build`, `docker compose run --rm app node migrate.js`, then `docker compose up -d`.
- **Checked:** `migrate.js` printed "applied 008_kabaddi.sql", "Database is up to date". The user sees Kabaddi in the admin sport list in production.
- **Lesson:** right after migrate.js the admin page still had no Kabaddi: `docker compose up -d` had not been run yet, so the OLD app image was still running (build only makes the image; up -d replaces the running app). Then a hard reload (Ctrl+Shift+R).
- **NOT checked:** a full kabaddi match on the server with a real scorer phone.
- **Undo:** `git checkout 7196b5c` (or revert the kabaddi commits), `docker compose build`, `docker compose up -d`. Migration 008 can stay (it only allows 3 more event types).

## 2026-11-28 - Kabaddi (842529b, 6d69032, 9f4593c) pushed; all 4 CI jobs green
- **What:** `git push` of `d176a63`, `842529b`, `6d69032`, `9f4593c` (`7196b5c..9f4593c`). NOT deployed yet.
- **Checked:** GitHub Actions run 46123061772 for `9f4593c`: success; `unit`, `integration`, `image` and `e2e` all green (job results read from the GitHub API). The `reconnect` e2e test that failed once on the laptop passed on GitHub.
- **Next (by hand, when the user decides):** deploy WITH a migration: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (must print "applied 008_kabaddi.sql"), `docker compose up -d`; scorers reload the scorer page. Then one full kabaddi match on a real phone.
- **Undo:** see the three kabaddi entries below.

## 2026-11-28 - Kabaddi 3/3: match page that feels live
- **What:** `public/match.html`, `public/js/match.js`, `public/js/match-logic.js`, `public/css/match.css`: kabaddi board: score, the half now with its points, finished halves ("H1 3-1"), a banner (HALF TIME, "TIMEOUT: ECE", "BREAK: Rain delay", tie-break), players on court (number + dots drawn by CSS: the ● and ○ symbols have different sizes in phone fonts), a red danger line at 3 or fewer on court ("ECE: 3 on court - SUPER TACKLE on!", 1 left: "ALL OUT danger"), a "Points by type" table (Raid, Tackle, All out, Technical; Corrections only when used), "Big moments" with points (newest 6: "ALL OUT · CSE +2 · H1 · 10-0", "SUPER RAID · CSE +3 (2 out + bonus) ..."), and a big pop-up for 6 s when a NEW moment happens ("SUPER RAID + ALL OUT! CSE +7"; `MatchLogic.kabaddiPop`: none when the page opens, when the same state comes again, after UNDO, or for a normal raid; instant with "reduce motion"). Screen-reader sentence ("CSE 4, ECE 0. Half 1."). New `e2e/scorer-kabaddi.spec.js` (scorer page + match page together). `PROJECT_CONTEXT.md`: kabaddi section.
- **Why:** the user wants students to feel they watch at the ground; chose: pop-up, danger line, points by type, points in moments (not: who leads, timeouts used, last raid line).
- **Checked:** laptop. `node test.js`: All tests passed (match page texts, pop-up rules, danger, table, old saved states). Throwaway test DB: `npx playwright test` 72 passed: `e2e/scorer-kabaddi.spec.js` on a 360 px phone with very long team names: every raid-form button fully readable, >= 44 px, on screen, no sideways scroll; a raid, a caught raider, limits, END HALF 1 and a second scorer's END HALF 1 refused; a timeout and Break over live on the student page; no pop-up on opening; a live technical point pops up and is counted; UNDO brings no pop-up. `node test-integration.js` all passed. Screenshots at 360 px, light and dark, looked at by Claude.
- **Good to know:** one full e2e run had 1 failure in `e2e/reconnect.spec.js` (server stop/restart timing, not kabaddi); it passed 5 times alone and the next full run was 72/72. Watch it on GitHub.
- **NOT checked:** a real phone; the server.
- **Undo:** `git revert <this commit>` (the match page then shows a kabaddi match as a plain score).

## 2026-11-28 - Kabaddi 2/3: admin form and scorer page (raid form)
- **What:** `public/admin.html`, `public/js/admin.js`, `public/css/admin.css`: "Kabaddi" in the sport list, a settings box with the college half length from category + stage ("College rule: 2 halves of 15 minutes ...", warning for faculty/mix), "2 x 15 min" in the match list. `public/scorer.html`: kabaddi view (score, half, players on court, halves, break banner, last raid) and a raid form: 1. who raided (full team names), 2. raider safe / OUT, 3. defenders out 0-7, 4. bonus; a summary line ("CSE +3 (2 out + bonus)", "Raider OUT: ECE +2 SUPER TACKLE") and SAVE RAID (no pop-up; the form resets, so a double tap cannot save twice; no timer, so a fast next raid is never dropped). Impossible choices are closed from the last state (more out than on court, out when the raider is OUT, bonus with fewer than 6), but not while entries of the match still wait on the phone (it says so; the server checks). END HALF asks first, says what happens (half time / winner / draw / tie-break), sends the half number and counts presses still waiting (offline). Tie-break box (only the winner). Breaks: timeout per team (asks from the 3rd in a half), other text (same rule as the server), Break over. "Fix a mistake": technical +1, -1 point, players on court -1/+1 (each asks first). Walkover buttons with full names. Texts of waiting / rejected kabaddi entries. Tests: `test-scorer-page.js` section 11, `e2e/admin.spec.js` (kabaddi settings box).
- **Why:** the scorer's phone for kabaddi, phone friendly, learning from basketball (full names, confirm big actions, half number with END HALF, corrections).
- **Checked:** laptop. `node test.js`: All tests passed (raid form, limits, summaries, double tap, END HALF texts, offline END HALF counting + UNDO, tie-break, breaks, fixes, entry texts). `npx playwright test` (with commit 3/3): 72 passed.
- **Found and fixed while testing:** the 0.6 s double-tap timer copied from cricket silently dropped a fast second raid (removed); "Timeout Compute..." / "Finish: Computer ..." cut long names (now full names, wrapping).
- **NOT checked:** a real phone; the server.
- **Undo:** `git revert 919a1fb`.

## 2026-11-28 - Kabaddi 1/3: engine, migration 008, admin API rules, history words
- **What:** new `engines/kabaddi.js` (+1 line in `engines/index.js`). AKFI rules (checked on kabaddi.info "Rules of Matches") + the user's choices: 7 on court, 2 halves. Actions: `raid{data:{team, out 0-7, bonus, caught}}` (raider safe: +out (+1 bonus), one player back per defender out, not for the bonus; raider caught: defenders +1, or +2 SUPER TACKLE with 3 or fewer defenders, one defender back, touched players not out, a bonus the referee gave still counts); bonus only with 6+ defenders; ALL OUT (0 left) = +2 and the whole team back to 7 (max 10 points in one raid, so the user's 0-9 idea was too small); `point` +1 technical (nobody comes back) / -1 correction; `court{team, change +1|-1}` fixes players on court (1-7, no points); `break{kind: timeout + team | other + text (max 40, letters/numbers/. , ' ! ? : ( ) / -) | over}` shown only, timeouts counted per half, half time shown by itself; `end_period{period 1|2}` (a double press cannot skip a half); after half 2: higher score wins, level group match = draw (1 point each, standings.js already does this), level knockout = the scorer enters the tie-break winner (`finish`). Moments (newest 10, each with its points): super raid (3+ points, shown only), super tackle, all out, technical point. `pointsBy` per team: raid, tackle, all out, technical, corrections (adds up to the score). New `migrations/008_kabaddi.sql` allows event types raid, court, break. `admin.js`: kabaddi only Boys/Girls; config set by the server from category + stage: half minutes Boys 15 / Girls 10, final Boys 20 / Girls 15 (display only), `knockout` = stage is not group; after scoring starts, group <-> knockout cannot change (409). `audit.js`: history words ("Raid by CSE: 2 out + bonus", "End Half 1", ...). `standings.js`: label "Kabaddi". `add-match.js`: accepts kabaddi. No change to `server.js` (team for raid/court/break lives inside the cleaned data).
- **Why:** the user wants kabaddi for the sports month; the college gave no rules, so AKFI rules; the user answered the open questions and CONFIRMED the 3 rules not in the AKFI text: super tackle = 2 points, bonus kept when the raider is caught afterwards, a technical point brings no player back.
- **Checked:** laptop. `node test.js`: All tests passed (new `test-kabaddi.js`: every rule above, refusals, undo, cleaned data, settings, college minutes, points table, points by type, 400 random matches checked after every event; history words; admin rules). Same on Node 22.23 (docker, before the points-by-type addition). Throwaway test Postgres + Redis: `node test-integration.js` all passed (new 9c: raid/court/break stored after migration 008, junk fields not stored, all out, "Half 1 has already ended", group draw).
- **NOT checked:** the laptop dev database and the server (migration 008 not applied there).
- **Deploy (when the user decides, all 3 commits together):** `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (must print "applied 008_kabaddi.sql"), `docker compose up -d`. No Redis flush needed. Scorers reload the scorer page.
- **Undo:** `git revert` the 3 kabaddi commits and deploy. Migration 008 only allows 3 more event types; it can stay.

## 2026-11-28 - Basketball fixes (7196b5c) pushed; all 4 CI jobs green
- **What:** `git push` of `7196b5c` (`71416b9..7196b5c`). NOT deployed yet (the server runs `ef727f2`).
- **Checked:** GitHub Actions run 46058027297 for `7196b5c`: success; `unit`, `integration`, `image` and `e2e` all green (job results read from the GitHub API).
- **Next (by hand, when the user decides):** deploy without a migration: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose up -d`; then every scorer reloads the scorer page.
- **Undo:** see the entry below.

## 2026-11-28 - Basketball fixes before the event: readable buttons, END QUARTER once per quarter, corrections
- **What:** fixes #1, #2, #4 of the event review (list in the review, kept in Claude's notes). (1) `public/scorer.html`: the team name is shown once above its row (coloured A blue / B orange) and the buttons show only "+1 +2 +3" (before: "Computer Scie… +3", the number was cut off on a phone). (2) `engines/basketball.js`: `end_period` may carry `data:{period:n}`; refused with "Quarter 1 has already ended" if that quarter is over ("has not started yet" if ahead); stored cleaned; without data still allowed (an old open page). The scorer page sends the quarter number and counts END QUARTER presses still waiting on the phone (a waiting UNDO cancels the one before it), so the button says "END QUARTER 2" at once, even offline. (4) `point` value -1/-2/-3 = correction (counts in the current quarter, a team total never below 0; refused "cannot take away 3 points: Team A has only 2"); scorer page "Fix a mistake (take points away)" opens -1/-2/-3 per team with a "CORRECTION: ..." confirm. `audit.js`: history "-1 for CSE (correction)", "End Quarter 1" / "End Overtime 1". No database change (no migration).
- **Why:** before the event: a scorer could not see +2 vs +3 with long names; a double press (slow network, offline, two scorers) skipped a quarter; a wrong basket that is not the last action could not be fixed without undoing everything after it.
- **Checked:** laptop. `node test.js`: All tests passed (new: corrections, quarter numbers, 400 random games with corrections and old END QUARTER presses, history texts, scorer page offline/reload/undo counting). Throwaway test Postgres + Redis: `npx playwright test` 70 passed (new `e2e/scorer-basketball.spec.js`: real scorer page at 360 px with long team names, every number fully visible and >= 44 px tall, END QUARTER, a second scorer's END QUARTER 1 refused, correction). `node test-integration.js` all passed (9b expected the old error text; updated).
- **Also checked:** the user tested it on the laptop dev server with a phone (+3, a -1 correction, END QUARTER pressed twice): "everything works".
- **NOT checked:** the server.
- **Good to know:** the quarter scores can show a negative number when a correction fixes an earlier quarter (the totals are right). The error texts from the server say "Team A" / "Team B", not the real names.
- **Deploy (when the user decides):** no migration, no Redis flush: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose up -d`. Scorers should reload the scorer page after the deploy (an old open page still works, without the new protection).
- **Undo:** `git revert <this commit>` and deploy. Corrections already stored would then be ignored by the old engine (it skips values that are not 1-3), so the totals would go UP again: undo them on the phone first.

## 2026-11-28 - Deployed basketball + delete-a-scorer on the server (by hand): migration 007
- **What:** deploy of `ef727f2` (includes `47fe968` delete-a-scorer, `e184958` + `ef727f2` basketball) by the user on the server: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (007_basketball.sql), `docker compose up -d`.
- **Checked:** `migrate.js` printed "applied 007_basketball.sql", "Database is up to date". The user reports "everything works perfect". `./scripts/security-check.sh` after the deploy: 29 passed, 0 warnings, 0 failed.
- **NOT checked:** a full basketball match on the server with a real scorer (overtime + undo), planned before the event.
- **Undo:** `git checkout eff3859` (the version before) or revert the commits, then `docker compose build`, `docker compose up -d`. Migration 007 can stay (it only allows one more event type).

## 2026-11-28 - Basketball (e184958, ef727f2) pushed; all 4 CI jobs green
- **What:** `git push` of `3ed627b`, `e184958`, `ef727f2` (`47fe968..ef727f2`). NOT deployed yet (the server runs `eff3859`; delete-a-scorer `47fe968` is not deployed either).
- **Checked:** GitHub Actions run 46052598871 for `ef727f2`: success; `unit`, `integration`, `image` and `e2e` all green (job results read from the GitHub API).
- **Next (by hand, when the user decides):** deploy WITH a migration: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (must print "applied 007_basketball.sql"), `docker compose up -d`.
- **Undo:** see the two basketball entries below.

## 2026-11-27 - Basketball part 2: admin form, scorer page, match page
- **What:** `public/admin.html` + `public/js/admin.js` + `public/css/admin.css`: sport "Basketball", info box "College rule: 4 quarters of N minutes (set from the stage)" or the warning "Basketball is only for Student Boys and Student Girls"; the match list shows "4 x 7 min". `admin.js` overview sends `basketballMinutes` (the table comes from the engine, one source). `public/scorer.html`: basketball view (score, "Quarter 2 (7 min)", points per quarter) and buttons +1/+2/+3 per team, "END QUARTER n" / "END OVERTIME n" with a confirm that says when it ENDS THE MATCH (and who wins) or starts overtime, "Finish: X wins"; buttons hidden when finished (UNDO stays). `finishVolleyball` renamed `finishWithWinner` (used by volleyball and basketball). `public/js/match-logic.js`: `basketballLines()` and the screen-reader sentence; `public/js/match.js`: total score big, the quarter now below, "Q1 12-10, Q2 8-9, OT1 4-2". `PROJECT_CONTEXT.md` updated. Tests: `test-scorer-page.js` case 10, `test.js` (match-logic), `e2e/admin.spec.js` (new basketball college-rule test, sport groups), `e2e/csp.spec.js`, `e2e/match-states.js` + `e2e/match-board.spec.js` (new basketball board test).
- **Why:** part 2 of basketball: scorers and students can use it.
- **Checked:** laptop. `node test.js`: All tests passed. Throwaway test Postgres + Redis: `npx playwright test` 69 passed (67 old + 2 new); `node test-integration.js` all passed.
- **Also checked (laptop dev server, `npm start`):** the user scored a basketball match as scorer neha. First END QUARTER was refused by the database ("violates check constraint events_type_check": migration 007 was not yet applied to the laptop database), the entries waited safely on the phone; after `node --env-file=.env migrate.js` ("applied 007_basketball.sql") they were sent and the user reports "everything works good".
- **NOT checked:** the server; Node 22.23.
- **Lesson:** run `migrate.js` before scoring a new event type, on every database (laptop and server).
- **Deploy (when the user decides; includes part 1):** `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (must print "applied 007_basketball.sql"), `docker compose up -d`. No Redis flush needed (no existing state changed shape).
- **Undo:** `git revert <this commit>` (pages only; the engine from part 1 stays).

## 2026-11-27 - Basketball part 1: engine, migration 007, admin API rules (no pages yet)
- **What:** new `engines/basketball.js` (FIBA, points only): actions `point{team, value 1|2|3}`, `end_period` (scorer ends a quarter or overtime; no game clock), `finish{data:{winner}}` (end early, recorded points stay, like volleyball), `undo`. 4 quarters; level after quarter 4 or an overtime = another 5-min overtime; no draws. State: scoreA/B, currentA/B, period, periodName ("Quarter 2", "Overtime 1"), isOvertime, periodMinutes, periods (points per finished period), winner, ended, resultText. One line in `engines/index.js`. New `migrations/007_basketball.sql` adds `end_period` to `events_type_check` (006 not edited). `admin.js`: basketball only for Boys and Girls; config `{quarterMinutes, overtimeMinutes}` always from the college rule (7 min up to the quarter final, 10 min semi final / final, overtime 5), not editable, may follow a stage fix after scoring started (minutes are display only). `standings.js`: label "Basketball" (points table win 2 / loss 0, point difference as tie-break, unchanged rules). `audit.js`: history text "End quarter / overtime". `add-match.js`: error message lists basketball. Tests in `test.js` (rules, undo, walkover, settings, admin rules, history, points table, 400 random games) and `test-integration.js` case 9b.
- **Why:** the college sports month has basketball (Boys/Girls; 7-min quarters till the quarter final, 10-min in the semi final and final; FIBA rules). User's choices: no clock, only points, walkover like volleyball, minutes automatic.
- **Checked:** laptop. `node test.js`: All tests passed. Throwaway test Postgres + Redis (`docker-compose.test.yml`): `node test-integration.js` all passed, including 9b (migration 007 applied, `end_period` stored, 4-point basket refused, Q4 not level ends the match).
- **NOT checked:** the laptop's own database (migration not run there: DATABASE_URL was not set in my shell), the server, Node 22.23, Playwright e2e. No admin form / scorer page / match page for basketball yet (part 2), so it can only be created through the API or `add-match.js`.
- **Deploy (later, with part 2):** migration needed: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (must print "applied 007_basketball.sql"), `docker compose up -d`.
- **Undo:** `git revert 919a1fb`. If 007 was already applied, leave it (it only allows one more event type; harmless), or add a new migration that removes `end_period` once no basketball events exist.

## 2026-11-27 - Delete-a-scorer (47fe968) and two changelog commits pushed; all 4 CI jobs green
- **What:** `git push` of `b24851f`, `07ffa2d`, `47fe968` (`eff3859..47fe968`). NOT deployed yet (the server runs `eff3859`). The user tested delete on the laptop dev server after restarting it (a dev server started before the change answers "not found": restart it after changing server code).
- **Checked:** GitHub Actions run 46002680069 for `47fe968`: success; `unit`, `integration`, `image` and `e2e` all green (job results read from the GitHub API).
- **Next (by hand, when the user decides):** deploy without a migration: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose up -d`.
- **Undo:** see the entry below.

## 2026-11-27 - Admin page: delete a scorer (refused while they have a live match)
- **What:** `admin.js`: new route `DELETE /api/admin/users/:username` (scorers only). In one transaction it locks the scorer and their assigned matches (`FOR UPDATE`, the same lock a scoring action takes), refuses with 409 "<name> is scoring a live match (<match>). Finish it first, or assign another scorer to it." if one of them has scores and is not finished, else deletes the assignments and the user, then refreshes those matches. New helper `matchIsLive(match, events)` (unknown sport or engine error counts as live, so the delete is refused rather than wrong). `public/js/admin.js`: red "Delete" button on each scorer row with a confirm box; a shown password of that scorer is cleared. Tests: `test.js` (`matchIsLive` for simple, cricket, table tennis), new `e2e/scorer-delete.spec.js` (real server + database), `e2e/admin.spec.js` (Delete: Cancel keeps, OK removes). No database change.
- **Why:** old scorer accounts could only be disabled, so the Scorers list and the match form's checkbox list kept growing.
- **Checked:** laptop. `node test.js`: All tests passed (Node 26 and Node 22.23 in Docker). Test Postgres + Redis: `node test-integration.js` all passed; `npx playwright test` 67 passed (65 old + 2 new). The real-server test: delete refused during a live match (nothing removed), allowed after finish; the user and both assignments gone; the events still have `by_user` and the admin History shows the name; the deleted scorer's open socket gets "not allowed", a new login 401, the old token "invalid token"; admin accounts and a second delete give 404.
- **NOT checked:** the server; a real phone.
- **Good to know:** a NEW scorer with the SAME name later would share the name in old histories (names are stored, not accounts).
- **Deploy (when the user decides):** no migration: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose up -d`.
- **Undo:** `git revert <this commit>` and deploy. Deleted accounts can't be brought back by the revert; create them again with `add-user.js` (new password).

## 2026-11-27 - Deployed college rules + toss on the server (by hand): migrations 005 and 006 applied
- **What:** deploy of `eff3859` (includes `af4fa84`) by the user on the server: `docker compose run --rm app node migrate.js`, then `docker compose up -d` (app container re-created).
- **Checked:** `migrate.js` printed "applied 005_category_and_rounds.sql", "applied 006_toss.sql", "Database is up to date". `up -d`: db and redis healthy, app started, caddy running. The user tested the site after the deploy: "it works perfectly".
- **Also checked:** the user says the earlier steps (`./scripts/backup.sh`, `git pull`, `docker compose build`) were run as written (their output not pasted). `./scripts/security-check.sh` on the server after the deploy: 29 passed, 0 warnings, 0 failed.
- **Undo:** `git revert eff3859 af4fa84`, then a normal deploy (build + up -d). The new column, constraints and event type can stay in the database (old code ignores them).

## 2026-11-27 - College rules (af4fa84) and toss (eff3859) pushed; all 4 CI jobs green
- **What:** `git push` of `af4fa84` and `eff3859` (`84b983e..eff3859`). NOT deployed yet (the server runs Phase 8).
- **Checked:** GitHub Actions run 45996080219 for `eff3859`: success; `unit`, `integration`, `image` and `e2e` all green (job results read from the GitHub API; test counts not read from the log).
- **Next (by hand, when the user decides):** deploy WITH migrations 005 and 006: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (must print "applied" for 005 and 006), `docker compose up -d`.
- **Undo:** see the two entries below.

## 2026-11-27 - Cricket: the scorer records the toss (no more "Bats first" in the admin form)
- **What:** new migration `migrations/006_toss.sql` (event type `toss` allowed). `engines/cricket.js`: event `toss` {winner A|B, choice bat|bowl}; the toss decides who bats first (old matches without a toss still use `config.firstBatting`); state has `toss` and `needsToss`; `validate()` refuses a ball / end innings before the toss ("record the toss first"), a second toss or a toss after a ball ("toss already recorded"), bad toss data ("bad toss"); abandon is allowed before the toss; `clean()` stores only {winner, choice}; `headline()` says "Waiting for the toss" / "ECE won the toss and chose to bowl". UNDO takes the toss back (no code change needed). `public/scorer.html`: toss box (winner, bat/bowl, Start match with a confirm box) instead of the ball buttons until the toss; offline, the ball buttons open at once while the toss waits in the queue (sent first). `public/queue.js`: new read-only `pending(user)`. Match page: line "Waiting for the toss" / who won it; screen-reader sentence too. `audit.js`: "Toss: CSE won, chose to bat". Admin form: "Bats first" box removed (new matches save "A" as the old-data fallback; editing keeps the saved value so a scored match is not refused). `loadtest-real.js` (+ `-diag`, `-fixed` copies): send a toss first. Tests: `test.js` (toss rules, all winner/choice pairs, undo, old match, headline, history text, match-page text, queue `pending`; the 400 random games now start with a random toss; the "end innings needs a ball" test now has a toss first), `test-scorer-page.js` (toss box, confirm, offline + reload), `e2e/match-board.spec.js` (toss line), new `e2e/cricket-toss.spec.js` (real server + database: ball refused before toss, toss saved cleaned, second toss refused).
- **Why:** on the event day many matches run at the same time; the toss happens on the ground, so only the scorer knows who bats first.
- **Checked:** laptop. `node test.js`: All tests passed (Node 26 and Node 22.23 in Docker). Test Postgres + Redis: `node test-integration.js` all passed; `npx playwright test` 65 passed (63 old + 2 new). Migration 006 run a second time by hand: no error; an unknown event type is refused by the database.
- **NOT checked:** a real phone (the scorer page was tested with a fake page, not in a browser); the server; the laptop dev database.
- **Deploy (when the user decides):** same as the entry below (migrations 005 and 006 both run with `node migrate.js`). No Redis flush needed: old cached states only lack `needsToss` and are rebuilt within 60 s.
- **Undo:** `git revert <this commit>` and deploy. Migration 006 can stay (it only allows one more event type). A match scored with a toss after an undo of this change would ignore the toss and use "A bats first".

## 2026-11-27 - College rules: match categories, Quarter Final / Semi Final / Final, cricket overs from the rules
- **What:** new migration `migrations/005_category_and_rounds.sql`: column `matches.category` ('' | boys | girls | male_faculty | female_faculty | mix) and the stage check now allows group, quarter_final, semi_final, final (and the old knockout). New `categories.js` (the names). `engines/cricket.js`: new `collegeOvers(category, stage)` (Boys and Male Faculty 12, Semi Final and Final 14; Girls 10, Semi Final and Final 12); `compute`/`validate` NOT changed. `admin.js`: category and new stages checked and saved; cricket only for Boys, Girls, Male Faculty; overs not sent = college overs; `/overview` sends the overs table; `parseMatch` exported for tests. `standings.js` `competitionOf`: adds the category ("Cricket (Boys)"), so each category has its own points table. `home.js`, `server.js` `/api/match/:id`: category in the competition name + `stageLabel`. Pages: admin form has Category (required for a new match) and the new stages, fills the overs when sport/category/stage changes (admin can still change it), shows a hint; home and match pages show the stage name. Tests: `test.js` (overs table, 10/12/14-over matches end at the right ball, parseMatch, separate tables per category), `e2e/admin.spec.js` (category, new test for overs auto-fill and Mix cricket refused), `e2e/csp.spec.js` (picks a category).
- **Why:** the college gave its cricket rules (overs per category and round), and every game has 5 categories.
- **Checked:** laptop. `node test.js`: All tests passed (Node 26 and Node 22.23 in Docker). Test Postgres + Redis (`docker-compose.test.yml`): `node test-integration.js` all passed; `npx playwright test` 63 passed (first run: 1 failure in `csp.spec.js` because the test did not pick a category, test fixed). Migration 005 run a second time by hand: no error; a bad category is refused by the database.
- **NOT checked:** on the server; on a real phone; editing an OLD match with stage "knockout" in the browser (code keeps it, no test); the laptop dev database (`node migrate.js` not run there yet).
- **Deploy (when the user decides):** usual order with a migration: `./scripts/backup.sh`, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (must print "applied 005_category_and_rounds.sql"), `docker compose up -d`. No Redis flush needed (engine state unchanged).
- **Undo:** `git revert af4fa84` and deploy. The column and constraints can stay (old code ignores `category`; it never writes the new stages). Fully: `ALTER TABLE matches DROP COLUMN category;` and put back the 004 stage check only after no row uses the new stages.

## 2026-11-22 - Deployed Phase 8 steps 1-3 on the server (by hand): admin page with CSP is live
- **What:** deploy of `dcd447e` (admin code in files + CSP on `admin.html`) by the user: `git pull`, rebuild and restart of the app container.
- **Checked:** `./scripts/security-check.sh` on the server: 28 passed, 1 warning, 0 failed. The only WARN: "newest backup is older than 2 hours" (normal: the EC2 server is stopped when not in use, so the backup timer did not run; fix: `./scripts/backup.sh`). So the new check "the admin page has a Content-Security-Policy" PASSED through Caddy. Admin page checked by the user in production: works, Scorers tab there. Just after the deploy the Scorers tab was not visible for about 2 minutes and then was, without any action; cause NOT known (no screenshot or console output from that moment; likely the page opened while the new container was still starting, an old/half-loaded tab, or an expired login showing only the login box). Code ruled out as far as tests can: the button is plain HTML, 62 E2E tests (incl. phone size) green locally and in CI.
- **NOT checked:** the exact moment of the missing button; the backup run after the warning.
- **Undo:** `git revert dcd447e` (CSP off) and/or `9001f60` (code back inline), then a normal app deploy.

## 2026-11-22 - Phase 8 steps 1-3 (admin page tests, code moved out, CSP) pushed; all 4 CI jobs green
- **What:** `git push` of `1e559d1`..`dcd447e` (admin E2E tests, inline code moved into `public/css/admin.css` + `public/js/admin.js`, CSP on `admin.html`). NOT deployed yet (the server runs Phase 7).
- **Checked:** GitHub Actions run for `dcd447e`: success; `unit`, `integration`, `image` and `e2e` all green (job results read from the GitHub API; the e2e test count was not read from the log).
- **Next (by hand, when the user decides, at a quiet time):** see the deploy notes in the step 3 entry below (app container only).
- **Undo:** see the entries below.

## 2026-11-22 - Content-Security-Policy on the admin page (Phase 8 item 4, step 3)
- **What:** `server.js`: `admin.html` gets the same CSP as the student pages (set renamed `STUDENT_PAGES` -> `CSP_PAGES`, string `STUDENT_CSP` -> `PAGE_CSP`; the policy itself is unchanged). `e2e/csp.spec.js`: admin.html added to the header test and the "injected inline script does not run" test; new test "the whole admin flow" (login, every sport in the form, create a match with a scorer, a point, reload, history open/refresh/close, locked edit, delete with confirm + prompt, create a scorer, log out) with zero CSP violations on every page load; the "not changed" test now checks only `scorer.html`. `scripts/security-check.sh`: also checks `/admin.html` has a CSP (28 checks -> 29). By Claude without questions, at the user's request.
- **Why:** the admin token is in `localStorage`; a script injected into the admin page could steal it and act as the admin. Today nothing injects one (all text goes in with `textContent`), so this is a second lock, not a bug fix.
- **Checked:** laptop, test Postgres + Redis. (A) old `server.js` + new tests: the 2 admin header/injection tests FAIL. (B) new `server.js` + the OLD inline `admin.html`: all 8 admin tests and the admin flow test FAIL (the CSP blocks the inline code - why step 2 was needed); file restored. (C) everything new: `node test.js` All tests passed; full E2E 62 passed. The new `security-check.sh` lines, run alone against a local `server.js`: PASS for `/` and `/admin.html`; with `/scorer.html` swapped in: WARN (the warn branch works). NOT checked: CI (not pushed), other browsers, through Caddy on the server, the whole `security-check.sh`.
- **Deploy (when the user decides):** normal app deploy: `git pull`, `docker compose build app`, `docker compose up -d` (only the app container is re-created; no Caddy restart, no database migration). After: open `/admin.html` on laptop and phone, log in, open a match form; run `./scripts/security-check.sh` (expect 29 PASS, incl. "the admin page has a Content-Security-Policy"). If the admin page is broken: browser DevTools console shows "Content Security Policy" messages - then undo.
- **Undo:** `git revert <this commit>` and a normal deploy (the admin page then works without a CSP, as in step 2).

## 2026-11-22 - Admin page: inline script and style moved into files (Phase 8 item 4, step 2)
- **What:** `public/admin.html` now has no inline code: its `<style>` is `public/css/admin.css`, its `<script>` is `public/js/admin.js` (plain script at the end of `<body>`, so the functions stay global as before; moved by a one-off Node cut, only the indent removed). The 11 `onclick=`/`onchange=` attributes became `addEventListener` calls at the end of `admin.js` (buttons without an id got one: `loginBtn`, `logoutBtn`, `formCancel`, `historyClose`, `createBtn`). The 13 `style="..."` attributes became 3 CSS rules (`display:none` for the 8 boxes hidden at start, `.box h2, .box h3 { margin-top: 0 }`, `#who` colour); the JS still shows/hides with `el.style.display`, which wins over the rule. `test.js`: new check that `admin.html` has no `<style>`, no inline `<script>`, no `on...=`, no `style=`, no `javascript:`, and that all 11 ids `admin.js` wires up exist. No CSP yet (step 3). By Claude without questions, at the user's request.
- **Why:** a CSP that forbids inline code (step 3) would block all of it, and the page would stop working.
- **Checked:** laptop. 28 screenshots (desktop 1280 + phone 375: login, login error, matches, form for each sport, locked edit form, history, scorers, new password box, logged out; fixed fake data) before and after: all 28 byte-identical, same console messages. Markup diff of the body: only the 11 handler and 13 `style=` lines changed. New `test.js` check FAILS on the old `admin.html` (`no <style> block`) and passes on the new one; `node test.js`: All tests passed. Full E2E suite: 59 passed (incl. the 8 admin tests from step 1). Dockerfile uses `COPY . .`, so the new files are in the image. NOT checked: CI (not pushed), other browsers, the server.
- **Undo:** `git revert <this commit>` (normal deploy afterwards; no database or Caddy change).

## 2026-11-22 - E2E tests for the admin page as it works today (Phase 8 item 4, step 1)
- **What:** new `e2e/admin.spec.js` (8 browser tests): login box at start, wrong password, a scorer is refused, login survives a reload, tabs, log out removes the token, a bad saved token goes back to the login box ("Session expired"), the form shows the right settings per sport, empty-form error, create a match with a scorer (the scorer really gets it), edit, delete (Cancel keeps it), a scored match (settings locked, history open/refresh/close, delete needs the word DELETE), scorers (create, password shown once, duplicate name, new password, disable/enable checked with a real login). `e2e/helpers.js`: test admin `e2e_admin` (`addAdmin`, test password only) and exports; `e2e/global-setup.js` adds that admin. `public/admin.html` NOT changed. Dev only (not in the Docker image); by Claude without questions, at the user's request.
- **Why:** next steps move the admin page's inline script/style into files and switch on a CSP. These tests prove the page still works the same after that.
- **Checked:** laptop, test Postgres + Redis: `npx playwright test e2e/admin.spec.js` 8 passed. Proof the tests can fail: with `onchange="sportChanged()"` removed and `style="display:none"` removed from `#historyBox` (the two kinds of break a CSP causes), 2 tests failed; file restored with `git checkout`. Full suite: 59 passed (51 + 8). `node test.js`: All tests passed. NOT checked: CI (not pushed), other browsers.
- **Undo:** `git revert <this commit>` (test files only; the site is not affected).

## 2026-11-21 - Deployed Phase 7 on the server (by hand); all 7 phases of the student-pages plan are live
- **What:** deploy of `a511dfa` (clean shutdown, "Back in a moment" page, log limits) by the user, following the steps in the entry below the push entry: backup, `git pull`, Caddyfile check, `docker compose build`, `docker compose up -d` (all 4 containers re-created because their logging settings changed; Caddy re-created with the new `Caddyfile`).
- **Checked:** before the switch, the new `Caddyfile` with the server's own `caddy:2` image (`caddy validate`): `Valid configuration` (output pasted; its "no automatic HTTPS" warning only comes from the check using `DOMAIN=:80`). After the deploy, reported by the user as all good: `docker compose ps`, `/ready`, `security-check.sh`, the log limits on the containers, and the site working. That output was NOT pasted, so the exact results (e.g. 28 passed, the `docker inspect` line, whether the optional step 5 with the down page and the 1 s restart was done) are not recorded here.
- **NOT checked:** log rotation itself (needs 10 MB of logs in one container).
- **Undo:** server (Ubuntu bash, `~/dreamcometrue`): `git checkout dea0186` (Phase 6 code, old `Caddyfile` and compose file), `docker compose build`, `docker compose up -d` (re-creates the containers with the old settings; no database change). Then fix properly on the laptop with `git revert`.

## 2026-11-21 - Phase 7 pushed; all 4 CI jobs green on GitHub
- **What:** `git push` of `8c55e12`..`a511dfa` (2 changelog notes and the 2 Phase 7 commits: clean shutdown, down page + log limits). NOT deployed yet (the server runs Phase 6).
- **Checked:** GitHub run for `a511dfa`: success; `unit`, `image`, `integration` (on Linux, so case 10, the SIGTERM shutdown, really runs there) and `e2e` (51 browser tests) all green.
- **Next (by hand, when the user decides, at a quiet time):** see the deploy notes in the entry below (all 4 containers are re-created).
- **Undo:** see the entries below.

## 2026-11-21 - "Back in a moment" page when the app is down; log size limits for every container
- **What:** (1) new `public-errors/down.html` (one file, no script, light and dark, refreshes itself every 20 s; tells scorers to keep their open scorer page and not reload it, their taps wait on the phone). `Caddyfile`: `handle_errors` for 502, 503 and 504 serves that file (`Cache-Control: no-store`); the status stays 502 (so UptimeRobot still sees the outage). `docker-compose.yml`: `./public-errors` mounted read-only into Caddy at `/srv/errors`. (2) `docker-compose.yml`: one shared `x-logging` setting (`json-file`, at most 3 files of 10 MB per container, oldest deleted) used by app, db, redis and caddy. Phase 7, steps 2 and 3 (one commit: both change `docker-compose.yml` and are deployed together; by Claude without questions, at the user's request).
- **Why:** (1) during a deploy, restart or crash students got an empty "502" page that looks broken. (2) Docker's log files grew without limit on a 20 GiB disk; a full disk stops Postgres from saving anything.
- **Checked:** a full local copy of the real stack (project `p7test`: app image, Postgres in memory, Redis, Caddy `caddy:2` on `127.0.0.1:3180` over plain HTTP; not the server). App running: `/` 200 through Caddy with the CSP and `nosniff`. App stopped: `/`, `/match.html` and `/api/home` answer 502 with the "Back in a moment" page, `Cache-Control: no-store`, `nosniff` kept; with the OLD `Caddyfile`: 502 with an EMPTY body (0 bytes). App started again: 200. `docker compose restart app`: 0.56 s, log `shutdown: SIGTERM received ...` / `shutdown: done`. `docker inspect` of all 4 containers: `json-file {"max-file":"3","max-size":"10m"}`. `docker compose config`: valid, the limit on all 4 services. Down page looked at on a 360 px phone in light and dark (title "Back in a moment - Sports Live", status 502). Test copy removed (`down`; no volumes left). `node test.js`: All tests passed. NOT checked: the server's Caddy version (the test used the newest `caddy:2`; the expression matcher used here works in older Caddy 2 versions too), log rotation itself (needs 10 MB of logs), the server.
- **Deploy (when the user decides; at a QUIET time, never during the event):** normal deploy; `docker compose up -d` then RE-CREATES all 4 containers (their logging settings changed), so the site is down for a few seconds (HTTPS stops, the database restarts; the app waits until the database is healthy). Caddy reads the new `Caddyfile` because it is re-created (no separate `restart caddy` needed). After: `docker compose ps` (all up, db and redis healthy), `/ready`, `security-check.sh`; optional proof: `docker compose stop app`, open the site (the "Back in a moment" page), `docker compose start app`.
- **Undo:** `git revert <this commit>`, then `docker compose up -d` (re-creates the containers with the old settings; Caddy gets the old `Caddyfile`).

## 2026-11-21 - Server: clean shutdown on SIGTERM / SIGINT (restarts no longer kill the app)
- **What:** `server.js`: on `SIGTERM` (Docker stop / restart / deploy) or `SIGINT` (Ctrl+C) the app logs `shutdown: SIGTERM received, closing connections`, closes Socket.IO and the HTTP server (`io.close()`: open phones are disconnected and reconnect to the new app by themselves; running requests may finish), closes the database pool (`pool.end()` waits for running queries), closes the 3 Redis clients (`close()` waits for pending commands), logs `shutdown: done` and exits 0. A second signal while stopping is ignored; a hard limit exits after 8 s (Docker kills at its stop timeout). `test-integration.js`: new case 10 (its own `server.js`, a watching phone, `SIGTERM`: must exit 0 by itself within 3 s, the phone disconnected, both log lines); on Windows the case is skipped (no SIGTERM there), GitHub (Linux) runs it. Phase 7, step 1 of the student-pages plan (by Claude without questions, at the user's request).
- **Why:** in the container Node is process 1, and process 1 ignores SIGTERM unless the program handles it: every deploy / restart made Docker wait and then KILL the app, possibly while it saved a score (the scorer phone's retry with the same id made that safe, but not clean).
- **Checked:** case 10 run in a Linux container (`node:22.23-alpine`, test database and Redis) against the server before this change: FAILS (`{"code":null,"signal":"SIGTERM"}` = killed by the signal); with the change: all 10 cases pass. Production image as process 1, `docker stop` against the test database/Redis: OLD image: 3.3 s, exit code 137 (killed by force; this Docker Desktop waited about 3 s, not the 10 s the plan expected - the server's own wait is not measured); NEW image: 0.2 s, exit code 0, log `shutdown: SIGTERM received ...` then `shutdown: done`. `npm run test:integration` on Windows: all passed (case 10 skipped). `npm run test:e2e`: 51 passed. `node test.js`: All tests passed. NOT checked: a stop while a score is being saved (the scorer queue's retry with the same id covers it, tested in earlier cases), the 8 s hard limit, the server.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-21 - Deployed Phase 6 of the student-pages plan on the server (by hand); checks done
- **What:** normal deploy of `dea0186` (CSS/JS into files, Content-Security-Policy and Permissions-Policy from `server.js`) by the user: backup, `git pull`, `docker compose build`, `docker compose up -d`. No database change, no Redis flush, no Caddy restart.
- **Checked (reported by the user):** `/ready` -> `{"ok":true,"failed":[]}`; `./scripts/security-check.sh`: 28 passed, 0 warnings, 0 failed (one more than before: the new check "the home page has a Content-Security-Policy", so the header reaches browsers through Caddy); on a real phone the home page and the match page work as before (no page left empty by blocked code).
- **NOT checked / not reported:** the exact `git pull` / `build` / `up -d` output (not pasted, so the commit range on the server is assumed to be `2992304..dea0186`), Firefox and Safari on a computer, a real screen reader.
- **Undo:** server (Ubuntu bash, `~/dreamcometrue`): `git checkout 2992304` (Phase 5 code), `docker compose build`, `docker compose up -d` (no database change to undo). Then fix properly on the laptop with `git revert`.

## 2026-11-21 - Phase 6 pushed; all 4 CI jobs green on GitHub
- **What:** `git push` of `7fcc548`..`dea0186` (3 changelog notes and the 2 Phase 6 commits: CSS/JS into files, CSP + Permissions-Policy). NOT deployed yet (the server runs Phase 5).
- **Checked:** GitHub run for `dea0186`: success; `unit`, `image`, `integration` (changed `server.js`) and `e2e` (51 browser tests) all green.
- **Next (by hand, when the user decides):** normal deploy: backup, `git pull`, `docker compose build`, `docker compose up -d`. No database change, no Redis flush, NO Caddy restart (the CSP is set by `server.js`). Then `./scripts/security-check.sh` must show the new line "the home page has a Content-Security-Policy" (28 checks), and on a real phone home and match page must work as before (a page whose code is blocked would stay empty).
- **Undo:** see the entries below.

## 2026-11-21 - Student pages get a Content-Security-Policy; Permissions-Policy for every answer
- **What:** `server.js`: (1) `express.static` sets a `Content-Security-Policy` on `index.html` and `match.html` only: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'` (no `unsafe-inline`). Scorer and admin pages do not get it yet (they still have inline code). (2) Every answer gets `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`. (3) The static folder is now an absolute path (`path.join(__dirname, "public")`; same folder as before, no longer depends on the folder the server is started from). Set in `server.js` and NOT in the `Caddyfile` (the plan said Caddy): the tests run the real `server.js` without Caddy, so this way every test run checks the header; and the deploy needs no Caddy restart. `scripts/security-check.sh`: new check that the home page has a CSP with `script-src 'self'` (through Caddy, on the live site). New `e2e/csp.spec.js` (6 tests). `e2e/smoke.spec.js`: now needs real content in the list. Phase 6, step 2 (by Claude without questions, at the user's request).
- **Why:** if HTML ever got into a page (e.g. through a team name), an injected script would run with the page's rights. With this CSP the browser refuses inline and foreign code.
- **Found while doing it:** the old (inline) home page served with the new CSP was dead (inline style, `onchange` and script all blocked; empty list), but 2 tests still PASSED: the smoke test accepted an EMPTY list, and my new CSP test collected blocked items in a script that restarts on every page load, so it only saw the last page. Both strengthened; both now FAIL on that dead page and pass on the real one. Then the CSP test hit the known 3 s `/api/home` cache trap (fixed with `waitUntilOnHome`).
- **Checked:** the 4 header / injected-script tests FAIL on the server before this commit (the injected script runs) and pass after; normal use (home all tabs, dropdown, a live match page receiving a point) has no blocked item and the connection upgrades to a WebSocket under `connect-src 'self'`; scorer/admin have no CSP. Smoke + CSP tests 3 times in a row: 33 passed. `npm run test:e2e`: 51 passed. `node test.js`: All tests passed. `npm run test:integration`: all passed. `bash -n scripts/security-check.sh`: OK; the new check prints PASS against a local server. NOT checked: Firefox and Safari (only Chromium; an old Safari that does not let `'self'` cover WebSockets would fall back to Socket.IO long-polling, which `'self'` allows), the WARN branch of the new check, the live site through Caddy (the new check does that after the deploy), Lighthouse "Best practices".
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-21 - Student pages: CSS and JavaScript moved from the HTML into files (no visible change)
- **What:** the one inline `<style>` and the one inline `<script>` of each student page moved, unchanged, into files: `public/css/home.css`, `public/js/home.js` (from `index.html`), `public/css/match.css`, `public/js/match.js` (from `match.html`); the pages load them with `<link>` / `<script src>` at the same place. The dropdown's `onchange="render()"` became `addEventListener("change", render)` in `home.js`. `test.js`: the `CARD_FIELDS` check now reads `card()` from `public/js/home.js`. Phase 6, step 1 of the student-pages plan (preparation for a Content-Security-Policy that allows no inline code; by Claude without questions, at the user's request).
- **Why:** a strict CSP (`script-src 'self'; style-src 'self'`, next step) blocks inline `<script>`, inline `<style>` and `on...=` attributes. Also: the browser can keep the files in its cache (304), the HTML gets small.
- **Checked:** done with a throwaway Node script (not in the repo) that cut out exactly the one inline block of each kind and refused anything else; the new files compared with the old inline code: identical apart from the removed 2-space indent and the one added listener. Problems met and fixed on the way (nothing was committed broken): Windows line endings in the working copy (Git's `core.autocrlf`), and Git Bash turned the argument `/css/home.css` into `C:/Program Files/Git/css/home.css` in the 4 new tags (fixed by hand; `grep` shows no such path left). Look, same data, light and dark: all CSS values of 432 elements identical; home screenshots identical apart from the known tab-bar noise (rows 68-70, at most 1 of 255); match page, all 5 sport states in both themes: screenshots byte-identical. `CARD_FIELDS` check still FAILS when `venue` is removed. `npm run test:e2e`: 45 passed. `node test.js`: All tests passed. NOT checked: a real phone, the server.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-21 - Deployed Phase 5 of the student-pages plan on the server (by hand); checks done
- **What:** normal deploy of `2992304`: `backup.sh` (backup saved, 6411 bytes, copied to S3), `git pull` (`e0c5cd9..2992304` fast-forward), `docker compose build` (only the `COPY . .` layer changed; the known harmless "Bake / buildx" warning), `docker compose up -d` (app recreated; db and redis healthy; Caddy kept running). No database change, no Redis flush, no Caddy restart.
- **Checked:** GitHub run for `2992304`: all 4 jobs green. Server: `docker compose ps`: all 4 containers up, db and redis healthy; `/ready` -> `{"ok":true,"failed":[]}`; `./scripts/security-check.sh`: 27 passed, 0 warnings, 0 failed. The user on a real phone: light and dark mode, a point added on the scorer page made the number flash on the match page, mobile data off showed the red "No internet connection..." bar at once, on again removed it: all worked. These checks also cover Phase 3 and 4 (deployed in the entry below; their own after-deploy checks were not run separately).
- **Open question (not fixed, no action taken):** `docker compose ps` showed db, redis and Caddy "Up About a minute" while `up -d` did not recreate them (only the app, "Up 2 seconds"); the Phase 1 deploy entry saw the same ("Up 5 minutes"). `backup.sh` only runs `docker compose exec ... pg_dump`, so it is not the cause. Not known yet whether the server rebooted, the Docker service restarted (e.g. an automatic update) or the containers restarted; read-only commands to find out were given to the user (`uptime`, `docker inspect ... StartedAt / RestartCount`, `journalctl -u docker`). **Answer (user, 2026-11-21):** the user stops the server when it is not in use and starts it again before a deploy, so the containers had just started with it. Expected, nothing to fix. (Reminder: do not stop the server during the event.)
- **NOT checked:** a real screen reader (NVDA / TalkBack) on the live site.
- **Undo:** server (Ubuntu bash, `~/dreamcometrue`): `git checkout e0c5cd9` (Phase 4 code), `docker compose build`, `docker compose up -d` (no database change to undo). Then fix properly on the laptop with `git revert`.

## 2026-11-21 - Phase 5 pushed; all 4 CI jobs green on GitHub
- **What:** `git push` of `68e825a`..`2992304` (two changelog notes and the 4 Phase 5 commits: scoreboard, number flash + home double-flash fix, screen-reader announcer, connection states). NOT deployed yet (the server runs Phase 4).
- **Checked:** GitHub run for `2992304`: success; `unit`, `image`, `integration` and `e2e` (45 browser tests) all green.
- **Next (by hand, when the user decides):** normal deploy: backup, `git pull`, `docker compose build`, `docker compose up -d`. No database change, no Redis flush, no Caddy restart. Then on a real phone: a match page in light and dark, a score change (the number flashes), switching mobile data off (the bar appears) and on (it goes away).
- **Undo:** see the entries below.

## 2026-11-21 - Match page: offline bar at once, time of the last score, reconnect at once
- **What:** `public/js/match-logic.js`: `connectionText(offline, problem, lastScore)` (+ `test.js` tests): "No internet connection. The score below is from 14:05:12." / "Reconnecting... The score below is from 14:05:12." / "Cannot reach the server. Trying again..." / "" (no bar). `public/match.html`: the bar gets `role="status"` (screen readers read it) and, like the home page bar, stays in the page empty and without space when there is no problem; the time of the last score is remembered; the window `offline` event shows the bar at once and `online` clears it and reconnects at once; coming back to the tab (`visibilitychange`) reconnects at once when the connection is down (also when Socket.IO gave up on a connection closed while the phone slept). No "Connecting..." bar on purpose (it would flash red for half a second on every normal visit; the heading says "Loading..."). New `e2e/match-connection.spec.js` (2 tests); `e2e/reconnect.spec.js` expects the new text. Phase 5, item 4 (commit D, the last of Phase 5; by Claude without questions, at the user's request).
- **Why:** a phone whose mobile data died kept showing an old score without warning until the Socket.IO heartbeat ran out (up to ~45 s); students could not tell how old the score was.
- **Checked:** the new tests FAIL on the page before this commit (no role, old text, no reconnect after the tab comes back) and pass after; connection tests 3 times in a row: 9 passed. Breaks, restored byte for byte: no `offline` listener (the offline test fails; note: in Chromium's offline emulation the socket also drops at once, so the bar then says "Reconnecting..." - the emulation cannot show the real-phone case where nothing is closed for ~45 s); no reconnect on `visibilitychange` (the tab test fails). Screenshots of the offline bar on a 360 px phone, light and dark. `npm run test:e2e`: 45 passed. `node test.js`: All tests passed. NOT checked: a real phone losing mobile data, a real screen reader, the server.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-21 - Match page: screen readers hear the new score (at most one sentence per 8 s)
- **What:** new `public/js/match-logic.js` (pure, loaded by the page and tested in `test.js`, built like `home-logic.js`): `scoreSentence(state)` ("CSE 3, ECE 1." / "Games: CSE 1, ECE 0. Current game: 5 to 3." / "Sets: ... Set 2: 12 to 10." / "ECE 3 for 1 after 0.2 overs. Need 20 from 10 balls. Free hit." / "Match finished. CSE won. ...") and `createAnnouncer()` (throttle: the first sentence at once, then at most one per gap; sentences that come sooner wait and only the NEWEST is said when the gap ends; a sentence equal to the one said last is never said and starts no new gap). `public/match.html`: an empty `aria-live="polite"` `.sr-only` region present from the start; after each score update its sentence goes through the announcer (8 s gap); nothing for the first score after opening and nothing when the score did not change (e.g. resent after a reconnect). New `e2e/match-announce.spec.js` (3 tests, Playwright fake clock). Phase 5, item 3 (commit C of Phase 5; by Claude without questions, at the user's request; the plan marked the throttle "YOU write").
- **Why:** a blind or low-vision student could not hear the score change without moving through the page; one sentence per ball in cricket would be noise, so throttle with the newest winning.
- **Found while doing it:** my first `sayNow` started a new 8 s gap even when it said nothing (a repeat), which could delay the next real change; and my first unit test could NOT see that (the file was changed and the tests still passed). An extra assertion now FAILS on that first version and passes on the fixed one.
- **Checked:** `test.js`: sentences for all 4 sports (real engine states) and the throttle with a fake clock. Breaks: waiting sentence dropped (unit test fails); my first `sayNow` (unit test fails after the added assertion). New E2E tests FAIL on the page before this commit (3 of 3) and pass after; breaks: first score announced (2 fail), no "same score" check (1 fails); restored byte for byte. `npm run test:e2e`: 43 passed. `node test.js`: All tests passed. NOT checked: a REAL screen reader (NVDA on Windows / TalkBack on Android) reading the sentences out loud; a real phone; the server.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-21 - Match page: a score number that changed flashes once; fix: home cards that change twice quickly flash again
- **What:** `public/match.html`: `setNum(id, value)` puts a score number on the page (`sA`, `sB`, `pA`, `pB`, `crBig`); only if the text really changed, and not on the first score after opening, the number flashes once (`.bump`: `--flash` background + grow to 112 %, fading in 1.5 s; only `background-color` and `transform` are animated; "reduce motion" makes it instant via `base.css`). The same score again (a repeated or newer update) does nothing. **Bug fix** in `public/index.html` (Phase 4 code, already deployed): a card that changed twice within 1.5 s got NO second flash. Removing the class stops the old flash, and its `animationcancel` event arrives a moment AFTER the new flash started; the listener then removed the class and killed the new flash. Both pages now remove the class only when no animation is running on the element any more (`endFlash`); the home page attaches the listeners once per card instead of once per flash. New `e2e/match-flash.spec.js` (5 tests); `e2e/home-updates.spec.js`: new test "a card that changes twice quickly flashes again from the start". Phase 5, item 2 (commit B of Phase 5; by Claude without questions, at the user's request).
- **Why:** the eye finds what changed at once; the double-change case is normal in cricket (two balls within 1.5 s) and on the home page when two refreshes come close together.
- **Found while doing it:** a throwaway measurement of the flash restart (`getAnimations()[0].currentTime` right after a second change) showed no animation at all on the new match page; the same pattern was in the home page. Proved with the new tests: they FAIL on the home page before this fix and on the match page with the old listener (`a flash is running`, received 0), pass after.
- **Checked:** new flash tests 1-3 FAIL on the page before this commit (no flash); test 4 (reduce motion) passes on both, as a guard. Breaks, each caught and restored byte for byte: "same number" guard removed (2 tests fail); the old listener (double-change tests fail); without `void e.offsetWidth` the flash does not restart (measured: 800 ms -> 800 ms). Screenshots of the flash frozen at 0.15 s in light and dark: only the changed number lights up. Flash and update tests 3 times in a row: 30 passed. `npm run test:e2e`: 40 passed. `node test.js`: All tests passed. NOT checked: a real phone, the server.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-21 - Match page: scoreboard card, one h1 (the match name), LIVE / FINISHED pill
- **What:** `public/match.html` new layout (the script logic is the same apart from the new elements): the match name is the only heading (`h1`, was `h2`; the scores were `h1`/`h2`/`h3`). Below it a scoreboard card (`<section aria-label="Score">`): a LIVE (red) or FINISHED (green) pill; for simple sport, table tennis and volleyball the team names left and right of big equal-width numbers (`tabular-nums`, `clamp(40px, 13vw, 64px)`); table tennis / volleyball: "games" / "sets" under them, "Current game: 5 - 3" / "Set 2, to 25: 12 - 10", "Games: 11-7"; cricket keeps its lines (big score, overs, chase in bold, first innings, this over, FREE HIT, extras); the result ("CSE won", engine text, "Draw") on its own line. Page background `--bg` like the home page, content at most 640 px wide. `hidden` attribute instead of inline `style="display:none"`. `public/css/base.css`: `[hidden] { display: none !important }` (so `hidden` also wins over `display: grid`). New `e2e/match-states.js` (real states from the real engines, handed to the page's own `score:update` handler: every sport without a scorer or database) and `e2e/match-board.spec.js` (5 tests). `e2e/live-score.spec.js` checks the names beside the score instead of the removed "A vs B" line. Phase 5, item 1 (commit A of Phase 5; by Claude without questions, at the user's request).
- **Why:** the score was not visually first and "LIVE" was plain text at the bottom; a screen reader's list of headings showed "3 : 1" as the main heading and not the match.
- **Checked:** tests 1-3 of the new file FAIL on the old page (headings `H2: Final, H1: 3 : 1`; no names beside the score; games not in the big row); tests 4-5 (cricket content, no sideways scroll even with long team names) pass on both, as guards. Screenshots of all 5 states (simple live / finished, table tennis, volleyball, cricket chase with free hit) on a 360 px phone, light and dark, looked at. Lowest text contrast per state measured on the rendered page: 4.85 light / 5.78 dark (the LIVE pill, the existing `--live` color), all pass. `npm run test:e2e`: 34 passed. `node test.js`: All tests passed. NOT checked: a real phone, a real screen reader, the server.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-21 - Deployed Phase 3 and Phase 4 of the student-pages plan on the server (by hand)
- **What:** normal deploy of `e0c5cd9`: `backup.sh` (backup saved, 6412 bytes, and copied to S3), `git pull` (`5f964df..e0c5cd9` fast-forward), `docker compose build` (only the `COPY . .` layer changed; packages cached; the known harmless "Bake / buildx" warning), `docker compose up -d` (db and redis healthy, app recreated, Caddy kept running). No database change, no Redis flush, no Caddy restart needed.
- **Note:** the server was already on `5f964df` (the last Phase 3 commit) before this pull, not on the Phase 1 code the changelog last recorded; that earlier pull is not recorded here, and whether Phase 3 was built and running before is not known. From now on both phases are running.
- **Checked:** GitHub run for `e0c5cd9`: all 4 jobs green (see the entry below). NOT checked yet at the time of writing: `docker compose ps`, `/ready`, `./scripts/security-check.sh`, and a real phone (light/dark, Back between tabs, "Updated ... ago", tab icon).
- **Undo:** server (Ubuntu bash, `~/dreamcometrue`): `git checkout c7ebd5a` (Phase 1 code) or `git checkout 5f964df` (Phase 3 only), then `docker compose build`, `docker compose up -d` (no database change to undo). Then fix properly on the laptop with `git revert`.

## 2026-11-21 - Phase 4 pushed; all 4 CI jobs green on GitHub
- **What:** `git push` of `3c4ed1f`..`e0c5cd9` (Phase 3 CI note and the 4 Phase 4 commits: smarter polling, keyed card updates, loading/updated/problem states, tabs as links). NOT deployed yet (the server still runs Phase 1; Phase 3 and 4 wait for the user's deploy).
- **Checked:** GitHub run for `e0c5cd9`: success; `unit`, `image`, `integration` and `e2e` (29 browser tests) all green.
- **Next (by hand, when the user decides):** normal deploy: backup, `git pull`, `docker compose build`, `docker compose up -d`. No database change, no Redis flush, no Caddy restart. Then on a real phone: light and dark, Back button between tabs, the "Updated" line.
- **Undo:** see the entries below.

## 2026-11-21 - Home page: tabs are links (#live, #schedule, #results, #points); Back button and shared links work
- **What:** `public/index.html`: the 4 tab buttons (`onclick="setTab(...)"`) become links inside `<nav class="tabs" aria-label="Sections">`; the chosen one has `aria-current="page"` and the CSS styles that attribute (so look and screen reader can never disagree). The chosen tab comes from the address (`location.hash`; anything unknown = Live) and a `hashchange` listener replaces `setTab()` (a click, Back and Forward all go through it; Points still loads its table). The links use the page font (the buttons used the browser's button font). Tests: new `e2e/home-tabs.spec.js` (4 tests); the 5 older E2E files now find the tabs as links, with `exact: true` (without it "Live" would also match every card that says LIVE). Phase 4, item 3 (commit D, the last of Phase 4; by Claude without questions, at the user's request).
- **Why:** Back left the site instead of going to the previous tab; a shared link always opened on Live; screen readers were not told which tab was chosen.
- **Checked:** the new tests FAIL on the page before this commit (all 4: no links / no `aria-current`) and pass after. Screenshots looked at: phone, light (Points) and dark (Schedule). Contrast on the rendered pages: 58 text styles + chosen tab, all pass. Keyboard: Tab reaches the link tabs with the 3 px ring; a mouse click shows none. `npm run test:e2e`: 29 passed. `node test.js`: All tests passed. NOT checked: a real screen reader, a real phone, the server. Note: each tab click is a new history entry, so Back first walks back through the tabs (that is the point of this change).
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-20 - Home page: skeleton cards while loading, "Updated ... ago", connection-problem bar for screen readers
- **What:** `public/index.html`: (1) until the first answer: 3 grey skeleton cards (`aria-hidden`, a slow pulse that "reduce motion" stops) plus a `.sr-only` "Loading..." for screen readers, instead of the word "Loading..." alone; they sit in the 2 columns on wide screens (grid rule now `:not(.card)`). (2) "Updated just now / 20 s ago / 2 min ago" next to the sports dropdown, redrawn every 5 s from the time of the last good answer (not a live region: a screen reader would hear it every 5 s). (3) The "Connection problem. Showing the last scores." note gets `role="status"` (screen readers read it out) and looks like a bar (pale yellow, 4 px left edge); with no problem it is empty and takes no space, but stays in the page so the next message is announced. This also removes the empty 30 px gap that was always above the list. `public/css/base.css`: `--note-bg` (`#fff1cc` / `#33270f`) and `--skeleton` (`#dfe4ea` / `#2f3843`). `public/js/home-logic.js`: `agoText(ms)` (+ `test.js` tests). New `e2e/home-states.spec.js` (2 tests). Phase 4, item 2 (commit C of Phase 4; by Claude without questions, at the user's request).
- **Why:** the first visit on a slow phone showed one word for seconds; students could not tell how old the scores were; the problem note was never announced to screen-reader users.
- **Checked:** the new E2E tests FAIL on the page before this commit (0 skeletons; no "Updated" line). Breaks, each caught and restored byte for byte: without `role="status"` (bar not found by its role); without the `:empty` rule (`no problem: the bar takes no space`). Screenshots looked at: loading, normal and problem state on a 360 px phone in light and dark, and loading on a 1000 px screen (skeletons in 2 columns). Contrast on the rendered pages: 58 text styles, all pass (bar text 5.29 light / 8.28 dark; "Updated" 6.88 / 8.32). Phase 4 E2E files 3 times in a row: 33 passed. `npm run test:e2e`: 25 passed. `node test.js`: All tests passed. NOT checked: a real screen reader (does NVDA / TalkBack read the bar?), a real phone, the server.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-20 - Home page: only changed cards are updated (focus stays), a changed card flashes once
- **What:** `public/index.html` `render()`: instead of emptying the list and rebuilding every card every refresh, every element has a key (`card:<match id>`, `h:<heading>`, `msg:<text>`, `table:<competition>`) and a signature (what it shows). Same signature as last time: the same element stays untouched. New signature: the SAME element gets the new content in place (so keyboard focus stays even on the card that changed) and a card flashes (pale background fading back in 1.5 s; `--flash` token `#fff9d9` light / `#352f12` dark; all card text >= 4.5 : 1 on it, also the red LIVE; reduced motion: almost instant via `base.css`). `setChildren()` puts the elements in order, moving only what must move. `public/js/home-logic.js`: `cardSignature(m)` and `CARD_FIELDS` (every field a card shows). Two shared `Intl.DateTimeFormat` objects instead of a new formatter per card (`toLocaleString`). `test.js`: `cardSignature` tests, plus a check that reads `card()` from `index.html` and fails if it shows a field missing from `CARD_FIELDS` (that card would never update). New `e2e/home-updates.spec.js` (4 tests; fake `/api/home`, refresh via the `online` event). Phase 4, items 1 and 5 (commit B of Phase 4; by Claude without questions, at the user's request).
- **Why:** rebuilding everything every 10 s threw away keyboard focus and a screen reader's place, could not show what changed, and made cheap phones redo all the work.
- **Checked:** the new E2E tests FAIL on the old page (unchanged card rebuilt; focus lost: `Received: inactive`; tab switch rebuilt cards); the "new / removed match" test passes on both (a guard). Breaks, each caught and restored byte for byte: `venue` removed from `CARD_FIELDS` (`card() shows m.venue but it is not in CARD_FIELDS`); `keep()` always rebuilding (3 E2E fail); no flash class (1 fails). Date text old vs new formatter in Chromium: 5000 pairs in 5 languages (en-IN, en-US, en-GB, hi-IN, gu-IN), 0 different. Look, light and dark, same data: all CSS values of 492 elements identical; 23 of 24 screenshots identical, the 24th has 21 pixels of the known tab-bar rendering noise (rows 68-70, at most 2 of 255; two captures of the new page are identical). Flash frozen at 0.1 s and looked at in both themes; with reduced motion it is over within 150 ms and the new score shows. Update tests 3 times in a row: 12 passed. `npm run test:e2e`: 23 passed. `node test.js`: All tests passed. NOT checked: a real screen reader, a real phone, the server.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-20 - Home page: smarter polling (60 s when nothing is live, backoff with jitter after errors)
- **What:** new `public/js/home-logic.js` (pure logic, loaded by the page and tested by `test.js`, built like `queue.js`): `nextDelay(failures, anyLive, random)`: after a good answer 10 s if a match is live, 60 s if not; after errors 10, 20, 40, then 60 s at most; every wait +-20 % random spread. `public/index.html`: the fixed 10 s `setInterval` is replaced by one `setTimeout` planned after each answer (`schedule()`); `failures` counts errors in a row (reset by one success); a hidden tab sends nothing but keeps planning; the `online` event (network back) refreshes at once. `test.js`: `nextDelay` tests. New `e2e/home-polling.spec.js` (5 tests with a fake `/api/home` and Playwright's fake clock). Phase 4, step 4 of the student-pages plan, done first (commit A of Phase 4; by Claude without questions, at the user's request).
- **Why:** before, every phone asked every 10 s even when nothing was live (6 times more requests than needed), and kept asking every 10 s, all in the same rhythm, while the server was in trouble. Now a struggling server gets fewer requests, spread out; a phone whose network comes back does not wait.
- **Trade-off:** with nothing live, a match that STARTS shows as live up to about 72 s later on an open home page (before: up to 10 s). Opening or returning to the page refreshes at once; the match page itself is unchanged (live push).
- **Found while doing it:** my first version planned nothing while the tab was hidden and relied on `visibilitychange` to restart; the old `setInterval` recovered even when that event never comes (it can be missed on some phones after a pause). Changed so a hidden tab keeps planning; the new E2E test FAILS on my first version (`no request within 13000 ms`). Also my first E2E test measured waits from the wrong moment (would have failed a correct page by bad luck); it now counts requests inside the page and moves fake time in 1 s steps.
- **Checked:** the new E2E tests FAIL on the old page (`wait 10000 ms, expected about 60000`, same for errors and `online`; the "live: 10 s" test passes on both, as it should). Breaks of `nextDelay`: no backoff -> unit test and E2E fail; no jitter -> unit test fails (the E2E checks ranges, so it cannot see this); restored byte for byte. Polling tests 5 times in a row: 25 passed. `npm run test:e2e`: 19 passed. `node test.js`: All tests passed (one wrong expected value in my own new test was fixed first: 11999.6 rounds to 12000). NOT checked: a real phone, the server.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-20 - Phase 3 pushed; all 4 CI jobs green on GitHub
- **What:** `git push` of `db893ca`..`5f964df` (Phase 2 CI note and the 4 Phase 3 steps: tokens in `base.css`, dark mode, focus ring / label / reduced motion, 2 columns / icon / theme-color). NOT deployed yet.
- **Checked:** GitHub run for `5f964df`: success; `unit`, `image`, `integration` and `e2e` (14 browser tests) all green.
- **Next (by hand, when the user decides):** normal deploy on the server: backup, `git pull`, `docker compose build`, `docker compose up -d`. No database change, no Redis flush, no Caddy restart. Then look on a real phone in light and dark.
- **Undo:** see the four entries below.

## 2026-11-20 - Student pages: 2 card columns on wide screens, tab icon, browser-bar color
- **What:** `public/index.html`: one `@media (min-width: 640px)` rule: the match list (`main`) becomes a 2-column grid (20 px between columns; headings, tables and messages use the full width). Under 640 px nothing changes (mobile first: the CSS above the rule is the phone layout). Both pages: a tab icon written into the page as an SVG data URI (navy square, white ring, red "live" dot; no extra download) and `<meta name="theme-color">` for light (`#1f3a5f`) and dark (`#3a6fb3`), the same values as `--brand` (a meta tag cannot use CSS variables; a note in `base.css` says to change them together). New `e2e/wide-screen.spec.js` (2 tests); `e2e/smoke.spec.js`: icon and theme-color present on both pages. Phase 3, step 4 (last step of Phase 3) of the student-pages plan (done by Claude without questions, at the user's request).
- **Why:** on a laptop or tablet one card was stretched over the whole width; real Chrome asked for `/favicon.ico` on every visit and got `404`; the phone's browser bar now matches the header.
- **Checked:** throwaway scripts (not in the repo). Phone (360 px), light and dark: 12 of 12 screenshots and all CSS values identical before and after. Desktop: the match page unchanged; the home page Live and Schedule tabs now 2 columns (screenshot looked at); the Points tab only 21 pixels of the known tab-bar rendering noise. A logging proxy in front of the server: full Chrome (`channel: "chromium"`) asked for `/favicon.ico` -> `404` before, no request after; the default headless browser never asks for icons, so it cannot show this. The icon looked at at 16, 32 and 64 px on light and dark browser bars. New tests FAIL with the grid removed, with the switch at 600 px instead of 640 px, and with the icon removed from the match page; files restored and compared byte for byte. `npm run test:e2e`: 14 passed. `node test.js`: All tests passed. NOT checked: a real phone (browser-bar color shows only there), a real tablet, the server.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-20 - Student pages: clear keyboard focus, a name for the sports dropdown, reduced motion
- **What:** `public/css/base.css`: (1) `:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px }` with a new `--focus` token (`#1a5fb4` light, `#9ec5ff` dark); (2) `.sr-only` (text only screen readers read); (3) `@media (prefers-reduced-motion: reduce)`: every animation and transition lasts 0.01 ms. `public/index.html`: `<label for="comp" class="sr-only">Sport</label>` for the sports dropdown. New `e2e/accessibility.spec.js` (3 tests). Phase 3, step 3 of the student-pages plan (done by Claude without questions, at the user's request).
- **Why:** (1) the browser's default keyboard ring was a thin dark line, almost invisible around the navy "Live" tab, so a keyboard user could not see where they were; (2) the dropdown had no label: a screen reader said only "combo box, All sports"; (3) the score flash planned in Phases 4-5 must not animate for people who asked their phone for less motion.
- **Choices:** `:focus-visible`, not `:focus`: a tap or mouse click shows no ring (the browser decides), Tab does. Ring colors at least 3 : 1 against page, cards and tab bar (light 5.80 / 6.29, dark 9.05 / 10.48+). Reduced motion uses 0.01 ms, not `animation: none`: checked in Chromium that `animationend` still fires (after 42 ms) with our rule and never fires with `none` (code waiting for it would hang). No animation exists today, so this rule changes nothing yet. Note: `index.html` already has a class `.bar` (the dropdown row); the warning-bar style planned for `base.css` will need another name.
- **Checked:** throwaway scripts (not in the repo). Without the keyboard, light and dark: 24 of 24 screenshots and all CSS values of 348 elements identical before and after (the `.sr-only` label is skipped; it is not on screen). With the keyboard, both themes: Tab reaches Live, Schedule, Results, Points, the dropdown, the first card, each with the 3 px ring (screenshots looked at by eye: clearly visible on the navy tab and around a card); a mouse click on a tab: no ring. New E2E tests: each FAILS when its part is removed (ring rule: `Received: "auto"`; label: dropdown with name "Sport" not found; reduced-motion block: animation still 2 s); files restored and compared byte for byte. `npm run test:e2e`: 10 passed. `node test.js`: All tests passed. NOT checked: a real screen reader (NVDA / TalkBack), a real phone, the server.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-20 - Student pages: dark mode (follows the phone's light/dark setting)
- **What:** `public/css/base.css`: `color-scheme: light dark` on `:root` (the browser also switches its own parts: dropdown, tab button text, default text, scrollbars) and `@media (prefers-color-scheme: dark)` with dark values for 17 tokens (backgrounds, text, greys, link, live/done/result/upcoming, note, lines, table header, shadow, and a brighter navy `--brand: #3a6fb3`). Two new tokens with the same light value as before: `--link` (back link text; `--brand` is a BACKGROUND color, navy text would be unreadable on dark) and `--on-highlight` (FREE HIT text, black in both themes; before it took the page text color, which would be light on yellow in dark mode). `public/match.html`: body background `var(--surface)` (white in light, as before), back link `var(--link)`, FREE HIT text `var(--on-highlight)`. No toggle button (follows the phone setting). Unchanged in dark: red alert bar, yellow FREE HIT. Phase 3, step 2 of the student-pages plan (dark colors chosen by Claude without questions, at the user's request; any value can be changed later).
- **Why:** night matches, battery on OLED phones, and students who set their phone to dark; the tokens from step 1 made this a values-only change.
- **Found while checking:** all text passed the numbers, but the screenshot showed the chosen tab was hard to see in dark mode: the light navy is 1.4 : 1 against the dark tab bar (WCAG asks 3 : 1 for a state you must see). The dark navy `#3a6fb3` is 3.1 : 1 against the tab bar and keeps white text on it at 5.1 : 1 (a narrow window; computed for 7 candidates).
- **Checked:** throwaway scripts (not in the repo). Rendered pages, phone size, light and dark, home page (all 4 tabs, the "Connection problem" note) and match page (plus the normally hidden red bar and FREE HIT): every visible text style measured against its real background, 52 text styles + the chosen tab: all pass (lowest dark: LIVE 5.78, chosen tab 3.13; lowest light: LIVE 4.85, today's color). The checker FAILS with a bad dark grey `#444` (1.65) and with the old navy in dark (tab 1.4); restored. Light mode before vs after: 24 of 24 screenshots pixel-identical; only 2 computed values differ, both invisible in light (`color-scheme`, and the match page body background transparent -> white over the white page). Screenshots of the dark pages looked at by eye. `npm run test:e2e`: 7 passed. `node test.js`: All tests passed. NOT checked: on a real phone, on the server, and the scorer/admin pages (unchanged, they do not use `base.css`). Known and left for a later design step: in LIGHT mode the grey edge of an upcoming card (1.9 : 1) and the green edge of a finished card (2.96 : 1) are below 3 : 1 (the card also says the status in words).
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-20 - Student pages: colors as design tokens in a shared `base.css` (no visible change)
- **What:** new `public/css/base.css`: every color of the two student pages as a named token on `:root` (`--bg`, `--surface`, `--text`, `--text-muted`, `--brand`, `--live`, `--done`, `--alert`, ... 20 colors), plus `--radius`, `--shadow`, `--font`, and the two rules both pages share (`body` font + margin, `.small` color). `public/index.html` and `public/match.html` link it before their own `<style>` and use `var(--name)` instead of color codes (no color code left in either page). `e2e/smoke.spec.js`: new check on both pages that `base.css` loaded (the `--brand` token exists). Scorer and admin pages unchanged. Phase 3, step 1 of the student-pages plan (done by Claude without questions, at the user's request).
- **Why:** colors were repeated in both pages (navy 4 times; the same grey in both files); dark mode (next step) only needs other values for the same names. This step is a refactor: same look, cleaner code.
- **Kept on purpose (visible changes, for later steps):** the home page red `#d22` (`--live`) and the match page bar red `#c33` (`--alert`) stay two tokens; the match page keeps its white background and default black text; no spacing or font-size scale yet (today's values, e.g. 14 px and 10 px, are not on a 4 px scale, so using one now would move things).
- **Checked:** throwaway script (not in the repo) with Playwright on fixed test data (upcoming, live and finished match): home page on all 4 tabs and the match page (live and finished), desktop 1280 px and phone 360 px. Old vs new pages on the same data: all CSS values of all 468 elements identical (`getComputedStyle`, the new token names themselves not counted); 23 of 24 screenshots pixel-identical, the 24th (desktop, Schedule tab) differs by 71 pixels in the tab bar by at most 2 of 255 color steps, and the OLD page photographed twice differs in the same way (rendering noise, not this change). The script itself was checked: two captures of the same pages are identical, and changing one grey from `#555` to `#556` gives 140 differences. A typo in the link (`basee.css`): the comparison finds it (red bar loses its red; its text falls back to black, so it stays readable) and the new smoke check FAILS; restored. `/css/base.css` from the server: `200 text/css`, ETag, and `304` on a plain revalidation (Node `fetch` gets 200 because it adds `Cache-Control: no-cache` itself). `npm run test:e2e`: 7 passed. `node test.js`: All tests passed. NOT checked: on a real phone and on the server (Caddy needs no change: it gzips and passes `/css/` like any other file).
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-20 - Phase 2 pushed; all 4 CI jobs green on GitHub
- **What:** `git push` of `f7fa2e6`..`4c60e65` (Playwright setup, 3 scenarios, CI job). Nothing deployed: these commits only add tests and CI, the server image does not change.
- **Checked:** GitHub run for `4c60e65`: success. `unit`, `image`, `integration` and the new `e2e` job all green; in `e2e` the Chromium install and "End-to-end tests" passed, "Keep the Playwright report" was skipped (it runs only on failure). The `image` job built the production image with the new `.dockerignore` lines and the app still runs as a normal user (this was "not checked" in the setup entry).
- **Undo:** see the four entries below.

## 2026-11-20 - GitHub runs the E2E tests (4th CI job)
- **What:** `.github/workflows/test.yml`: new job `e2e`, next to `unit`, `image` and `integration`. Same Postgres 16 and Redis 7 services and test URLs as the integration job, Node 22.23, `npm ci`, `npx playwright install --with-deps chromium` (browser + the Linux libraries it needs), `npm run test:e2e`. Only when a test fails: the Playwright report and traces are kept for 7 days as a download on the run page (`actions/upload-artifact@v7`). Limit 15 minutes. Phase 2, step 4 (last step of Phase 2) of the student-pages plan.
- **Why:** a commit that breaks the student pages gets a red cross on GitHub before anyone deploys it (rule: deploy only a green commit).
- **Checked:** the workflow file is valid YAML (4 jobs). `actions/upload-artifact` v7 exists (looked up on GitHub's public API; v7.0.0 since 2026-02-26). Laptop run with `CI=true` (as on GitHub: `test.only` forbidden, HTML report written): 5 passed; `playwright-report/` and `test-results/` are ignored by Git. NOT checked: the job itself on GitHub; it runs on the next push (not pushed yet). If it fails there, download "playwright-report" from the run page.
- **Undo:** `git revert <this commit>` (CI only; nothing to deploy).

## 2026-11-20 - E2E scenarios 2 and 3: server down / back, and 360 px phone size
- **What:** new `e2e/reconnect.spec.js`: starts its OWN `server.js` on a free port (so stopping it does not break the other tests), opens a match page, stops the server -> the red bar must say "Reconnecting... the score below may be out of date" and the old score stays; starts the server again on the same port -> the bar must go away (15 s limit) and a new point must reach the page (it re-joined its match). New `e2e/phone-size.spec.js` (360 x 740, phone mode): home page on all 4 tabs and the match page must be laid out 360 px wide and must not scroll sideways. `e2e/helpers.js`: new `freePort()`. Phase 2, step 3 of the student-pages plan (written by Claude: no questions that day).
- **Why:** the coming redesign touches the connection bar and the layout of both pages; these tests must be green before it.
- **Found while writing it:** "no sideways scroll" alone does NOT catch a missing `<meta name="viewport">`: a phone then lays the page out 980 px wide and shrinks it (tiny text, but nothing scrolls). The test checked that and passed on the broken page, so a layout-width check (must be 360) was added.
- **Checked:** laptop, test containers up. `npm run test:e2e`: 5 passed, 3 runs in a row (7-9 s each). Deliberate breaks, each FAILED the new tests and each file was restored with `git checkout`: bar never shown (`Received: hidden`); page does not re-join after a reconnect (`Received: "0"`, a realistic bug); a 420 px wide box on the home page (`sideways scroll on the Live tab`, `Received: 60`); viewport meta removed from the match page and from the home page (`Received: 980`). `node test.js`: All tests passed. NOT checked: on GitHub (CI job is the next step); the "Cannot reach the server" text when the page OPENS while the server is down (the page itself comes from the server, so this test cannot open it then; it was checked with a fake in Phase 1 step 6).
- **Undo:** `git revert <this commit>` (test files only; nothing to deploy).

## 2026-11-20 - E2E scenario 1: a scorer's point reaches the student's match page
- **What:** new `e2e/live-score.spec.js`: a new `simple` match; the student (Chromium) opens the home page, the Schedule tab, the match card; the match page shows the team names and 0 : 0; the scorer (`socket.io-client`, logged in like the phone) sends a point for team A; the page must show 1 within 3 s without a reload, team B still 0. `e2e/helpers.js`: `addMatch` now returns `{ id, teamA, teamB }` with team names unique to that match (old matches stay in the test database until `down`; a locator that finds two cards stops with a "strict mode" error); new `waitUntilOnHome(url, id)`. Phase 2, step 2 of the student-pages plan (written by Claude, not by the user: no questions that day).
- **Why:** this is the main promise of the site ("scorer taps, student sees it") checked through the whole stack: browser, server, Postgres, Redis, Socket.IO.
- **Found while writing it:** `/api/home` is cached for 3 s (`home.js`) and a match inserted straight into the database does not clear that cache. When something asked for `/api/home` just before, the new match was missing on the first page load; the test still passed, but only after 10.4 s (the click waited for the page's next 10 s poll). `waitUntilOnHome` waits until the list has the match, and the card click now has a 5 s limit, so this can no longer pass slowly by luck. Not a bug in the site: on the real site matches are added in the admin panel, which clears the cache (`home.invalidate()`).
- **Checked:** laptop, test containers up. Normal run: passed (0.3-0.5 s). An extra `/api/home` request just before the match is created: passed (3.7 s, the wait). The same request WITHOUT the wait: FAILS (`locator.click: Timeout 5000ms exceeded`). `match.html` with the team A score line removed: FAILS at the last step (`Received: "0"`); file restored with `git checkout`. `npm run test:e2e`: 2 passed. `node test.js`: All tests passed. NOT checked: on GitHub (CI job comes later).
- **Undo:** `git revert <this commit>` (test files only; nothing to deploy).

## 2026-11-20 - Playwright end-to-end tests: setup and a first smoke test (dev only)
- **What:** new dev package `@playwright/test` 1.64.1, pinned exactly (`package.json`, `package-lock.json`; all 3 new packages are `"dev": true`). New script `npm run test:e2e`. New files: `playwright.config.js` (Chromium only, 1 worker, no retries, 30 s per test, trace kept on failure), `e2e/helpers.js` (starts the real `server.js` against the `docker-compose.test.yml` Postgres/Redis, runs migrations, adds the test scorer `e2e_scorer`, creates `simple` matches, a scorer socket that sends points), `e2e/global-setup.js` (runs once: migrations, test scorer, server on port 3100; stops it after all tests), `e2e/smoke.spec.js` (home page opens and loads the list). `.gitignore`: `test-results/`, `playwright-report/`. `.dockerignore`: `e2e`, `playwright.config.js` and those two folders. Phase 2, step 1 of the student-pages plan.
- **Why:** the coming redesign (Phases 3-6) rewrites the student pages; a real-browser test must be green BEFORE that, so it can catch what the redesign breaks.
- **Checked:** laptop, test containers up: `npm run test:e2e`: 1 passed (about 24 s in total, most of it the start). With the home page's fetch pointed at a wrong URL the test FAILS ("Cannot load the scores..."); file restored with `git checkout`. Port 3100 is free again after a run (the server is stopped). With another program on 127.0.0.1:3100 the run stops at once with "port 3100 is already in use". `node test.js`: All tests passed. The helper refuses a database whose name does not end in `_test` (same rule as `test-integration.js`; not run against a wrong name). NOT checked: on GitHub (the CI job comes in a later step), the Docker image build with the new `.dockerignore` lines.
- **Laptop setup once:** `npx playwright install chromium` (PowerShell) downloads the browser into `%LOCALAPPDATA%\ms-playwright`, outside the project.
- **Undo:** `git revert <this commit>`, then `npm ci`. Nothing to deploy (the server image never contains these files).

## 2026-11-20 - Deployed Phase 1 of the student-pages plan on the server (by hand)
- **What:** normal deploy of `c7ebd5a` (the 7 Phase 1 commits `f4f139d`..`c7ebd5a`: 304 on home polls, minified Socket.IO client, one home request at a time, dropdown rebuilt only on change, Points "Loading...", match page "Cannot reach the server", `join-match` id check). `migrate.js`: "Database is up to date" (no database change in these commits). `docker compose up -d`: only the app was recreated; no Redis flush (no engine or state change), no Caddy restart (Caddyfile unchanged).
- **Checked:** GitHub run for `c7ebd5a`: success (unit tests, image build, integration test with the new case 9). Server: `docker compose ps`: all 4 containers Up, db and redis healthy; `/ready` -> `{"ok":true,"failed":[]}`; `./scripts/security-check.sh`: 27 passed, 0 warnings, 0 failed (disk 41% full). Note: `ps` showed db, redis and caddy "Up 5 minutes" (they had restarted about 5 minutes before the deploy; the reason was not recorded here).
- **Before the deploy:** read-only match-id check `SELECT id FROM matches WHERE NOT (id ~ '^[a-z0-9-]{1,40}$')`: `(0 rows)`, so no existing match is blocked by the new `join-match` rule. `backup.sh`: backup saved (6354 bytes) and copied to S3. `git pull`: `fa473f9..c7ebd5a` fast-forward (the server was on `fa473f9`; `7a234ca` was a test-only commit never pulled there). `docker compose build`: built (only the `COPY . .` layer changed; packages cached). It printed "Docker Compose is configured to build using Bake, but buildx isn't installed": a harmless warning, the normal builder was used.
- **Browser check on the real site (`https://<server IP>`):** home page: `home` poll `304`, sent from page line 206 (the NEW `index.html`; the old one was line 188). Match page (`sm-` match): `socket.io.min.js` (`304` from the browser's copy, so the new file name is live), match details fetch from line 145 (NEW `match.html`; old line 132), connection upgraded to WebSocket (`101`). `wrs_env.js` and `recordConsoleEvents.js` in the list come from a browser extension, not from the site.
- **Not checked / not reported:** a scorer point reaching the match page on the real site, the Points tab "Loading..." text, a phone.
- **Undo:** server (Ubuntu bash, `~/dreamcometrue`): `git checkout fa473f9`, `docker compose build`, `docker compose up -d` (the code that ran before; no database change to undo). Then fix properly on the laptop with `git revert`.

## 2026-11-20 - Server: `join-match` ignores malformed match ids
- **What:** `server.js`: one shared rule `MATCH_ID_RE = /^[a-z0-9-]{1,40}$/` (the rule `/api/match/:id` already had), now used by `/api/match/:id` AND by the socket event `join-match`. A `join-match` with an id that does not fit is ignored at once: before leaving the current match, before Redis and before the database. `test-integration.js`: new case 9; the `viewer()` helper also returns its socket. Phase 1, step 7 (last step of Phase 1) of the student-pages plan.
- **Why:** `join-match` accepted any string up to the 10 KB message limit and looked it up in Redis and Postgres. Case 9 also found a real side effect in the old code: a malformed `join-match` made the socket LEAVE the match it was watching, so it got no more score updates.
- **Checked:** all ids made by the code fit the rule: admin panel `cr-`/`tt-`/`vb-`/`sm-` + 6 hex characters, `add-match.js` (lowercase, digits, dashes, up to 30), `seed.js` (`tt-1`, `tt-2`), the integration test ids. Integration test against the test database (`docker-compose.test.yml`): all 11 cases passed, including case 9 (5 malformed ids, including a 5000-character one: no answer; the viewer still gets its match's next point; a good id still switches the match). With the OLD `server.js` case 9 FAILS ("the viewer must still get its match after the malformed joins"); the new file was put back and checked byte for byte. `node test.js`: All tests passed. `node --check server.js`: OK. NOT checked: the ids in the REAL server database (I never touch production).
- **Before deploying:** on the server (Ubuntu bash, `~/dreamcometrue`), read-only check that no existing match has an id outside the rule (such a match would show "Match not found" and no live score): `docker compose exec -T db psql -U livescore -d livescore -c "SELECT id FROM matches WHERE NOT (id ~ '^[a-z0-9-]{1,40}\$')"`. It must print `(0 rows)`.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-20 - Match page says so when the server cannot be reached
- **What:** `public/match.html`: a `connect_error` handler and a small `showConn(text)` helper for the red bar at the top. Server not reachable before any score arrived: "Cannot reach the server. Trying again..."; after a score was shown: "Reconnecting... the score below may be out of date" (same text as before). A `gotScore` flag tells the two apart. The bar hides on `connect` as before. 15 lines added, 2 changed. Phase 1, step 6 of the student-pages plan.
- **Why:** Socket.IO fires `disconnect` only after a connection existed. When the page OPENED while the server was down (or the phone had no network), only `connect_error` fired, which the page ignored: it said "Loading..." forever with no warning.
- **Checked:** throwaway Node script (not in the repo) that runs the page's real script with a fake page and fake socket: server down at open -> the "Cannot reach the server" bar (also after a 2nd failed try); connect -> bar hidden and `join-match` sent; score shown; disconnect and failed retries after that -> "Reconnecting..." bar; connect -> hidden. The same script FAILS on the old page (bar stays hidden). With the REAL `socket.io-client` and `socket.io` from `node_modules` (port 3197, no server for 1.5 s): 4 `connect_error` events, then it connected by itself once a server started, so the client keeps retrying after `connect_error` (the fix relies on this). `node test.js`: All tests passed. NOT checked: in a real browser and on a phone. Not changed: an unknown match id already shows "Match not found" (from `/api/match/:id`).
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-20 - Points tab says "Loading..." until the points table arrives
- **What:** `public/index.html`: a `standingsLoaded` flag, set when `/api/standings` answers OK. Until then the Points tab shows "Loading the points table..." (or "Cannot load the points table. Trying again..." after a network error) instead of the table code. 6 lines added, 1 changed. Phase 1, step 5 of the student-pages plan.
- **Why:** the points table is only fetched on the Points tab. On the first click the page still had the empty starting value, so it said "No finished group-stage matches yet." for a moment, which is wrong when there are finished matches. This also covers the small gap noted in the step 3 entry (a Points click while a request is running now shows "Loading..." until the next poll, not the wrong text).
- **Checked:** throwaway Node script (not in the repo) that runs the page's real script with a fake page and a controllable fake fetch: right after clicking Points: "Loading the points table...", not the empty message; after the reply: the table (team shown); a real empty table still says "No finished group-stage matches yet."; network error before the first table: "Cannot load the points table. Trying again...". The same script FAILS on the old page. Step 3 and step 4 checks still pass. `node test.js`: All tests passed. NOT checked: in a real browser and on a phone. Not changed: if `/api/standings` answers an error status (e.g. 500) the tab keeps saying "Loading..." until a later poll succeeds.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-20 - Home page: sports dropdown is rebuilt only when the list of sports changes
- **What:** `public/index.html` `fillCompetitions()`: remembers the list of sports now in the dropdown (as JSON text) and returns at once when the new list is the same. 7 added lines. Phase 1, step 4 of the student-pages plan.
- **Why:** before, every poll (every 10 s) emptied and refilled the `<select>`. On some phones that closes or resets the dropdown while the student is choosing, and screen readers lose their place. The list of sports changes only when the admin adds or removes a sport.
- **Checked:** throwaway Node script (not in the repo) that runs the page's real script with a fake page and fake data: first load builds the dropdown once (All sports + 2); 3 more polls with the same list: not rebuilt and the chosen sport stays; a new sport: rebuilt once, choice kept; the chosen sport removed: rebuilt, back to "All sports". The same script FAILS on the old page (rebuilt on every poll). The step 3 check still passes. `node test.js`: All tests passed. NOT checked: in a real browser and on a phone (open the dropdown and wait 10 s: it must stay open).
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-20 - Home page: one request at a time (no pile-up, no old reply on top)
- **What:** `public/index.html` `refresh()`: a `busy` flag. If a request to `/api/home` is still running, a new refresh (10 s timer, coming back to the tab, Points tab) does nothing; the flag is cleared in `finally`, so after a success AND after an error. 8 added lines. Phase 1, step 3 of the student-pages plan.
- **Why:** on a slow network a reply can take more than 10 s. Before, the timer kept starting new requests: they piled up (DevTools custom profile 15 s latency: 4 `home` requests pending at once, each slower: 15, 25, 30, 35 s) and an OLD reply arriving last put an older score back on the home cards for up to 10 s (score going backwards, a finished match shown as live again, a wrong "Connection problem" note). The match page was not affected (Socket.IO + `version` check). The database is never wrong; only the screen was.
- **Checked:** throwaway Node script (not in the repo) that runs the page's real script with a fake page and a fake fetch: while a request waits, 3 more refresh calls start no new request; after a success and after a network error the next refresh asks again. The same script FAILS on the old page (4 requests at once) and on a copy without the `finally` line. `node test.js`: All tests passed. NOT checked: in a real browser and on a phone after the change. Known small gap: clicking Points while a request is already past its standings step shows the empty-table text until the next poll (about 10 s); Phase 1 step 5 (Loading text) is planned for that.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-12 - Match page loads the minified Socket.IO client
- **What:** `public/match.html` line 48: `/socket.io/socket.io.js` -> `/socket.io/socket.io.min.js` (1 line). Phase 1, step 2 of the student-pages plan. The Socket.IO server already serves both files (same version, from `node_modules/socket.io/client-dist`); no package or server change.
- **Why:** it was the biggest file on the match page. On disk 153,519 bytes (readable copy) vs 47,295 bytes (minified); sent gzipped. Every student downloads it on the first visit, often on slow mobile data.
- **Checked:** laptop dev server, Chrome DevTools, "Slow 4G", cache disabled. Before: `socket.io.js` 200, 37.8 kB transferred, 798 ms. After: `socket.io.min.js` 200, 15.1 kB, 681 ms. The page showed the score; a point added on the scorer page appeared on the match page without a reload; the connection still upgrades to WebSocket (101). `node test.js`: All tests passed. Note: a typo in the name (`/socket.io/socket.min.js`) answers 400, not 404 (Socket.IO treats unknown `/socket.io/` paths as a broken connection attempt) and the page then has no live score. NOT checked: on a phone and on the real server.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-12 - Home page polls can now get "304 Not Modified"
- **What:** `public/index.html`: the `/api/home` and `/api/standings` requests use `cache: "no-cache"` instead of `cache: "no-store"` (2 lines). Phase 1, step 1 of the student-pages plan.
- **Why:** `no-store` made the browser skip its cache completely, so it never sent `If-None-Match` and the server's ETag + ready-made answer (`sendPacket` in `server.js`) never answered 304 to the real page: every poll (every 10 s, every student) downloaded the full JSON again. `no-cache` means "keep a copy, but always ask the server first". The page code still gets status 200 with the full body (the browser fills it in from its copy), so nothing else in the page changes. The match page's `/api/match/:id` fetch already got 304s (it never had `no-store`).
- **Checked:** laptop dev server, Chrome DevTools, "Slow 4G". Before: every `home` poll `200`, 0.8 kB transferred. After: first poll after a reload `200`, then every poll `304`, 0.2 kB (headers only). Time per poll unchanged (~590 ms = the throttling delay; a 304 still makes one trip to the server, it only saves the bytes). Laptop data has few matches; the saving per poll grows with the number of matches. `node test.js`: All tests passed. NOT checked: on the real server and on a phone; the Points tab (`/api/standings`) was not looked at in DevTools.
- **Undo:** `git revert <this commit>`, then the normal deploy (`docker compose build`, `docker compose up -d`).

## 2026-11-12 - Test for the inner safety net of `applyAction`
- **What:** new case 8 in `test-integration.js`. In the TEST database only, a temporary trigger refuses to save one action, so the error happens in the middle of `applyAction` (the INSERT), after login, permission check and match read. Checks: the phone gets `{ok:false, error:"server error", retry:true}`; the server log says `applyAction failed:` (the inner net answered, not the outer one); a retry with the same id gets the same answer and nothing is saved (a "stuck" entry); Postgres shows no server connection left inside the failed transaction; 12 more actions on the same match work; after the trigger is removed, the same id saves normally. The trigger is always removed (`finally`). No server code changed.
- **Why:** the outage test (case 6) fails earlier, in the permission check, so this branch (`server.js` applyAction `catch`: ROLLBACK + `retry:true`) had never run in a test.
- **Checked:** 3 clean runs in a row passed; Node 22.23: passed; `node test.js`: All tests passed. 3 deliberate breaks of `server.js`, each failed case 8: answer without `retry`; no inner net (error goes to the outer one); `ROLLBACK` removed. The last one was first NOT caught (a retry happened to reuse the broken connection and the pool threw it away, so later actions worked by luck); the direct Postgres check was added and then caught it. `server.js` restored with `git checkout` each time.
- **Undo:** `git revert <this commit>` (test file only; nothing to deploy).

## 2026-11-12 - Deployed the security update on the server (by hand)
- **What:** normal deploy of `fa473f9` (only the app restarted). This `git pull` also removed the no-longer-tracked `node_modules` folder from `~/dreamcometrue` (expected; the app uses the one inside its image).
- **Checked:** GitHub run for `fa473f9`: all 3 jobs green. Server: `git log` shows `fa473f9`; inside the app `body-parser 2.4.0, qs 6.17.1`; `/ready` ok; `security-check.sh` 27 passed, 0 warnings, 0 failed; the user logged in on the admin page and the scorer page.
- **Undo:** see the security update entry below.

## 2026-11-12 - Security update: `body-parser` 2.4.0, `qs` 6.17.1 (`npm audit fix`)
- **What:** `package-lock.json` only: `body-parser` 2.3.0 -> 2.4.0 and `qs` 6.16.0 -> 6.17.1 (both used by express 5.2.1, inside its allowed ranges). No code change. `npm audit`: 0 vulnerabilities (was 1 high, 1 moderate).
- **Why:** `body-parser` < 2.4.0 (GHSA-27r3-jxmh-p828, high): after reading a compressed request body it left the decompression stream attached with no error handler; the advisory says one request with junk bytes after the compressed data can crash the process, before login or routing (we use it through `express.json()` for `/login` and the admin API). `qs` <= 6.16.0 (GHSA-6pq8-jhm2-2vcw, moderate): `qs.stringify` with `arrayFormat: 'comma'` can throw; our code never calls it, so low risk, but fixed with the same update.
- **Honest note:** I could not make the crash happen here. 8 kinds of bad compressed bodies (gzip, deflate, brotli; all at once or split) on Node 22.23 and Node 26 with 2.3.0: the server answered 200 or 400 and stayed up. I read the 2.3.0 -> 2.4.0 code change: 2.4.0 now detaches, silences and destroys that stream after reading. Updating anyway because it is the maintainers' patch and a minor version step. A test that passed before the update was dropped, because it proved nothing.
- **Checked:** laptop and Node 22.23 (clean `npm ci` from the new lock): `node test.js` and `test-integration.js` all passed. Production image: `check-image-user.sh` OK; server started; `/ready` 200; `/login` normal 200, broken JSON 400 "bad request", gzip-compressed login 200; no crash lines in the log.
- **Undo:** `git revert <this commit>`, `docker compose build`, `docker compose up -d`.

## 2026-11-12 - Deployed the `dotenv` removal on the server (by hand)
- **What:** normal deploy of `a2ac227` (only the app restarted).
- **Checked:** GitHub run for `a2ac227`: all 3 jobs green. Server: `git log` shows `a2ac227`; inside the app `require('dotenv')` fails ("dotenv gone"); `/ready` ok; `security-check.sh` 27 passed, 0 warnings, 0 failed.
- **Undo:** see the `dotenv` entry below.

## 2026-11-12 - `node_modules` is no longer stored in Git
- **What:** `git rm -r --cached node_modules`: Git stops tracking the 4124 package files (about 18 MB) that were committed by accident in `a231348` (2026-10-11), before `.gitignore` listed `node_modules`. The files on the laptop are untouched; `.gitignore` keeps the folder out from now on. Old copies stay in Git history (removing them would need a history rewrite and a force push: not done).
- **Why:** `package-lock.json` already fixes every version and `npm ci` recreates the folder; the tracked copy made every package change a diff of thousands of files (the `dotenv` removal deleted ~1250 lines in it), held Windows-only files and old package code in a public Linux repo, and could be used by mistake instead of a clean install. The website never used it: the Docker image excludes it (`.dockerignore`) and installs its own copy with `npm ci`, and no server script runs `node` outside Docker.
- **Server note:** the next `git pull` on the server deletes the `node_modules` folder from `~/dreamcometrue`. That is expected and harmless (the app runs from its image).
- **Checked:** Git tracks 0 files under `node_modules`; the laptop still has all 4124; `git status` does not show the folder (ignored); `node test.js`: All tests passed. A fresh clone of this commit (no `node_modules` at all): production image builds, `check-image-user.sh` OK, server starts, `/ready` ok.
- **Undo:** `git revert <this commit>` (puts the files back under Git; nothing to do on the server).

## 2026-11-12 - Removed the unused `dotenv` package
- **What:** `npm uninstall dotenv`: removed from `package.json` and `package-lock.json` (npm also wrote the existing `engines: 22.x` into the lock file). The `dotenv` files under `node_modules/` that were tracked in Git are deleted too. `docs/CODEMAP.md`: the "UNSURE whether something else loads .env" note now says `npm start` loads it with Node's own `--env-file` and `dotenv` was removed.
- **Why:** no file used it (`npm start` already uses `node --env-file=.env`); unused code in the image and one more package to get security warnings about.
- **Checked:** search of all code, scripts and docs: no `require("dotenv")`, no `-r dotenv`; `npm ls dotenv`: only our own package needed it. Node 22.23 in Docker: clean `npm ci` from the new lock, `dotenv` not installed, `node test.js` and `test-integration.js` all passed. Production image: builds, `check-image-user.sh` OK, `dotenv` not in it, server starts and `/ready` -> ok. Laptop `node test.js`: All tests passed. Not checked: `npm start` itself (unchanged; it never used `dotenv`).
- **Undo:** `git revert <this commit>`, `docker compose build`, `docker compose up -d`.

## 2026-11-12 - Deployed the score history on the server (by hand)
- **What:** normal deploy of `7603c08` (steps 1-3 of the score history; backup, `git pull`, `build`, `migrate.js`, `up -d`; only the app restarted, db and redis stayed healthy).
- **Checked:** GitHub run for `7603c08`: all 3 jobs green. Server: `/ready` -> `{"ok":true,"failed":[]}`; `security-check.sh` 27 passed, 0 warnings, 0 failed; the user opened History on the live admin page and reported it right, on the laptop and on a phone.
- **Undo:** `git revert 7603c08 9faf4be f2d3611`, `docker compose build`, `docker compose up -d`.

## 2026-11-12 - Admin page: History button per match (history step 3)
- **What:** `public/admin.html`: a **History** button on every match that has scoring actions. It opens a box above the match list: a summary ("7 actions · rahul 6, neha 1 · 1 undone"), then every action newest first: date and time (when the server received it) and who; the action in words (an undone action is struck through with "undone at <time>", an undo says what it cancelled and "action from <time>"); "Score after: ...". Refresh (also updates the counts on the match cards) and Close. Closes itself on log out and when its match is deleted. Text only (`textContent`), no new `innerHTML`.
- **Why:** an admin can answer "what happened in this match, and who pressed it?" on event day without SQL on the server.
- **Checked:** laptop test copy (separate compose project, port 3100) in Chrome with a cricket match (2 scorers, wicket then undo, wide, no ball) and a kabaddi match (undo): every row, undo mark and score after was correct; Refresh showed a newly scored action and the card count followed; Close; no console errors; no errors in the app log. Page script syntax check OK. `node test.js` and `npm run test:integration`: all passed. NOT checked: phone-width view (the browser tool could not resize the window) - look once on a phone after deploy.
- **Limits:** only scoring actions (admin edits, deletes and password resets are not recorded); a deleted match loses its history; the time is when the server received the action, not when the phone was tapped; "who" is the login, so a shared account cannot tell people apart.
- **Undo:** `git revert <this commit>`, `docker compose build`, `docker compose up -d`.

## 2026-11-12 - Admin API: score history of one match (history step 2; no page button yet)
- **What:** `admin.js`: new read-only `GET /api/admin/matches/:id/history` (admins only, like every `/api/admin` route). Answers `{ match, total, truncated, rows }` built by `audit.js`, newest first; at most the first 3000 actions (`truncated: true` beyond that); `Cache-Control: no-store`. Two plain SELECTs, nothing is written. New case 7 in `test-integration.js`.
- **Why:** step 2 of the score history (the page uses it in step 3).
- **Checked:** `npm run test:integration`: All integration tests passed (case 7: texts, who, undo marked, score after, admin 200 / scorer 403 / no login 401 / unknown and malformed id 404, a 3001-action match -> 3000 rows + `truncated`). 3 deliberate breaks (admin check removed, events read newest first, `truncated` never set) each failed case 7; restored. Speed: a 609-action cricket match builds in 16 ms. `node test.js`: All tests passed.
- **Undo:** `git revert <this commit>`, `docker compose build`, `docker compose up -d`.

## 2026-11-12 - Score history logic as its own tested file (history step 1; not used yet)
- **What:** new `audit.js` (`buildHistory`): turns the stored scoring actions of one match into a list for the admin page, newest first: when the server saved it, who (login), the action in words ("+2 for CSE", "4 runs", "Wide + 1", "Dot ball + WICKET (Caught)", "Finish match (ECE wins)", "UNDO (cancels: +1 for ECE)"), whether it was undone and by which undo, and the score right after it (each sport's own one-line score). Undo pairing is the same rule the score uses (`effectivePoints`). A broken old row shows without a score instead of breaking the list. Tests in `test.js`.
- **Why:** on event day a team may dispute a score; today the only way to look is SQL on the server.
- **Checked:** `node test.js`: All tests passed (simple, cricket, volleyball, table tennis, double undo, undo of a finish, empty team names, unknown type, broken engine). 3 deliberate breaks (undo cancels the oldest, score ignores undo, point value always 1) each made the tests fail; restored.
- **Undo:** `git revert <this commit>` (nothing uses the file yet).

## 2026-11-12 - Deployed "app runs as node" on the server (by hand)
- **What:** normal deploy of `c83395b` (backup, `git pull`, `build`, `migrate.js`, `up -d`; only the app restarted).
- **Checked:** GitHub run for `c83395b`: all 3 jobs green (`unit`, `integration`, `image`). Server, as reported by the user: `docker compose exec -T app whoami` -> `node`; `/ready` ok; `security-check.sh` 0 failed.
- **Undo:** see the entry below.

## 2026-11-12 - The app no longer runs as root inside Docker
- **What:** `Dockerfile`: `USER node` before `CMD`, so the app runs as the image's normal user `node` (uid 1000). Files still belong to root: the app can read them but not change them. New `scripts/check-image-user.sh` (fails if the image runs as root, cannot read its files, or can change `server.js`). New CI job `image`: builds the production image and runs that check.
- **Why:** if a bug ever let an attacker run code in the app, as root they could rewrite the app (for example to record passwords at login). As `node` they cannot.
- **Checked:** laptop: old image -> `root (uid 0)`, check FAILED; new image -> `node (uid 1000)`, reads its files, cannot change `server.js`, check OK. Full test copy from the new image (separate compose project, port 3100): `whoami` = node; `ls migrations`, `migrate.js`, `add-user.js`, `add-match.js`, `check-passwords.js` all worked; `/ready` 200 inside and outside; scorer login + 2 scores ok; `/api/home` 200; no permission errors in the app log. `node test.js`: All tests passed. `actionlint`: no problems. Not checked yet: the GitHub run (needs a push) and the server.
- **Deploy (Ubuntu bash, normal order, no match live):** backup, `git pull`, `docker compose build`, `docker compose run --rm app node migrate.js` (nothing new), `docker compose up -d` (only the app restarts), then `docker compose exec -T app whoami` must print `node` and `/ready` must be ok.
- **Undo:** `git revert <this commit>`, `docker compose build`, `docker compose up -d`.

## 2026-11-12 - Roadmap brought up to date (docs only)
- **What:** `docs/ROADMAP.md`: new "Done" table (HTTPS, no demo passwords, trusted hourly backups, S3 copy + heartbeat, uptime alerts, CI, scorer queue). "Now" is down to: real domain name (the IP address only gets a 6-day certificate), mock event, 2,000-student load test. The rehearsal list now points to `git show 84620c3^:LESSON_12.md` (that file was deleted). Volleyball is listed as an engine. The staging row no longer says tests are run by hand.
- **Why:** it still listed finished work as open (HTTP passwords, off-server backups, monitoring, CI) and pointed to a deleted file.
- **Checked:** every claim against the repo and this changelog (`engines/volleyball.js` exists; `security-check.sh` runs `check-passwords.js`; `git show 84620c3^:LESSON_12.md` has section 10 "Mock event"). `node test.js`: All tests passed.
- **Undo:** `git revert 919a1fb`.

## 2026-11-11 - CI runs the integration test (step 3a, part B)
- **What:** `.github/workflows/test.yml` has a second job `integration`: GitHub starts its own Postgres 16 and Redis 7 for the run, then `npm ci` and `node test-integration.js` on Node 22.23. The `unit` job is unchanged. Test password only; no secrets in the workflow.
- **Why:** so every push proves the scoring write path still works on the server's Node version, not only when someone remembers to run it on the laptop.
- **Checked:** `actionlint` 1.7.7 (Docker): no problems. Same test on Node 22.23 in Docker on the laptop: All integration tests passed, `node test.js`: All tests passed. First GitHub run (commit `bbe8735`, pushed 2026-11-12): both jobs `unit` and `integration` green.
- **Undo:** delete the `integration:` job from the file and push.

## 2026-11-11 - Integration test of the scoring write path (step 3a, part A; laptop only, not in CI yet)
- **What:** new `test-integration.js` (`npm run test:integration`) starts the real `server.js` against a throwaway Postgres 16 + Redis 7 from the new `docker-compose.test.yml` (127.0.0.1 ports 55432/56379, data in memory, test password only) and scores like a phone with `socket.io-client`. No server code changed (black-box, decision 6). 8 cases: same id sent twice (stored and broadcast once); 2 scorers x 20 parallel actions (40 rows, each answer one step further: the row lock works); same id from 2 phones at once (1 row); undo and "nothing to undo"; finished match (simple engine: "match already finished", undo reopens it); unassigned scorer and disabled user refused, admin allowed; database switched off -> `retry:true`, server stays up, the same id succeeds afterwards. It refuses to run on a database whose name does not end in `_test`. `.dockerignore` keeps both files out of the image. `CONTRIBUTING.md`: how to run it; fixed "test.js = unit and integration tests".
- **Why:** `applyAction`, the code that writes every score, had no test (problem 9).
- **Checked:** laptop, Node 26: `All integration tests passed` (about 3 s); Node 22.23 in Docker: passed too, 5 clean runs in a row all passed; 8 deliberately broken copies of `server.js`/`db.js` (no duplicate check, no row lock, duplicate broadcast, disabled user allowed, unassigned scorer allowed, no pool error listener, errors without `retry`, undo on empty) each failed the matching case, then were restored with `git checkout`; the no-row-lock break failed 5 of 5 runs; guard refused a database named `livescore`; `node test.js`: All tests passed.
- **Undo:** `git revert <this commit>` (test files only; nothing deployed).

## 2026-11-11 - Deployed the new scorer page and checked it on a real phone (by hand)
- **What:** normal deploy of `7670f29` (only the app restarted). Real-phone check with a temporary test match: scoring with signal, airplane mode + taps + phone locked, back online.
- **Checked:** the user reported the deploy fine and everything working on the phone (entries arrived after airplane mode, texts and buttons fit the screen).
- **Note for match days:** a scorer phone that had the page open before the deploy keeps the old page until it is reloaded; reload once after its waiting entries are sent.
- **Undo:** see the part B entry below.

## 2026-11-11 - Scorer page uses the new queue (step 2, part B)
- **What:** `public/scorer.html` now uses `public/queue.js`. The scorer sees: "N entries waiting to be sent"; after 30 s "Oldest: 45 s. Server is slow, trying again in 8 s." (yellow); after 2 min "NOT sent for 2 min. Check your signal. Do not close this page." (red); "50+ entries waiting. Please check the network."; at 500 "Not sent: 500 entries are already waiting." A red box lists entries that were NOT counted until the scorer taps "OK, I saw it". A stuck entry shows "Skip this entry" (asks first; the skipped entry is listed). Another scorer's entries are kept for them, with "Send them as me" / "Discard" (asks first; listed). Log out warns when entries are waiting. Works (with a warning) when phone storage is blocked. A tap no longer skips the waiting time after a failure; reconnecting sends at once. New `test-scorer-page.js` (run by `node test.js`) runs the real page script with a fake page, socket and clock.
- **Why:** see part A; this makes the fixes visible to the scorer.
- **Checked:** `node test.js` on Node 26 and 22.23: All tests passed; 8 page scenarios (backoff and same id, rejected list, stuck + skip, offline texts and reconnect, reload, other scorer + log out warning, 500 limit, blocked storage); a deliberately broken copy of the page made the tests fail. Browser test on the laptop (Chrome, private test copy in Docker, server stopped/started to simulate a dead network): all 6 parts passed (normal scoring, offline texts at 30 s and 2 min, reload, reject box, log-out warning, other scorer + "Send them as me", phone-size view); the test database had every tap exactly once (0 duplicate ids). Real phone: still to do after deploy.
- **Undo:** `git revert <this commit>`, `docker compose build`, `docker compose up -d`. Unsent entries survive (same `scorer-queue` key and shape); the old page ignores `scorer-rejected`.

## 2026-11-11 - Scorer queue logic as its own tested file (step 2, part A; not used by the page yet)
- **What:** new `public/queue.js` (`createQueue`): same id on every retry; waits 2, 4, 8, 16, 30 s between tries; only a clear `ok:false` stops an entry and moves it to a "rejected" list kept until the scorer confirms; an unclear answer is retried, never treated as success; warn at 50 waiting, refuse new taps at 500, never drop entries; 20 server "retry" answers = "stuck" (the scorer may skip it, and it is listed); entries remember their scorer; works in memory when phone storage is blocked. Same storage key and item shape as the old page (`scorer-queue`), so a rollback keeps unsent entries. Tests in `test.js`.
- **Why:** today a rejected entry is lost after a message the next tap wipes; one failing entry blocks all others forever; another scorer's old entries are sent under the new login; fixed 2 s retries forever.
- **Checked:** `node test.js`: All tests passed (new section covers every rule above, reload, old-page entries, limits, blocked storage).
- **Undo:** `git revert <this commit>` (nothing uses the file yet).

## 2026-11-11 - Deployed `/ready` and set up UptimeRobot (by hand)
- **What:** server: normal deploy of `db6f4c1` (only the app restarted; db and redis kept running). UptimeRobot: HTTP(s) monitor on `https://<server>/ready`, every 5 minutes, email alerts. A temporary monitor on a missing page was used to test the alert, then deleted.
- **Why:** to get an email when the site, its database or Redis stops answering.
- **Checked:** `/ready` on the server -> `{"ok":true,"failed":[]}`; `security-check.sh` 27 passed, 0 warnings, 0 failed; UptimeRobot monitor Up; the test DOWN email arrived.
- **When stopping the server on purpose:** pause the UptimeRobot monitor and the healthchecks.io check first.
- **Undo:** delete or pause the monitor on uptimerobot.com.

## 2026-11-11 - `/ready` page for the uptime monitor (step 3c)
- **What:** new `ready.js` and `GET /ready` in `server.js`: 200 `{"ok":true,"failed":[]}` when Postgres AND Redis answer within 2 s, otherwise 503 with the failed part (`db` / `redis`). Checks run at most once per 2 s. `security-check.sh` fails if `/ready` is not 200. The deploy check in `DEPLOY.md` and `CONTRIBUTING.md` now uses `/ready` (the old `curl http://localhost/health` only got Caddy's HTTPS redirect). New guide `docs/MONITORING.md` (UptimeRobot). `test.js` now waits for async tests before printing `All tests passed`.
- **Why:** `/health` says "ok" even when the database or Redis is down; nobody was told when the site broke.
- **Checked:** unit tests (all up, one or both failing, a check that throws, a check that never answers -> failed after the limit, 2 s cache). Real app in Docker: all up 200; Redis stopped 503 `["redis"]`; back 200; Postgres stopped 503 `["db"]`; back 200; app never restarted; `/health` 200 throughout.
- **Undo:** `git revert <this commit>`, `docker compose build`, `docker compose up -d` (only the app restarts).

## 2026-11-11 - Deployed step 1e on the server (by hand)
- **What:** `git pull`, `docker compose build`, `migrate.js` (nothing new), `up -d`. Postgres and Redis were recreated once (about 11 s).
- **Checked:** `docker compose ps`: db and redis `(healthy)`, app started only after them; app log `http://localhost:3000`; `security-check.sh`: 26 passed, 0 warnings, 0 failed.
- **Undo:** see commit `c66d73c` below.

## 2026-11-11 - `c66d73c` A Postgres restart no longer crashes the app; health checks
- **What:** `db.js`: `pool.on("error")` logs a lost connection; `connectionTimeoutMillis: 5000`. `docker-compose.yml`: health checks for `db` (`pg_isready` over TCP) and `redis` (`PING`); the app starts only when both are healthy. `docs/ARCHITECTURE.md`: table "When the database or Redis fails". New test in `test.js`.
- **Why:** proven on the laptop: when Postgres restarted, the process died (`Unhandled 'error' event`), so every viewer and scorer was disconnected. A hung database made requests wait forever. After a reboot the app could start before Redis/Postgres were ready.
- **Checked:** laptop: crash reproduced before the fix, no crash after; paused Postgres -> query fails after 5.0 s; real app in Docker survived a Postgres restart (same process, `/api/home` 200 throughout); start order db -> redis -> app. CI green.
- **Undo:** `git revert c66d73c`, then `docker compose build` and `docker compose up -d` (restarts db/redis once; data is safe in the `pgdata` volume).

## 2026-11-11 - `86798f6` CI on GitHub
- **What:** `.github/workflows/test.yml`: on every push and pull request, GitHub runs `npm ci`, `node test.js` and a syntax check of `scripts/*.sh` on Node 22.23 (same as the Dockerfile).
- **Why:** tests ran only when remembered, only on the laptop (Node 26, not the server's 22).
- **Checked:** same steps in a clean copy of the repo; first GitHub run green.
- **Rule from now on:** deploy only a commit with a green check on GitHub.
- **Undo:** delete the file and push.

## 2026-11-11 - S3 copy and heartbeat alert set up (by hand, AWS console + healthchecks.io + server)
- **What:**
  - S3 bucket `dreamcometrue-backups-...` (name in private notes), region ap-south-1, public access blocked, versioning on, lifecycle rule `delete-after-30-days` on `backups/`.
  - IAM role `livescore-backup-role` attached to the EC2 instance, inline policy `upload-backups-only` (only `s3:PutObject` on `backups/*`; listing/reading is denied on purpose).
  - healthchecks.io check `livescore-backup` (period 1 h, grace 1 h, email alerts).
  - Server file `~/.livescore-backup` (chmod 600, not in Git) with the bucket, region and ping URL.
- **Why:** backups were only on the same server, and nobody noticed when they stopped.
- **Checked:** upload works and listing is denied; `backup.sh` prints "Copied to s3://..."; DOWN and UP emails received; `security-check.sh` 26/0/0; restore drill PASS (users 47, matches 7, events 63, migrations 4).
- **When stopping the server on purpose:** press **Pause** on the healthchecks.io check (it resumes by itself with the next backup).
- **Undo:** remove the two `BACKUP_S3_*` lines (or the ping line) from `~/.livescore-backup`; the bucket and role can stay.

## 2026-11-10 - Server crontab cleaned up (by hand)
- **What:** removed an old hourly line that ran `pg_dump | gzip` directly (no checks, overwrote the same file each hour). Then `./scripts/install-cron.sh` installed the new backup and prune lines.
- **Why:** that old line was the likely source of the empty (0-byte) backups (lesson 10).
- **Checked:** `crontab -l | grep -v '^#'` shows exactly the `livescore-backup` and `livescore-prune` lines.
- **Undo:** not needed.

## 2026-11-10 - `ff5e215` Backups that can be trusted
- **What:** new `scripts/check-backup.sh` (complete-dump check), `scripts/prune-backups.sh` (delete after 7 days, always keep the newest 3 complete ones), `scripts/restore-drill.sh` (restore into a scratch database). `backup.sh` keeps a file only if it is complete, can copy to S3 and ping a heartbeat. `restore.sh` checks the file before dropping the database. `security-check.sh` checks the newest backup. `docs/BACKUPS.md` guide. `.gitattributes`: `.sh` files always LF.
- **Why:** an empty backup could look fine; the old prune could delete every backup; `restore.sh` dropped the database before reading the file; the restore drill was never written.
- **Checked:** laptop (throwaway Postgres): good backup kept; stopped database -> no file, exit 1, `/fail` ping; 4 kinds of broken files rejected; fake S3 success and failure; restore refuses a broken file; drill PASS; prune keeps 3 good ones even when all are old.
- **Undo:** `git revert ff5e215`, then run `./scripts/install-cron.sh` again.

## 2026-11-10 - `219d7d5` All scripts executable in Git
- **What:** 4 scripts were stored as not executable; the server had `chmod +x` on them, so `git status` always showed them changed.
- **Undo:** not needed.

## 2026-11-10 - `c1b1639` App refuses to start with a weak JWT secret (production only)
- **What:** new `config.js` (`checkJwtSecret`); `server.js` exits with a clear message when `NODE_ENV=production` (set by the Dockerfile) and `JWT_SECRET` is missing, the public default, or under 32 characters. Laptop: warning only. Tests in `test.js`.
- **Why:** the app silently used the public default `dev-only-change-me`; with it anyone could make an admin login token.
- **Checked:** server secret confirmed 64 characters BEFORE deploying; laptop: 5 cases (missing, default, 31 chars -> refused; 64 -> starts; laptop -> warning).
- **Undo:** `git revert c1b1639`, `docker compose build`, `docker compose up -d`.

## 2026-11-10 - `6614d19` `.env.example`, Node 22.23 pinned, tighter `.dockerignore`
- **What:** `.env.example` lists every setting (placeholders only). Dockerfile `node:22.23-alpine`, `package.json` engines `22.x`, `.nvmrc`. `.dockerignore` keeps keys, backups, docs and tool folders out of the image.
- **Why:** `.env.example` was missing; the Node version could change without notice; tool folders were copied into the production image.
- **Checked:** `node test.js` on Node 26 and 22.23; image built locally: no `.env`, docs or tool folders, migrations present.
- **Undo:** `git revert 6614d19`, `docker compose build`, `docker compose up -d`.

## 2026-11-10 - `40b0c40` One deploy order in every document
- **What:** `DEPLOY.md`, `CONTRIBUTING.md`, `PROJECT_CONTEXT.md` and `docs/LESSONS.md` now all say: backup, `git pull`, `docker compose build`, `migrate.js`, `up -d`. Removed `seed.js` from the server setup (it creates demo passwords).
- **Why:** `PROJECT_CONTEXT.md` said `up -d --build` before the migration: that starts new code on the old database (lesson 5).
- **Undo:** `git revert 40b0c40`.
