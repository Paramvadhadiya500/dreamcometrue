#!/usr/bin/env node
"use strict";
// "Event day" simulator: fake students who use the site like real ones, in EVERY scored sport.
// (loadtest-real-fixed.js is the older tool: it scores only cricket, which students no longer see.)
//
// One machine is the LEADER (needs the admin login). It makes TEST matches in all 11 sports, scores them with fake
// scorers, starts a big FINAL in the middle, and deletes everything at the end.
// The other machines only send students (--join): they find the live matches on the home page, like a real student.
//
//   leader:  node loadtest-event.js --url https://spoural.in --users 2500 --procs 3
//   others:  node loadtest-event.js --url https://spoural.in --users 2500 --procs 3 --join
//   leftovers after a crash:  node loadtest-event.js --url https://spoural.in --cleanup
// Help: node loadtest-event.js --help      Needs only this file and the package socket.io-client.

const { fork, execSync } = require("child_process");
const http = require("http");
const https = require("https");
const { performance } = require("perf_hooks");

// ================================================================ HOW A STUDENT BEHAVES
// These numbers are GUESSES (nobody has measured this event yet). Change them here when real numbers are known.
const LIFE = {
  directLink: 0.25,        // arrives on a match page from a shared link (the others start on the home page)
  viewSeconds: 20,         // average time on one tab before doing something else
  openMatch: 0.5,          // on the Live tab with a live match: opens it (else looks at another tab or sport)
  matchSeconds: 180,       // average time on a match page
  pocketPerMinute: 0.08,   // chance per minute: phone locked or in the pocket
  pocketSeconds: 60,       // average time in the pocket (then the page asks for everything again)
  blipPerMinute: 0.02,     // chance per minute: network lost for a moment
  tabs: { live: 55, schedule: 15, results: 15, points: 15 },
  final: 0.6,              // when the FINAL goes live, this share of ALL students opens it ...
  finalSeconds: 20,        // ... within this many seconds
  wifiDrop: 0.25,          // near the end the Wi-Fi fails once: this share of the live connections drops together
};
// how popular each sport is (also guesses); every sport gets some students
const SPORTS = {
  football: 20, kabaddi: 18, volleyball: 14, basketball: 13, badminton: 10, table_tennis: 7,
  handball: 5, simple: 5, tug_of_war: 4, frisbee: 2, pickleball: 2,          // simple = Kho-Kho
};
const VENUE = "LOADTEST";                 // marks our matches: cleanup deletes ONLY matches with exactly this venue
const SCORER_RE = /^lt[a-z0-9]{4}e\d+$/;  // the names of our fake scorers
const TEAM_NAMES = ["IIIM", "CMPICA", "PDPIAS", "ARIP", "MTIN", "BDIAS", "RPCP", "IT-CSPIT", "CE-CSPIT", "CSE-CSPIT", "EC-CSPIT", "AIML-CSPIT", "CSE-DEPSTAR", "CE-DEPSTAR", "IT-DEPSTAR"];

// ================================================================ options
const DEFAULTS = {
  url: "", users: 1000, ramp: 180, hold: 1500, procs: 1, "per-sport": 2, upcoming: 80, finished: 60, probes: 110,
  session: 480, report: 10, join: false, cleanup: false, insecure: false, "dry-run": false, yes: false,
  "admin-user": "", "admin-pass": "",
};
const HELP = `
  --url <address>      site to test (required)
  --users <n>          students from THIS machine at the same time   [1000]
  --procs <n>          worker processes (use about the number of CPU cores) [1]
  --ramp <seconds>     time over which the students arrive           [180]
  --hold <seconds>     time at full size                             [1500]
  --join               only send students: no admin login, creates nothing (the leader must be running)
  --cleanup            delete all matches with venue LOADTEST and disable the fake scorers, then stop
  leader only:
  --per-sport <n>      live matches per sport (11 sports)            [2]
  --upcoming <n>       extra matches for the Schedule tab            [80]
  --finished <n>       extra finished matches for the Results tab    [60]
  --probes <n>         students that measure how fast a score arrives [110]
  other:
  --session <seconds>  average visit                                 [480]
  --insecure           accept a self-signed certificate (local tests)
  --dry-run            show the plan and stop
  --yes                start without the 5 second wait
Admin login: set LT_ADMIN_USER and LT_ADMIN_PASS (keeps the password out of the shell history), or --admin-user / --admin-pass.
`;

function parseArgs(argv) {
  const out = { ...DEFAULTS };
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) throw new Error("unexpected text: " + argv[i]);
    const key = argv[i].slice(2);
    if (key === "help") { out.help = true; continue; }
    if (!Object.hasOwn(DEFAULTS, key)) throw new Error("unknown option --" + key);
    if (typeof DEFAULTS[key] === "boolean") { out[key] = true; continue; }
    const next = argv[++i];
    if (next === undefined || next.startsWith("--")) throw new Error("missing value for --" + key);
    out[key] = typeof DEFAULTS[key] === "number" ? Number(next) : next;
    if (typeof DEFAULTS[key] === "number" && !(Number.isInteger(out[key]) && out[key] >= 0)) throw new Error("--" + key + " must be a whole number");
  }
  return out;
}

// ================================================================ small helpers
const rand = (a, b) => a + Math.random() * (b - a);
const chance = (p) => Math.random() < p;
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const expo = (mean) => -Math.log(1 - Math.random()) * mean;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const side = () => (chance(0.5) ? "A" : "B");
const other = (t) => (t === "A" ? "B" : "A");
const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0);
const sortNum = (a) => a.slice().sort((x, y) => x - y);
const fmt = (n, d = 0) => (Number.isFinite(n) ? n.toFixed(d) : "-");
function pushSample(arr, v, cap) { if (arr.length < cap) arr.push(v); else arr[Math.floor(Math.random() * cap)] = v; }
function pickWeighted(weights) {          // { name: weight } -> name
  const list = Object.entries(weights);
  let r = Math.random() * list.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of list) { r -= w; if (r <= 0) return k; }
  return list[0][0];
}

