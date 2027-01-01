# Pre-event tests: what is proven, what is left, what to re-run

Last updated: 2026-12-09 (test 5 step by step; load test URL is now https://spoural.in). Keep the "Status" column current and add a CHANGELOG entry after each test.
Every test runs against the REAL server: do it at a quiet time (no real matches) and take a backup first.
Where each command runs is written in brackets: [server] = Ubuntu bash on the server in `~/dreamcometrue`,
[load] = Ubuntu bash on a load machine in `~/lt`, [laptop] = PowerShell in the project folder.

## Already proven (2026-11-28, server c7i-flex.large, 4 GiB, 2 GiB swap)
2,000, 5,000 and 10,000 students at the same time (60% browsing, 40% watching live, 10 cricket scorers):
no errors, no drops, scores on phones in about 0.05 s. Details: `docs/ARCHITECTURE.md` section 9.

## Still to do

| # | Test | Covers | Time | Status |
|---|---|---|---|---|
| 1 | Certificate check | HTTPS on the bare IP renews every few days | 5 min | PASS 2026-12-02: renewed by itself (8 s, no errors), new `notAfter` 2026-12-09 00:36 UTC (was 12-05 09:46). Caddy was stopped during the renewal window (server off at night) and renewed as soon as it started. Last check: on 2026-12-06 (after the next window, 12-05 15:30-18:40 UTC) `notAfter` must be later than 12-09. Server off past `notAfter` = security warning until Caddy starts again. **DONE 2026-12-06:** the site moved to the domain `spoural.in` on 2026-12-05 (normal 90-day certificate): `spoural.in` and `www.spoural.in` both valid to 2027-03-06 11:44 UTC (Let's Encrypt), after the event; `/ready` = 200. The 6-day checks are no longer needed |
| 2 | Restore drill | Can we get the data back if the server breaks | 10 min | done 2026-11-29: local backup PASS (all row counts equal); a backup downloaded from S3 (11 Nov) PASS. Repeat before every event |
| 3 | Long run + restart in the middle | Slow memory leak; all phones reconnecting at once | 1.5 h | not done |
| 4 | Spike | Everybody opens the site within 15 s (a final starts) | 15 min | done 2026-11-29: survived, but both CPU cores full for ~20 s at the spike; ~0.5% first connects failed and ~1% live connections dropped and reconnected (one machine 1.10% = FAIL). See CHANGELOG |
| 5 | Mock event with real phones | Real scorer page, all sports, fast taps, Wi-Fi on/off, admin change under load | 1 h | partly done 2026-12-25: about 10 real scorers + 7,500 fake students, no phone problems reported, real scores matched; Wi-Fi off/on and the admin change not confirmed. See CHANGELOG. **The owner says it is done (2027-01-01)**, no details given |
| 6 | Event day with fake students | All 11 scored sports, all tabs, a big final, Wi-Fi drop, 10,000 students from 3-4 machines | 1 h | FAIL 2026-12-26: good at 3,000 (with the final) and about 6,500, CPU full at 9,000-10,000. Second run (tool fixed, cache added): 10,000 fit at 72-80% CPU, but the rush to the final (6,000 in 20 s) filled the CPU and it did not recover by itself. Third run (database fix): same at the final, no database errors. 2026-12-27, 8,000 students: ~50% CPU before the final, full at the final. **Site PASS 2026-12-27** with `4c50039`, 8,000 students and the rush spread over 90 s (CPU never full, no drops). A 20 s rush is not tested with the new code. See CHANGELOG |

Suggested order: 1, 2 (quick and safe), then 3, 4, and 5 last (closest to the event, after all sports are added).

### CPU log (use this one; it puts the time on every line)
[server], in a second terminal, start before the test and stop with Ctrl+C after it:
```bash
while true; do docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}' | grep -E 'app|caddy' | sed "s/^/$(date +%T) /"; sleep 5; done | tee ~/cpu-log.txt
```
Highest `app` CPU afterwards: `grep app ~/cpu-log.txt | sort -k3 -n -r | head -5`, then `rm ~/cpu-log.txt`.
In `docker stats`, 100% = one full core. Node uses one core: `app` stuck near 90-100% = Node is the limit.

---

### 1. Certificate check
Why: on a bare IP address Let's Encrypt gives only a 6-day certificate (`Caddyfile`, `shortlived`). If Caddy fails
to renew it, browsers show a security error within days.
1. [server] When does the current certificate end?
   ```bash
   echo | openssl s_client -connect 127.0.0.1:443 2>/dev/null | openssl x509 -noout -dates
   ```
   `notAfter` must be in the future (a few days away is normal for a 6-day certificate).
2. [server] Did renewals work, and any errors?
   ```bash
   docker compose logs --since 168h caddy | grep -i -E "certificate|renew|obtain|error" | tail -20
   ```
3. Repeat step 1 two days later: `notAfter` must have moved forward.

Pass: `notAfter` keeps moving forward and the log shows no failed renewals.
Real fix: a domain name (90-day certificate), see `docs/ROADMAP.md` "Real domain name".

### 2. Restore drill (safe: never changes live data)
[server]:
```bash
./scripts/backup.sh
./scripts/restore-drill.sh
```
Pass: it prints `PASS` and the row counts are close to the live counts. Details: `docs/BACKUPS.md` section 6.
Also try one backup downloaded from S3 (`docs/BACKUPS.md` section 6, last line).

### 3. Long run with a restart in the middle
One load machine is enough.
1. [server] terminal 1: `./scripts/watch-load.sh 5`; terminal 2: the CPU log above.
2. [load]:
   ```bash
   node loadtest-real-fixed.js --url https://spoural.in --users 2000 --ramp 120 --hold 3600 --scorers 6 --procs 3
   ```
3. Ask 1-2 friends to watch a test match on their phones and one friend to score on the real scorer page
   (create the match in the admin panel first; delete it after).
4. After about 30 minutes: [server] `docker compose restart app`.
   Write down: how many seconds until the friends' phones show the score again, and whether the scorer page
   sent its waiting taps by itself.
5. Let it run to the end.

Pass:
- memory in `watch-load.sh` goes up during the ramp and then stays roughly flat (it must not keep growing for the whole hour);
- after the restart phones reconnect by themselves, and every tap the friend made is in the match history exactly once;
- the test's final checks pass, apart from a short dip around the restart (the script's own scorers do not retry, so a
  few "scorer timeouts" at the restart moment are expected; the REAL scorer page must lose nothing).

### 4. Spike
Same as the 10,000 test (two load machines, see the 2026-11-29 CHANGELOG entry), with `--spike` added on both:
```bash
node loadtest-real-fixed.js --url https://spoural.in --users 5000 --ramp 240 --hold 300 --scorers 5 --procs 4 --spike
```
Stop at once (Ctrl+C on both load machines) on `!! LOW MEMORY` or growing swap.
Pass: no `!!` lines, server checks pass (errors under 1%, score p95 under 2 s). Note the highest CPU and lowest
available memory during the spike.

### 5. Mock event with real phones (step by step, rewritten 2026-12-09)
Goal: real volunteers on real phones score every sport, no tap lost or doubled, while 2,000 fake students load the server.
Time: about 1.5 h with setup. Run by the owner (decided 2026-12-09). Date: not decided yet; do it BEFORE the UI freeze
(about 21 Dec) so there is time to fix what we find. Quiet time, no real matches.

**A. One day before**
1. People: 3-5 friends as scorers (own phones), 2-3 as "students", 1 admin. Half of the scorers on college Wi-Fi,
   half on mobile data (checks that the login limit does not block people on the same Wi-Fi).
2. Pick the sports: one test match each (e.g. cricket, football, kabaddi, basketball, volleyball, badminton, table tennis).
3. Give the scorers the short note at the end of this section ("What to tell scorers").

**B. On the day, before people arrive (about 20 min)**

4. AWS console: start the EC2 server if it is stopped.
5. [server] check and back up:
   ```bash
   docker compose ps
   curl -s https://spoural.in/ready
   ./scripts/backup.sh
   ./scripts/security-check.sh
   ```
   `/ready` must answer OK; security check: 0 failed.
6. Admin panel `https://spoural.in/admin.html`, Scorers tab: one scorer per friend, clear test names (`test-rahul`),
   password 10+ characters. Send each password in private.
7. Admin panel, matches: one match per sport, "TEST" in the competition name, one scorer assigned to each.
   Match id: only small letters, numbers and `-` (no `_`, or the scorer page silently cannot join).
8. Load machine (EC2 in Mumbai, `m7i-flex.large` or `c7i-flex.large`; start it, or launch a new one if it is gone;
   it needs Node and `loadtest-real-fixed.js` in `~/lt`). [load] dry run first:
   ```bash
   export LT_ADMIN_USER='<admin name>'
   read -s -p "Admin password: " LT_ADMIN_PASS; export LT_ADMIN_PASS; echo
   node loadtest-real-fixed.js --url https://spoural.in --users 2000 --ramp 120 --hold 1800 --scorers 6 --procs 3 --dry-run
   ```
   (`read -s` keeps the password out of the shell history.)

**C. The test (about 1 h)**

9. [server] terminal 1: `./scripts/watch-load.sh 5`; terminal 2: the CPU log above.
10. [load] the same command as step 8 WITHOUT `--dry-run`. Wait about 2 minutes for the fake students to arrive.
11. Scorers log in at `https://spoural.in/scorer.html`. Nobody may see "too many attempts" (HTTP 429).
12. Each scorer plays a short match and tries: fast taps (several per second), Wi-Fi off for 30 s while scoring and
    then on again, reloading the page, UNDO / "Fix a mistake", ending a half / quarter / innings, finishing the match.
13. Team players, in 2 matches: type both teams before START (one with shirt numbers, one without), save, change one
    name DURING the match. Type, turn Wi-Fi off, tap SAVE PLAYERS (must say "NOT saved: no network", text kept),
    Wi-Fi on, save again. Two scorers on the same match: the second save must be refused with "Load the saved list".
14. Admin renames a team while the students watch.
15. Students check: the score changes within a few seconds, popups and history are right, no doubled points,
    the rename and the "Teams" card appear without a reload.
16. Write down everything that confused a volunteer (as important as bugs).

**D. After**

17. [load] let it finish; copy the final summary (it deletes its own LOADTEST matches). TERMINATE the load machine in AWS (it costs money).
18. [server] Ctrl+C on both terminals; highest `app` CPU: `grep app ~/cpu-log.txt | sort -k3 -n -r | head -5`, then `rm ~/cpu-log.txt`.
19. Admin panel: open each TEST match's history (every tap exactly once, in order), then DELETE the TEST matches and
    DISABLE the test scorers.
20. Update the Status row above and add a `docs/CHANGELOG.md` entry (results + problems found).

If something goes badly wrong: stop the load test (Ctrl+C), write down the time, phone, sport and the exact message.
Do not try to fix the server during the test.

Pass: every tap appears exactly once and in order; offline taps arrive after Wi-Fi is back; no login blocked (HTTP 429);
the rename shows on the students' phones; the players show on the students' phones and typing them never slowed
or blocked a score tap.

What to tell scorers about team players (short):
- Before the match: open your match, type each team in its box, one player per line. A shirt number first is
  optional ("7 Rahul Sharma"). At most 30 per team. Tap SAVE PLAYERS and wait for "Saved ✓".
- Students see these names, so check the spelling. Full names are fine.
- Team changed? Fix it any time, even during the match ("Team players ... Tap to edit"), and save again.
- "NOT saved": read the reason, fix it, save again. Your typing is kept. Score taps always work, saved or not.
- No time to type? Skip it. The match works without names (the admin can type them later from the scorer page).
Older rehearsal list: `git show 84620c3^:LESSON_12.md` (section 10).

### 6. Event day with fake students (4 load machines x 2,500, `loadtest-event.js`)
What it does: fake students open the home page or a shared match link, look at Live / Schedule / Results / Points, watch matches in all
11 scored sports, lock their phone, lose the network, leave and are replaced. In the middle a FINAL starts and most of them run to it.
Later it ends and they go to the results. Near the end 25% of the live connections drop together (Wi-Fi failure).
Load machine 1 is the LEADER: it makes the TEST matches, scores them and deletes them. Machines 2-4 only send students.
The student habits are GUESSES (list `LIFE` at the top of the file). It does NOT test real phones or the real scorer page: that is still test 5.

Do it at night: real visitors see about 160 "TEST ..." matches for about 40 minutes (marked Practice, never in the points tables).
1. [server] `./scripts/backup.sh`; terminal 1: `./scripts/watch-load.sh 5`; terminal 2: the CPU log above.
2. [load] every machine: put `loadtest-event.js` in `~/lt`, then `cd ~/lt && tmux new -s test` and `ulimit -n 65535`
   (back after a lost connection: `tmux attach -t test`).
3. [load] machine 1 only, ONE line at a time:
   ```bash
   export LT_ADMIN_USER='<admin name>'
   read -s -p "Admin password: " LT_ADMIN_PASS; export LT_ADMIN_PASS; echo
   ```
4. [load] machine 1, small try first (6 min). Continue only if it cleans up and says 0 left:
   ```bash
   node loadtest-event.js --url https://spoural.in --users 200 --ramp 30 --hold 330 2>&1 | tee -i ~/try.txt
   ```
5. [load] machine 1, the real test (33 min):
   ```bash
   node loadtest-event.js --url https://spoural.in --users 2500 --procs 3 --hold 1800 2>&1 | tee -i ~/run.txt
   ```
6. [load] machines 2, 3 and 4, within 4 minutes after machine 1 says STARTED (they must end before the leader deletes the matches):
   ```bash
   node loadtest-event.js --url https://spoural.in --users 2500 --procs 3 --join 2>&1 | tee -i ~/run.txt
   ```
7. The final starts about 15 min after STARTED and ends about 22 min after it: watch the server CPU then.
8. Leftovers after a crash: machine 1, `node loadtest-event.js --url https://spoural.in --cleanup`. It deletes only matches with the venue
   LOADTEST and disables only its own scorers.

Stop (Ctrl+C on machines 2-4 first, then machine 1, and wait for "Cleaned up") on `!! LOW MEMORY`, growing swap, or errors that do not stop.
Pass: all 4 machines say RESULT: PASS and there is no `!!` line on the server, except a short `CPU FULL` at the final.

---

## After adding a new sport (or any server/engine change)
The load test scores only cricket. That is fine for capacity: every sport uses the same server path
(check, save in Postgres, update Redis, send to phones); only the rules file differs. So after a new sport:
1. [laptop] `node test.js` (and the sport's own tests): all pass. CI green after push.
2. Deploy as usual (backup, `git pull`, build, migrate if there is a new migration, `docker compose up -d`).
3. One short match of the new sport on a real phone with the real scorer page (test 5, steps 4 and 6, for that sport).
4. A quick 2,000-student load test (15 min) to be sure nothing got slower:
   ```bash
   node loadtest-real-fixed.js --url https://spoural.in --users 2000 --ramp 120 --hold 180 --scorers 6 --procs 3
   ```
5. CHANGELOG entry.

You do NOT need to repeat the 10,000 test for a new sport. Repeat it only if the server size, Caddy, Socket.IO,
the home page or the way scores are sent to phones changes.
