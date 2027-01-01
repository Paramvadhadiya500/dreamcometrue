# PROJECT CONTEXT: College Live Score

Last updated: 2026-12-02 (cricket Super Over for tied knockout matches; frisbee cap 11). Before: 2026-11-28 (football built, pushed and deployed). Before: Lesson 13 (load test and capacity). Details: LESSON_12.md (HTTPS, security) and LESSON_13.md (capacity, load test).
Keep the "Status" section current. Never put passwords, tokens or the contents of .env in this file.

## 1. What this is
A live score website for my college sports month: about 20 games (10+ outdoor, 8+ indoor), many matches at the same time,
about 10,000 students. A volunteer scorer enters points on a phone; students watch the score on their phones within a few seconds.
Owner: Param Vadhadiya (3rd year B.Tech CSE, solo). Goal: reliable and simple, not "better than Cricbuzz".
Repo: github.com/Paramvadhadiya500/dreamcometrue (local folder on my laptop is called "crivcket", on the server ~/dreamcometrue).

## 2. How to help me (instructions for the AI assistant)
- I am a student. Use simple English, short steps, and say WHY in one line.
- Always say WHERE a command runs: Windows laptop (PowerShell) or the Ubuntu server (bash). They differ (`$env:X="1"` vs `X=1`).
- Give COMPLETE files, not partial edits. Partial edits caused broken pages before.
- Do not guess. If you need a file, a log or a query result, ask me for it. Ask me for exact error text.
- Never print real secrets; use obvious placeholders and warn me they are placeholders.
- Test your code before giving it to me when you can, and say honestly what you could not test.
- Remember: code travels through Git, DATA does not. My laptop database and the server database are separate.

## 3. Stack
- Backend: Node.js + Express, Socket.IO (rooms: one per match), `pg` (PostgreSQL), `redis` + `@socket.io/redis-adapter`, `jsonwebtoken`, `bcryptjs`.
- Frontend: plain HTML pages, no framework: `public/index.html` (student home: Live / Schedule / Results / Points), `public/match.html?id=...` (one live match),
  `public/scorer.html` (scorers), `public/admin.html` (admin panel).
- Database: PostgreSQL 16. Cache and pub/sub: Redis 7.
- Deploy: Docker Compose on one AWS EC2 server (Ubuntu 24.04, region ap-south-1 Mumbai, Elastic IP, 20 GiB gp3). Caddy is the web server.
- No domain. The site address comes from `.env`: `DOMAIN` = a bare IP (with `ACME_PROFILE=shortlived`), a domain (with `ACME_PROFILE=classic`), or empty / `:80` for plain HTTP.
  Caddy gets and renews the Let's Encrypt certificate by itself. HTTPS is ON only after DOMAIN is set and the check in LESSON_12.md passes. Rollback: `DOMAIN=:80` then `docker compose up -d caddy`.

## 4. Folder layout
```
server.js            main server (login, sockets, score actions, API routes, wiring)
rateLimit.js         counts failed logins per address / per username (sliding 10-minute window)
check-passwords.js   lists accounts that still use a known or easy password (prints no passwords)
home.js              builds /api/home and /api/standings (cached 3 s); the JSON, its gzip copy and an ETag are made once per rebuild and sent as they are
cardScore.js         one score per team for a home card (scoreA, scoreB, detail) from any engine state; pure, tested in test-card-score.js
admin.js             admin API router (/api/admin/*): matches, scorers
pointsTables.js      the points tables students see (pure logic); teams.js = the 17 student and 16 faculty teams
standings.js         OLD points-table logic (not shown since 2026-12-26; NRR for cricket) + competitionOf and POINTS (win 2, draw 1, loss 0)
db.js                Postgres pool (needs DATABASE_URL)
engine.js            table tennis rules + effectivePoints() (undo handling)
engines/index.js     registry: getEngine(sport)  ->  table_tennis | simple | cricket | volleyball | basketball | kabaddi | football | tug_of_war | badminton | pickleball | handball | frisbee | valorant | bgmi
engines/tableTennis.js, simple.js, cricket.js, volleyball.js, basketball.js, kabaddi.js, football.js, tugOfWar.js, badminton.js, pickleball.js, handball.js, frisbee.js   (each also has result(state) and headline(state, names))
engines/stream.js    valorant + bgmi: no scoring (refuses every action), YouTube link check (checkStreamUrl), LIVE by the clock (streamStatus)
migrate.js           applies migrations/*.sql in order, records them in schema_migrations
migrations/001_init.sql, 002_add_sport.sql, 003_cricket.sql, 004_admin_home.sql, 005_category_and_rounds.sql, 006_toss.sql, 007_basketball.sql, 008_kabaddi.sql, 009_raid_start.sql, 010_football.sql, 011_start.sql, 012_stream_link.sql, 013_cricket_knockout.sql (data only: config.knockout from the stage), 014_players.sql (matches.players + players_version), 015_points_table.sql, 016_faculty_volleyball.sql, 017_sport_links.sql (sport_links), 018_faculty_badminton.sql (data only), 019_medals.sql (medals)
players.js           team players of a match (names only, shirt optional): reads the scorer's typed text, max 30 per team; none for badminton/valorant/bgmi.
                     Routes in server.js: GET/PUT /api/match/:id/players (assigned scorer or admin, version check), names in /api/match/:id, socket "players:update"
categories.js        names of the 5 categories (boys, girls, male_faculty, female_faculty, mix) and stages
seed.js              creates demo users and 2 table tennis matches (DEMO passwords: do not use on the real server)
                     (matches are now normally created in the admin panel; add-match.js still works)
add-user.js          node add-user.js <name> <admin|scorer> <password 10+ chars>   (create or reset)
add-match.js         node add-match.js --id .. --name ".." --sport cricket|simple|table_tennis|volleyball|basketball|kabaddi|football|tug_of_war|badminton|pickleball|handball|frisbee [--overs --players --first --freehit --bestof --scorer]
test.js              unit tests (all rules, a 400-game random cricket test, a 400-game random volleyball test)
loadtest.js          load test (viewers); scorer login from SCORER_USER / SCORER_PASS
loadtest-real.js     realistic traffic simulator (students arrive, browse, watch live, switch match, drop and reconnect; scorers; probes); see LESSON_13.md
scripts/backup.sh, restore.sh, snapshot.sh, install-cron.sh (automatic backups), security-check.sh (pre-event PASS/WARN/FAIL check), watch-load.sh (live CPU/memory view during a test), add-swap.sh (2 GB swap file)
Dockerfile, docker-compose.yml, Caddyfile, .dockerignore, .env.example, DEPLOY.md, LESSON_12.md, LESSON_13.md
```