// ================================================================ WHAT A SCORER TAPS NEXT, per sport
// s = the newest state from the server; n = scoring taps in this half / quarter. Same messages as public/scorer.html.
// Returns { type, team, value, data }. [min, max] seconds between taps: about the speed of a real match.
const GAMES = {
  football: { every: [15, 40], next(s, n) {
    if (s.shootout) return { type: "kick", data: { team: s.shootout.next, outcome: chance(0.7) ? "scored" : pick(["saved", "missed"]) } };
    if (s.needsDecision) return { type: "shootout_start", data: { kicks: 3, first: side() } };
    if (!s.playing) return { type: "period_start", data: { period: s.period } };
    if (s.penaltyNow) return { type: "penalty", data: { team: s.penaltyNow.team || s.penaltyNow, outcome: chance(0.7) ? "scored" : "saved", shirt: 10 } };
    if (n >= 10) return { type: "end_period", data: { period: s.period } };
    const r = Math.random();
    if (r < 0.15) return { type: "penalty_start", data: { team: side() } };
    if (r < 0.4) return { type: "card", data: { team: side(), color: chance(0.9) ? "yellow" : "red", shirt: 1 + Math.floor(rand(0, 20)) } };
    return { type: "goal", data: { team: side(), kind: "normal", shirt: 1 + Math.floor(rand(0, 20)), name: "Test Player" } };
  } },
  kabaddi: { every: [10, 20], next(s, n) {
    if (s.needsTiebreak) return { type: "finish", data: { winner: side() } };
    if (n >= 40) return { type: "end_period", data: { period: s.half } };
    if (!s.raidingNow) return { type: "raid_start", data: { team: n % 4 < 2 ? "A" : "B" } };
    const team = s.raidingNow.team, defenders = s["onCourt" + other(team)];
    const caught = chance(0.25);
    return { type: "raid", data: { team, caught, out: caught || chance(0.45) ? 0 : Math.min(defenders, chance(0.8) ? 1 : 2), bonus: defenders >= 6 && chance(0.15) } };
  } },
  volleyball: { every: [10, 22], next: () => ({ type: "point", team: side() }) },
  basketball: { every: [8, 22], next(s, n) {
    if (n >= 20) return { type: "end_period", data: { period: s.period } };
    return { type: "point", team: side(), value: pick([1, 2, 2, 2, 3]) };
  } },
  badminton: { every: [6, 15], next: (s) => (s.needsServer ? { type: "toss", data: { server: side() } } : { type: "point", team: side() }) },
  pickleball: { every: [6, 15], next: (s) => (s.needsServer ? { type: "toss", data: { server: side() } } : { type: "point", team: side() }) },
  table_tennis: { every: [5, 12], next: () => ({ type: "point", team: side() }) },
  handball: { every: [12, 30], next(s, n) {
    if (s.shootout) return { type: "kick", data: { team: s.shootout.next, outcome: chance(0.7) ? "scored" : pick(["saved", "missed"]) } };
    if (s.canDraw && chance(0.5)) return { type: "finish", data: { winner: "draw" } };
    if (s.needsShootout) return { type: "shootout_start", data: { kicks: 3, first: side() } };
    if (!s.playing) return { type: "period_start", data: { period: s.halves.length + 1 } };
    if (n >= 20) return { type: "end_period", data: { period: s.halves.length + 1 } };
    if (chance(0.12)) return { type: "card", data: { team: side(), color: pick(["yellow", "yellow", "two_min"]), shirt: 1 + Math.floor(rand(0, 200)) } };
    return { type: "goal", data: { team: side() } };
  } },
  frisbee: { every: [20, 50], next(s, n) {
    if (!s.playing) return { type: "period_start", data: { period: s.period } };
    if (n >= 8 && !s.timeUp) return { type: "end_period", data: { period: s.period } };
    const team = side();
    return chance(0.1) && s["timeoutsLeft" + team] > 0 ? { type: "break", data: { team } } : { type: "goal", data: { team } };
  } },
  tug_of_war: { every: [40, 90], next: (s) => ({ type: "point", team: side(), data: { pull: s.currentPull } }) },
  simple: { every: [8, 20], next: (s, n) => (n >= 50 ? { type: "finish" } : { type: "point", team: side(), value: 1 }) },   // Kho-Kho
};
const HAS_START = ["volleyball", "basketball", "kabaddi", "badminton", "pickleball", "table_tennis", "tug_of_war", "simple"];
const periodKey = (s) => [s.period, s.half, s.halves && s.halves.length].join("/");   // changes when a half / quarter ends

function nextTap(sport, s, count) {
  if (!s.started && HAS_START.includes(sport)) return { type: "start" };
  if (s.undoable > 2 && chance(0.03)) return { type: "undo" };                        // a real scorer makes mistakes
  return GAMES[sport].next(s, count);
}

// ================================================================ WORKER: the fake students (and the scorers)
const SHARED_FILES = ["/css/base.css", "/js/theme.js", "/js/home-logic.js", "/js/analytics.js"];
const HOME_FILES = [...SHARED_FILES, "/css/home.css", "/js/home.js"];
const MATCH_FILES = [...SHARED_FILES, "/css/match.css", "/js/socket.io.min.js", "/js/match-logic.js", "/js/match.js"];

const COUNTERS = ["reqs", "errs", "updates", "drops", "blips", "connectErrors", "connects", "arrivals", "leaves", "missed", "expected",
  "taps", "rejected", "tapErrors", "finals", "matchesOpened", "finishedSeen"];
const freshStats = () => ({ http: [], score: [], ack: [], lag: 0, sports: {}, opened: {}, problems: [], ...Object.fromEntries(COUNTERS.map((k) => [k, 0])) });

