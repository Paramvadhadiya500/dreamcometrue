// Integration test of the scoring write path (applyAction in server.js) against a REAL Postgres and Redis.
// Black-box: starts the real server.js as a child process and talks to it like a scorer phone (socket.io-client).
// No server code is changed for this test.
//
// Laptop (PowerShell, in the project folder):
//   docker compose -f docker-compose.test.yml up -d --wait
//   npm run test:integration
//   docker compose -f docker-compose.test.yml down
// CI: .github/workflows/test.yml starts its own Postgres and Redis and sets TEST_DATABASE_URL / TEST_REDIS_URL.
//
// Safety: it only runs against a database whose name ends in "_test". It adds test users and matches there.
// `node test.js` stays database-free; this file is separate.
const assert = require("assert");
const net = require("net");
const { spawn } = require("child_process");
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");
const { io } = require("socket.io-client");

const DB_URL = process.env.TEST_DATABASE_URL || "postgres://livescore:test@127.0.0.1:55432/livescore_test";
const REDIS_URL = process.env.TEST_REDIS_URL || "redis://127.0.0.1:56379";
const JWT_SECRET = "integration-test-secret-".padEnd(64, "x");   // test value only
const PASSWORD = "integration-test-pw";
const RUN = Date.now().toString(36);                              // fresh match ids every run

const dbName = decodeURIComponent(new URL(DB_URL).pathname.slice(1));
if (!/^[a-z0-9_]+_test$/.test(dbName)) {
  console.error("Refusing to run: the database name must end in _test (got '" + dbName + "').");
  process.exit(1);
}
const adminUrl = new URL(DB_URL);
adminUrl.pathname = "/postgres";                                   // used only to switch the test database off and on

const pool = new Pool({ connectionString: DB_URL });
pool.on("error", () => {});                                        // case 6 kills these connections on purpose
const admin = new Pool({ connectionString: adminUrl.toString(), max: 1 });

let server = null;
let serverLog = [];
let baseUrl = "";
const sockets = [];

// ---------- helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

function runNode(file, env) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [file], { cwd: __dirname, env: { ...process.env, ...env } });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => resolve({ code, out }));
  });
}

async function waitForDb() {
  for (let i = 0; i < 30; i++) {
    try { await pool.query("SELECT 1"); return; } catch (e) { await sleep(1000); }
  }
  throw new Error("test Postgres does not answer at " + new URL(DB_URL).host + " (did you start docker-compose.test.yml?)");
}

async function startServer() {
  const port = await freePort();
  baseUrl = "http://127.0.0.1:" + port;
  server = spawn(process.execPath, ["server.js"], {
    cwd: __dirname,
    env: { ...process.env, NODE_ENV: "test", PORT: String(port), DATABASE_URL: DB_URL, REDIS_URL, JWT_SECRET, TRUST_PROXY: "" },
  });
  const keep = (d) => { serverLog.push(...String(d).split("\n").filter(Boolean)); };
  server.stdout.on("data", keep);
  server.stderr.on("data", keep);
  for (let i = 0; i < 150; i++) {
    if (server.exitCode !== null) throw new Error("server.js exited during start (code " + server.exitCode + ")");
    if (serverLog.some((l) => l.includes("http://localhost:"))) return;
    await sleep(100);
  }
  throw new Error("server.js did not start within 15 s");
}

async function addUser(username, role) {
  await pool.query(
    `INSERT INTO users (username, password_hash, role, active) VALUES ($1, $2, $3, TRUE)
     ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, active = TRUE`,
    [username, bcrypt.hashSync(PASSWORD, 4), role]
  );
}

async function addMatch(name, scorers) {
  const id = "it-" + RUN + "-" + name;
  await pool.query("INSERT INTO matches (id, name, sport) VALUES ($1, $2, 'simple')", [id, "Integration " + name]);
  for (const u of scorers) await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ($1, $2)", [u, id]);
  return id;
}

async function login(username) {
  const res = await fetch(baseUrl + "/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password: PASSWORD }),
  });
  return { status: res.status, body: await res.json() };
}

// resolves with the connected socket, or rejects with the server's connect error message
function connect(token) {
  return new Promise((resolve, reject) => {
    const s = io(baseUrl, { auth: token ? { token } : {}, transports: ["websocket"], reconnection: false, forceNew: true });
    sockets.push(s);
    s.once("connect", () => resolve(s));
    s.once("connect_error", (e) => reject(e));
  });
}

async function scorer(username) {
  const r = await login(username);
  assert.strictEqual(r.status, 200, "login of " + username + " failed: " + JSON.stringify(r.body));
  return connect(r.body.token);
}

// a student page: joins the match and records every score:update it gets
async function viewer(matchId) {
  const s = await connect(null);
  const updates = [];
  const first = new Promise((resolve) => s.once("score:update", resolve));
  s.on("score:update", (st) => updates.push(st));
  s.emit("join-match", matchId);
  const state = await first;
  updates.length = 0;                                              // count only what comes after the join
  return { state, updates, socket: s };
}

let idCount = 0;
const newId = () => "it-" + RUN + "-" + ++idCount;

function act(sock, matchId, action) {
  return sock.timeout(15000).emitWithAck("score:action", { matchId, ...action });
}
const point = (team = "A", value = 1) => ({ id: newId(), type: "point", team, value });

async function rowCount(sql, params) {
  return Number((await pool.query(sql, params)).rows[0].n);
}
const eventsOf = (matchId) => rowCount("SELECT count(*) AS n FROM events WHERE match_id = $1", [matchId]);
const rowsWithId = (id) => rowCount("SELECT count(*) AS n FROM events WHERE id = $1", [id]);

// ---------- the cases ----------
const cases = [];
const test = (name, fn) => cases.push({ name, fn });

test("1. duplicate id: second send is answered duplicate, stored once, broadcast once", async () => {
  const match = await addMatch("dup", ["it_scorer1"]);
  const s1 = await scorer("it_scorer1");
  const v = await viewer(match);
  assert.strictEqual(v.state.scoreA, 0);

  const action = point("A", 1);
  const a1 = await act(s1, match, action);
  assert.strictEqual(a1.ok, true, JSON.stringify(a1));
  assert.strictEqual(a1.duplicate, undefined);
  assert.strictEqual(a1.state.scoreA, 1);

  const a2 = await act(s1, match, action);                         // same id again (phone retry)
  assert.deepStrictEqual([a2.ok, a2.duplicate], [true, true], JSON.stringify(a2));
  assert.strictEqual(a2.state.scoreA, 1, "a duplicate must not add a point");

  await sleep(300);
  assert.strictEqual(await eventsOf(match), 1);
  assert.strictEqual(v.updates.length, 1, "viewer must get exactly one score:update, got " + v.updates.length);
  assert.strictEqual(v.updates[0].scoreA, 1);
});

test("1b. browser cache: student CSS/JS/icons 10 minutes; pages, scorer and admin files are always checked", async () => {
  // http.get and not fetch: Node's fetch adds "Cache-Control: no-cache" to If-None-Match, and then the server must send the whole file
  const cacheOf = (p, headers = {}) => new Promise((resolve, reject) => {
    require("http").get(baseUrl + p, { headers }, (r) => { r.resume(); r.on("end", () => resolve([r.statusCode, r.headers["cache-control"], r.headers.etag])); }).on("error", reject);
  });
  // the files the student pages really use, read from the pages: a new file there must be added to STUDENT_FILES in server.js
  const files = new Set();
  for (const page of ["index.html", "match.html"]) {
    const html = require("fs").readFileSync(require("path").join(__dirname, "public", page), "utf8");
    for (const m of html.matchAll(/(?:src|href)="(\/(?:(?:css|js)\/[^"]+|[^"\/]+\.(?:ico|png)))"/g)) files.add(m[1]);
  }
  assert.strictEqual(files.size, 13, [...files].join(" "));
  for (const f of files) {
    const [status, cache, etag] = await cacheOf(f);
    assert.deepStrictEqual([status, cache], [200, "public, max-age=600"], f);
    assert.deepStrictEqual((await cacheOf(f, { "If-None-Match": etag })).slice(0, 2), [304, "public, max-age=600"], f + " asked again");
  }
  for (const f of ["/", "/index.html", "/match.html", "/scorer.html", "/queue.js", "/admin.html", "/js/admin.js", "/css/admin.css"]) {
    assert.deepStrictEqual((await cacheOf(f)).slice(0, 2), [200, "public, max-age=0"], f);
  }
});

test("1c. 50 students open the same match together: one database query, all get the answer; a change is seen at once", async () => {
  const match = await addMatch("together", ["it_scorer1"]);
  // lock the table, so every query for the match details has to wait and can be counted
  const locker = await pool.connect();
  let waiting = -1, answers;
  try {
    await locker.query("BEGIN");
    await locker.query("LOCK TABLE matches IN ACCESS EXCLUSIVE MODE");
    answers = Promise.all(Array.from({ length: 50 }, () => getJson("/api/match/" + match)));
    await sleep(1000);
    waiting = Number((await admin.query(
      "SELECT count(*) AS n FROM pg_stat_activity WHERE datname = $1 AND wait_event_type = 'Lock' AND query LIKE '%players_version, practice FROM matches WHERE id%'", [dbName])).rows[0].n);
  } finally {
    await locker.query("ROLLBACK");
    locker.release();
  }
  for (const r of await answers) assert.deepStrictEqual([r.status, r.body.id, r.body.venue], [200, match, ""]);
  assert.strictEqual(waiting, 1, "queries waiting in the database");

  // the admin changes the match: the saved copy is thrown away
  const token = (await login("it_admin")).body.token;
  const put = await fetch(baseUrl + "/api/admin/matches/" + match, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ sport: "simple", name: "Integration together", venue: "New ground" }) });
  assert.strictEqual(put.status, 200, await put.text());
  assert.strictEqual((await getJson("/api/match/" + match)).body.venue, "New ground");
  assert.strictEqual((await getJson("/api/match/it-no-such-match")).status, 404);
});

test("2a. two scorers, 20 parallel actions each: 40 rows, every ack a different score, final 40", async () => {
  const match = await addMatch("two", ["it_scorer1", "it_scorer2"]);
  const [s1, s2] = await Promise.all([scorer("it_scorer1"), scorer("it_scorer2")]);
  const sends = [];
  for (let i = 0; i < 20; i++) {
    sends.push(act(s1, match, point("A", 1)));
    sends.push(act(s2, match, point("A", 1)));
  }
  const acks = await Promise.all(sends);
  for (const a of acks) assert.strictEqual(a.ok, true, JSON.stringify(a));

  // the row lock (FOR UPDATE) puts the actions in a line: each one sees the one before it
  const scores = acks.map((a) => a.state.scoreA).sort((x, y) => x - y);
  assert.deepStrictEqual(scores, Array.from({ length: 40 }, (_, i) => i + 1));

  assert.strictEqual(await eventsOf(match), 40);
  assert.strictEqual(await rowCount("SELECT count(DISTINCT seq) AS n FROM events WHERE match_id = $1", [match]), 40);
  const v = await viewer(match);
  assert.strictEqual(v.state.scoreA, 40);
});