## 5. How scoring works (the core idea)
- Event sourcing: every action is a row in `events` and is never deleted. The score is computed from the events.
- UNDO is an event too (`type='undo'`). `effectivePoints(events)` replays the log and lets each undo cancel the latest event,
  EXCEPT kabaddi `raid_start` (engine.js NOT_UNDOABLE): UNDO skips it and cancels the newest other event; `canUndo()` says if there is one
  (the server answers "nothing to undo" otherwise). audit.js and the scorer page (waitingTypes) follow the same rule.
- A match has a `sport`. `getEngine(sport)` returns an engine with:
  `compute(events, match) -> state`, `validate(action, state) -> error text or null`, optional `clean(action) -> data to store`.
- Action flow (`score:action` socket event, with an ack callback):
  1. check input shape; 2. `canScore` asks the DATABASE (role, active, assignment); 3. open a transaction and lock the match row (`FOR UPDATE`);
  4. same action id already stored? -> answer ok, do not apply twice; 5. `undo` allowed if something to undo, else `engine.validate`;
  6. INSERT the event; 7. COMMIT; 8. write the new state to Redis; 9. `io.to(matchId).emit("score:update", state)`; 10. ack to the scorer.
- State has a `version` (= seq of the last event). Pages ignore older versions.
- Redis key `state:<matchId>` (TTL 60 s) is written with a Lua "set only if newer version" script. Students read the cache, not the database.
  Redis down -> server falls back to the database. The Redis adapter lets several servers share rooms.
- The scorer page keeps a queue in localStorage and sends each action with a unique id and an ack; it retries on timeout and drops it only if the server refuses it.
  Known gap: the scorer's own screen does not update while offline.
- Login protection: 5 wrong passwords for one username from one address, or 40 wrong attempts from one address, block that address for up to 10 minutes
  (HTTP 429, even for a correct password). A good login clears the username count. Counters are in memory (reset by restarting the app, one server only).
  `TRUST_PROXY=1` (set in docker-compose) makes the app use the visitor address that Caddy passes on; leave it unset without a proxy.
- Other limits: one socket connection may join a match 30 times per 10 s; socket messages up to 10 KB; JSON requests up to 20 KB; no X-Powered-By header.
  Caddy adds X-Content-Type-Options, X-Frame-Options DENY, Referrer-Policy, and Strict-Transport-Security (max-age 86400 for now).
- Auth: `POST /login` -> JWT (12 h) with only the username. Socket handshake sends the token; students have none. Roles: admin, scorer, student.
  `users.active=false` cuts a lost phone off immediately (checked on every action).
- HTTP routes: `GET /api/home` and `GET /api/standings` (public, cached 3 s), `GET /api/match/:id` (public, cached 10 s),
  `GET /api/my-matches` (scorer/admin; the scorer page polls it every 30 s), `/api/admin/*` (admin only, JWT in the Authorization header,
  checked against the database on every request), `GET /api/matches` (old, cached 10 s), `GET /health`. Unknown /api paths answer JSON 404.
- Admin API: GET /overview; POST /matches; PUT /matches/:id; DELETE /matches/:id (a match with scores needs body {confirm:"DELETE"});
  POST /users (creates a scorer, returns a generated password ONCE); POST /users/:u/reset; POST /users/:u/active {active}; DELETE /users/:u (scorers only; refused 409 while assigned to a LIVE match; removes the assignments; their scores stay, events.by_user is text).
  Scorers/admins are separate: the API only manages scorers. Create admins with add-user.js. Sport and settings of a match with scores are locked (409).
  After an admin change the server clears the Redis state, rebuilds it and pushes it to open pages (so new team names appear at once).
- Team names: matches.team_a / team_b; the state has teamA / teamB ("Team A"/"Team B" when empty). Cricket result text has the real names.
- Home page data: status is upcoming (no events), live, or finished (from the state). Home pages poll every 15 s while a match is live (60 s when nothing is live; 10 s before 2026-11-30); the match page is live through sockets.
  Each home match also has scoreA / scoreB / detail / winner (cardScore.js, redesign 2026-12-03: one row per team on the card); `headline` is kept for old pages.
- Points tables (2026-12-26, pointsTables.js + teams.js): one table per sport + category (FIXED list, always shown; category buttons on the page), always the teams of teams.js (17 student teams for Boys / Girls / Mix, 16 faculty teams for Male / Female Faculty). EVERY finished match counts
  (all stages, singles + doubles together), except matches.practice = true. No table for the link sports (HomeLogic.hasPoints).
- Link sports (2026-12-26): cricket, box-cricket, chess, valorant, bgmi (HomeLogic.LINK_SPORTS) = the student page shows only a link, no tabs or
  matches. Admin "Links" tab -> GET/PUT /api/admin/links -> table sport_links -> `links` in /api/home. checkLink() runs on the server and the page.
  Win 2, draw / no result 1, loss 0. Order: points, wins, score difference (students do not see it, admin does), name. The Competition box (pools) does not split a table.
  Team names: teamOf() finds the team in "CE-CSPIT" or "Rahul (CE-CSPIT)"; another name does not count and the admin sees a warning.
  Admin corrections: table points_corrections (015) keeps the DIFFERENCE per team; `GET / PUT /api/admin/points`. Medals: table medals (019), only typed by the admin, `PUT /api/admin/medals`. Old logic: standings.js buildStandings (not shown).