function runWorker() {
  // Ctrl+C or a closed SSH window reaches this process too: the parent decides when we stop.
  process.on("SIGINT", () => {});
  process.on("SIGHUP", () => {});
  process.on("disconnect", () => process.exit(0));

  const cfg = JSON.parse(process.env.LT_CONFIG);
  const base = new URL(cfg.url);
  const isHttps = base.protocol === "https:";
  const lib = isHttps ? https : http;
  const port = base.port || (isHttps ? 443 : 80);
  const agentOpts = { keepAlive: true, maxSockets: 1, rejectUnauthorized: !cfg.insecure };
  // A student: the live connection uses the page's connections again, like a browser (without this, socket.io-client opens a
  // new HTTPS connection for every polling request: 5 instead of 2, much more work for Caddy than real phones).
  // 2 and not 1: a polling GET waits open while a POST must be sent.
  const studentAgentOpts = { ...agentOpts, maxSockets: 2 };
  // The WebSocket always gets its own new HTTPS connection, like in a browser (it cannot use the page's connection).
  const wsAgentOpts = { keepAlive: false, rejectUnauthorized: !cfg.insecure };
  const { io } = require("socket.io-client");

  const S = freshStats();
  const users = new Set();
  let stopping = false, socketsUp = 0;
  const problem = (text) => { if (S.problems.length < 5) S.problems.push(text); };

  // tags: this student's browser cache. A file asked again is answered "304 not changed", like on a real phone.
  function request(agent, path, { tags, method = "GET", body, wantBody } = {}) {
    return new Promise((resolve) => {
      const t0 = performance.now();
      let done = false;
      const finish = (status, text) => {
        if (done) return;
        done = true;
        S.reqs++;
        if (status === 0 || status >= 400) { S.errs++; if (!stopping) problem("web " + (status || "no answer") + " " + path.split("?")[0].replace(/\/api\/match\/.*/, "/api/match/...")); }
        pushSample(S.http, performance.now() - t0, 4000);
        resolve({ status, text });
      };
      const headers = { "User-Agent": "loadtest-event" };
      if (!wantBody) headers["Accept-Encoding"] = "gzip";
      if (tags && tags[path]) headers["If-None-Match"] = tags[path];
      if (body) Object.assign(headers, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
      const req = lib.request({ hostname: base.hostname, port, path, method, agent, timeout: 15000, headers }, (res) => {
        const parts = [];
        if (tags && res.headers.etag) tags[path] = res.headers.etag;
        const keep = /max-age=(\d+)/.exec(res.headers["cache-control"] || "");          // "keep it 10 minutes": do not ask again until then
        if (tags && keep && Number(keep[1]) >= 60) tags["until " + path] = Date.now() + keep[1] * 1000;
        res.on("data", (c) => { if (wantBody) parts.push(c); });
        res.on("end", () => finish(res.statusCode, wantBody ? Buffer.concat(parts).toString() : ""));
        res.on("error", () => finish(0));
        res.on("aborted", () => finish(0));
      });
      req.on("timeout", () => req.destroy(new Error("timeout")));
      req.on("error", () => finish(0));
      req.end(body);
    });
  }

  // ---------- what is live now: read once every few seconds for the whole process (the students share it) ----------
  let live = {};                 // sport -> [match id]
  let anyLive = false;
  let finalId = null;            // the leader's FINAL, while it is live
  const sportOf = new Map(cfg.slots.map((x) => [x.id, x.sport]));   // match id -> sport (also after the match ended)
  const newsAgent = new lib.Agent(agentOpts);
  const newsTags = {};
  async function news() {
    const r = await request(newsAgent, "/api/home", { tags: newsTags, wantBody: true });
    if (r.status !== 200) return;
    let matches;
    try { matches = JSON.parse(r.text).matches; } catch (e) { return; }
    live = {};
    let newFinal = null;
    anyLive = matches.some((m) => m.status === "live" || m.status === "soon");
    for (const m of matches) {
      if (m.status !== "live" || !SPORTS[m.sport]) continue;               // the link sports have no match pages
      (live[m.sport] = live[m.sport] || []).push(m.id);
      sportOf.set(m.id, m.sport);
      if (m.venue === VENUE && m.stage === "final") newFinal = m.id;
    }
    if (newFinal && newFinal !== finalId) {                                // "the final has started!"
      for (const u of users) {
        if (!u.probe && chance(LIFE.final)) setTimeout(() => { if (!u.left && !stopping && finalId === newFinal && u.matchId !== newFinal) { S.finals++; openMatch(u, newFinal); } }, rand(0, LIFE.finalSeconds * 1000));
      }
    }
    finalId = newFinal;
  }
  const newsLoop = async () => { if (stopping) return; await news(); setTimeout(newsLoop, 5000); };

  function liveMatch() {
    if (finalId && chance(LIFE.final)) return finalId;
    const weights = Object.fromEntries(Object.keys(live).map((s) => [s, SPORTS[s]]));
    return Object.keys(weights).length ? pick(live[pickWeighted(weights)]) : null;
  }

  // ---------- one student ----------
  // u.visit goes up with every new page or tab; a timer from an older page then does nothing.
  function later(u, ms, fn) {
    const visit = u.visit;
    const t = setTimeout(() => { u.timers.delete(t); if (!u.left && !stopping && u.visit === visit) fn(); }, ms);
    u.timers.add(t);
  }
  function newPage(u, where) {
    u.visit++;
    for (const t of u.timers) clearTimeout(t);
    u.timers.clear();
    closeSocket(u);
    u.where = where;
    u.matchId = null;
  }
  function closeSocket(u) {
    if (!u.socket) return;
    const s = u.socket;
    u.socket = null;                       // its "disconnect" is then expected
    if (s.connected) socketsUp--;
    s.close();
  }
  // false = the student has left this page meanwhile
  async function load(u, paths) {
    const visit = u.visit;
    for (const p of paths) {
      if (u.tags["until " + p] > Date.now()) continue;                    // still in this phone's cache
      await request(u.agent, p, { tags: u.tags });
      if (u.left || stopping || u.visit !== visit) return false;
    }
    return true;
  }

  async function openHome(u, tab) {
    newPage(u, "home");
    if (!(await load(u, ["/", ...HOME_FILES, "/api/home"]))) return;
    pollHome(u);
    if (tab) openTab(u, tab, pickWeighted(SPORTS)); else later(u, 1000 * rand(2, 10), () => openTab(u));
  }
  // the page's own refresh: every 15 s while something is live, else every 60 s (+-20 %, see home-logic.js)
  function pollHome(u) {
    later(u, (anyLive ? 15000 : 60000) * rand(0.8, 1.2), async () => { if (await load(u, u.tab === "points" ? ["/api/home", "/api/standings"] : ["/api/home"])) pollHome(u); });
  }
  // choosing a sport or a tab sends nothing, except Points
  function openTab(u, tab, sport) {
    u.tab = tab || pickWeighted(LIFE.tabs);
    u.sport = sport || (chance(0.5) && u.sport) || pickWeighted(SPORTS);
    if (u.tab === "points") load(u, ["/api/home", "/api/standings"]);
    later(u, 1000 * (3 + expo(LIFE.viewSeconds)), () => {
      if (pocket(u, LIFE.viewSeconds)) return;
      const list = live[u.sport];
      if (u.tab === "live" && chance(LIFE.openMatch)) {
        const id = finalId && chance(LIFE.final) ? finalId : list ? pick(list) : null;
        if (id) return openMatch(u, id);
      }
      openTab(u);
    });
  }

  async function openMatch(u, id) {
    newPage(u, "match");
    u.matchId = id;
    u.leaveAt = Date.now() + 1000 * (15 + expo(LIFE.matchSeconds));
    S.matchesOpened++;
    const sport = sportOf.get(id) || "other";
    S.opened[sport] = (S.opened[sport] || 0) + 1;
    if (!(await load(u, ["/match.html?id=" + id, ...MATCH_FILES, "/api/match/" + id]))) return;
    connect(u);
    if (!u.probe) watch(u);
  }
  function watch(u) {
    const wait = Math.min(60000, Math.max(1000, u.leaveAt - Date.now()));
    later(u, wait, () => {
      if (Date.now() >= u.leaveAt) return openHome(u, pickWeighted(LIFE.tabs));
      if (pocket(u, 60)) return;
      if (chance(LIFE.blipPerMinute)) blip(u);
      watch(u);
    });
  }
  function blip(u) {
    if (!u.socket || !u.socket.connected || !u.socket.io.engine) return;
    S.blips++;
    u.blip = true;
    u.socket.io.engine.close();            // Socket.IO connects again by itself, like on a phone
  }
  // The phone is locked: nothing is sent and the live connection ends. Later it wakes up on the same page.
  function pocket(u, seconds) {
    if (u.probe || !chance(LIFE.pocketPerMinute * seconds / 60)) return false;
    const { where, matchId, tab, sport, leaveAt } = u;
    newPage(u, "pocket");
    later(u, 1000 * (5 + expo(LIFE.pocketSeconds)), async () => {
      u.where = where;
      if (where === "match") {
        u.matchId = matchId;
        u.leaveAt = leaveAt + 60000;
        connect(u);
        watch(u);
        load(u, ["/api/match/" + matchId]);
      } else if (await load(u, ["/api/home"])) { pollHome(u); openTab(u, tab, sport); }
    });
    return true;
  }

  function connect(u) {
    const socket = io(cfg.url, { forceNew: true, reconnectionDelay: 1000, reconnectionDelayMax: 5000, transports: ["websocket", "polling"], agent: u.agent, transportOptions: { websocket: { agent: u.wsAgent } }, rejectUnauthorized: !cfg.insecure });
    u.socket = socket;
    u.joinAt = Infinity;
    const mine = () => u.socket === socket;
    socket.on("connect", () => {
      if (!mine()) return;
      socketsUp++; S.connects++;
      u.joinAt = Date.now();
      socket.emit("join-match", u.matchId);
    });
    socket.on("score:update", (s) => {
      if (!mine() || s.matchId !== u.matchId) return;
      S.updates++;
      // within 4 s of joining it can be the "current score" that the server sends on join, not a live delivery
      if (u.probe && Date.now() - u.joinAt > 4000 && s.version > (u.seen || 0)) noteArrival(s.matchId, s.version);
      if (u.probe) u.seen = s.version;
      if (s.status === "finished" && !u.probe && u.leaveAt - Date.now() > 40000) {   // over: look at the result, then go on
        S.finishedSeen++;
        const visit = u.visit;
        const t = setTimeout(() => { u.timers.delete(t); if (!u.left && !stopping && u.visit === visit) openHome(u, pick(["results", "points", "live", "live"])); }, rand(3000, 35000));
        u.timers.add(t);
      }
    });
    socket.on("disconnect", () => {
      if (!mine()) return;
      socketsUp--;
      u.joinAt = Infinity;
      if (u.blip) { u.blip = false; return; }
      if (!stopping) S.drops++;
    });
    socket.on("connect_error", () => {
      if (mine() && !stopping) S.connectErrors++;
      socket.io.opts.transports = socket.io.opts.transports.slice().reverse();   // the same as public/js/match.js
    });
  }

  function leave(u) {
    if (u.left) return;
    newPage(u, "gone");
    u.left = true;
    u.agent.destroy();
    u.wsAgent.destroy();
    users.delete(u);
    S.leaves++;
  }
  function arrive(probe) {
    if (stopping) return;
    const u = { probe, left: false, visit: 0, timers: new Set(), agent: new lib.Agent(studentAgentOpts), wsAgent: new lib.Agent(wsAgentOpts), tags: {}, socket: null, matchId: null, where: "home", tab: "live", sport: null };
    users.add(u);
    S.arrivals++;
    if (probe) return openMatch(u, probe.id);
    const id = chance(LIFE.directLink) ? liveMatch() : null;
    if (id) openMatch(u, id); else openHome(u);
    setTimeout(() => { leave(u); setTimeout(() => arrive(null), rand(500, 4000)); }, 1000 * Math.max(45, expo(cfg.session)));   // replaced by a new student
  }

  // ---------- probes: time from the scorer's tap to the student's screen (first worker of the leader only) ----------
  const sent = new Map();                  // "match:version" -> { t0, expected, got, early: [arrival times] }
  const entry = (key) => { let e = sent.get(key); if (!e) sent.set(key, (e = { t0: 0, expected: 0, got: 0, early: [] })); return e; };
  function noteArrival(id, version) {
    const e = entry(id + ":" + version), now = Date.now();
    e.got++;
    if (e.t0) pushSample(S.score, now - e.t0, 4000); else e.early.push(now);
  }
  function noteSent(id, version, t0) {
    const key = id + ":" + version, e = entry(key), now = Date.now();
    e.t0 = t0;
    for (const u of users) if (u.probe && u.matchId === id && now - u.joinAt > 4000) e.expected++;
    for (const at of e.early) pushSample(S.score, at - t0, 4000);
    e.early = [];
    setTimeout(() => { S.expected += e.expected; S.missed += Math.max(0, e.expected - e.got); sent.delete(key); }, 8000);
  }

  // ---------- fake scorers (first worker of the leader only) ----------
  // slot = one court with one scorer: { n, id, sport, user, pass, fast }. When its match ends, the leader sends the next match.
  const slots = new Map();
  async function startScorer(slot) {
    slots.set(slot.n, slot);
    const r = await request(new lib.Agent(agentOpts), "/login", { method: "POST", body: JSON.stringify({ username: slot.user, password: slot.pass }), wantBody: true });
    let token = null;
    try { token = JSON.parse(r.text).token; } catch (e) { /* below */ }
    if (!token) { problem("scorer login failed: " + slot.user + " (" + r.status + ")"); return; }
    slot.socket = io(cfg.url, { forceNew: true, auth: { token }, transports: ["websocket"], rejectUnauthorized: !cfg.insecure });
    slot.socket.on("connect", () => slot.socket.emit("join-match", slot.id));
    slot.socket.on("score:update", (s) => { if (s.matchId === slot.id && (!slot.state || s.version >= slot.state.version)) slot.state = s; });
    slot.socket.on("connect_error", () => { if (!stopping) S.connectErrors++; });
    tapLoop(slot);
  }
  function tapLoop(slot) {
    if (stopping) return;
    let [a, b] = GAMES[slot.sport].every;
    if (slot.fast) { a = 5; b = 12; }                                      // the final: more happens
    setTimeout(async () => { try { await tap(slot); } catch (e) { problem("scorer " + slot.sport + ": " + e.message); } tapLoop(slot); }, 1000 * rand(a, b));
  }
  async function tap(slot, forced) {
    const s = slot.state;
    if (stopping || slot.waiting || slot.busy || !s || s.matchId !== slot.id) return;
    if (slot.key !== periodKey(s)) { slot.key = periodKey(s); slot.count = 0; }
    const msg = slot.unsent || { id: "lt" + slot.user + "-" + Date.now().toString(36) + "-" + S.taps, matchId: slot.id, ...(forced || nextTap(slot.sport, s, slot.count)) };
    slot.busy = true;
    const t0 = Date.now();
    const ack = await new Promise((resolve) => slot.socket.timeout(5000).emit("score:action", msg, (err, a) => resolve(err ? null : a)));
    slot.busy = false;
    if (!ack || ack.retry) { slot.unsent = msg; if (!stopping) S.tapErrors++; return; }      // the same tap again later (same id: never counted twice)
    const resent = !!slot.unsent;
    slot.unsent = null;
    S.taps++;
    if (!ack.ok) { S.rejected++; problem("refused (" + slot.sport + " " + msg.type + "): " + ack.error); return; }
    pushSample(S.ack, Date.now() - t0, 4000);
    slot.state = ack.state;
    slot.count++;
    S.sports[slot.sport] = (S.sports[slot.sport] || 0) + 1;
    if (!resent) noteSent(slot.id, ack.state.version, t0);
    if (ack.state.status === "finished") { slot.waiting = true; process.send({ type: "finished", n: slot.n }); }
  }

  // ---------- start ----------
  newsLoop();
  for (let i = 0; i < cfg.users; i++) {
    const probe = cfg.slots.length && i < cfg.probes ? cfg.slots[i % cfg.slots.length] : null;
    setTimeout(() => arrive(probe), 2000 + Math.random() * cfg.ramp * 1000);
  }
  cfg.slots.forEach((slot, i) => setTimeout(() => startScorer({ ...slot }), 300 * i));
  if (cfg.users > 0) setTimeout(() => { for (const u of users) if (!u.probe && u.where === "match" && chance(LIFE.wifiDrop)) blip(u); }, (cfg.ramp + cfg.hold * 0.8) * 1000);

  // ---------- once a second: numbers to the parent ----------
  let lastTick = performance.now();
  setInterval(() => { const now = performance.now(); S.lag = Math.max(S.lag, now - lastTick - 250); lastTick = now; }, 250);
  let lastCpu = process.cpuUsage(), lastT = Date.now();
  setInterval(() => {
    if (!process.connected) return;
    const cpu = process.cpuUsage(lastCpu), now = Date.now();
    const where = { home: 0, match: 0, pocket: 0 };
    for (const u of users) where[u.where]++;
    process.send({ type: "stats", S, where, socketsUp, rssMB: process.memoryUsage().rss / 1048576, cpuPct: ((cpu.user + cpu.system) / 10 / (now - lastT)) });
    lastCpu = process.cpuUsage(); lastT = now;
    Object.assign(S, freshStats());
  }, 1000);

  process.on("message", (m) => {
    if (m.type === "stop") {
      stopping = true;
      for (const u of [...users]) leave(u);
      for (const s of slots.values()) if (s.socket) s.socket.close();
      setTimeout(() => process.exit(0), 500);
    } else if (m.type === "scorer") startScorer(m.slot);                   // the FINAL
    else if (m.type === "next") {                                          // the next match on this court
      const slot = slots.get(m.n);
      sportOf.set(m.id, slot.sport);
      Object.assign(slot, { id: m.id, state: null, key: "", count: 0, unsent: null, waiting: false });
      slot.socket.emit("join-match", m.id);
      for (const u of users) if (u.probe && u.probe.n === m.n) { u.seen = 0; openMatch(u, m.id); }
    } else if (m.type === "end") {                                         // the FINAL ends now
      const slot = slots.get(m.n);
      const end = () => { if (stopping || !slot || slot.waiting) return; if (slot.busy || slot.unsent) return setTimeout(end, 1000); tap(slot, { type: "finish", data: { winner: side() } }); };
      end();
    }
  });
}

// ================================================================ PARENT: matches, report, result
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log(HELP); return; }
  if (!args.url) throw new Error("--url is required (see --help)");
  if (args.users < 1 || args.procs < 1 || args["per-sport"] < 1) throw new Error("--users, --procs and --per-sport must be at least 1");
  const url = new URL(args.url).origin;
  const leader = !args.join;
  const adminUser = args["admin-user"] || process.env.LT_ADMIN_USER || "";
  const adminPass = args["admin-pass"] || process.env.LT_ADMIN_PASS || "";
  if (args.insecure) process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  // a closed SSH window must not stop us in the middle of the cleanup
  process.stdout.on("error", () => {});
  process.stderr.on("error", () => {});

  let token = "";
  const api = async (method, path, body) => {
    const r = await fetch(url + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    let data = {}; try { data = await r.json(); } catch (e) { /* no body */ }
    if (!r.ok) throw new Error(method + " " + path + " -> " + r.status + " " + (data.error || ""));
    return data;
  };
  const login = async () => {
    if (!adminUser || !adminPass) throw new Error("the leader needs the admin login: set LT_ADMIN_USER and LT_ADMIN_PASS (or use --join on the other machines)");
    const r = await api("POST", "/login", { username: adminUser, password: adminPass });
    if (r.role !== "admin") throw new Error("that login is not an admin");
    token = r.token;
  };
  // Asks the server what is there, so it also finds leftovers of a test that crashed.
  const ours = async () => {
    const o = await api("GET", "/api/admin/overview");
    return { matches: o.matches.filter((m) => m.venue === VENUE), users: o.users.filter((u) => u.active && u.role === "scorer" && SCORER_RE.test(u.username)) };
  };
  const cleanup = async () => {
    const found = await ours();
    let failed = 0;
    for (const m of found.matches) { try { await api("DELETE", "/api/admin/matches/" + m.id, { confirm: "DELETE" }); } catch (e) { failed++; console.error("cleanup:", e.message); } }
    for (const u of found.users) { try { await api("POST", "/api/admin/users/" + u.username + "/active", { active: false }); } catch (e) { failed++; console.error("cleanup:", e.message); } }
    const left = await ours();
    console.log("Cleaned up: " + found.matches.length + " test matches deleted, " + found.users.length + " test scorers disabled. Left: " + left.matches.length + " matches, " + left.users.length + " scorers." + (failed ? " (" + failed + " errors)" : ""));
    return left.matches.length + left.users.length === 0;
  };

  if (args.cleanup) { await login(); process.exit((await cleanup()) ? 0 : 1); }

  const sports = Object.keys(SPORTS);
  const finalAt = args.ramp + args.hold * 0.4, finalEnd = args.ramp + args.hold * 0.65;
  console.log("\n=== Event day test ===");
  console.log("site:      " + url);
  console.log("students:  " + args.users + " from this machine, arriving over " + args.ramp + " s, then " + args.hold + " s at full size");
  if (leader) {
    console.log("role:      LEADER. Makes " + sports.length * args["per-sport"] + " live matches (" + sports.length + " sports x " + args["per-sport"] + "), " + args.upcoming + " upcoming and " + args.finished + " finished; deletes them at the end");
    console.log("final:     starts after about " + fmt(finalAt / 60, 1) + " min, ends after about " + fmt(finalEnd / 60, 1) + " min");
  } else console.log("role:      students only (the leader must be running already)");
  try {
    const nofile = Number(execSync("ulimit -n", { shell: "/bin/sh", stdio: ["ignore", "pipe", "ignore"] }).toString().trim());
    const need = Math.ceil((args.users * 2.5) / args.procs) + 500;
    if (Number.isFinite(nofile) && nofile < need) console.log("WARNING: only " + nofile + " open connections allowed, about " + need + " needed. Run 'ulimit -n 65535' first.");
  } catch (e) { /* not Linux */ }
  if (args["dry-run"]) { console.log("\n(dry run: nothing was started)"); return; }

  const getLive = async () => (await (await fetch(url + "/api/home")).json()).matches.filter((m) => m.status === "live" && SPORTS[m.sport]);
  let liveNow = await getLive();
  if (!leader && !liveNow.length) {
    console.log("No live match yet. Waiting up to 5 minutes for the leader...");
    for (let i = 0; i < 60 && !liveNow.length; i++) { await sleep(5000); liveNow = await getLive().catch(() => []); }
  }
  if (leader) {
    const real = liveNow.filter((m) => m.venue !== VENUE).length;
    if (real) console.log("NOTE: " + real + " match(es) that are not ours are live now. Fake students will watch them too.");
  } else if (!liveNow.length) throw new Error("still no live match on the site: is the leader running?");
  if (!args.yes) { console.log("\nThis sends real traffic to " + url + ". Starting in 5 seconds. Ctrl+C = cancel."); await sleep(5000); }

  // ---------- the leader's matches ----------
  const slots = [];
  const workers = [];
  const pending = new Set();
  let stopped = false, made = 0;
  const tag = Math.random().toString(36).slice(2, 6).padEnd(4, "0");
  const newMatch = async (sport, { stage = "", scorer, startTime } = {}) => {
    const [a, b] = TEAM_NAMES.slice().sort(() => Math.random() - 0.5);
    const r = await api("POST", "/api/admin/matches", {
      sport, competition: sport === "simple" ? "Kho-Kho" : "", category: chance(0.5) ? "boys" : "girls", stage: stage || (sport === "pickleball" ? "knockout" : "group"),
      teamA: "TEST " + a, teamB: "TEST " + b, venue: VENUE, practice: true, scorers: scorer ? [scorer] : [], startTime: startTime || null,
    });                                                                    // practice: never in the points tables
    made++;
    return r.id;
  };
  const newSlot = async (sport, options = {}) => {
    const user = "lt" + tag + "e" + (slots.length + 1);
    const { password } = await api("POST", "/api/admin/users", { username: user });
    const slot = { n: slots.length, sport, user, pass: password, id: await newMatch(sport, { ...options, scorer: user, startTime: new Date().toISOString() }), count: 0, fast: !!options.stage };
    slots.push(slot);
    return slot;
  };
  const makeFinished = async () => {                                       // walkovers, entered by the admin
    const { io } = require("socket.io-client");
    const socket = io(url, { auth: { token }, transports: ["websocket"], rejectUnauthorized: !args.insecure });
    try {
      for (let i = 0; i < args.finished; i++) {
        const sport = pick(sports.filter((s) => s !== "table_tennis"));    // table tennis has no "finish" button
        const matchId = await newMatch(sport);
        const ack = await socket.timeout(10000).emitWithAck("score:action", { id: "lt" + matchId, matchId, type: "finish", data: { winner: side() } });
        if (!ack.ok) throw new Error("could not finish " + matchId + ": " + ack.error);
      }
    } finally { socket.close(); }
  };

  const send = (w, m) => { if (w && w.connected) w.send(m); };
  const all = freshStats(), hold = freshStats();
  hold.cpu = 0;
  let win = freshStats();
  const latest = [];
  const t0Box = { t0: 0 };
  let timer = null;

  let ending = null;
  const finish = (why) => { if (!ending) ending = end(why); return ending; };
  const end = async (why) => {
    stopped = true;
    clearInterval(timer);
    if (why) console.log("\nStopping (" + why + ")...");
    workers.forEach((w) => send(w, { type: "stop" }));
    await sleep(1500);
    workers.forEach((w) => w.kill());
    await Promise.allSettled([...pending]);
    let clean = true;
    if (leader && token) { try { clean = await cleanup(); } catch (e) { clean = false; console.error("cleanup:", e.message); } }
    const ok = t0Box.t0 ? result(clean) : false;
    if (!clean) console.log("\nTEST MATCHES ARE LEFT ON THE SITE. Run this command with --cleanup.");
    process.exit(ok ? 0 : 1);
  };
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => finish(sig));

  if (leader) {
    await login();
    const old = await ours();
    if (old.matches.length || old.users.length) throw new Error("an older test is still on the site (" + old.matches.length + " matches, " + old.users.length + " scorers). Is another leader running? If not, run with --cleanup first");
    console.log("Making the test matches...");
    try {
      for (let i = 0; i < args.upcoming && !stopped; i++) await newMatch(pick(sports), { startTime: new Date(Date.now() + rand(2, 72) * 3600000).toISOString() });
      if (!stopped) await makeFinished();
      for (let k = 0; k < args["per-sport"]; k++) for (const sport of sports) if (!stopped) await newSlot(sport);
    } catch (e) { console.error("Error:", e.message); return finish("could not make the matches"); }
    if (stopped) return;
  }

  // ---------- the workers ----------
  for (let w = 0; w < args.procs; w++) {
    const share = Math.floor(args.users / args.procs) + (w < args.users % args.procs ? 1 : 0);
    const first = leader && w === 0;
    const cfg = { url, users: share, ramp: args.ramp, hold: args.hold, session: args.session, insecure: args.insecure, probes: args.probes, slots: first ? slots : [] };
    const child = fork(__filename, [], { env: { ...process.env, LT_ADMIN_PASS: "", LT_WORKER: "1", LT_CONFIG: JSON.stringify(cfg) } });
    child.on("error", (e) => console.error("worker:", e.message));
    child.on("exit", (code) => { if (!stopped) { console.error("A worker process stopped by itself (code " + code + ")"); finish("worker lost"); } });
    child.on("message", (m) => {
      if (m.type === "stats") return addStats(w, m);
      if (m.type !== "finished" || slots[m.n].fast) return;                // the final has no next match
      setTimeout(() => {                                                   // teams change, then the next match on this court
        if (stopped) return;
        const slot = slots[m.n];
        const p = newMatch(slot.sport, { scorer: slot.user, startTime: new Date().toISOString() })
          .then((id) => { slot.id = id; send(child, { type: "next", n: m.n, id }); })
          .catch((e) => console.error("next match:", e.message));
        pending.add(p);
        p.finally(() => pending.delete(p));
      }, rand(15000, 45000));
    });
    workers.push(child);
  }
  const t0 = (t0Box.t0 = Date.now());
  const inHold = () => Date.now() - t0 > (args.ramp + 15) * 1000;
  console.log("STARTED" + (leader ? ". Now start the other machines with --join." : "."));

  function addStats(w, m) {
    latest[w] = m;
    for (const into of inHold() ? [all, win, hold] : [all, win]) {
      for (const k of COUNTERS) into[k] += m.S[k];
      for (const k of ["http", "score", "ack"]) for (const v of m.S[k]) pushSample(into[k], v, 500000);
      for (const k of ["sports", "opened"]) for (const [s, n] of Object.entries(m.S[k])) into[k][s] = (into[k][s] || 0) + n;
      into.lag = Math.max(into.lag, m.S.lag);
    }
    if (inHold()) hold.cpu = Math.max(hold.cpu, m.cpuPct);
    for (const p of m.S.problems) if (all.problems.length < 30 && !all.problems.includes(p)) { all.problems.push(p); console.log("  ! " + p); }
  }

  let lastReport = Date.now();
  timer = setInterval(() => {
    const now = Date.now(), secs = (now - lastReport) / 1000;
    lastReport = now;
    const h = sortNum(win.http), sc = sortNum(win.score), on = latest.filter(Boolean);
    const sum = (f) => on.reduce((a, l) => a + f(l), 0);
    console.log("[" + fmt((now - t0) / 1000) + "s] students " + sum((l) => l.where.home + l.where.match + l.where.pocket) + ": home " + sum((l) => l.where.home) + ", match " + sum((l) => l.where.match) + ", pocket " + sum((l) => l.where.pocket)
      + " | live connections " + sum((l) => l.socketsUp) + ", drops " + win.drops + " | web " + fmt(win.reqs / secs) + "/s, errors " + win.errs + ", p95 " + fmt(pct(h, 95)) + " ms"
      + (leader ? " | score p95 " + fmt(pct(sc, 95)) + " max " + fmt(sc.length ? sc[sc.length - 1] : 0) + " ms, taps " + win.taps : "")
      + " | this machine: cpu " + fmt(Math.max(0, ...on.map((l) => l.cpuPct))) + "% lag " + fmt(win.lag) + " ms mem " + fmt(sum((l) => l.rssMB)) + " MB");
    win = freshStats();
  }, Math.max(1, args.report) * 1000);

  // ---------- the FINAL ----------
  if (leader) {
    setTimeout(() => {
      if (stopped) return;
      const p = newSlot("football", { stage: "final" }).then((slot) => {
        send(workers[0], { type: "scorer", slot });
        console.log("\n>>> THE FINAL IS STARTING: most students will open it <<<\n");
        setTimeout(() => { console.log("\n>>> THE FINAL ENDS: students go to Results and Points <<<\n"); send(workers[0], { type: "end", n: slot.n }); }, (finalEnd - finalAt) * 1000);
      }).catch((e) => console.error("final:", e.message));
      pending.add(p);
      p.finally(() => pending.delete(p));
    }, finalAt * 1000);
  }
  setTimeout(() => finish(), (args.ramp + args.hold) * 1000);

  // ---------- the result (measured while everybody was online) ----------
  function result(clean) {
    const m = hold.reqs ? hold : all;
    const h = sortNum(m.http), sc = sortNum(m.score);
    const rate = (a, b) => (b ? (a / b) * 100 : 0);
    const checks = [
      ["this load machine was not overloaded (delay under 250 ms)", m.lag < 250, "worst " + fmt(m.lag) + " ms, busiest worker " + fmt(hold.cpu) + "% cpu"],
      ["web requests: errors under 1%", m.reqs > 0 && rate(m.errs, m.reqs) < 1, m.errs + " of " + m.reqs],
      ["web requests: 95% faster than 1000 ms", pct(h, 95) < 1000, "p95 " + fmt(pct(h, 95)) + " ms, p99 " + fmt(pct(h, 99)) + " ms"],
      ["live connections: failed connects under 1%", rate(all.connectErrors, all.connects + all.connectErrors) < 1, all.connectErrors + " of " + (all.connects + all.connectErrors)],
      ["live connections: unexpected drops under 1%", rate(all.drops, all.connects) < 1, all.drops + " of " + all.connects + " (" + all.blips + " more were planned)"],
      ["students opened live matches", all.matchesOpened > 0, all.matchesOpened + " times"],
    ];
    if (leader) {
      const silent = sports.filter((s) => !all.sports[s]);
      checks.push(["score reaches students: 95% within 2000 ms", sc.length > 0 && pct(sc, 95) < 2000, "p95 " + fmt(pct(sc, 95)) + " ms, slowest " + fmt(sc.length ? sc[sc.length - 1] : 0) + " ms, " + sc.length + " samples"]);
      checks.push(["score reaches students: missed updates under 1%", m.expected > 0 && rate(m.missed, m.expected) < 1, m.missed + " of " + m.expected]);
      checks.push(["every sport was scored", silent.length === 0, silent.length ? "no taps in: " + silent.join(", ") : sports.length + " sports, " + all.taps + " taps"]);
      checks.push(["scorer taps refused under 1%", rate(all.rejected, all.taps) < 1, all.rejected + " of " + all.taps + " (" + all.tapErrors + " without an answer, sent again)"]);
      checks.push(["test matches and scorers removed", clean, clean ? "0 left" : "SOME ARE LEFT"]);
    }
    console.log("\n=== Result " + (leader ? "(leader)" : "(students)") + " ===");
    for (const [label, pass, detail] of checks) console.log((pass ? "PASS  " : "FAIL  ") + label + "  [" + detail + "]");
    const line = (o) => Object.entries(o).sort((x, y) => y[1] - x[1]).map(([k, n]) => (k === "simple" ? "kho-kho" : k) + " " + n).join(", ") || "none";
    console.log("\nmatch pages opened: " + line(all.opened));
    if (leader) console.log("scorer taps:        " + line(all.sports) + "; matches made: " + made);
    console.log("students arrived " + all.arrivals + ", ran to the final " + all.finals + ", saw a match end " + all.finishedSeen + ", score updates received " + all.updates);
    const failed = checks.filter((c) => !c[1]).length;
    console.log(failed ? "\nRESULT: FAIL (" + failed + " check(s))" : "\nRESULT: PASS");
    if (!checks[0][1]) console.log("NOTE: this load machine was too busy, so its times look slower than the site really is.");
    return failed === 0;
  }
}

if (process.env.LT_WORKER) runWorker();
else main().catch((e) => { console.error("Error:", e.message); process.exit(2); });