test("2b. the same id from two scorers at the same moment: one row, one answer is duplicate", async () => {
  const match = await addMatch("same", ["it_scorer1", "it_scorer2"]);
  const [s1, s2] = await Promise.all([scorer("it_scorer1"), scorer("it_scorer2")]);
  const action = point("B", 2);
  const [a1, a2] = await Promise.all([act(s1, match, action), act(s2, match, action)]);
  assert.strictEqual(a1.ok, true, JSON.stringify(a1));
  assert.strictEqual(a2.ok, true, JSON.stringify(a2));
  assert.strictEqual([a1, a2].filter((a) => a.duplicate === true).length, 1);
  assert.strictEqual(await rowsWithId(action.id), 1);
  assert.strictEqual(a1.state.scoreB, 2);
  assert.strictEqual(a2.state.scoreB, 2);
});

test("3. undo: takes the last point back; undo with nothing to undo is rejected", async () => {
  const match = await addMatch("undo", ["it_scorer1"]);
  const s1 = await scorer("it_scorer1");

  const empty = await act(s1, match, { id: newId(), type: "undo" });
  assert.deepStrictEqual(empty, { ok: false, error: "nothing to undo" });

  assert.strictEqual((await act(s1, match, point("A", 3))).state.scoreA, 3);
  const u = await act(s1, match, { id: newId(), type: "undo" });
  assert.strictEqual(u.ok, true, JSON.stringify(u));
  assert.strictEqual(u.state.scoreA, 0);
  assert.strictEqual(await eventsOf(match), 2, "an undo is stored as its own row (point + undo)");

  const again = await act(s1, match, { id: newId(), type: "undo" });
  assert.deepStrictEqual(again, { ok: false, error: "nothing to undo" });
});

test("4. finished match (what the simple engine says today): no new points, undo reopens it", async () => {
  const match = await addMatch("fin", ["it_scorer1"]);
  const s1 = await scorer("it_scorer1");
  await act(s1, match, point("A", 1));
  const f = await act(s1, match, { id: newId(), type: "finish" });
  assert.strictEqual(f.ok, true, JSON.stringify(f));
  assert.deepStrictEqual([f.state.status, f.state.winner], ["finished", "A"]);

  assert.deepStrictEqual(await act(s1, match, point("B", 1)), { ok: false, error: "match already finished" });
  assert.deepStrictEqual(await act(s1, match, { id: newId(), type: "finish" }), { ok: false, error: "match already finished" });
  assert.strictEqual(await eventsOf(match), 2, "rejected actions must not be stored");

  const u = await act(s1, match, { id: newId(), type: "undo" });   // undo the finish
  assert.strictEqual(u.ok, true, JSON.stringify(u));
  assert.deepStrictEqual([u.state.status, u.state.winner], ["live", null]);
  const p = await act(s1, match, point("B", 1));
  assert.strictEqual(p.ok, true, JSON.stringify(p));
  assert.strictEqual(p.state.scoreB, 1);
});

test("5a. a scorer not assigned to the match is refused; an admin may score any match", async () => {
  const match = await addMatch("perm", ["it_scorer1"]);
  const outsider = await scorer("it_outsider");
  assert.deepStrictEqual(await act(outsider, match, point()), { ok: false, error: "not allowed" });
  assert.strictEqual(await eventsOf(match), 0);

  const adm = await scorer("it_admin");
  const a = await act(adm, match, point());
  assert.strictEqual(a.ok, true, JSON.stringify(a));
  assert.strictEqual(await eventsOf(match), 1);
});

test("5b. a disabled user: open socket refused, token refused, login refused", async () => {
  const match = await addMatch("disabled", ["it_disabled"]);
  const r = await login("it_disabled");
  assert.strictEqual(r.status, 200);
  const s = await connect(r.body.token);
  assert.strictEqual((await act(s, match, point())).ok, true);

  await pool.query("UPDATE users SET active = FALSE WHERE username = 'it_disabled'");
  assert.deepStrictEqual(await act(s, match, point()), { ok: false, error: "not allowed" });
  assert.strictEqual(await eventsOf(match), 1);

  await assert.rejects(connect(r.body.token), /invalid token/);
  assert.strictEqual((await login("it_disabled")).status, 401);
});

test("6. database outage: action answered retry:true, server stays up, same id succeeds after", async () => {
  const match = await addMatch("outage", ["it_scorer1"]);
  const s1 = await scorer("it_scorer1");
  assert.strictEqual((await act(s1, match, point())).ok, true);    // the server now has open DB connections

  // switch the test database off: no new connections, and every open one is killed (like a Postgres restart)
  const action = point("A", 5);
  await admin.query(`ALTER DATABASE "${dbName}" WITH ALLOW_CONNECTIONS false`);
  try {
    await admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1", [dbName]);
    await sleep(500);
    assert.strictEqual(server.exitCode, null, "server.js died when its database connections were killed");

    const down = await act(s1, match, action);
    assert.deepStrictEqual(down, { ok: false, error: "server error", retry: true });
  } finally {
    await admin.query(`ALTER DATABASE "${dbName}" WITH ALLOW_CONNECTIONS true`);
  }

  // the phone retries with the SAME id
  const up = await act(s1, match, action);
  assert.strictEqual(up.ok, true, JSON.stringify(up));
  assert.strictEqual(up.duplicate, undefined, "the failed try must not have been stored");
  assert.strictEqual(up.state.scoreA, 6);
  assert.strictEqual(await rowsWithId(action.id), 1);
  assert.strictEqual(server.exitCode, null);
});

async function getJson(path, token) {
  const res = await fetch(baseUrl + path, { headers: token ? { Authorization: "Bearer " + token } : {} });
  return { status: res.status, headers: res.headers, body: await res.json() };
}

test("7. admin score history: who did what, undo marked, score after; admins only", async () => {
  const match = await addMatch("hist", ["it_scorer1"]);
  const s1 = await scorer("it_scorer1");
  const adm = await scorer("it_admin");
  assert.strictEqual((await act(s1, match, point("A", 2))).ok, true);
  assert.strictEqual((await act(s1, match, point("B", 1))).ok, true);
  assert.strictEqual((await act(s1, match, { id: newId(), type: "undo" })).ok, true);
  assert.strictEqual((await act(adm, match, point("A", 1))).ok, true);

  const adminToken = (await login("it_admin")).body.token;
  const h = await getJson("/api/admin/matches/" + match + "/history", adminToken);
  assert.strictEqual(h.status, 200, JSON.stringify(h.body));
  assert.strictEqual(h.headers.get("cache-control"), "no-store");
  assert.deepStrictEqual([h.body.match.id, h.body.total, h.body.truncated], [match, 4, false]);
  const rows = h.body.rows;
  assert.deepStrictEqual(rows.map((r) => r.text),
    ["+1 for Team A", "UNDO (cancels: +1 for Team B)", "+1 for Team B", "+2 for Team A"]);
  assert.deepStrictEqual(rows.map((r) => r.by), ["it_admin", "it_scorer1", "it_scorer1", "it_scorer1"]);
  assert.deepStrictEqual(rows.map((r) => r.undone), [false, false, true, false]);
  assert.strictEqual(rows[1].undoesSeq, rows[2].seq);
  assert.deepStrictEqual(rows.map((r) => r.after), ["Team A 3 - 0 Team B", "Team A 2 - 0 Team B", "Team A 2 - 1 Team B", "Team A 2 - 0 Team B"]);
  for (const r of rows) assert.ok(Math.abs(Date.parse(r.at) - Date.now()) < 120000, "time is when the server saved it: " + r.at);

  // only admins
  const scorerToken = (await login("it_scorer1")).body.token;
  assert.deepStrictEqual((await getJson("/api/admin/matches/" + match + "/history", scorerToken)).status, 403);
  assert.deepStrictEqual((await getJson("/api/admin/matches/" + match + "/history")).status, 401);
  // unknown or malformed match id
  const unknown = await getJson("/api/admin/matches/it-no-such-match/history", adminToken);
  assert.deepStrictEqual([unknown.status, unknown.body.error], [404, "match not found"]);
  assert.strictEqual((await getJson("/api/admin/matches/BAD_ID!/history", adminToken)).status, 404);

  // a very long match: only the first 3000 actions are listed, and the page is told
  const big = await addMatch("big", []);
  await pool.query(
    `INSERT INTO events (id, match_id, type, team, value, by_user)
     SELECT $1 || g, $2, 'point', 'A', 1, 'it_scorer1' FROM generate_series(1, 3001) g`, ["it-" + RUN + "-big-", big]);
  const hb = await getJson("/api/admin/matches/" + big + "/history", adminToken);
  assert.strictEqual(hb.status, 200, JSON.stringify(hb.body).slice(0, 200));
  assert.deepStrictEqual([hb.body.total, hb.body.truncated, hb.body.rows.length], [3001, true, 3000]);
  assert.strictEqual(hb.body.rows[0].after, "Team A 3000 - 0 Team B");
});

test("8. the save itself fails (inner safety net in applyAction): retry:true, nothing saved, match not left locked", async () => {
  const match = await addMatch("inner", ["it_scorer1"]);
  const s1 = await scorer("it_scorer1");
  assert.strictEqual((await act(s1, match, point("A", 1))).ok, true);

  // A database rule in the TEST database only: refuse to save this one action. Login, permission check and reading
  // the match all still work, so the error happens in the middle of applyAction (the INSERT), not before it.
  const poison = point("A", 5);
  await pool.query(`CREATE OR REPLACE FUNCTION it_refuse_one_event() RETURNS trigger AS $$
    BEGIN IF NEW.id = '${poison.id}' THEN RAISE EXCEPTION 'test: this event is refused on purpose'; END IF; RETURN NEW; END
    $$ LANGUAGE plpgsql`);
  await pool.query("DROP TRIGGER IF EXISTS it_refuse_one_event ON events");
  await pool.query("CREATE TRIGGER it_refuse_one_event BEFORE INSERT ON events FOR EACH ROW EXECUTE FUNCTION it_refuse_one_event()");
  try {
    const logBefore = serverLog.length;
    const first = await act(s1, match, poison);
    assert.deepStrictEqual(first, { ok: false, error: "server error", retry: true });
    assert.ok(serverLog.slice(logBefore).some((l) => l.startsWith("applyAction failed:")),
      "the inner safety net (server.js applyAction catch) must be the one that answered");
    // ROLLBACK ended the failed transaction: no connection of the server is left inside it (holding the match lock)
    const stuck = await pool.query(
      "SELECT state FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND state LIKE 'idle in transaction%'");
    assert.deepStrictEqual(stuck.rows, [], "a server connection was left inside the failed transaction");

    // a phone retries with the same id: same answer every time (a "stuck" entry), still nothing saved
    assert.deepStrictEqual(await act(s1, match, poison), { ok: false, error: "server error", retry: true });
    assert.strictEqual(await rowsWithId(poison.id), 0);

    // ROLLBACK released the match lock and left every DB connection clean: other actions on this match still work
    for (let i = 0; i < 12; i++) {
      const ok = await act(s1, match, point("B", 1));
      assert.strictEqual(ok.ok, true, "action " + i + " after the failed save: " + JSON.stringify(ok));
    }
  } finally {
    await pool.query("DROP TRIGGER IF EXISTS it_refuse_one_event ON events");
    await pool.query("DROP FUNCTION IF EXISTS it_refuse_one_event()");
  }

  // the rule is gone: the SAME id now saves normally
  const later = await act(s1, match, poison);
  assert.strictEqual(later.ok, true, JSON.stringify(later));
  assert.strictEqual(later.duplicate, undefined);
  assert.deepStrictEqual([later.state.scoreA, later.state.scoreB], [6, 12]);
  assert.strictEqual(await rowsWithId(poison.id), 1);
  assert.strictEqual(server.exitCode, null);
});