## 6. Actions and state per sport
- table_tennis (settings: matches.best_of 3 or 5): only the final result, never live (2026-12-30): actions `finish{winner, games: [[11,9],...]}` (no games = walkover), `undo`. State: gamesA/B, finishedGames, winner, status, ended, resultText, resultOnly. Rules: public/js/tt-result.js. Old `point` entries are still read.
  Rules: game to 11, win by 2, best of 3 (or 5, 7).
- simple (any other sport): actions `point{team, value 1-10}`, `finish` (the higher score wins, level = draw) or `finish{winner A|B}` (walkover, or the tie-break of a level match: the scorer picks, e.g. Kho-Kho), `undo`. State: scoreA, scoreB, status, winner (A, B or "draw"), ended, resultText.
- cricket (college rule, engines/cricket.js collegeOvers: Boys and Male Faculty 12 overs, Semi Final/Final 14; Girls 10, Semi Final/Final 12; only these 3 categories; the admin form fills it and can change it)
  (settings in matches.config: overs 1-50, players 2-11, firstBatting A|B (only for old matches without a toss; the admin form no longer shows it), freeHit true|false):
  actions `toss{data:{winner A|B, choice bat|bowl}}` (scorer, before the first ball; balls are refused until then; state.needsToss / state.toss), `ball{data:{runs 0-6, extra null|wide|noball|bye|legbye, wicket null|{kind}}}`, `end_innings`, `finish` (abandon), `undo`.
  Wide: runs = EXTRA runs (+1 penalty added by the engine). No ball: runs = bat runs (+1 penalty), next ball is a free hit (only run out).
  Bye/legbye: runs >= 1, legal ball. Wicket kinds: bowled, caught, lbw, stumped, runout, hitwicket. Max wickets = players - 1.
  Innings ends: all out, overs complete, target reached, or scorer ends it. Result text: "Team B won by 3 wickets", "... by 5 runs", tie, abandoned.
  SUPER OVER (user's choices 2026-12-02; since 2026-12-05 for EVERY match, group too, all categories. config.knockout, set by admin.js
  from the stage: quarter_final / semi_final / final / old knockout; locked once scoring started; migration 013 set it on older matches;
  it now only decides the ABANDON rule below): a level match goes on with Super Over 1 at once, scored
  ball by ball with the same ball / end_innings events (no new type). 1 over, 2 wickets (1 with 2 players); the team that batted second
  bats first; a level Super Over -> another one with the order swapped, until a winner ("CSE won the 2nd Super Over (match tied 120-120)").
  State: knockout, mainTied, superOver {number, inning, innings[2], target, need, ballsLeft, maxWickets} (the one being played, or the
  last), superOvers [{number, innings[2] short}]; innings/inning/need stay the MAIN match; freeHit follows the innings being played.
  Points data (result()) = main match runs; the Super Over winner gets the win (2 points), so a cricket group match no longer draws.
  Abandoned KNOCKOUT match: `finish{data:{winner A|B, reason toss|college}}` is required ("Match abandoned. CSE won (toss)");
  group: `finish` without data, "no result" (a winner is refused). Scorer page: red "MATCH TIED · SUPER OVER" banner, abandon box
  (who goes through + Toss / College decision). Match page: MatchLogic.cricketLines.
  NOT supported: player names/stats, rain/DLS, penalty runs, retired batters, byes off a no ball, over-limits per bowler. Team names are "Team A/B".
- volleyball (settings in matches.config: bestOf 3|5, setPoints 25, decidingPoints, winBy 2; the best_of column is NOT used).
  College rule (2026-12-03), set by the server from the stage, not editable: volleyball.collegeConfig(stage) = best of 3, sets to 25,
  win by 2 (no cap); 3rd set to 15 in semi_final/final, to 25 in every other stage. A started match keeps its saved config.
  Faculty (2026-12-26): every set to 15 in every stage, win by 2. Shooting Volleyball = sport volleyball with Competition "Shooting Volleyball"
  (Male Faculty, knockout only; on the Volleyball page, own points table; HomeLogic.isShooting).
  The engine still reads old bestOf 5 / decidingPoints 15 configs; admin and add-match.js only make best of 3:
  actions `point{team A|B}` (value missing or 1), `finish{data:{winner A|B}}` (scorer ends the match early and must pick the winner), `undo`.
  State: setsA/B, pointsA/B, currentSet, isDeciding, target, winBy, bestOf, setsToWin, finishedSets, winner, ended ("normal"|"walkover"), resultText, status.
  Rules: rally scoring, set to 25 win by 2 (no cap), deciding set (both teams one set from winning) to 15 win by 2. No draws.
  Points table: forA/forB = sets won (win 2, loss 0, same tie-breaks). A walkover keeps the sets and points as recorded.
  Admin form edits only "best of 3 or 5" (version 1). The other settings use the defaults. Settings are locked once scoring starts (409).
  NOT supported: serve/rotation, timeouts, substitutions, cards, libero, player names, points cap, "no result", editable set points in the admin form, 3-2-1-0 table points.
- basketball (FIBA, points only; Boys and Girls only; settings in matches.config: quarterMinutes, overtimeMinutes, always set by admin.js
  from the stage: 7 min up to the quarter final, 10 min semi final / final, overtime 5; display only, no clock, not editable):
  actions `point{team A|B, value 1|2|3}` (value -1|-2|-3 = CORRECTION, counts in the current quarter, a team total never below 0),
  `end_period{data:{period n}}` (scorer ends quarter/overtime n; refused if n already ended, so a double press cannot skip a quarter;
  no data = allowed for old pages), `finish{data:{winner A|B}}` (walkover, points stay), `undo`.
  Scorer page: team name above its row, buttons only "+1 +2 +3"; "Fix a mistake" opens -1/-2/-3; the END button counts presses still waiting on the phone.
  State: scoreA/B, currentA/B, period, periodName, isOvertime, periodMinutes, periods ([a,b] per finished period), winner, ended, resultText.
  Rules: 4 quarters; level after quarter 4 or an overtime = another overtime; no draws. Points table: forA/forB = points (win 2, loss 0).
  NOT supported: game clock, fouls, timeouts, player names, FIBA 20-0 forfeit.
