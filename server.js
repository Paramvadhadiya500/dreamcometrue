const express = require("express");
const path = require("path");
const { createServer } = require("http");
const { Server } = require("socket.io");
const { createClient } = require("redis");
const { createAdapter } = require("@socket.io/redis-adapter");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const pool = require("./db");
const { canUndo, undoableCount, START, scoringEvents, hasStarted, startProblem } = require("./engine");
const { getEngine } = require("./engines");
const { createHome } = require("./home");
const { competitionOf } = require("./standings");
const { stageLabel, formatLabel } = require("./categories");
const { createAdminRouter } = require("./admin");
const { FailureLimiter } = require("./rateLimit");
const { checkJwtSecret } = require("./config");
const { createReadyCheck } = require("./ready");
const { hasPlayers, parseTieBody, normalizeTie, emptyPlayers, normalizePlayers, parsePlayersBody } = require("./players");
const { tieOf } = require("./engines/badminton");

// In production (the Docker image sets NODE_ENV=production) a missing, default or short secret stops the server.
// On a laptop it only warns, so `npm start` keeps working.
const jwtCheck = checkJwtSecret(process.env);
if (jwtCheck.fatal) {
  console.error("startup refused: " + jwtCheck.problem + ". Put a long random value in .env (openssl rand -hex 32).");
  process.exit(1);
}
if (jwtCheck.problem) console.warn("warning: " + jwtCheck.problem + " (allowed only outside production)");
const JWT_SECRET = jwtCheck.secret;
const PORT = process.env.PORT || 3000;
const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

const app = express();
app.disable("x-powered-by");
// Behind Caddy the real visitor address is in X-Forwarded-For. TRUST_PROXY=1 means "one proxy (Caddy) sits in front".
// Leave it unset when running without a proxy, otherwise a visitor could fake their address.
const proxyHops = Number.parseInt(process.env.TRUST_PROXY || "0", 10);
if (proxyHops > 0) app.set("trust proxy", proxyHops);
app.use(express.json({ limit: "20kb" }));

// Browser features no page of this site uses: switched off for every answer, so an injected script cannot ask for them.
app.use((req, res, next) => {
  res.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  next();
});

