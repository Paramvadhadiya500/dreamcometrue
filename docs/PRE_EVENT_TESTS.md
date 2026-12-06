# Pre-event tests: what is proven, what is left, what to re-run

Last updated: 2026-11-29. Keep the "Status" column current and add a CHANGELOG entry after each test.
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
| 5 | Mock event with real phones | Real scorer page, all sports, fast taps, Wi-Fi on/off, admin change under load | 1 h | not done |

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
   node loadtest-real-fixed.js --url https://52.66.126.144 --users 2000 --ramp 120 --hold 3600 --scorers 6 --procs 3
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
node loadtest-real-fixed.js --url https://52.66.126.144 --users 5000 --ramp 240 --hold 300 --scorers 5 --procs 4 --spike
```
Stop at once (Ctrl+C on both load machines) on `!! LOW MEMORY` or growing swap.
Pass: no `!!` lines, server checks pass (errors under 1%, score p95 under 2 s). Note the highest CPU and lowest
available memory during the spike.

### 5. Mock event with real phones
People: 3-5 friends as scorers (their own phones), 2-3 as students, you as admin.
1. Admin panel: one test match per sport you will use (cricket, football, kabaddi, basketball, volleyball,
   table tennis, ...), each with one friend as scorer. Use clear test names; delete them after.
2. Start a 2,000-student load test from one load machine (test 3, with `--hold 1800`).
3. Scorers log in: half on college Wi-Fi, half on mobile data (checks the login limit per address).
4. Each scorer plays a short match and tries:
   fast taps (several per second), Wi-Fi off for 30 s while scoring and then on again, reloading the page,
   UNDO / "Fix a mistake", ending a period/half/innings.
5. Admin renames a team while students watch.
6. Students check: the score changes within a few seconds, the popups and history are right, no duplicates.
7. Team players (added 2026-12-03): in 2 matches, the scorer types both teams before START (one with shirt numbers,
   one without), saves, then changes one name DURING the match. Also: type, turn Wi-Fi off, tap SAVE PLAYERS (must say
   "NOT saved: no network", text kept), Wi-Fi on, save again. Two scorers on the same match: the second save must be
   refused with "Load the saved list". Students' match pages: the "Teams" card appears and changes without a reload.

Pass: every tap appears exactly once and in order; offline taps arrive after Wi-Fi is back; no login blocked (HTTP 429);
the rename shows on the students' phones; the players show on the students' phones and typing them never slowed
or blocked a score tap. Write down anything confusing for a volunteer.

What to tell scorers about team players (short):
- Before the match: open your match, type each team in its box, one player per line. A shirt number first is
  optional ("7 Rahul Sharma"). At most 30 per team. Tap SAVE PLAYERS and wait for "Saved ✓".
- Students see these names, so check the spelling. Full names are fine.
- Team changed? Fix it any time, even during the match ("Team players ... Tap to edit"), and save again.
- "NOT saved": read the reason, fix it, save again. Your typing is kept. Score taps always work, saved or not.
- No time to type? Skip it. The match works without names (the admin can type them later from the scorer page).
Older rehearsal list: `git show 84620c3^:LESSON_12.md` (section 10).

---

## After adding a new sport (or any server/engine change)
The load test scores only cricket. That is fine for capacity: every sport uses the same server path
(check, save in Postgres, update Redis, send to phones); only the rules file differs. So after a new sport:
1. [laptop] `node test.js` (and the sport's own tests): all pass. CI green after push.
2. Deploy as usual (backup, `git pull`, build, migrate if there is a new migration, `docker compose up -d`).
3. One short match of the new sport on a real phone with the real scorer page (test 5, steps 4 and 6, for that sport).
4. A quick 2,000-student load test (15 min) to be sure nothing got slower:
   ```bash
   node loadtest-real-fixed.js --url https://52.66.126.144 --users 2000 --ramp 120 --hold 180 --scorers 6 --procs 3
   ```
5. CHANGELOG entry.

You do NOT need to repeat the 10,000 test for a new sport. Repeat it only if the server size, Caddy, Socket.IO,
the home page or the way scores are sent to phones changes.