test("9. join-match with a malformed id is ignored: no answer, the viewer keeps its match, a good id still works", async () => {
  const match = await addMatch("joinbad", ["it_scorer1"]);
  const other = await addMatch("joinbad2", []);
  const s1 = await scorer("it_scorer1");
  const v = await viewer(match);

  // wrong shapes: capitals and symbols, too long (41), a space, empty, and a long junk string
  for (const bad of ["BAD_ID!", "a".repeat(41), "it bad", "", "x".repeat(5000)]) v.socket.emit("join-match", bad);
  await sleep(500);
  assert.deepStrictEqual(v.updates, [], "no answer to a malformed id");

  // still in its own match: the next point reaches this viewer
  assert.strictEqual((await act(s1, match, point("A", 2))).ok, true);
  for (let i = 0; i < 30 && v.updates.length === 0; i++) await sleep(100);
  assert.deepStrictEqual(v.updates.map((u) => [u.matchId, u.scoreA]), [[match, 2]],
    "the viewer must still get its match after the malformed joins");

  // a well-formed id still switches the match as before
  const next = new Promise((resolve) => v.socket.once("score:update", resolve));
  v.socket.emit("join-match", other);
  assert.strictEqual((await next).matchId, other);
});

test("9b. basketball: 1/2/3 points, end_period is stored (migration 007), quarter 4 not level ends the match", async () => {
  const match = "it-" + RUN + "-bb";
  await pool.query("INSERT INTO matches (id, name, sport, config) VALUES ($1, 'Integration bb', 'basketball', $2)",
    [match, JSON.stringify({ quarterMinutes: 7, overtimeMinutes: 5 })]);
  await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ('it_scorer1', $1)", [match]);
  const s1 = await scorer("it_scorer1");

  let a = await act(s1, match, point("A", 3));
  assert.strictEqual(a.ok, true, JSON.stringify(a));
  a = await act(s1, match, point("B", 4));
  assert.deepStrictEqual([a.ok, a.error], [false, "points must be 1, 2 or 3 (or -1, -2, -3 to correct a mistake)"]);
  for (let q = 0; q < 3; q++) {
    a = await act(s1, match, { id: newId(), type: "end_period" });
    assert.strictEqual(a.ok, true, "end_period must be accepted by the database: " + JSON.stringify(a));
  }
  assert.deepStrictEqual([a.state.period, a.state.periodName, a.state.periodMinutes], [4, "Quarter 4", 7]);
  a = await act(s1, match, point("B", 1));
  a = await act(s1, match, { id: newId(), type: "end_period" });
  assert.deepStrictEqual([a.state.status, a.state.winner, a.state.scoreA, a.state.scoreB], ["finished", "A", 3, 1]);
  assert.match(a.state.resultText, /won 3-1$/);
  assert.strictEqual(await rowCount("SELECT count(*) AS n FROM events WHERE match_id = $1 AND type = 'end_period'", [match]), 4);
});

test("9c. kabaddi: raid, court and break are stored (migration 008), only the cleaned data, all out, level group match = draw", async () => {
  const match = "it-" + RUN + "-kb";
  await pool.query("INSERT INTO matches (id, name, sport, config) VALUES ($1, 'Integration kb', 'kabaddi', $2)",
    [match, JSON.stringify({ halfMinutes: 15, knockout: false })]);
  await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ('it_scorer1', $1)", [match]);
  const s1 = await scorer("it_scorer1");
  const raid = (team, out, bonus = false, caught = false) => ({ id: newId(), type: "raid", data: { team, out, bonus, caught, junk: "x" } });

  let a = await act(s1, match, raid("A", 7));
  assert.strictEqual(a.ok, true, "raid must be accepted by the database: " + JSON.stringify(a));
  assert.deepStrictEqual([a.state.scoreA, a.state.onCourtB, a.state.lastRaid.allOut], [9, 7, true], "7 out + all out 2");
  a = await act(s1, match, raid("B", 8));
  assert.deepStrictEqual([a.ok, a.error], [false, "players out must be a whole number from 0 to 7"]);
  a = await act(s1, match, { id: newId(), type: "court", data: { team: "B", change: -1 } });
  assert.strictEqual(a.ok, true, "court must be accepted by the database: " + JSON.stringify(a));
  a = await act(s1, match, { id: newId(), type: "break", data: { kind: "other", text: "Rain delay" } });
  assert.strictEqual(a.ok, true, "break must be accepted by the database: " + JSON.stringify(a));
  assert.deepStrictEqual(a.state.breakNow, { kind: "other", text: "Rain delay" });
  const stored = await pool.query("SELECT type, team, value, data FROM events WHERE match_id = $1 ORDER BY seq", [match]);
  assert.deepStrictEqual(stored.rows[0], { type: "raid", team: null, value: null, data: { team: "A", out: 7, bonus: false, caught: false } },
    "the junk field is not stored");
  for (let i = 0; i < 9; i++) await act(s1, match, { id: newId(), type: "point", team: "B", value: 1 });   // technical points: 9-9
  a = await act(s1, match, { id: newId(), type: "end_period", data: { period: 1 } });
  assert.deepStrictEqual([a.state.half, a.state.breakNow], [2, { kind: "half_time" }]);
  a = await act(s1, match, { id: newId(), type: "end_period", data: { period: 1 } });
  assert.deepStrictEqual([a.ok, a.error], [false, "Half 1 has already ended"], "a double press cannot skip half 2");
  a = await act(s1, match, { id: newId(), type: "end_period", data: { period: 2 } });
  assert.deepStrictEqual([a.state.status, a.state.winner, a.state.resultText], ["finished", "draw", "Draw 9-9"]);
});

test("9d. kabaddi: raid_start stored (migration 009), UNDO skips it, a do-or-die raid with no point puts the raider out", async () => {
  const match = "it-" + RUN + "-kb2";
  await pool.query("INSERT INTO matches (id, name, sport, config) VALUES ($1, 'Integration kb2', 'kabaddi', $2)",
    [match, JSON.stringify({ halfMinutes: 15, knockout: false })]);
  await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ('it_scorer1', $1)", [match]);
  const s1 = await scorer("it_scorer1");
  const start = (team) => ({ id: newId(), type: "raid_start", data: { team } });
  const raid = (team, out) => ({ id: newId(), type: "raid", data: { team, out, bonus: false, caught: false } });

  let a = await act(s1, match, start("A"));
  assert.strictEqual(a.ok, true, "raid_start must be accepted by the database: " + JSON.stringify(a));
  assert.deepStrictEqual(a.state.raidingNow, { team: "A", doOrDie: false, superTackleChance: false, defenders: 7 });
  a = await act(s1, match, { id: newId(), type: "undo" });
  assert.deepStrictEqual([a.ok, a.error], [false, "nothing to undo"], "only a raid start: nothing to take back");
  a = await act(s1, match, raid("A", 1));
  a = await act(s1, match, start("B"));
  a = await act(s1, match, { id: newId(), type: "undo" });
  assert.deepStrictEqual([a.ok, a.state.scoreA, a.state.raidingNow.team], [true, 0, "B"], "UNDO took back the raid, not the raid start");
  for (const t of ["A", "B", "A", "B"]) await act(s1, match, raid(t, 0));     // 2 empty raids each
  a = await act(s1, match, start("A"));
  assert.strictEqual(a.state.raidingNow.doOrDie, true);
  a = await act(s1, match, raid("A", 0));
  assert.deepStrictEqual([a.state.scoreB, a.state.onCourtA, a.state.lastRaid.doOrDieOut], [1, 6, true]);
});

test("9e. football: every new type is stored (migration 010), remove uses the real seq, knockout -> shootout -> winner", async () => {
  const match = "it-" + RUN + "-fb";
  await pool.query("INSERT INTO matches (id, name, sport, config) VALUES ($1, 'Integration fb', 'football', $2)",
    [match, JSON.stringify({ halfMinutes: 7, players: 5, knockout: true })]);
  await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ('it_scorer1', $1)", [match]);
  const s1 = await scorer("it_scorer1");
  const send = (type, data) => act(s1, match, { id: newId(), type, ...(data ? { data } : {}) });
  const ok = (a, what) => assert.strictEqual(a.ok, true, what + " must be accepted by the database: " + JSON.stringify(a));

  let a = await send("goal", { team: "A", kind: "normal", shirt: 9 });
  assert.deepStrictEqual([a.ok, a.error], [false, "tap KICK-OFF first"]);
  ok(await send("period_start", { period: 1 }), "period_start");
  a = await send("goal", { team: "A", kind: "normal", shirt: 9, name: " Rahul ", junk: "x" });
  ok(a, "goal");
  ok(await send("goal", { team: "B", kind: "own_goal", shirt: 4 }), "goal 2");
  ok(await send("card", { team: "B", color: "yellow", shirt: 5 }), "card");
  ok(await send("penalty_start", { team: "B" }), "penalty_start");
  a = await send("penalty", { team: "B", outcome: "scored", shirt: 10 });
  ok(a, "penalty");
  assert.deepStrictEqual([a.state.scoreA, a.state.scoreB, a.state.penaltyNow], [1, 2, null], "penalty scored: a goal, banner gone");
  const stored = await pool.query("SELECT seq, type, team, value, data FROM events WHERE match_id = $1 AND type = 'goal' ORDER BY seq", [match]);
  assert.deepStrictEqual(stored.rows[0].data, { team: "A", kind: "normal", shirt: 9, name: "Rahul" }, "cleaned: name trimmed, junk dropped");
  // take out the own goal with the seq the database gave it
  const ownGoal = Number(stored.rows[1].seq);
  assert.ok(a.state.removable.includes(ownGoal));
  a = await send("remove", { seq: ownGoal });
  ok(a, "remove");
  assert.deepStrictEqual([a.state.scoreA, a.state.scoreB], [1, 1]);
  ok(await send("end_period", { period: 1 }), "end_period");
  a = await send("end_period", { period: 1 });
  assert.deepStrictEqual([a.ok, a.error], [false, "1st half has already ended"], "a double press cannot end the 2nd half");
  ok(await send("period_start", { period: 2 }), "kick-off 2");
  a = await send("end_period", { period: 2 });
  assert.deepStrictEqual([a.state.status, a.state.needsDecision], ["live", true], "level knockout: the scorer decides");
  ok(await send("extra_time"), "extra_time");
  ok(await send("end_period", { period: 3 }), "end ET 1");
  ok(await send("period_start", { period: 4 }), "kick-off ET 2");
  ok(await send("end_period", { period: 4 }), "end ET 2");
  ok(await send("shootout_start", { kicks: 3, first: "B" }), "shootout_start");
  a = await send("kick", { team: "A", outcome: "scored" });
  assert.deepStrictEqual([a.ok, a.error], [false, "it is Team B's kick"]);
  for (const [team, outcome] of [["B", "scored"], ["A", "saved"], ["B", "scored"], ["A", "missed"]]) a = await send("kick", { team, outcome });
  ok(a, "kick");
  assert.deepStrictEqual([a.state.status, a.state.winner, a.state.ended], ["finished", "B", "shootout"]);
  assert.strictEqual(a.state.resultText, "Team B won 2-0 on penalties (1-1)");
});