// Content-Security-Policy for the student pages (index.html, match.html) and the admin page (admin.html): the browser
// runs only script and style FILES from this site (no inline code, nothing from other sites except the Cloudflare
// Web Analytics script on the student pages, see below), images from this site
// or data: (the tab icon), connects only to this site (API and the Socket.IO WebSocket), and never shows the page
// inside another site. A script injected into the page (e.g. through a team name) would not run - on admin.html it
// could otherwise steal the admin token from localStorage. The scorer page still uses inline code, so it does not get
// it yet. Set here and not in the Caddyfile, so the tests (real server.js, no Caddy) check it. Tested in e2e/csp.spec.js.
// The student pages also allow Cloudflare Web Analytics (public/js/analytics.js): its script file, and sending
// the visit to Cloudflare. The admin page stays strict: nothing from another site.
function makeCsp({ analytics }) {
  const cf = analytics ? " https://static.cloudflareinsights.com" : "";
  const cfSend = analytics ? " https://cloudflareinsights.com" : "";
  return [
    "default-src 'self'",
    "script-src 'self'" + cf,
    "style-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'" + cfSend,
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join("; ");
}
const STUDENT_CSP = makeCsp({ analytics: true });
const ADMIN_CSP = makeCsp({ analytics: false });
const CSP_PAGES = new Map([
  ["index.html", STUDENT_CSP], ["match.html", STUDENT_CSP], ["admin.html", ADMIN_CSP],
].map(([f, csp]) => [path.join(__dirname, "public", f), csp]));
// CSS, JS and icons of the STUDENT pages: a phone keeps them 10 minutes and does not ask again on every page it opens (much less
// work for Caddy and Node with thousands of phones). After a deploy an open phone can use the old files for up to 10 minutes.
// Never the pages themselves (.html), and nothing of the scorer and admin pages: those are always checked, as before.
const STUDENT_FILES = new Set([
  "css/base.css", "css/home.css", "css/match.css", "js/theme.js", "js/home-logic.js", "js/home.js",
  "js/match-logic.js", "js/match.js", "js/analytics.js",
  "favicon.ico", "icon-192.png", "apple-touch-icon.png",
].map((f) => path.join(__dirname, "public", f)));
app.use(express.static(path.join(__dirname, "public"), {
  setHeaders(res, filePath) {
    const csp = CSP_PAGES.get(filePath);
    if (csp) res.set("Content-Security-Policy", csp);
    if (STUDENT_FILES.has(filePath)) res.set("Cache-Control", "public, max-age=600");
  },
}));
// The live connection library for the match page. Socket.IO also serves it (/socket.io/socket.io.min.js), but phones must
// ask for that one again on every page. Same file, same version as the server.
const SOCKET_IO_CLIENT = path.join(path.dirname(require.resolve("socket.io/package.json")), "client-dist", "socket.io.min.js");
app.get("/js/socket.io.min.js", (req, res) => res.sendFile(SOCKET_IO_CLIENT, { maxAge: "10m" }));
const httpServer = createServer(app);
const io = new Server(httpServer, { maxHttpBufferSize: 10000 });   // no message from a phone needs more than 10 KB

// ---------- Redis: one client for the score cache, two for the Socket.IO adapter ----------
const cache = createClient({ url: REDIS_URL, disableOfflineQueue: true }); // fail fast if Redis is down
const pubClient = createClient({ url: REDIS_URL });
const subClient = pubClient.duplicate();
for (const c of [cache, pubClient, subClient]) {
  c.on("error", (e) => console.error("redis error:", e.message));
}

// ---------- score cache (shared by all servers) ----------
const CACHE_TTL = 60; // seconds: if Redis misses a write during an outage, a stale score lives at most this long

// Only store a state if it is newer than what is already there.
const SET_IF_NEWER = `
local cur = redis.call('GET', KEYS[1])
if cur then
  local v = cjson.decode(cur).version
  if v > tonumber(ARGV[2]) then return 0 end
end
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[3])
return 1
`;

// Team names shown to students; "Team A" / "Team B" when the admin gave none.
function teamNames(match) {
  return { A: (match.team_a || "").trim() || "Team A", B: (match.team_b || "").trim() || "Team B" };
}

function buildState(match, events) {
  const engine = getEngine(match.sport);
  if (!engine) throw new Error("unknown sport: " + match.sport);
  const s = engine.compute(scoringEvents(events), match);         // START MATCH is not a score: the engine never sees it
  const last = events.length ? Number(events[events.length - 1].seq) : 0;
  const names = teamNames(match);
  // started: false = nothing counts yet (no entry, or all of them undone): pages show "not started", not LIVE
  // undoable: how many entries UNDO can still take back (the scorer page greys UNDO out at 0; the server checks anyway)
  const state = { matchId: match.id, name: match.name, sport: match.sport, teamA: names.A, teamB: names.B, ...s, version: last,
                  started: hasStarted(events) && !(s.resultOnly && s.status !== "finished"), undoable: undoableCount(events) };
  // the cricket engine writes "Team A won by ..."; show the real team names instead
  if (typeof state.resultText === "string") {
    state.resultText = state.resultText.replace(/\bTeam ([AB])\b/g, (_, t) => names[t]);
  }
  return state;
}

async function loadStateFromDb(matchId) {
  const m = await pool.query("SELECT id, name, best_of, sport, config, team_a, team_b FROM matches WHERE id = $1", [matchId]);
  if (m.rowCount === 0) return null;
  const ev = await pool.query("SELECT seq, type, team, value, data, created_at FROM events WHERE match_id = $1 ORDER BY seq", [matchId]);
  return buildState(m.rows[0], ev.rows);
}

async function cacheState(state) {
  try {
    await cache.eval(SET_IF_NEWER, {
      keys: ["state:" + state.matchId],
      arguments: [JSON.stringify(state), String(state.version), String(CACHE_TTL)],
    });
  } catch (e) {
    console.error("cache write failed:", e.message);   // not fatal: the DB still has everything
  }
}

const inflight = new Map();   // matchId -> promise of a DB load already running

async function getState(matchId) {
  try {
    const hit = await cache.get("state:" + matchId);
    if (hit) return JSON.parse(hit);
  } catch (e) {
    console.error("cache read failed:", e.message);   // Redis down: fall back to the DB
  }

  // 3000 students arriving at once must cause ONE database load, not 3000
  if (inflight.has(matchId)) return inflight.get(matchId);
  const p = loadStateFromDb(matchId)
    .then(async (s) => { if (s) await cacheState(s); return s; })
    .finally(() => inflight.delete(matchId));
  inflight.set(matchId, p);
  return p;
}

// ---------- permissions (asked from the database every time) ----------
async function canScore(user, matchId) {
  if (!user.username) return false;
  const r = await pool.query(
    `SELECT u.role, u.active,
            EXISTS (SELECT 1 FROM match_scorers ms
                    WHERE ms.username = u.username AND ms.match_id = $2) AS assigned
     FROM users u WHERE u.username = $1`,
    [user.username, matchId]
  );
  if (r.rowCount === 0) return false;
  const u = r.rows[0];
  if (!u.active) return false;
  return u.role === "admin" || (u.role === "scorer" && u.assigned);
}

// ---------- one scorer action = one transaction ----------
async function applyAction({ id, matchId, type, team, value, data }, username) {
  const client = await pool.connect();
  const fail = async (error) => {
    await client.query("ROLLBACK");
    return { ok: false, error };
  };
  try {
    await client.query("BEGIN");
    const m = await client.query(
      "SELECT id, name, best_of, sport, config, team_a, team_b FROM matches WHERE id = $1 FOR UPDATE", [matchId]
    );
    if (m.rowCount === 0) return await fail("unknown match");
    const engine = getEngine(m.rows[0].sport);
    if (!engine) return await fail("unknown sport");

    const ev = await client.query(
      "SELECT seq, type, team, value, data, created_at FROM events WHERE match_id = $1 ORDER BY seq", [matchId]
    );
    let state = buildState(m.rows[0], ev.rows);

    const dup = await client.query("SELECT 1 FROM events WHERE id = $1", [id]);
    if (dup.rowCount > 0) {
      await client.query("ROLLBACK");
      return { ok: true, duplicate: true, state };
    }

    if (type === "undo") {
      if (!canUndo(ev.rows)) return await fail("nothing to undo");
    } else if (type === START) {
      const problem = startProblem(m.rows[0].sport, ev.rows);   // only before the first entry; not cricket / football
      if (problem) return await fail(problem);
    } else {
      const problem = engine.validate({ type, team, value, data }, state);   // the sport's own rules
      if (problem) return await fail(problem);
    }

    const savedTeam = type === "point" ? team : null;
    const savedValue = type === "point" && Number.isInteger(value) ? value : null;
    // only the engine's cleaned copy is stored, never the raw input from the phone
    const savedData = type !== "undo" && type !== START && engine.clean ? engine.clean({ type, team, value, data }) || null : null;
    const ins = await client.query(
      "INSERT INTO events (id, match_id, type, team, value, data, by_user) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING seq, created_at",
      [id, matchId, type, savedTeam, savedValue, savedData ? JSON.stringify(savedData) : null, username]
    );
    ev.rows.push({ seq: ins.rows[0].seq, type, team: savedTeam, value: savedValue, data: savedData, created_at: ins.rows[0].created_at });
    state = buildState(m.rows[0], ev.rows);

    await client.query("COMMIT");
    return { ok: true, state };
  } catch (e) {
    console.error("applyAction failed:", e);
    try { await client.query("ROLLBACK"); } catch (_) {}
    return { ok: false, error: "server error", retry: true };
  } finally {
    client.release();
  }
}

// ---------- who is calling (for the HTTP routes) ----------
async function userFromRequest(req) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return null;
  let payload;
  try {
    payload = jwt.verify(header.slice(7), JWT_SECRET);
  } catch (e) {
    return null;                                           // bad or expired token
  }
  if (!payload || typeof payload.username !== "string") return null;
  const r = await pool.query("SELECT username, role, active FROM users WHERE username = $1", [payload.username]);
  if (r.rowCount === 0 || !r.rows[0].active) return null;
  return { username: r.rows[0].username, role: r.rows[0].role };
}