- kabaddi (AKFI rules checked on kabaddi.info + the user's choices; Boys and Girls only; settings in matches.config: halfMinutes, knockout,
  always set by admin.js: halves Boys 15 / Girls 10 min, FINAL Boys 20 / Girls 15 (display only, no clock); knockout = stage is not group;
  group <-> knockout cannot change after scoring starts):
  actions `raid{data:{team A|B (raiding), out 0-7 (defenders out), bonus, caught}}` (safe: +out (+1 bonus), one own player back per defender out,
  not for the bonus; caught: defenders +1, or +2 SUPER TACKLE when they had 3 or fewer on court, one defender back, out must be 0, a bonus still counts;
  bonus only with 6+ defenders; a team with 0 left = ALL OUT: +2 for the other team, all 7 back; max 10 points in one raid),
  `point{team, value +1 technical | -1 correction}`, `court{data:{team, change +1|-1}}` (fix players on court, 1-7, no points),
  `break{data:{kind timeout+team | other+text (max 40, letters/numbers/. , ' ! ? : ( ) / -) | over}}` (shown only), `end_period{data:{period 1|2}}`
  (required; refused if that half ended), `finish{data:{winner}}` (walkover, or the tie-break winner), `undo`. The team of raid/court/break is in data
  (the server stores `team` only for point events).
  After half 2: higher score wins; level group = draw ("Draw 9-9", 1 point each); level knockout = needsTiebreak, only `finish` allowed
  ("Team B won on tie-break (9-9)"). Players on court carry over at half time.
  Scorer page: raid form (who raided, raider safe/OUT, defenders out 0-7, bonus) + a summary line + SAVE RAID (no confirm, the form resets);
  impossible choices closed from the last state, but NOT while entries of the match wait on the phone (the server checks);
  END HALF asks first and sends the half number; timeouts ask from the 3rd in a half; full team names on every button.
  State: scoreA/B, currentA/B, half, halfName, halfMinutes, halves, onCourtA/B, players (7), timeoutsA/B (this half), breakNow
  ({kind half_time|timeout|other}), lastRaid, highlights (newest 10, each {kind, team, points, half, scoreA, scoreB}; super_raid also out, bonus:
  super_raid (3+ points, shown only) | super_tackle | all_out | technical), pointsBy {A|B: {raid, tackle, allOut, technical, correction}} (adds up
  to the score), needsTiebreak, knockout, ended (normal|draw|tiebreak|walkover), resultText.
  Match page: big pop-up for NEW moments (6 s; MatchLogic.kabaddiPop), banner, players on court (CSS dots), danger line (3 or fewer on court),
  "Points by type" table, big moments with points (6).
  DO-OR-DIE (Pro Kabaddi rule, not in the AKFI text; user's choices): 2 EMPTY raids in a row by a team (nobody scored; a caught raider
  is not empty) -> its next raid is do-or-die (state emptyRaidsA/B, doOrDieA/B; restarts every half). Empty again = raider OUT, defenders +1
  (pointsBy.doOrDie) and one back, ALL OUT if he was the last, never a super tackle; a touch or a bonus saves it; a tackle is a normal tackle.
  Moments do_or_die (success) and do_or_die_out. The raid is still STORED as an empty raid; the engine applies the rule.
  RAID STARTED: `raid_start{data:{team}|{cancel:true}}` (migration 009): step 1 of the raid form sends it at once; state.raidingNow
  {team, doOrDie, superTackleChance, defenders} until the raid, END HALF, a break or Cancel; the match page shows "CSE RAIDING NOW" with
  DO-OR-DIE RAID / SUPER TACKLE CHANCE badges. Never scored, never taken back by UNDO.
  NOT supported: clock, player names, cards (use the court fix), substitutions, tie-break raids (only the winner), the 30-second raid limit.
  Not in the AKFI text (user CONFIRMED): super tackle 2 points; bonus kept when the raider is caught later; a technical point brings nobody back.