test("9e2. football group match level: DRAW or shootout; a match that ended before 2026-12-27 stays a draw", async () => {
  const match = "it-" + RUN + "-fbg", old = "it-" + RUN + "-fbold";
  for (const id of [match, old]) {
    await pool.query("INSERT INTO matches (id, name, sport, config) VALUES ($1, 'Integration fb group', 'football', $2)",
      [id, JSON.stringify({ halfMinutes: 15, players: 6, knockout: false })]);
  }
  await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ('it_scorer1', $1)", [match]);
  const s1 = await scorer("it_scorer1");
  const send = (type, data) => act(s1, match, { id: newId(), type, ...(data ? { data } : {}) });
  let a = await send("period_start", { period: 1 });
  a = await send("finish", { winner: "draw" });
  assert.deepStrictEqual([a.ok, a.error], [false, "a draw is only possible in a level group match at full time"]);
  for (const [type, period] of [["end_period", 1], ["period_start", 2], ["end_period", 2]]) a = await send(type, { period });
  assert.deepStrictEqual([a.ok, a.state.status, a.state.canDraw, a.state.canExtraTime], [true, "live", true, false]);
  a = await send("finish", { winner: "draw" });
  assert.deepStrictEqual([a.ok, a.state.status, a.state.resultText], [true, "finished", "Draw 0-0"]);
  a = await send("undo");
  assert.deepStrictEqual([a.ok, a.state.canDraw], [true, true], "UNDO: choose again");
  a = await send("shootout_start", { kicks: 3, first: "A" });
  for (const [team, outcome] of [["A", "scored"], ["B", "saved"], ["A", "scored"], ["B", "missed"]]) a = await send("kick", { team, outcome });
  assert.deepStrictEqual([a.ok, a.state.status, a.state.resultText], [true, "finished", "Team A won 2-0 on penalties (0-0)"]);

  // rows as the old code stored them (no "ask")
  for (const [i, [type, period]] of [["period_start", 1], ["end_period", 1], ["period_start", 2], ["end_period", 2]].entries()) {
    await pool.query("INSERT INTO events (id, match_id, type, data, by_user) VALUES ($1, $2, $3, $4, 'it_scorer1')", [old + "-" + i, old, type, JSON.stringify({ period })]);
  }
  const st = (await viewer(old)).state;
  assert.deepStrictEqual([st.status, st.resultText, st.needsDecision], ["finished", "Draw 0-0", false]);
});

test("10. SIGTERM (what Docker sends on stop/restart): the server closes cleanly and exits 0 within 3 s", async () => {
  if (process.platform === "win32") {
    console.log("     (skipped on Windows: it has no SIGTERM; GitHub and the Linux container run this case)");
    return;
  }
  // its own server.js, so stopping it does not touch the one the other cases use
  const port = await freePort();
  const log = [];
  const p = spawn(process.execPath, ["server.js"], {
    cwd: __dirname,
    env: { ...process.env, NODE_ENV: "test", PORT: String(port), DATABASE_URL: DB_URL, REDIS_URL, JWT_SECRET, TRUST_PROXY: "" },
  });
  p.stdout.on("data", (d) => log.push(String(d)));
  p.stderr.on("data", (d) => log.push(String(d)));
  const exited = new Promise((resolve) => p.once("exit", (code, signal) => resolve({ code, signal })));
  for (let i = 0; i < 150 && !log.join("").includes("http://localhost:" + port); i++) await sleep(100);
  assert.ok(log.join("").includes("http://localhost:" + port), "second server started:\n" + log.join(""));

  // a student is watching (an open WebSocket) when the stop comes
  const viewerSocket = io("http://127.0.0.1:" + port, { transports: ["websocket"], reconnection: false, forceNew: true });
  sockets.push(viewerSocket);
  await new Promise((resolve, reject) => { viewerSocket.once("connect", resolve); viewerSocket.once("connect_error", reject); });
  const told = new Promise((resolve) => viewerSocket.once("disconnect", resolve));

  const t0 = Date.now();
  p.kill("SIGTERM");
  const end = await Promise.race([exited, sleep(9000).then(() => ({ code: "still running after 9 s" }))]);
  const ms = Date.now() - t0;
  if (p.exitCode === null && p.signalCode === null) p.kill("SIGKILL");

  assert.deepStrictEqual(end, { code: 0, signal: null },
    "must exit by itself with code 0, not be killed by the signal; got " + JSON.stringify(end) + "\n" + log.join(""));
  assert.ok(ms < 3000, "clean stop must take under 3 s, took " + ms + " ms");
  await Promise.race([told, sleep(1000)]);
  assert.strictEqual(viewerSocket.connected, false, "the watching phone was disconnected (it reconnects to the new app by itself)");
  const text = log.join("");
  assert.ok(text.includes("shutdown: SIGTERM received"), "log says why it stops:\n" + text);
  assert.ok(text.includes("shutdown: done"), "log says it finished cleanly:\n" + text);
});

// ---------- run ----------
test("9f. START MATCH: stored (migration 011), never twice, UNDO takes it back; home page soon -> live -> soon", async () => {
  const match = "it-" + RUN + "-start";
  await pool.query("INSERT INTO matches (id, name, sport, team_a, team_b, start_time) VALUES ($1, 'Integration start', 'basketball', 'CSE', 'ECE', now() - interval '5 minutes')", [match]);
  await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ('it_scorer1', $1)", [match]);
  try {
    await startCase(match);
  } finally {
    // the only test match WITH a start time: remove it, or it would sit first on the Schedule tab of later e2e runs
    // that use the same test database (wide-screen.spec.js expects its own 2 cards first)
    await pool.query("DELETE FROM events WHERE match_id = $1", [match]);
    await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [match]);
    await pool.query("DELETE FROM matches WHERE id = $1", [match]);
  }
});