function requireRole(...roles) {
  return async (req, res, next) => {
    try {
      const user = await userFromRequest(req);
      if (!user) return res.status(401).json({ error: "login required" });
      if (!roles.includes(user.role)) return res.status(403).json({ error: "not allowed" });
      req.user = user;
      next();
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "server error" });
    }
  };
}

// the matches a scorer may score (an admin may score all of them)
// label: which game this is, so the scorer knows where the points go, e.g. "Badminton (Boys) · Doubles · Final"
async function listMatchesFor(username, role) {
  const cols = "m.id, m.name, m.sport, m.config, m.competition, m.category, m.stage, m.practice";
  const r = role === "admin"
    ? await pool.query(`SELECT ${cols} FROM matches m ORDER BY m.start_time ASC NULLS LAST, m.created_at ASC, m.id ASC`)
    : await pool.query(
        `SELECT ${cols} FROM matches m
         JOIN match_scorers ms ON ms.match_id = m.id
         WHERE ms.username = $1
         ORDER BY m.start_time ASC NULLS LAST, m.created_at ASC, m.id ASC`, [username]);
  return r.rows.map((m) => ({
    id: m.id,
    name: m.name,
    sport: m.sport,
    label: [competitionOf(m), formatLabel(m.sport, m.config, m.practice), stageLabel(m.stage)].filter(Boolean).join(" · "),
  }));
}