- football (IFAB Laws checked + the user's choices; Boys and Girls only; settings in matches.config: halfMinutes, players, knockout,
  always set by admin.js: Boys 6-a-side 2 x 15 min, Girls 5-a-side 2 x 7 min, every stage the same (display only: no clock, no match minute);
  knockout = stage is not group; group <-> knockout cannot change after scoring starts). Team inside data:
  `period_start{data:{period 1..4}}` (KICK-OFF of each half; goals / penalties / END HALF need it), `goal{data:{team (gets it), kind normal|free_kick|own_goal,
  shirt 1-999, name? (max 20)}}`, `penalty_start{data:{team}|{cancel:true}}` (state.penaltyNow, "PENALTY TO CSE!"; a normal undoable entry),
  `penalty{data:{team, outcome scored|saved|missed, shirt? (needed if scored), name?}}` (scored = goal kind penalty), `card{data:{team, color yellow|red,
  shirt, name?}}` (shown only, nothing automatic: no 2nd-yellow rule, no player count), `end_period{data:{period}}` (refused if already ended),
  `extra_time` (level knockout at full time; kicks off at once = period 3), `shootout_start{data:{kicks 3|5, first A|B}}`, `kick{data:{team, outcome}}`
  (must be the next kicker; ends by itself: early when one side cannot catch up, then sudden death), `remove{data:{seq}}` (a wrong goal / penalty of the
  same phase (normal time or extra time), or any card; never at a level full time or in the shootout; state.removable), `finish{data:{winner}}` (walkover), `undo`.
  Level after half 2 = needsDecision, the scorer chooses. Group (2026-12-27): DRAW (`finish{data:{winner:"draw"}}`, state.canDraw) or SHOOTOUT, no extra
  time. Knockout: EXTRA TIME or SHOOTOUT; level after extra time = shootout only. The server stores `ask: true` in end_period of half 2; a group match
  whose end_period has no `ask` (ended before that change) stays an automatic draw.
  State: scoreA/B, currentA/B, period, periodName, isExtraTime, kickedOff, playing, halves, goals (seq, team, kind, shirt, name, period, score after),
  cards, penalties (saved/missed), highlights (newest 10, by seq: goal, penalty_saved, penalty_missed, yellow_card, red_card, kick), penaltyNow, breakNow
  (half_time | extra_time_half_time | full_time), needsDecision, canExtraTime, shootout {kicks, first, A, B, scoreA, scoreB, next, suddenDeath}, removable,
  ended (normal|draw|extra_time|shootout|walkover), resultText ("Team B won 4-3 on penalties (2-2)"). Points table: forA/forB = goals (shootout not counted),
  win 2 / draw 1 / loss 0 like every sport (user chose on 2026-11-28 to keep it; 3/1/0 skipped for now).
  Scorer page: KICK-OFF, GOAL / PENALTY / CARD per team -> small form (shirt + name) -> SAVE; END HALF asks; EXTRA TIME / SHOOTOUT (3 or 5, who first);
  kick buttons lock 1.5 s (a double tap must not become the other team's kick); "Fix a mistake" = remove list. queue.js pending() returns data copies.
  Match page: pop-up (MatchLogic.footballPop, by seq: GOAL! / OWN GOAL! / PENALTY SAVED! / RED CARD! / shootout kicks / "... WIN ON PENALTIES!"),
  blinking PENALTY box, scorers under each team, HT/FT/AET line, shootout marks, "Match events" newest first.
  NOT supported: clock / match minute, team lists, substitutions, automatic 2nd yellow = red, players on field, corners / shots counters, 3/1/0 points.
- tug_of_war (college rule: best of 3 pulls for ALL 5 categories and every stage; no settings, config {}; no migration: uses point + finish):
  actions `point{team A|B (WON the pull), data:{pull 1..3}}` (pull must be the pull being played now: an old number = "pull n is already recorded",
  so a double tap or a second scorer cannot count it twice), `finish{data:{winner}}` (walkover before pull 1, referee decision after), `undo`.
  State: pullsA/B, pulls (winner of each pull, in order), currentPull, isDeciding (1-1), bestOf 3, pullsToWin 2, winner, ended (normal|walkover|referee), resultText.
  No draws. Points table: forA/forB = pulls (win 2, loss 0). Scorer page: "Who won PULL n?" + two big buttons with full team names, a question
  before every pull, 1.5 s lock after a tap, the pull number counts entries still waiting on the phone (queue.js pending() copies team for this).
  Match page: pulls big, "Pull 2 of 3" / "Deciding pull", who won each pull, pop-up "CSE WIN PULL 2!" (MatchLogic.tugOfWarPop).
  NOT supported: team size / weight checks, fouls or warnings, pull time limit, changing ends (all by the referee, not in the app).
- badminton (singles; college rule for Boys, Girls, Male Faculty, Female Faculty, NOT Mix; no migration: uses toss + point + finish):
  config fixed = badminton.normalizeConfig({}) = {bestOf 3, gamePoints 15, winBy 2, cap 21} (not editable; locked once scoring started).
  Faculty: badminton.collegeConfig(category) = {bestOf 3, gamePoints 11, winBy 2, cap 21, openEnd true}: 11 wins while the other has 9 or less; from 10-10 only
  `end_period{data:{period = set number, winner, match?}}` ends the set (state.canEndGame).
  TEAM MATCH (user 2027-01-01): config.tie = ["S","D","S"] (badminton.teamConfig(category); tieOf(sport, config) = the kinds or null): all small matches of two teams in one match.
  toss / finish / end_period carry data.match (1-based), an entry for another small match is refused. state.tie = {need, current, kind, winsA, winsB, matches: [{no, kind, status
  next|live|finished|later|not_played, winner, ended, games}]}; the other state fields = the small match being played. Names: matches.players.tie = [{A: [names], B: [names]}].
  Cap 21 confirmed by the user on 2026-12-01 (DEFAULT_CONFIG.cap in engines/badminton.js).
  Game won at (15+ and lead 2) or at the cap (20-20 -> 21-20). Players: the admin types "Name (Institute)" in Team A / B (labels say Player);
  pools = the Competition box ("Badminton Pool A"), the points table does NOT split by it (since 2026-12-26).
  actions `toss{data:{server A|B}}` (who serves first; required before the first point: "pick who serves first"; only once),
  `point{team}`, `finish{data:{winner}}` (walkover before a rally, "retired" after), `undo`.
  State: gamesA/B, pointsA/B, currentGame, isDeciding, finishedGames, firstServer, server (rally winner serves; game winner serves first next game),
  needsServer, gamePoints, winBy, cap, winner, ended (normal|walkover|retired), resultText. Points table: forA/forB = games.
  Scorer page: reuses the table tennis view + volleyball finish buttons; "Who serves first?" box hides +1 until picked; ttControls.bdMode = full
  names that wrap; "Serving: X" + orange border, counting points still waiting on the phone. Match page: MatchLogic.badmintonLines.
  NOT supported: doubles, service court (left/right), change of ends at 8, intervals at 8/11, faults / cards.
- pickleball (singles; college rule 2026-12-25 for Boys and Girls, Faculty since 2026-12-26; KNOCKOUT ONLY; has a points table since 2026-12-26; no migration: uses toss + point + finish):
  config fixed = pickleball.normalizeConfig({}) = {gamePoints 11, winBy 2} (one game in every round, no maximum; locked once scoring started).
  Stage: admin refuses "group"; the form shows "Knockout round" (stage `knockout`, before the quarter final) for this sport only. Bye = no match.
  actions `toss{data:{server A|B}}` (required before the first rally), `point{team}` = that player WON THE RALLY (+1 only if they were serving,
  else only the serve changes), `finish{data:{winner}}` (walkover before a rally, "retired" after), `undo` (one rally, also a serve change).
  State: scoreA/B, server, serveSide (right = even score, left = odd), needsServer, firstServer, rallyLog ("AAB" = rally winners), winner, ended, resultText.
  Scorer page: simple score view + #pkControls: SERVING NOW banner (name, side), green POINT +1 (always the server), yellow SERVE CHANGES
  (always no point); 0.7 s double-tap lock; pkPhone() replays rallyLog + the entries waiting on the phone, so it is right offline too.
  Team A / B = a team or a player name; the player names go in the Team players box (user 2026-12-25), shown under "Teams".
  Match page: "Serving: X" (MatchLogic.serveLine). NOT supported: doubles, faults (the referee decides them).
- handball (college rules 1-9 of 2026-12-01 + IHF; Boys and Girls only; no migration: uses period_start, goal, card, end_period, shootout_start, kick, remove, finish;
  settings in matches.config: halfMinutes 15, players 7, knockout, always set by admin.js (2 x 15 every stage, display only; knockout = stage is not group;
  group <-> knockout cannot change after scoring starts)). Team inside data:
  `period_start{data:{period 1-3}}` (3 = extra time; THROW-OFF; goals / END HALF need it), `goal{data:{team}}` (+1, no shirt), `card{data:{team, color yellow|two_min|red,
  shirt 1-999, name? (max 20)}}`, `end_period{data:{period}}` (refused if already ended), `remove{data:{seq}}` (a wrong goal or card; the engine leaves
  it out and counts everything after it again), `finish{data:{winner}}` (walkover, or the tie winner), `undo`. No START MATCH (THROW-OFF does it).
  Card rules: one warning per player, three per team; a warning beyond that COUNTS as 2 min (card.kind two_min, auto "warning_limit"); the 3rd 2 min of
  a player = red (auto "third_suspension", IHF 16:6); red = disqualified (no more cards), team short for 2 min. 2-min time runs only while a half is played
  (between THROW-OFF and END HALF), measured from events.created_at (server.js reads it since 2026-12-01; other engines ignore it); a 2nd suspension of a
  player still serving one starts after it. Level after half 2: group = the scorer chooses DRAW (`finish{winner:"draw"}`, state canDraw) or extra time; knockout (user 2026-12-29) = extra time
  (ONE period = 3, no half time, starts with THROW-OFF), still level = needsShootout: `shootout_start{data:{kicks 5, first}}`, `kick{data:{team, outcome}}`: 5 shots each (user 2027-01-01; an older entry with kicks 3 stays 3),
  then one each until one team leads after the same number of shots (rule shared with engines/football.js). At a level full time "Finish" still works (ended tiebreak).
  State: scoreA/B, currentA/B, period, periodName, thrownOff, playing, halves, goals (seq, team, period, score after), cards (seq, team, color, kind, auto?,
  shirt, name, period), warningsA/B, disqualified, suspensions (seq, team, shirt, name, kind, leftMs, startsInMs?) = still running at the newest entry,
  onCourtA/B, clockAt (ms of the newest entry) + clockRunning (pages count down from it with the server's Date header), highlights (newest 10: goal,
  yellow_card, two_min, red_card), removable, breakNow (half_time | full_time | extra_time_over), isExtraTime, needsShootout, shootout (like football), knockout, ended (normal|extra_time|shootout|draw|tiebreak|walkover), resultText.
  Points table: forA/forB = goals, win 2 / draw 1 / loss 0.
  Scorer page: THROW-OFF, GOAL +1 / CARD under each team, card form WARNING / 2 MIN / RED + shirt + name (says what it counts as, counting cards still
  waiting on the phone), countdown + "On court", END HALF asks, shootout buttons, Fix a mistake, walkover.
  Match page: MatchLogic.handballLines (countdown every second while one runs, "... plays short: 6 on court", cards list) and handballPop
  (only new 2 MINUTES / RED CARD / shootout shot; goals flash the score).
  NOT supported: game clock, team timeouts (the countdown does not stop for them), 7-metre throws, "exclusion" (removed by the IHF in 2016), player lists.
- frisbee (Ultimate Frisbee, college rules of 2026-12-01 + WFDF; Boys, Girls and Mix only; no migration: uses period_start, goal, end_period, break, remove, finish).
  Settings in matches.config: cap (point cap, 1-25, default 11, typed in the admin form, locked once scoring started), players 7.
  POINT CAP 11: decided by the user on 2026-12-02 (fits the college example "10-7 at time up -> game to 11").
  Team inside data: `period_start{data:{period 1|2}}` (START 1st / 2nd HALF; goals, timeouts, HALF TIME / TIME UP need it), `goal{data:{team}}` (+1, no
  shirt; the first team to the target wins at once), `end_period{data:{period:1}}` = HALF TIME, `end_period{data:{period:2}}` = TIME UP (40 min):
  target = min(cap, highest score + 1), play goes on; a double press is refused. `break{data:{team}}` = TIMEOUT: 1 per team per half, 2-minute
  countdown from events.created_at; a goal, HALF TIME or a newer timeout ends it. `remove{data:{seq}}` (a wrong goal or timeout), `finish{data:{winner}}`
  (walkover), `undo`. No START MATCH (START 1st HALF does it). No draws. ended normal | walkover.
  State: cap, players, target, timeUp, scoreA/B, currentA/B, period, periodName, begun, playing, halves, goals (seq, team, period, score after),
  timeouts (seq, team, period), timeoutsLeftA/B (this half), timeout {seq, team, leftMs} = running at the newest entry, clockAt, highlights (newest 10:
  goal, timeout, time_up), removable, breakNow (half_time), resultText ("Team A won 9-6"). Points table: forA/forB = goals, win 2 / loss 0.
  Scorer page: START HALF, GOAL +1 / TIMEOUT under each team (GOAL locks 1.5 s; the winning goal asks; TIMEOUT asks, then "TIMEOUT used"), timeout
  countdown, HALF TIME and TIME UP ask (TIME UP says the new target), Fix a mistake, walkover.
  Match page: MatchLogic.frisbeeLines ("1st half · game to 11", HALF TIME / TIME UP banner, "TIMEOUT: CSE · 1:23" every second while it runs,
  newest moments) and frisbeePop (GOAL! / TIMEOUT / TIME UP! / "CSE WIN 9-6!").
  NOT supported: game clock (no 40-minute timer), scorer / assist names, gender ratio, spirit scores, a "hard cap", WFDF half at half the points.
- START MATCH (011): optional `start` event before the first entry, every sport except cricket (toss), football (KICK-OFF), handball (THROW-OFF), frisbee (START 1st HALF) and valorant/bgmi;
  engine.js scoringEvents() removes it before any engine; UNDO takes it back. State `started` (false = nothing counts yet).
  Home status: upcoming | soon ("STARTING SOON": start time passed, nothing entered; never LIVE by the clock) | live | finished.
- valorant / bgmi (012, user's choices 2026-12-01): NO scorer, NO score, Boys only. The admin gives a YouTube live link (matches.stream_url,
  https on youtube.com / www / m / youtu.be only, checked in admin.js and again in the page; editable) and a start time (required).
  LIVE from the start time until the admin DELETES the match (no end time, no result, never in the points table).
  Home card: LIVE + "Watch live on YouTube". Match page: only a "Watch live on YouTube" button (opens YouTube; no embed, CSP unchanged).
  Every scoring action is refused ("no scoring for this sport: it is a live stream only"). add-match.js refuses them (use the admin panel).
- State of every sport also has: sport, matchId, name, version, status ("live"|"finished"), winner, started.
- Team players (014, user's choices 2026-12-03): names only, NO stats. NOT in the score state and NOT an event:
  stored on the match (matches.players, players_version). Scorer page box (typed, one per line, shirt optional, max 30
  per team, no lock), saved with PUT /api/match/:id/players (version check -> 409). Students get the list with
  /api/match/:id (+ playersVersion), then live with socket "players:update" { matchId, players, version }; match page
  "Teams" card (MatchLogic.teamsLines), re-asked after a reconnect. None for badminton / valorant / bgmi.
  Not supported: player stats (batting, bowling, raids, scorers by name), a player database across matches.

## 7. Database (PostgreSQL, database `livescore`, user `livescore`)
- users(username PK, password_hash, role admin|scorer, active)
- matches(id PK, name, best_of, sport, config jsonb, team_a, team_b, competition, category (''|boys|girls|male_faculty|female_faculty|mix), stage group|quarter_final|semi_final|final|knockout (old), venue, start_time timestamptz, created_at, stream_url ('' except valorant/bgmi), players jsonb {"A":[{shirt,name}],"B":[...]}, players_version int (014))
- match_scorers(username, match_id)  PK(both)
- events(seq bigserial PK, id unique, match_id, type, team, value, data jsonb, by_user, created_at)
  type in: point, undo, finish, ball, end_innings, toss, end_period, raid, court, break, raid_start,
           goal, card, penalty_start, penalty, period_start, extra_time, shootout_start, kick, remove (football, 010), start (011)
- schema_migrations(name PK, applied_at)
Rules: NEVER edit a migration that was already applied. Add a new numbered file (004_...sql). Write migrations so they can run twice (IF NOT EXISTS).

## 8. Environment and secrets
- Server `.env` (never in Git): DOMAIN (empty for now), DB_PASSWORD, JWT_SECRET. docker-compose builds DATABASE_URL from DB_PASSWORD.
  Do not change DB_PASSWORD on a running database (Postgres keeps the old one in its volume).
- Laptop `.env`: DATABASE_URL, REDIS_URL, (JWT_SECRET). Different values from the server.
- Secrets live in my private notes, not in Git, not in chat.

## 9. Run, test, deploy
Laptop (PowerShell, in the project folder; start Docker Desktop, then `docker start redis`; Postgres runs as a Windows service):
```
node test.js                 # must print: All tests passed
node migrate.js              # applies new migrations to the LOCAL database
node server.js               # http://localhost:3000   and  /scorer.html
```
Deploy (Ubuntu server, in ~/dreamcometrue), always in this order:
```
./scripts/backup.sh
git pull
docker compose build
docker compose run --rm app node migrate.js     # must print "applied ..." for new files
docker compose up -d                            # new code starts only AFTER the migration
# Redis flush only if an engine or the state shape changed (delete keys state:*), not on every deploy
curl -s -o /dev/null -w "%{http_code}\n" https://52.66.126.144/api/matches     # must print 200 (use your own IP or domain = DOMAIN in .env)
```
Do not test with `localhost`: `http://localhost` prints 308 (redirect to HTTPS) and `https://localhost` prints 000 (TLS error "internal error"),
because Caddy only has a certificate for the DOMAIN address. This is normal, not a fault. App-only check: `docker compose exec app node -e "fetch('http://localhost:3000/health').then(r=>console.log(r.status))"` must print 200.
Create data on the SERVER too (it is a different database): `docker compose run --rm app node add-match.js ...` and `add-user.js ...`.
Status report to paste into a new chat: `./scripts/snapshot.sh` (prints no secrets).
More in DEPLOY.md. Never run `docker compose down -v` (deletes the database).

## 10. Mistakes we already made (do not repeat)
1. `.env` was committed to Git, then `git pull` overwrote the server's real `.env`. Check: `git check-ignore -v .env` must print a rule.
2. `.gitignore` had 3 leading spaces on every line (copied from chat), so nothing was ignored. Download files, do not copy code from chat.
3. `*.sql` in `.gitignore` blocked the migration files from GitHub.
4. `migrate.js` looked for .sql files in the wrong folder and said "up to date" without applying anything. It must use `path.join(__dirname, "migrations")`.
5. New code was deployed before the database migration ran, so every request crashed (missing column `sport`).
6. Matches created with SQL on the laptop did not exist on the server (separate databases).
7. Placeholder passwords from instructions (like CHOOSE-A-PASSWORD1) were used as real passwords. Set real ones. Admin passwords especially: the admin panel is public on the internet (HTTP).
8. The image must be rebuilt (`docker compose build`) before `migrate.js` runs, or new files are missing inside the container. Do not use `up -d --build` before the migration (see 5).
9. New engine files (`result`, `headline`) were not copied in, so cards had no score line. After copying files, run `node test.js` and check with Select-String.
10. Switching to HTTPS can lock people out if the certificate is not issued (browsers get an error). Always know the rollback: `DOMAIN=:80`, `docker compose up -d caddy`.
11. Do not delete the `caddy_data` volume or change DOMAIN over and over: Let's Encrypt limits repeated certificates for the same name or address.
12. The login limit can lock YOU out while testing (10 minutes). Restart the app (`docker compose restart app`) to clear it.
13. HTTPS on a bare IP: the certificate was issued, but browsers showed ERR_SSL_PROTOCOL_ERROR because browsers send no server name for an IP and AWS shows the server its private IP. Fix: `default_sni {$DOMAIN}` in the Caddyfile, then `docker compose restart caddy` (a mounted file change is not noticed by `up -d`).

## 11. Status
Done: Lessons 1-13: Socket.IO rooms, event scoring, scorer queue with retry, login/roles, PostgreSQL, Redis cache + adapter + load test,
AWS EC2 deploy (Docker, Caddy, HTTP only), backups/runbook, multi-sport (simple + table tennis), cricket engine and cricket scorer screen, volleyball engine (best of 3/5, walkover, admin form, scorer and match pages), basketball engine (quarters, overtime, admin form, scorer and match pages), kabaddi engine (raids, all out, super tackle, breaks, admin form, scorer and match pages), football engine (goals, penalties, cards, extra time, shootout; admin form, scorer and match pages; live on the server since 2026-11-28, migration 010),
handball engine (2026-12-01: goals, warnings, 2-minute suspensions with a countdown, red cards; admin form, scorer and match pages; NOT deployed yet),
admin panel (matches, scorers, schedule, team names), student home page (live, schedule, results, points table), match page,
HTTPS settings (IP address or domain certificate through Caddy), login protection, request limits, weak-password finder, automatic backups, security check script.
Load test on AWS (500 viewers): median about 70-80 ms; one round had a worst case of about 2.5 s (not explained yet).
To do next: find out the server size (./scripts/snapshot.sh) and run the staged real load test from LESSON_13.md on the real server (500, 2000, 5000, 10000 students) and decide the event-day server size;
switch HTTPS on and run ./scripts/security-check.sh until it has no FAIL; one practice football match with a real scorer phone; full mock event with real scorers on real phones (plan in LESSON_12.md);
rehearse a restore (safe drill in LESSON_12.md); load test again through HTTPS.
Known gaps: CAPACITY IS NOT PROVEN ON THE REAL SERVER (only measured on a test machine and calculated): see section 12; HTTPS on the bare IP: the certificate was issued (13 Oct 2026) but the first browser test failed until `default_sni` was added to the Caddyfile; confirm with ./scripts/security-check.sh (no FAIL);
login limits are per server and per address (many users behind one college address share the address limit); no CSP header; HSTS is only 1 day;
single server (single point of failure); automatic backups exist only after ./scripts/install-cron.sh is run; backups stay on the same server unless copied off; cricket limits in section 6;
scorer screen does not update while offline; no team list (names are typed, matched ignoring case); home list refreshes by polling every 15 s;
a match with scores can only be deleted by typing DELETE (it removes its scores); no admin screen for admin accounts or for changing the points rules (they are constants in standings.js).

## 12. Capacity (Lesson 13 estimates below; REAL server results of 2026-11-28/29 are in docs/ARCHITECTURE.md section 9: 10,000 students held on c7i-flex.large, a 10,000 spike survived with both cores full for ~20 s)
- Memory is the limit, not CPU. Caddy costs about 133 KB per live WebSocket student and about 45 KB per browsing student (open HTTPS connection); Node about 9 KB per live student.
- Memory used ~ fixed (about 730 MB: Node 124 + Caddy 47 + Postgres 150 + Redis 10 + Ubuntu/Docker 400, the last two ASSUMED) + 0.045 MB x browsing students + 0.149 MB x live students. Stay under 85% of (RAM - 100 MB).
- t3.micro (1 GiB): about 600 to 2,700 simultaneous students (depends on idle memory). t3.small (2 GiB): about 10,000 with 60% browsing / 40% live, but tight (about 82%); not if all watch live. 4 GiB (t3.medium, or free-plan c7i-flex.large): comfortable even if all 10,000 watch live.
- Normal busy moment is 20 to 40% of the college online (2,000 to 4,000): t3.small is enough.
- A home page refresh costs about 1 ms CPU and 2.2 KB on the wire; 10,000 students refreshing every 10 s is about 1,000 requests/s (about 1 vCPU) and about 24 GB of data out in 3 hours; since 2026-11-30 the live refresh is 15 s, so about two thirds of that (free allowance: 100 GB per month).
- Free plan (accounts created on or after 15 Jul 2025): t3.micro, t3.small, t4g.micro, t4g.small, c7i-flex.large, m7i-flex.large. Older accounts: only t2.micro / t3.micro (bigger types cost about $0.02 to $0.05 per hour).
- To prove it: LESSON_13.md section 5 (watch-load.sh on the server, loadtest-real.js from a second machine in the same region, staged runs, stop rules).