async function startCase(match) {
  const s1 = await scorer("it_scorer1");
  const v = await viewer(match);
  assert.strictEqual(v.state.started, false, "nothing entered: not started");
  // the home list is rebuilt at most every 3 s: ask until it shows the wanted status (8 s at most)
  const homeStatus = async (want) => {
    let got;
    for (let i = 0; i < 40; i++) {
      got = (await getJson("/api/home")).body.matches.find((m) => m.id === match);
      if (got && got.status === want) return got;
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.fail("home status of " + match + ": wanted " + want + ", got " + (got && got.status));
  };
  await homeStatus("soon");

  let a = await act(s1, match, { id: newId(), type: "start", data: { junk: "x" } });
  assert.strictEqual(a.ok, true, "START must be accepted by the database: " + JSON.stringify(a));
  assert.deepStrictEqual([a.state.started, a.state.scoreA, a.state.scoreB, a.state.status], [true, 0, 0, "live"]);
  const row = await pool.query("SELECT type, team, value, data FROM events WHERE match_id = $1", [match]);
  assert.deepStrictEqual(row.rows, [{ type: "start", team: null, value: null, data: null }], "stored with nothing from the phone");
  const live = await homeStatus("live");
  assert.ok(live.headline.includes("0"), "LIVE card shows the 0-0 score line: " + live.headline);

  a = await act(s1, match, { id: newId(), type: "start" });
  assert.deepStrictEqual([a.ok, a.error], [false, "match already started"], "a second START is refused");
  a = await act(s1, match, { id: newId(), type: "undo" });
  assert.deepStrictEqual([a.ok, a.state.started], [true, false], "UNDO takes START back");
  await homeStatus("soon");
  a = await act(s1, match, { id: newId(), type: "point", team: "A", value: 2 });
  assert.deepStrictEqual([a.ok, a.state.started, a.state.scoreA], [true, true, 2], "scoring without START also starts it");
  await homeStatus("live");
  a = await act(s1, match, { id: newId(), type: "start" });
  assert.deepStrictEqual([a.ok, a.error], [false, "match already started"], "no START after the first score");

  const cr = await addMatch("startcr", ["it_scorer1"]);
  await pool.query("UPDATE matches SET sport = 'cricket' WHERE id = $1", [cr]);
  a = await act(s1, cr, { id: newId(), type: "start" });
  assert.deepStrictEqual([a.ok, a.error], [false, "record the toss to start"], "cricket: the toss does it");
  assert.strictEqual(await eventsOf(cr), 0);
}

test("9g. Valorant / BGMI: created by the admin (migration 012), LIVE by the clock, every scoring action refused, deleted", async () => {
  const token = (await login("it_admin")).body.token;
  const send = async (method, path, body) => {
    const r = await fetch(baseUrl + "/api/admin" + path, { method, headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const body = { sport: "valorant", category: "boys", name: "Integration Valorant", teamA: "CSE", teamB: "ECE",
    startTime: new Date(Date.now() - 60000).toISOString(), streamUrl: "https://www.youtube.com/live/itTest123", scorers: ["it_scorer1"] };
  let r = await send("POST", "/matches", { ...body, streamUrl: "https://evil.example/x" });
  assert.strictEqual(r.status, 400, "a link that is not YouTube is refused");
  r = await send("POST", "/matches", { ...body, category: "girls" });
  assert.deepStrictEqual([r.status, r.body.error], [400, "Valorant and BGMI are only for Boys"]);
  r = await send("POST", "/matches", body);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const id = r.body.id;
  try {
    assert.ok(/^va-[0-9a-f]{6}$/.test(id), id);
    assert.strictEqual(await rowCount("SELECT count(*) AS n FROM match_scorers WHERE match_id = $1", [id]), 0, "no scorer kept");

    // public match details carry the link; the home list shows it LIVE (start time 1 minute ago)
    let meta = await getJson("/api/match/" + id);
    assert.deepStrictEqual([meta.body.streamUrl, meta.body.competition], ["https://www.youtube.com/live/itTest123", "Valorant (Boys)"]);
    let card;
    for (let i = 0; i < 40; i++) {
      card = (await getJson("/api/home")).body.matches.find((m) => m.id === id);
      if (card && card.status === "live") break;
      await new Promise((res) => setTimeout(res, 200));
    }
    assert.deepStrictEqual([card.status, card.headline], ["live", "Watch live on YouTube"]);

    // nobody can score it, not even an admin
    const adm = await scorer("it_admin");
    for (const action of [point("A", 1), { id: newId(), type: "start" }, { id: newId(), type: "finish", data: { winner: "A" } }]) {
      const a = await act(adm, id, action);
      assert.deepStrictEqual([a.ok, a.error], [false, "no scoring for this sport: it is a live stream only"], action.type);
    }
    assert.deepStrictEqual([(await act(adm, id, { id: newId(), type: "undo" })).error], ["nothing to undo"]);
    assert.strictEqual(await eventsOf(id), 0);

    // the admin edits the link (allowed) and moves the time to tomorrow: upcoming again
    r = await send("PUT", "/matches/" + id, { ...body, streamUrl: "https://youtu.be/newLink9", startTime: new Date(Date.now() + 86400000).toISOString() });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    meta = await getJson("/api/match/" + id);
    assert.strictEqual(meta.body.streamUrl, "https://youtu.be/newLink9", "edit clears the 10 s match cache");
    for (let i = 0; i < 40; i++) {
      card = (await getJson("/api/home")).body.matches.find((m) => m.id === id);
      if (card && card.status === "upcoming") break;
      await new Promise((res) => setTimeout(res, 200));
    }
    assert.strictEqual(card.status, "upcoming");
    const ov = await send("GET", "/overview");
    assert.strictEqual(ov.body.matches.find((m) => m.id === id).streamUrl, "https://youtu.be/newLink9");

    // delete = the end of the stream (no events, so no DELETE word needed)
    r = await send("DELETE", "/matches/" + id);
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.strictEqual((await getJson("/api/match/" + id)).status, 404);
  } finally {
    await pool.query("DELETE FROM matches WHERE id = $1", [id]);          // keep the shared test database clean
  }
});

test("9g1. sport links (migration 017): admin only, checked, in /api/home, changed and removed", async () => {
  const token = (await login("it_admin")).body.token;
  const send = async (method, body, auth = token) => {
    const r = await fetch(baseUrl + "/api/admin/links", { method, headers: { "Content-Type": "application/json", Authorization: "Bearer " + auth },
      body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  // other server processes keep their list up to 3 s: wait for the new link
  const homeLink = async (sport, want) => {
    let got;
    for (let i = 0; i < 40; i++) {
      got = (await getJson("/api/home")).body.links[sport];
      if (got === want) break;
      await new Promise((res) => setTimeout(res, 200));
    }
    assert.strictEqual(got, want);
  };
  try {
    assert.ok([401, 403].includes((await send("GET", undefined, "wrong")).status), "not logged in");
    const scorerToken = (await login("it_scorer1")).body.token;
    assert.strictEqual((await send("PUT", { sport: "cricket", url: "https://cricheroes.com/x" }, scorerToken)).status, 403, "a scorer cannot");
    let r = await send("GET");
    assert.deepStrictEqual(r.body.links.map((x) => [x.name, x.url]), [["Cricket", ""], ["Box Cricket", ""], ["Chess", ""], ["Valorant", ""], ["BGMI", ""]]);

    for (const [body, status] of [[{ sport: "cricket", url: "https://evil.example/" }, 400], [{ sport: "cricket", url: "javascript:alert(1)" }, 400],
      [{ sport: "cricket" }, 400], [{ sport: "football", url: "https://youtu.be/x" }, 404], [{ url: "https://youtu.be/x" }, 404]]) {
      assert.strictEqual((await send("PUT", body)).status, status, JSON.stringify(body));
    }
    await homeLink("cricket", "");

    // two different links
    assert.strictEqual((await send("PUT", { sport: "cricket", url: " https://cricheroes.com/tournament/1/a " })).status, 200);
    r = await send("PUT", { sport: "box-cricket", url: "https://cricheroes.com/tournament/2/b" });
    assert.deepStrictEqual(r.body.links.slice(0, 2).map((x) => [x.url, x.by]),
      [["https://cricheroes.com/tournament/1/a", "it_admin"], ["https://cricheroes.com/tournament/2/b", "it_admin"]]);
    await homeLink("cricket", "https://cricheroes.com/tournament/1/a");
    await homeLink("box-cricket", "https://cricheroes.com/tournament/2/b");

    await send("PUT", { sport: "cricket", url: "https://cricheroes.com/tournament/3/c" });   // changed
    await homeLink("cricket", "https://cricheroes.com/tournament/3/c");
    await send("PUT", { sport: "cricket", url: "" });                                        // removed
    await homeLink("cricket", "");
    await homeLink("box-cricket", "https://cricheroes.com/tournament/2/b");
  } finally {
    await pool.query("DELETE FROM sport_links");
  }
});

test("9g2. points table (migration 015): automatic, practice, UNDO, admin correction, wrong name, admin only", async () => {
  const token = (await login("it_admin")).body.token;
  const send = async (method, path, body, auth = token) => {
    const r = await fetch(baseUrl + "/api/admin" + path, { method, headers: { "Content-Type": "application/json", Authorization: "Bearer " + auth },
      body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const T = "Kho-Kho (Female Faculty)";                        // no other test uses this table
  const base = { sport: "simple", competition: "Kho-Kho", category: "female_faculty", teamA: "IIIM", teamB: "ARIP", scorers: ["it_scorer1"] };
  const ids = [];
  const make = async (o) => { const r = await send("POST", "/matches", { ...base, ...o }); assert.strictEqual(r.status, 200, JSON.stringify(r.body)); ids.push(r.body.id); return r.body.id; };
  const row = async (team) => {
    const t = (await send("GET", "/points")).body.tables.find((x) => x.name === T);
    const x = t.rows.find((y) => y.team === team);
    return [x.played, x.won, x.lost, x.drawn, x.points];
  };
  const s1 = await scorer("it_scorer1");
  const win = async (id) => {
    assert.strictEqual((await act(s1, id, point("A", 2))).ok, true);
    assert.strictEqual((await act(s1, id, { id: newId(), type: "finish" })).ok, true);
  };
  try {
    const first = await make({});
    assert.deepStrictEqual(await row("IIIM"), [0, 0, 0, 0, 0], "a planned match: everybody has 0");
    await win(first);
    assert.deepStrictEqual([await row("IIIM"), await row("ARIP")], [[1, 1, 0, 0, 2], [1, 0, 1, 0, 0]]);
    assert.strictEqual((await act(s1, first, { id: newId(), type: "undo" })).ok, true);
    assert.deepStrictEqual(await row("IIIM"), [0, 0, 0, 0, 0], "UNDO of the end takes it out");
    // level: the scorer picks the winner -> a win in the table, not a draw; a bad winner is refused
    assert.strictEqual((await act(s1, first, point("B", 2))).ok, true);
    assert.deepStrictEqual(await act(s1, first, { id: newId(), type: "finish", data: { winner: "C" } }), { ok: false, error: "choose the winner" });
    const picked = await act(s1, first, { id: newId(), type: "finish", data: { winner: "B" } });
    assert.deepStrictEqual([picked.ok, picked.state.winner, picked.state.resultText], [true, "B", "ARIP won on tie-break (2-2)"]);
    assert.deepStrictEqual([await row("IIIM"), await row("ARIP")], [[1, 0, 1, 0, 0], [1, 1, 0, 0, 2]]);
    for (let i = 0; i < 2; i++) assert.strictEqual((await act(s1, first, { id: newId(), type: "undo" })).ok, true);
    assert.strictEqual((await act(s1, first, { id: newId(), type: "finish" })).ok, true);

    // practice: does not count; the admin can switch it, also after scoring; an old page that does not send it changes nothing
    const pr = await make({ practice: true, stage: "final" });
    await win(pr);
    assert.deepStrictEqual(await row("IIIM"), [1, 1, 0, 0, 2]);
    assert.strictEqual((await getJson("/api/match/" + pr)).body.formatLabel, "Practice");
    assert.strictEqual((await send("PUT", "/matches/" + pr, { ...base, stage: "final" })).status, 200);
    assert.deepStrictEqual(await row("IIIM"), [1, 1, 0, 0, 2], "still practice");
    assert.strictEqual((await send("PUT", "/matches/" + pr, { ...base, stage: "final", practice: false })).status, 200);
    assert.deepStrictEqual(await row("IIIM"), [2, 2, 0, 0, 4], "now it counts (a final counts too)");
    assert.strictEqual((await send("POST", "/matches", { ...base, practice: "yes" })).status, 400);

    // correction: the difference is kept, a later match is added to it
    const fix = { table: T, team: "IIIM", won: -1, lost: 1, drawn: 0, reason: "wrong winner" };
    assert.strictEqual((await send("PUT", "/points", { ...fix, reason: " " })).status, 400, "a reason is needed");
    assert.strictEqual((await send("PUT", "/points", { ...fix, won: -3 })).status, 400, "never below 0");
    assert.strictEqual((await send("PUT", "/points", { ...fix, won: 1.5 })).status, 400);
    assert.strictEqual((await send("PUT", "/points", { ...fix, table: "Nope" })).status, 404);
    assert.strictEqual((await send("PUT", "/points", { ...fix, team: "Nope" })).status, 404);
    const r = await send("PUT", "/points", fix);
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.deepStrictEqual(await row("IIIM"), [2, 1, 1, 0, 2]);
    await win(await make({}));
    assert.deepStrictEqual(await row("IIIM"), [3, 2, 1, 0, 4], "a later win is added to the correction");
    const pub = await getJson("/api/standings");
    const mine = pub.body.competitions.find((x) => x.name === T);
    assert.strictEqual(mine.rows.length, 16);
    assert.ok(!JSON.stringify(pub.body).includes("wrong winner"), "students never see the reason");
    assert.strictEqual((await send("PUT", "/points", { ...fix, won: 0, lost: 0 })).status, 200);
    assert.deepStrictEqual(await row("IIIM"), [3, 3, 0, 0, 6], "correction removed");

    // medals: only the admin sets them; they replace the old ones, one team = one medal, points stay the same
    const md = { table: T, gold: "ARIP", silver: "IIIM", bronze: "" };
    const signs = async () => Object.fromEntries((await getJson("/api/standings")).body.competitions.find((x) => x.name === T).rows.filter((x) => x.medal).map((x) => [x.medal, x.team]));
    assert.deepStrictEqual(await signs(), {}, "never by itself");
    assert.strictEqual((await send("PUT", "/medals", md)).status, 200);
    assert.deepStrictEqual(await signs(), { gold: "ARIP", silver: "IIIM" });
    assert.deepStrictEqual(await row("IIIM"), [3, 3, 0, 0, 6]);
    for (const [change, status] of [[{ silver: "ARIP" }, 400], [{ bronze: undefined }, 400], [{ gold: "Nope" }, 404], [{ table: "Nope" }, 404], [{ table: "Table Tennis (Boys)" }, 404]]) {
      assert.strictEqual((await send("PUT", "/medals", { ...md, ...change })).status, status, JSON.stringify(change));
    }
    assert.deepStrictEqual(await signs(), { gold: "ARIP", silver: "IIIM" }, "a refused save changes nothing");
    assert.strictEqual((await send("PUT", "/medals", { ...md, gold: "IIIM", silver: "ARIP" })).status, 200, "swap");
    assert.deepStrictEqual(await signs(), { gold: "IIIM", silver: "ARIP" });
    const both = await Promise.all([send("PUT", "/medals", md), send("PUT", "/medals", { ...md, gold: "CHRF" })]);
    assert.deepStrictEqual(both.map((x) => x.status), [200, 200], "two admins at the same time");
    assert.ok([401, 403].includes((await send("PUT", "/medals", md, (await login("it_scorer1")).body.token)).status), "not a scorer");
    assert.strictEqual((await send("PUT", "/medals", { table: T, gold: "", silver: "", bronze: "" })).status, 200);
    assert.deepStrictEqual(await signs(), {}, "all taken away");

    // migration 016: a planned faculty volleyball match made with the old rule gets sets to 15; a started one keeps 25
    const vbId = await make({ sport: "volleyball", competition: "" });
    const old = JSON.stringify({ bestOf: 3, setPoints: 25, decidingPoints: 25, winBy: 2 });
    const sql = require("fs").readFileSync(require("path").join(__dirname, "migrations", "016_faculty_volleyball.sql"), "utf8");
    const setPoints = async () => { await pool.query(sql); return (await pool.query("SELECT config FROM matches WHERE id = $1", [vbId])).rows[0].config.setPoints; };
    await pool.query("UPDATE matches SET config = $2 WHERE id = $1", [vbId, old]);
    assert.strictEqual(await setPoints(), 15);
    await pool.query("UPDATE matches SET config = $2 WHERE id = $1", [vbId, old]);
    assert.strictEqual((await act(s1, vbId, point("A", 1))).ok, true);
    assert.strictEqual(await setPoints(), 25);
    assert.strictEqual((await send("PUT", "/matches/" + vbId, { ...base, sport: "volleyball", competition: "", venue: "Hall" })).status, 200, "a started old match can still be edited");
    assert.strictEqual(await setPoints(), 25);

    // migration 018: a planned faculty badminton match gets the new rule (sets to 11) and keeps "doubles"; a started one keeps 15
    const fbd = { ...base, sport: "badminton", competition: "", teamA: "CHRF", teamB: "DEPSTAR" };
    const bdId = await make(fbd);
    const bdSql = require("fs").readFileSync(require("path").join(__dirname, "migrations", "018_faculty_badminton.sql"), "utf8");
    const bdConfig = async () => (await pool.query("SELECT config FROM matches WHERE id = $1", [bdId])).rows[0].config;
    const old15 = { bestOf: 3, gamePoints: 15, winBy: 2, cap: 21, doubles: true };
    const new11 = { bestOf: 3, gamePoints: 11, winBy: 2, cap: 21, openEnd: true };
    assert.deepStrictEqual(await bdConfig(), new11);
    await pool.query("UPDATE matches SET config = $2 WHERE id = $1", [bdId, JSON.stringify(old15)]);
    for (let i = 0; i < 2; i++) await pool.query(bdSql);
    assert.deepStrictEqual(await bdConfig(), { ...new11, doubles: true });
    await pool.query("UPDATE matches SET config = $2 WHERE id = $1", [bdId, JSON.stringify(old15)]);
    assert.strictEqual((await act(s1, bdId, { id: newId(), type: "toss", data: { server: "A" } })).ok, true);
    await pool.query(bdSql);
    assert.deepStrictEqual(await bdConfig(), old15, "started: not changed");
    assert.strictEqual((await send("PUT", "/matches/" + bdId, { ...fbd, doubles: true, venue: "Hall" })).status, 200, "a started old match can still be edited");
    assert.deepStrictEqual(await bdConfig(), old15);
    assert.strictEqual((await send("PUT", "/matches/" + bdId, { ...fbd, category: "girls", teamA: "IIIM", teamB: "ARIP" })).status, 200, "same points: fine");

    // a name that is not one of the 17: reported, not counted
    const bad = await make({ teamA: "CSE Dept" });
    const p = (await send("GET", "/points")).body;
    assert.ok(p.notCounted.some((x) => x.id === bad));
    assert.ok((await send("GET", "/overview")).body.matches.find((m) => m.id === bad).teamProblem.includes("CSE Dept"));

    // admins only
    const st = (await login("it_scorer1")).body.token;
    for (const [me, body] of [["GET", undefined], ["PUT", fix]]) assert.ok([401, 403].includes((await send(me, "/points", body, st)).status));
  } finally {
    await pool.query("DELETE FROM medals WHERE table_name = $1", [T]);
    await pool.query("DELETE FROM points_corrections WHERE table_name = $1", [T]);
    for (const id of ids) await send("DELETE", "/matches/" + id, { confirm: "DELETE" });
  }
});

test("9h. handball: no migration needed, entry times reach the engine (2-min countdown), warning limit -> 2 min, extra time, shootout", async () => {
  const match = "it-" + RUN + "-hb";
  await pool.query("INSERT INTO matches (id, name, sport, config) VALUES ($1, 'Integration hb', 'handball', $2)",
    [match, JSON.stringify({ halfMinutes: 15, players: 7, knockout: true })]);
  await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ('it_scorer1', $1)", [match]);
  const s1 = await scorer("it_scorer1");
  const send = (type, data) => act(s1, match, { id: newId(), type, ...(data ? { data } : {}) });
  const ok = (a, what) => assert.strictEqual(a.ok, true, what + " must be accepted by the database: " + JSON.stringify(a));

  let a = await send("start");
  assert.deepStrictEqual([a.ok, a.error], [false, "press THROW-OFF to start"]);
  a = await send("goal", { team: "A" });
  assert.deepStrictEqual([a.ok, a.error], [false, "tap THROW-OFF first"]);
  ok(await send("period_start", { period: 1 }), "throw-off");
  ok(await send("goal", { team: "A", junk: 1 }), "goal");
  ok(await send("card", { team: "B", color: "yellow", shirt: 5, name: " Ravi " }), "warning");
  a = await send("card", { team: "B", color: "yellow", shirt: 5 });
  ok(a, "2nd warning");
  assert.deepStrictEqual(a.state.cards.map((c) => c.kind), ["yellow", "two_min"], "the 2nd warning of a player counts as 2 min");
  assert.strictEqual(a.state.onCourtB, 6);
  const left = a.state.suspensions[0].leftMs;
  assert.ok(left > 100000 && left <= 120000, "the countdown uses the real entry times (left " + left + " ms)");
  assert.strictEqual(a.state.clockRunning, true);
  assert.ok(Math.abs(a.state.clockAt - Date.now()) < 60000, "clockAt is the server time of the newest entry");
  const stored = await pool.query("SELECT data FROM events WHERE match_id = $1 AND type IN ('goal', 'card') ORDER BY seq", [match]);
  assert.deepStrictEqual(stored.rows.map((r) => r.data), [{ team: "A" }, { team: "B", color: "yellow", shirt: 5, name: "Ravi" },
    { team: "B", color: "yellow", shirt: 5 }], "cleaned: junk dropped, name trimmed");
  ok(await send("goal", { team: "B" }), "goal B");
  a = await send("end_period", { period: 1 });
  ok(a, "end half 1");
  // the card rows were read back from the database (SELECT ... created_at): the countdown stops at half time
  assert.deepStrictEqual([a.state.clockRunning, a.state.suspensions.length], [false, 1], "half time: the countdown is stopped");
  a = await send("end_period", { period: 1 });
  assert.deepStrictEqual([a.ok, a.error], [false, "1st half has already ended"]);
  ok(await send("period_start", { period: 2 }), "throw-off 2");
  a = await send("end_period", { period: 2 });
  assert.deepStrictEqual([a.state.status, a.state.breakNow], ["live", { kind: "full_time" }], "level knockout: extra time next");
  ok(await send("period_start", { period: 3 }), "extra time");
  a = await send("end_period", { period: 3 });
  assert.strictEqual(a.state.needsShootout, true);
  ok(await send("shootout_start", { first: "A" }), "shootout");
  ok(await send("kick", { team: "A", outcome: "missed" }), "shot 1");
  a = await send("kick", { team: "A", outcome: "scored" });
  assert.deepStrictEqual([a.ok, a.error], [false, "it is Team B's shot"]);
  ok(await send("kick", { team: "B", outcome: "scored" }), "shot 2");
  ok(await send("kick", { team: "A", outcome: "saved" }), "shot 3");
  a = await send("kick", { team: "B", outcome: "scored" });
  assert.deepStrictEqual([a.state.status, a.state.shootout.kicks], ["live", 5], "5 shots each: 2-0 after 2 is not decided");
  ok(await send("kick", { team: "A", outcome: "missed" }), "shot 5");
  a = await send("kick", { team: "B", outcome: "scored" });
  assert.deepStrictEqual([a.state.status, a.state.winner, a.state.ended], ["finished", "B", "shootout"]);
});

test("9g3. badminton team match: made by the admin, 3 small matches in one, END SET, names per match, points table", async () => {
  const adminToken = (await login("it_admin")).body.token, scorerToken = (await login("it_scorer1")).body.token;
  const s1 = await scorer("it_scorer1");
  const body = { sport: "badminton", category: "male_faculty", stage: "group", teamA: "CHRF", teamB: "DEPSTAR", team: true, scorers: ["it_scorer1"] };
  const adm = (method, path, b) => fetch(baseUrl + "/api/admin" + path, { method, headers: { Authorization: "Bearer " + adminToken, "Content-Type": "application/json" }, body: b && JSON.stringify(b) });
  const made = await (await adm("POST", "/matches", body)).json();
  assert.strictEqual(made.ok, true, JSON.stringify(made));
  const id = made.id;
  const send = (type, data, team) => act(s1, id, { id: newId(), type, team, value: team ? 1 : undefined, data });
  const ok = (a, what) => { assert.strictEqual(a.ok, true, what + ": " + a.error); return a.state; };
  const points = async (t, n) => { let st; for (let i = 0; i < n; i++) st = ok(await send("point", undefined, t), "point"); return st; };
  ok(await send("toss", { server: "A", match: 1 }), "serve");
  await points("A", 11);
  await points("B", 11);
  for (let i = 0; i < 10; i++) { await points("A", 1); await points("B", 1); }
  let st = await points("A", 1);
  assert.deepStrictEqual([st.pointsA, st.canEndGame, st.tie.current], [11, true, 1], "11-10 goes on");
  st = ok(await send("end_period", { period: 3, winner: "A", match: 1 }), "END SET");
  assert.deepStrictEqual([st.tie.current, st.tie.winsA, st.tie.matches[0].games], [2, 1, [[11, 0], [0, 11], [11, 10]]]);
  let a = await send("end_period", { period: 3, winner: "A", match: 1 });
  assert.strictEqual(a.error, "that was for match 1, now it is match 2");
  // names: one row per small match; an older version or a wrong number of rows is refused
  const names = (method, b) => fetch(baseUrl + "/api/match/" + id + "/players", { method, headers: { Authorization: "Bearer " + scorerToken, "Content-Type": "application/json" }, body: b && JSON.stringify(b) });
  let p = await (await names("GET")).json();
  assert.deepStrictEqual([p.enabled, p.tie, p.players.tie.length], [false, ["S", "S", "S"], 3]);
  const tie = [{ A: [" Rahul  Shah "], B: ["Amit"] }, { A: [""], B: [] }, { A: [], B: [] }];
  assert.strictEqual((await names("PUT", { A: "x", B: "y", version: p.version })).status, 400);
  assert.strictEqual((await names("PUT", { tie: [{ A: ["a", "b"], B: [] }, tie[1], tie[2]], version: p.version })).status, 400, "singles: one name");
  assert.strictEqual((await names("PUT", { tie, version: p.version })).status, 200);
  assert.strictEqual((await names("PUT", { tie, version: p.version })).status, 409);
  const meta = await (await fetch(baseUrl + "/api/match/" + id)).json();
  assert.deepStrictEqual([meta.formatLabel, meta.players.tie[0]], ["Team match", { A: ["Rahul Shah"], B: ["Amit"] }]);
  // started: the kind of match cannot change, the rest can
  assert.strictEqual((await adm("PUT", "/matches/" + id, { ...body, team: false })).status, 409);
  assert.strictEqual((await adm("PUT", "/matches/" + id, { ...body, venue: "Hall 2" })).status, 200);
  const row = async (team) => { const t = (await (await adm("GET", "/points")).json()).tables.find((x) => x.name === "Badminton (Male Faculty)"); const r = t.rows.find((x) => x.team === team); return [r.played, r.singles, r.points]; };
  const before = await row("CHRF");
  st = ok(await send("finish", { winner: "A", match: 2 }), "walkover of match 2");
  assert.deepStrictEqual([st.status, st.resultText, st.tie.matches[2].status], ["finished", "CHRF won 2-0", "not_played"]);
  await adm("PUT", "/matches/" + id, { ...body, venue: "Hall 3" });                  // also clears the 3 s cache of the tables
  const after = await row("CHRF");
  assert.deepStrictEqual(after.map((x, i) => x - before[i]), [2, 2, 2]);
  const home = (await (await fetch(baseUrl + "/api/home")).json()).matches.find((m) => m.id === id);
  assert.deepStrictEqual([home.scoreA, home.scoreB, home.players], ["2", "0", "Rahul Shah Amit"]);
  await adm("DELETE", "/matches/" + id, { confirm: "DELETE" });
});

test("9h2. handball group match level: DRAW or extra time; a match that ended before 2026-12-29 stays a draw", async () => {
  const match = "it-" + RUN + "-hbg";
  await pool.query("INSERT INTO matches (id, name, sport, config) VALUES ($1, 'Integration hb group', 'handball', $2)",
    [match, JSON.stringify({ halfMinutes: 15, players: 7, knockout: false })]);
  await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ('it_scorer1', $1)", [match]);
  const s1 = await scorer("it_scorer1");
  const send = (type, data) => act(s1, match, { id: newId(), type, data });
  let a;
  for (const [t, p] of [["period_start", 1], ["end_period", 1], ["period_start", 2], ["end_period", 2]]) a = await send(t, { period: p });
  assert.deepStrictEqual([a.ok, a.state.status, a.state.canDraw], [true, "live", true]);
  a = await send("finish", { winner: "draw" });
  assert.deepStrictEqual([a.ok, a.state.winner, a.state.ended], [true, "draw", "draw"]);
  // an entry as the old code stored it (no "ask"): the match stays the draw it was
  await pool.query("UPDATE events SET data = '{\"period\": 2}' WHERE match_id = $1 AND type = 'end_period' AND data->>'period' = '2'", [match]);
  await pool.query("DELETE FROM events WHERE match_id = $1 AND type = 'finish'", [match]);
  const rows = (await pool.query("SELECT seq, type, data, created_at FROM events WHERE match_id = $1 ORDER BY seq", [match])).rows;
  assert.strictEqual(require("./engines").getEngine("handball").compute(rows, { config: { knockout: false } }).winner, "draw");
});

test("9i. frisbee: no migration needed (break = timeout), START 1ST HALF, timeout countdown from entry times, time up, cap", async () => {
  const match = "it-" + RUN + "-fr";
  await pool.query("INSERT INTO matches (id, name, sport, config) VALUES ($1, 'Integration fr', 'frisbee', $2)",
    [match, JSON.stringify({ cap: 9, players: 7 })]);
  await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ('it_scorer1', $1)", [match]);
  const s1 = await scorer("it_scorer1");
  const send = (type, data) => act(s1, match, { id: newId(), type, ...(data ? { data } : {}) });
  const ok = (a, what) => assert.strictEqual(a.ok, true, what + " must be accepted by the database: " + JSON.stringify(a));

  let a = await send("start");
  assert.deepStrictEqual([a.ok, a.error], [false, "press START 1ST HALF to start"]);
  a = await send("goal", { team: "A" });
  assert.deepStrictEqual([a.ok, a.error], [false, "tap START 1ST HALF first"]);
  ok(await send("period_start", { period: 1 }), "start half 1");
  ok(await send("goal", { team: "A", junk: 1 }), "goal");
  a = await send("break", { team: "B", kind: "x" });
  ok(a, "timeout");
  const left = a.state.timeout.leftMs;
  assert.ok(left > 100000 && left <= 120000, "the countdown uses the real entry times (left " + left + " ms)");
  assert.ok(Math.abs(a.state.clockAt - Date.now()) < 60000, "clockAt is the server time of the newest entry");
  a = await send("break", { team: "B" });
  assert.deepStrictEqual([a.ok, a.error], [false, "Team B already used its timeout this half"]);
  const stored = await pool.query("SELECT data FROM events WHERE match_id = $1 AND type IN ('goal', 'break') ORDER BY seq", [match]);
  assert.deepStrictEqual(stored.rows.map((r) => r.data), [{ team: "A" }, { team: "B" }], "cleaned: junk dropped");
  ok(await send("end_period", { period: 1 }), "half time");
  ok(await send("period_start", { period: 2 }), "start half 2");
  a = await send("end_period", { period: 2 });
  ok(a, "time up");
  assert.deepStrictEqual([a.state.timeUp, a.state.target, a.state.status], [true, 2, "live"], "1-0 at time up: first to 2");
  ok(await send("goal", { team: "B" }), "goal B");
  a = await send("goal", { team: "B" });
  assert.deepStrictEqual([a.state.status, a.state.winner, a.state.resultText], ["finished", "B", "Team B won 2-1"]);
});

test("9j. cricket Super Over: migration 013 sets knockout from the stage (safe twice); tie -> Super Over -> winner; knockout abandon", async () => {
  const fs = require("fs"), path = require("path");
  const sql = fs.readFileSync(path.join(__dirname, "migrations", "013_cricket_knockout.sql"), "utf8");
  const old = { overs: 1, players: 4, firstBatting: "A", freeHit: true };       // a match made before the Super Over
  const ko = "it-" + RUN + "-crko", grp = "it-" + RUN + "-crgr", done = "it-" + RUN + "-crset", ab = "it-" + RUN + "-crab";
  const ids = [ko, grp, done, ab];
  try {
    await pool.query("INSERT INTO matches (id, name, sport, config, stage) VALUES ($1, 'it ko', 'cricket', $2, 'semi_final')", [ko, JSON.stringify(old)]);
    await pool.query("INSERT INTO matches (id, name, sport, config, stage) VALUES ($1, 'it grp', 'cricket', $2, 'group')", [grp, JSON.stringify(old)]);
    await pool.query("INSERT INTO matches (id, name, sport, config, stage) VALUES ($1, 'it set', 'cricket', $2, 'final')",
      [done, JSON.stringify({ ...old, knockout: false })]);                       // already has the key: not touched
    await pool.query("INSERT INTO matches (id, name, sport, config, stage) VALUES ($1, 'it ab', 'cricket', $2, 'final')",
      [ab, JSON.stringify({ ...old, knockout: true })]);
    await pool.query(sql);
    await pool.query(sql);                                                        // safe to run twice
    const cfg = async (id) => (await pool.query("SELECT config FROM matches WHERE id = $1", [id])).rows[0].config;
    assert.deepStrictEqual(await cfg(ko), { ...old, knockout: true }, "semi final -> knockout");
    assert.deepStrictEqual(await cfg(grp), { ...old, knockout: false }, "group -> no knockout");
    assert.deepStrictEqual(await cfg(done), { ...old, knockout: false }, "a match that has the key keeps it");

    // the server: a tied semi final goes to a Super Over and ends with a winner
    for (const id of [ko, ab]) await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ('it_scorer1', $1)", [id]);
    const s1 = await scorer("it_scorer1");
    const send = (match, type, data) => act(s1, match, { id: newId(), type, ...(data ? { data } : {}) });
    const ok = (a, what) => assert.strictEqual(a.ok, true, what + ": " + JSON.stringify(a));
    ok(await send(ko, "toss", { winner: "A", choice: "bat" }), "toss");
    let a;
    for (let i = 0; i < 12; i++) { a = await send(ko, "ball", { runs: 1, extra: null }); ok(a, "ball " + i); }
    assert.deepStrictEqual([a.state.status, a.state.mainTied, a.state.superOver.number, a.state.superOver.innings[0].battingTeam],
      ["live", true, 1, "B"], "tied: Super Over, the team that batted second bats first");
    ok(await send(ko, "ball", { runs: 2, extra: null }), "super over ball");
    ok(await send(ko, "end_innings"), "end super over innings");
    a = await send(ko, "ball", { runs: 4, extra: null });
    assert.deepStrictEqual([a.state.status, a.state.winner, a.state.resultText], ["finished", "A", "Team A won the Super Over (match tied 6-6)"]);

    // abandoned knockout match: refused without a winner; stored with the cleaned winner + reason
    a = await send(ab, "finish");
    assert.deepStrictEqual([a.ok, a.error], [false, "knockout match: choose the winner and the reason (toss or college decision)"]);
    a = await send(ab, "finish", { winner: "B", reason: "toss", junk: 1 });
    assert.deepStrictEqual([a.ok, a.state.winner, a.state.resultText], [true, "B", "Match abandoned. Team B won (toss)"]);
    const stored = await pool.query("SELECT data FROM events WHERE match_id = $1", [ab]);
    assert.deepStrictEqual(stored.rows.map((r) => r.data), [{ winner: "B", reason: "toss" }], "cleaned: junk dropped");
  } finally {
    for (const id of ids) {
      await pool.query("DELETE FROM events WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM matches WHERE id = $1", [id]);
    }
  }
});

test("9k. team players (migration 014): who may read/save, live message to viewers, version check, bad lists, admin edit keeps them", async () => {
  const match = "it-" + RUN + "-players";
  const bd = "it-" + RUN + "-players-bd";
  await pool.query("INSERT INTO matches (id, name, sport, team_a, team_b) VALUES ($1, 'Integration players', 'simple', 'CSE', 'IT')", [match]);
  await pool.query("INSERT INTO matches (id, name, sport, team_a, team_b) VALUES ($1, 'Integration badminton', 'badminton', 'Asha', 'Riya')", [bd]);
  for (const id of [match, bd]) await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ('it_scorer1', $1)", [id]);
  try {
    const t1 = (await login("it_scorer1")).body.token;
    const tOut = (await login("it_outsider")).body.token;
    const tAdm = (await login("it_admin")).body.token;
    const put = async (id, body, token) => {
      const res = await fetch(baseUrl + "/api/match/" + id + "/players", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
        body: JSON.stringify(body),
      });
      return { status: res.status, headers: res.headers, body: await res.json() };
    };
    const stored = async () => (await pool.query("SELECT players, players_version FROM matches WHERE id = $1", [match])).rows[0];

    // a new match: empty lists everywhere (migration 014 default)
    assert.deepStrictEqual([(await getJson("/api/match/" + match)).body.players, (await getJson("/api/match/" + match)).body.playersVersion], [{ A: [], B: [] }, 0]);
    const g = await getJson("/api/match/" + match + "/players", t1);
    assert.strictEqual(g.status, 200, JSON.stringify(g.body));
    assert.strictEqual(g.headers.get("cache-control"), "no-store");
    assert.deepStrictEqual(g.body, { enabled: true, players: { A: [], B: [] }, version: 0 });

    // who may read and save: the assigned scorer and an admin only
    assert.strictEqual((await getJson("/api/match/" + match + "/players")).status, 401);
    assert.strictEqual((await getJson("/api/match/" + match + "/players", tOut)).status, 403);
    assert.strictEqual((await put(match, { A: "x", B: "", version: 0 })).status, 401);
    assert.strictEqual((await put(match, { A: "x", B: "", version: 0 }, tOut)).status, 403);
    assert.strictEqual((await put("BAD_ID", { A: "x", B: "", version: 0 }, t1)).status, 404);
    assert.strictEqual((await put("it-" + RUN + "-nope", { A: "x", B: "", version: 0 }, t1)).status, 403, "unknown match, scorer");
    assert.strictEqual((await put("it-" + RUN + "-nope", { A: "x", B: "", version: 0 }, tAdm)).status, 404, "unknown match, admin");
    assert.strictEqual((await stored()).players_version, 0, "nothing saved by the refused tries");

    // the scorer saves: stored, answered, and every open match page gets it at once
    const v = await viewer(match);
    const live = new Promise((resolve) => v.socket.once("players:update", resolve));
    const s1 = await put(match, { A: "7 Rahul Sharma\n<script>alert(1)</script>\n", B: "Amit", version: 0 }, t1);
    assert.strictEqual(s1.status, 200, JSON.stringify(s1.body));
    const want = { A: [{ shirt: 7, name: "Rahul Sharma" }, { shirt: null, name: "<script>alert(1)</script>" }], B: [{ shirt: null, name: "Amit" }] };
    assert.deepStrictEqual(s1.body, { ok: true, players: want, version: 1 });
    assert.deepStrictEqual(await live, { matchId: match, players: want, version: 1 });
    assert.strictEqual(v.updates.length, 0, "no score:update for a players save (the score packet is unchanged)");
    assert.deepStrictEqual((await stored()).players, want);
    const meta = (await getJson("/api/match/" + match)).body;
    assert.deepStrictEqual([meta.players, meta.playersVersion], [want, 1], "the 10 s match cache was cleared");
    assert.ok(serverLog.some((l) => l.includes("players saved: it_scorer1 " + match + " 2+1")), "who/which/how many is logged");
    assert.ok(!serverLog.some((l) => l.includes("Rahul Sharma")), "names are never logged");

    // a second phone that still has version 0 cannot overwrite the newer list
    const old = await put(match, { A: "Someone", B: "", version: 0 }, tAdm);
    assert.strictEqual(old.status, 409, JSON.stringify(old.body));
    assert.match(old.body.error, /someone else changed the players/);
    assert.deepStrictEqual((await stored()).players, want);

    // bad lists: a clear message with the team name, nothing saved
    const b1 = await put(match, { A: "7 Rahul", B: "0 Amit", version: 1 }, t1);
    assert.deepStrictEqual([b1.status, b1.body.error], [400, "IT line 1: shirt number must be 1 to 999"]);
    const b2 = await put(match, { A: "7 a\n7 b", B: "", version: 1 }, t1);
    assert.deepStrictEqual([b2.status, b2.body.error], [400, "CSE: shirt 7 is used twice (line 1 and line 2)"]);
    for (const body of [{ A: "x", B: "" }, { A: "x", B: "", version: "1" }, { A: "x", B: "", version: -1 }, { A: ["x"], B: "", version: 1 }]) {
      assert.strictEqual((await put(match, body, t1)).status, 400, JSON.stringify(body));
    }
    assert.strictEqual((await stored()).players_version, 1, "nothing saved by the bad tries");

    // no lock: scoring has started, the admin still fixes a name; an empty list clears a team
    assert.strictEqual((await act(await scorer("it_scorer1"), match, point("A", 1))).ok, true);
    const a = await put(match, { A: "7 Rahul Sharma", B: "", version: 1 }, tAdm);
    assert.deepStrictEqual([a.status, a.body.version], [200, 2], JSON.stringify(a.body));

    // the admin "edit match" save does not wipe the players
    const edit = await fetch(baseUrl + "/api/admin/matches/" + match, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + tAdm },
      body: JSON.stringify({ sport: "simple", name: "Integration players renamed", teamA: "CSE", teamB: "IT", scorers: ["it_scorer1"] }),
    });
    assert.strictEqual(edit.status, 200, await edit.text());
    assert.deepStrictEqual((await stored()).players, { A: [{ shirt: 7, name: "Rahul Sharma" }], B: [] });
    assert.strictEqual((await stored()).players_version, 2);

    // badminton (singles): no players box, a save is refused, the match page sends empty lists
    assert.deepStrictEqual((await getJson("/api/match/" + bd + "/players", t1)).body.enabled, false);
    const nb = await put(bd, { A: "Asha", B: "", version: 0 }, t1);
    assert.deepStrictEqual([nb.status, nb.body.error], [400, "this sport has no team players"]);
    assert.deepStrictEqual((await getJson("/api/match/" + bd)).body.players, { A: [], B: [] });
  } finally {
    for (const id of [match, bd]) {
      await pool.query("DELETE FROM events WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM matches WHERE id = $1", [id]);
    }
  }
});

test("9l. live viewer count: admins only, student phones counted per match, scorers not counted, leaving lowers it", async () => {
  const match = await addMatch("viewers", ["it_scorer1"]);
  const adminToken = (await login("it_admin")).body.token;
  const scorerToken = (await login("it_scorer1")).body.token;
  assert.strictEqual((await getJson("/api/admin/viewers")).status, 401, "no token must be refused");
  assert.strictEqual((await getJson("/api/admin/viewers", scorerToken)).status, 403, "a scorer must be refused");

  const before = await getJson("/api/admin/viewers", adminToken);
  assert.strictEqual(before.status, 200, JSON.stringify(before.body));
  assert.strictEqual(before.headers.get("cache-control"), "no-store");
  assert.strictEqual(before.body.matches[match], undefined);

  const v1 = await viewer(match);
  const v2 = await viewer(match);
  const s1 = await scorer("it_scorer1");                           // a scorer phone in the same match room
  const joined = new Promise((resolve) => s1.once("score:update", resolve));
  s1.emit("join-match", match);
  await joined;

  const during = (await getJson("/api/admin/viewers", adminToken)).body;
  assert.strictEqual(during.matches[match], 2, "2 students, the scorer not counted: " + JSON.stringify(during));
  assert.strictEqual(during.total, before.body.total + 2);

  v1.socket.close();
  for (let i = 0; i < 50; i++) {                                   // the server notices the close within moments
    const now = (await getJson("/api/admin/viewers", adminToken)).body;
    if (now.matches[match] === 1) { assert.strictEqual(now.total, before.body.total + 1); return; }
    await sleep(50);
  }
  assert.fail("the count did not go down after a viewer left");
});

async function main() {
  const watchdog = setTimeout(() => { console.error("FAIL: integration tests took over 3 minutes"); finish(1); }, 180000);

  await waitForDb();
  const m = await runNode("migrate.js", { DATABASE_URL: DB_URL });
  if (m.code !== 0) throw new Error("migrate.js failed:\n" + m.out);
  for (const [u, role] of [["it_scorer1", "scorer"], ["it_scorer2", "scorer"], ["it_outsider", "scorer"],
                           ["it_disabled", "scorer"], ["it_admin", "admin"]]) {
    await addUser(u, role);
  }
  await startServer();

  for (const c of cases) {
    try {
      await c.fn();
      console.log("ok   " + c.name);
    } catch (e) {
      console.log("FAIL " + c.name);
      console.log("     " + (e && e.message ? e.message : e));
      console.log("---- last lines of server.js output ----");
      console.log(serverLog.slice(-25).join("\n"));
      clearTimeout(watchdog);
      return finish(1);
    }
  }
  clearTimeout(watchdog);
  console.log("All integration tests passed");
  return finish(0);
}

async function finish(code) {
  for (const s of sockets) s.close();
  if (server && server.exitCode === null) server.kill();
  await Promise.allSettled([pool.end(), admin.end()]);
  process.exit(code);
}

main().catch((e) => {
  console.error("FAIL (setup): " + (e && e.message ? e.message : e));
  if (serverLog.length) console.error(serverLog.slice(-25).join("\n"));
  finish(1);
});