// ---------- login (with limits on failed attempts) ----------
// 5 wrong passwords for one username from one address, or 40 wrong attempts from one address, block that address for 10 minutes.
const loginByUser = new FailureLimiter({ windowMs: 10 * 60 * 1000, max: 5 });
const loginByAddress = new FailureLimiter({ windowMs: 10 * 60 * 1000, max: 40 });

app.post("/login", async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const address = req.ip || "unknown";
    const userKey = address + "|" + (typeof username === "string" ? username.toLowerCase().slice(0, 40) : "");

    const wait = Math.max(loginByAddress.blockedFor(address), loginByUser.blockedFor(userKey));
    if (wait > 0) {
      res.set("Retry-After", String(Math.ceil(wait / 1000)));
      return res.status(429).json({ error: "too many failed attempts. Try again in " + Math.ceil(wait / 60000) + " minute(s)" });
    }
    const failed = () => {
      loginByAddress.fail(address);
      loginByUser.fail(userKey);
      return res.status(401).json({ error: "wrong username or password" });
    };

    if (typeof username !== "string" || typeof password !== "string") return failed();
    const r = await pool.query(
      "SELECT username, password_hash, role, active FROM users WHERE username = $1", [username]
    );
    const u = r.rows[0];
    const ok = await bcrypt.compare(password, u ? u.password_hash : DUMMY_HASH);
    if (!u || !u.active || !ok) return failed();
    loginByUser.reset(userKey);                           // a good login clears the count for this user
    const matches = await listMatchesFor(u.username, u.role);
    const token = jwt.sign({ username: u.username }, JWT_SECRET, { expiresIn: "12h" });
    res.json({ token, username: u.username, role: u.role, matches });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

// ---------- list of matches for the student page (cached for 10 seconds) ----------
let matchListCache = { at: 0, rows: [] };
app.get("/api/matches", async (req, res) => {
  try {
    if (Date.now() - matchListCache.at > 10000) {
      const r = await pool.query("SELECT id, name, sport FROM matches ORDER BY id");
      matchListCache = { at: Date.now(), rows: r.rows };
    }
    res.json(matchListCache.rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

// ---------- simple health check (useful later for the load balancer) ----------
app.get("/health", (req, res) => res.json({ ok: true, port: PORT }));

// ---------- readiness: do the database AND Redis answer? (for the uptime monitor) ----------
// 200 {"ok":true,"failed":[]}  or  503 {"ok":false,"failed":["db"]}. Each check has 2 s; result cached 2 s.
const readyCheck = createReadyCheck({
  checks: { db: () => pool.query("SELECT 1"), redis: () => cache.ping() },
});
app.get("/ready", async (req, res) => {
  const r = await readyCheck();
  res.set("Cache-Control", "no-store");
  res.status(r.ok ? 200 : 503).json(r);
});

// ---------- when the admin changes a match: refresh caches and tell the viewers ----------
const home = createHome({ pool, getState, getEngine });
const matchMetaCache = new Map();                          // matchId -> { at, data }
const matchMetaLoading = new Map();                        // matchId -> promise of a database load already running
function forgetMatchMeta(matchId) {                        // a change: the next request must read the database again
  matchMetaCache.delete(matchId);
  matchMetaLoading.delete(matchId);
}

async function afterMatchChange(matchId, { removed = false } = {}) {
  home.invalidate();
  forgetMatchMeta(matchId);
  matchListCache = { at: 0, rows: [] };
  try { await cache.del("state:" + matchId); } catch (e) { console.error("cache delete failed:", e.message); }
  if (removed) return;
  try {
    const state = await loadStateFromDb(matchId);
    if (state) {
      await cacheState(state);
      io.to(matchId).emit("score:update", state);          // names on open pages update at once
    }
  } catch (e) {
    console.error("refresh after admin change failed:", e.message);
  }
}

// ---------- live viewer count for the admin page ----------
// How many STUDENT phones have a match page open right now (scorer and admin phones are not counted), in total
// and per match. Only match pages hold a live connection: the home page asks /api/home and is NOT counted here
// (Cloudflare Web Analytics counts visits). Counts the connections of THIS app process only: right for our one
// app container; with more app containers each would show only its own share. Walking 10,000 sockets takes ~1 ms.
function viewerCounts() {
  let total = 0;
  const matches = {};
  for (const s of io.of("/").sockets.values()) {
    if (!s.data.user || s.data.user.role !== "student") continue;
    total++;
    for (const room of s.rooms) {
      if (room !== s.id) matches[room] = (matches[room] || 0) + 1;
    }
  }
  return { total, matches };
}

app.get("/api/admin/viewers", requireRole("admin"), (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(viewerCounts());
});

app.use("/api/admin", createAdminRouter({ pool, requireAdmin: requireRole("admin"), afterMatchChange, home }));

// ---------- pages for students ----------
// sends the ready-made (already compressed) copy, and answers "not changed" when the browser already has it
function sendPacket(req, res, packet) {
  res.set({ "Cache-Control": "public, max-age=3", Vary: "Accept-Encoding", ETag: packet.etag, "Content-Type": "application/json; charset=utf-8" });
  if (req.fresh) return res.status(304).end();
  if (req.acceptsEncodings("gzip")) {
    res.set("Content-Encoding", "gzip");
    return res.send(packet.gzip);
  }
  res.send(packet.raw);
}

app.get("/api/home", async (req, res) => {
  try {
    const data = await home.get();
    sendPacket(req, res, data.homePacket);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

app.get("/api/standings", async (req, res) => {
  try {
    const data = await home.get();
    sendPacket(req, res, data.standingsPacket);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

// What a match id looks like (admin panel: "cr-1a2b3c", add-match.js: lowercase, digits, dashes).
// Used by /api/match/:id and by the socket "join-match", so both accept exactly the same ids.
const MATCH_ID_RE = /^[a-z0-9-]{1,40}$/;

async function loadMatchMeta(id) {
  const r = await pool.query(
    "SELECT id, name, sport, config, team_a, team_b, competition, category, stage, venue, start_time, stream_url, players, players_version, practice FROM matches WHERE id = $1", [id]
  );
  if (r.rowCount === 0) return null;
  const m = r.rows[0];
  return {
    id: m.id,
    name: m.name,
    sport: m.sport,
    competition: competitionOf({ competition: m.competition, sport: m.sport, category: m.category }),
    formatLabel: formatLabel(m.sport, m.config, m.practice),      // "Doubles", "Practice": shown in the title line
    stage: m.stage,
    stageLabel: stageLabel(m.stage),
    venue: m.venue,
    startTime: m.start_time ? new Date(m.start_time).toISOString() : null,
    teamA: (m.team_a || "").trim() || "Team A",
    teamB: (m.team_b || "").trim() || "Team B",
    streamUrl: m.stream_url || "",           // Valorant / BGMI: the YouTube live link (checked by admin.js); "" otherwise
    // team players (names only, typed by the scorer); empty lists when none, or for a sport without players
    // table tennis has no players box since 2026-12-30: names typed before that stay on the page
    // badminton team match: the names of every small match (players.tie)
    players: tieOf(m.sport, m.config) ? normalizeTie(m.players, tieOf(m.sport, m.config)) : hasPlayers(m.sport, m.config) || m.sport === "table_tennis" ? normalizePlayers(m.players) : emptyPlayers(),
    playersVersion: m.players_version,       // the page keeps the newest list (live messages carry it too)
  };
}

// Thousands of students open the same match together (a final starts): that must cause ONE database query, not thousands.
// The others wait for the answer of the first one (same idea as getState). Found in the load test of 2026-12-26.
function getMatchMeta(id) {
  const hit = matchMetaCache.get(id);
  if (hit && Date.now() - hit.at < 10000) return hit.data;
  if (matchMetaLoading.has(id)) return matchMetaLoading.get(id);
  const p = loadMatchMeta(id)
    .then((data) => {
      if (data && matchMetaLoading.get(id) === p) matchMetaCache.set(id, { at: Date.now(), data });   // not if it changed meanwhile
      return data;
    })
    .finally(() => { if (matchMetaLoading.get(id) === p) matchMetaLoading.delete(id); });
  matchMetaLoading.set(id, p);
  return p;
}

// details of one match (names, place, time), cached for 10 seconds
app.get("/api/match/:id", async (req, res) => {
  try {
    const id = req.params.id;
    if (!MATCH_ID_RE.test(id)) return res.status(404).json({ error: "match not found" });
    const data = await getMatchMeta(id);
    if (!data) return res.status(404).json({ error: "match not found" });
    res.json(data);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

// the scorer's current list of matches (so a new assignment shows up without logging in again)
app.get("/api/my-matches", requireRole("scorer", "admin"), async (req, res) => {
  try {
    res.json(await listMatchesFor(req.user.username, req.user.role));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

// ---------- team players of one match (names only), for the scorer page ----------
// Only the scorer assigned to the match, or an admin (the same check as scoring). No lock: allowed before,
// during and after the match (user, 2026-12-03). Never part of the score update sent on every point.
async function playersMatch(req, res) {
  const id = req.params.id;
  if (!MATCH_ID_RE.test(id)) { res.status(404).json({ error: "match not found" }); return null; }
  if (!(await canScore(req.user, id))) { res.status(403).json({ error: "not allowed" }); return null; }
  return id;
}

app.get("/api/match/:id/players", requireRole("scorer", "admin"), async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    const id = await playersMatch(req, res);
    if (!id) return;
    const r = await pool.query("SELECT sport, config, players, players_version FROM matches WHERE id = $1", [id]);
    if (r.rowCount === 0) return res.status(404).json({ error: "match not found" });
    const m = r.rows[0];
    const kinds = tieOf(m.sport, m.config);                    // enabled: false hides the box on a page from before team matches
    if (kinds) return res.json({ enabled: false, tie: kinds, players: normalizeTie(m.players, kinds), version: m.players_version });
    res.json({ enabled: hasPlayers(m.sport, m.config), players: normalizePlayers(m.players), version: m.players_version });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server error" });
  }
});

// body: { A: "typed text", B: "typed text", version: the version the phone loaded }
app.put("/api/match/:id/players", requireRole("scorer", "admin"), async (req, res) => {
  let client = null;
  try {
    res.set("Cache-Control", "no-store");
    const id = await playersMatch(req, res);
    if (!id) return;
    const body = req.body || {};
    if (!Number.isInteger(body.version) || body.version < 0) return res.status(400).json({ error: "bad request" });
    client = await pool.connect();
    await client.query("BEGIN");
    const r = await client.query("SELECT sport, config, team_a, team_b, players_version FROM matches WHERE id = $1 FOR UPDATE", [id]);
    const stop = async (status, error) => { await client.query("ROLLBACK"); res.status(status).json({ error }); };
    if (r.rowCount === 0) return await stop(404, "match not found");
    const m = r.rows[0];
    const kinds = tieOf(m.sport, m.config);
    if (!kinds && !hasPlayers(m.sport, m.config)) return await stop(400, "this sport has no team players");
    // someone else saved after this phone loaded the list: never overwrite their newer list
    if (m.players_version !== body.version) {
      return await stop(409, "someone else changed the players. Reload to see their list, then make your change again");
    }
    const parsed = kinds ? parseTieBody(body, kinds, teamNames(m)) : parsePlayersBody(body, teamNames(m));
    if (parsed.error) return await stop(400, parsed.error);
    const up = await client.query(
      "UPDATE matches SET players = $2, players_version = players_version + 1 WHERE id = $1 RETURNING players_version",
      [id, JSON.stringify(parsed.players)]
    );
    await client.query("COMMIT");
    const version = up.rows[0].players_version;
    // names are not logged (only who, which match, how many)
    console.log("players saved:", req.user.username, id, kinds ? "team match" : parsed.players.A.length + "+" + parsed.players.B.length);
    forgetMatchMeta(id);                                       // the next /api/match/:id has the new names
    io.to(id).emit("players:update", { matchId: id, players: parsed.players, version });   // open pages, every server
    res.json({ ok: true, players: parsed.players, version });
  } catch (e) {
    console.error(e);
    if (client) { try { await client.query("ROLLBACK"); } catch (_) {} }
    if (!res.headersSent) res.status(500).json({ error: "server error" });
  } finally {
    if (client) client.release();
  }
});

// unknown API paths answer with JSON, and bad JSON in a request gets a clear message
app.use("/api", (req, res) => res.status(404).json({ error: "not found" }));
app.use((err, req, res, next) => {
  if (err && err.type === "entity.parse.failed") return res.status(400).json({ error: "bad request" });
  if (err && err.type === "entity.too.large") return res.status(413).json({ error: "request too large" });
  console.error(err);
  res.status(500).json({ error: "server error" });
});

// ---------- socket authentication ----------
io.use(async (socket, next) => {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  if (!token) {
    socket.data.user = { role: "student" };
    return next();
  }
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch (e) {
    return next(new Error("invalid token"));
  }
  try {
    const r = await pool.query("SELECT role, active FROM users WHERE username = $1", [payload.username]);
    if (r.rowCount === 0 || !r.rows[0].active) return next(new Error("invalid token"));
    socket.data.user = { username: payload.username, role: r.rows[0].role };
    next();
  } catch (e) {
    console.error(e);
    next(new Error("server error"));
  }
});

// ---------- socket events ----------
// one connection may join a match at most 30 times in 10 seconds (a normal page does it once or twice)
function allowJoin(socket) {
  const now = Date.now();
  const times = socket.data.joins || (socket.data.joins = []);
  while (times.length && times[0] <= now - 10000) times.shift();
  if (times.length >= 30) return false;
  times.push(now);
  return true;
}

io.on("connection", (socket) => {
  socket.on("join-match", async (matchId) => {
    // a malformed id is ignored BEFORE leaving the current match, before Redis and before the database
    if (typeof matchId !== "string" || !MATCH_ID_RE.test(matchId) || !allowJoin(socket)) return;
    try {
      for (const room of [...socket.rooms]) {
        if (room !== socket.id) socket.leave(room);
      }
      socket.join(matchId);
      const state = await getState(matchId);
      if (!state) { socket.leave(matchId); return; }
      socket.emit("score:update", state);
    } catch (e) {
      console.error(e);
    }
  });

  socket.on("score:action", async (msg, ack) => {
    if (typeof ack !== "function") return;
    try {
      const { id, matchId, type, team, value, data } = msg || {};
      if (typeof id !== "string" || id.length === 0 || id.length > 64 ||
          typeof matchId !== "string" || typeof type !== "string") {
        return ack({ ok: false, error: "bad request" });
      }
      if (data !== undefined && data !== null &&
          (typeof data !== "object" || Array.isArray(data) || JSON.stringify(data).length > 500)) {
        return ack({ ok: false, error: "bad request" });
      }
      if (!(await canScore(socket.data.user, matchId))) {
        console.log("blocked:", socket.data.user, "->", matchId);
        return ack({ ok: false, error: "not allowed" });
      }

      const result = await applyAction({ id, matchId, type, team, value, data }, socket.data.user.username);

      if (result.ok) {
        await cacheState(result.state);
        // with the Redis adapter this reaches students on EVERY server
        if (!result.duplicate) io.to(matchId).emit("score:update", result.state);
      }
      ack(result);
    } catch (e) {
      console.error(e);
      ack({ ok: false, error: "server error", retry: true });
    }
  });
});

// ---------- start ----------
async function main() {
  await Promise.all([cache.connect(), pubClient.connect(), subClient.connect()]);
  io.adapter(createAdapter(pubClient, subClient));
  httpServer.listen(PORT, () => console.log("http://localhost:" + PORT));
}
main().catch((e) => { console.error("startup failed:", e.message); process.exit(1); });

// ---------- clean shutdown ----------
// Docker stops the app with SIGTERM (Ctrl+C on the laptop sends SIGINT). In the container Node is process 1,
// and process 1 IGNORES SIGTERM unless the program handles it: so before this, every restart/deploy waited
// 10 s and then Docker KILLED the app, possibly in the middle of saving a score.
// Order: stop taking new connections and close the open ones (phones reconnect to the new app by themselves;
// a scorer phone resends an unanswered tap with the same id, so nothing counts twice), let running work end,
// close the database pool (it waits for running queries) and Redis, exit 0. Never more than 8 s (Docker kills at 10).
// Tested in test-integration.js (case 10).
let stopping = false;
async function shutdown(signal) {
  if (stopping) return;                    // a second signal while stopping: already on it
  stopping = true;
  console.log("shutdown: " + signal + " received, closing connections");
  setTimeout(() => { console.error("shutdown: still busy after 8 s, exiting anyway"); process.exit(1); }, 8000).unref();
  try {
    await io.close();                      // all sockets, then the HTTP server (running requests may finish)
    await pool.end();                      // waits for database work still running, then closes
    await Promise.allSettled([cache.close(), pubClient.close(), subClient.close()]);
    console.log("shutdown: done");
    process.exit(0);
  } catch (e) {
    console.error("shutdown failed:", e.message);
    process.exit(1);
  }
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
