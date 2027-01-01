// Tests the REAL scorer page script (the last inline <script> of public/scorer.html) with a fake page,
// a fake socket and a controllable clock. No browser, database or network needed. Run by test.js.
const fs = require("fs"), vm = require("vm"), assert = require("assert"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "public", "scorer.html"), "utf8");
const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
const pageJs = blocks[blocks.length - 1][1];
const ttResultJs = fs.readFileSync(path.join(__dirname, "public", "js", "tt-result.js"), "utf8");
const queueJs = fs.readFileSync(path.join(__dirname, "public", "queue.js"), "utf8");

function makeWorld({ storageBlocked = false, preset = {}, fetchFn = null } = {}) {
  let clock = 1_000_000;
  const timers = []; let tid = 0;
  const els = {};
  const el = (id) => els[id] || (els[id] = mkEl(id));
  function mkEl(id) {
    const e = { id, style: {}, className: "", value: "", disabled: false, children: [], options: [] };
    let text = "";
    Object.defineProperty(e, "textContent", { get: () => text, set: (v) => { text = String(v); e.children = []; } });
    Object.defineProperty(e, "innerHTML", { set: () => { text = ""; e.children = []; e.options = []; e.value = ""; } });
    e.appendChild = (c) => { e.children.push(c); if (id === "match") { e.options.push(c); if (!e.value) e.value = c.value; } };
    e.all = () => [text, ...e.children.map((c) => c.textContent)].join(" ");
    return e;
  }
  const store = {};
  Object.assign(store, preset);
  const localStorage = storageBlocked
    ? { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() {} }
    : { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const handlers = {}, sent = [], plainEmits = [];
  const socket = {
    connected: false,
    on: (ev, fn) => { handlers[ev] = fn; },
    emit: (...a) => plainEmits.push(a),
    timeout: () => ({ emit: (ev, payload, cb) => sent.push({ ev, payload, cb }) }),
    disconnect: () => {},
  };
  let confirmAnswer = true; const confirms = [];
  class FakeDate extends Date { static now() { return clock; } }
  const ctx = {
    document: { getElementById: el, createElement: () => mkEl("new") },
    io: () => socket,
    confirm: (m) => { confirms.push(m); return confirmAnswer; },
    fetch: fetchFn || (async (url) => url === "/login"
      ? { status: 200, ok: true, json: async () => ({ token: "t", username: "rahul", role: "scorer", matches: [{ id: "m1", name: "Match 1" }] }) }
      : { status: 200, ok: true, json: async () => [{ id: "m1", name: "Match 1" }] }),
    setTimeout: (fn, ms) => { timers.push({ id: ++tid, fn, at: clock + ms, ms, interval: false }); return tid; },
    clearTimeout: (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
    setInterval: (fn, ms) => { timers.push({ id: ++tid, fn, at: clock + ms, ms, interval: true }); return tid; },
    clearInterval: (id) => ctx.clearTimeout(id),
    Date: FakeDate, Math, JSON, Object, Array, String, Number, console, Promise, Error,
  };
  ctx.window = ctx; ctx.localStorage = localStorage;
  vm.createContext(ctx);
  vm.runInContext(queueJs, ctx);
  vm.runInContext(ttResultJs, ctx);
  vm.runInContext(pageJs, ctx);
  return {
    ctx, el, store, sent, plainEmits, timers, confirms,
    get clock() { return clock; },
    advance(ms) { clock += ms; },
    setConfirm(v) { confirmAnswer = v; },
    connect() { socket.connected = true; handlers.connect(); },
    disconnect() { socket.connected = false; handlers.disconnect && handlers.disconnect(); },
    fireRetry() { const t = timers.filter((x) => !x.interval).sort((a, b) => a.at - b.at)[0]; assert.ok(t, "a retry is scheduled"); clock = Math.max(clock, t.at); ctx.clearTimeout(t.id); t.fn(); return t.ms; },
    retryPending() { return timers.some((x) => !x.interval); },
    ack(res) { const s = sent.shift(); assert.ok(s, "something was sent"); s.cb(res === "TIMEOUT" ? new Error("timeout") : null, res === "TIMEOUT" ? undefined : res); return s.payload; },
    render() { ctx.render(); },
    serverSays(ev, data) { handlers[ev](data); },     // a socket message from the server
  };
}

const session = JSON.stringify({ token: "t", username: "rahul", role: "scorer", matches: [{ id: "m1", name: "Match 1" }] });
const ok = () => {};   // silent on success; an assert throws on failure

module.exports = async function runScorerPageTests() {

// ---- 1. normal send, no answer, backoff, same id, taps do not jump the wait ----
{
  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  assert.strictEqual(w.el("pending").textContent, "All entries sent");
  w.ctx.act("point", "A", 1);
  assert.strictEqual(w.sent.length, 1);
  assert.strictEqual(w.el("pending").textContent, "1 entry waiting to be sent");
  assert.deepStrictEqual(Object.keys(w.sent[0].payload).sort(), ["data", "id", "matchId", "team", "type", "value"]);
  const first = w.ack("TIMEOUT");
  assert.ok(w.retryPending(), "retry scheduled after no answer");
  w.ctx.act("point", "A", 1);                       // a second tap while waiting
  assert.strictEqual(w.sent.length, 0, "a new tap does not jump the waiting time");
  assert.strictEqual(w.el("pending").textContent, "2 entries waiting to be sent");
  const d1 = w.fireRetry();
  assert.ok(d1 >= 2000 && d1 <= 2400, "first wait about 2 s (" + d1 + ")");
  assert.strictEqual(w.sent[0].payload.id, first.id, "retry uses the SAME id");
  w.ack("TIMEOUT");
  const d2 = w.fireRetry();
  assert.ok(d2 >= 4000 && d2 <= 4800, "second wait about 4 s (" + d2 + ")");
  w.ack({ ok: true, state: {} });
  assert.strictEqual(w.sent.length, 1, "after success the next entry goes at once");
  w.ack({ ok: true, state: {} });
  assert.strictEqual(w.el("pending").textContent, "All entries sent");
  ok("send, retry with same id, backoff 2 s then 4 s, taps wait their turn");
}

// ---- 2. rejected entry stays visible until confirmed; others continue ----
{
  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.act("point", "B", 2);
  w.ctx.act("point", "A", 1);
  w.ack({ ok: false, error: "match already finished" });
  assert.strictEqual(w.el("rejBox").style.display, "block");
  assert.ok(w.el("rejText").all().includes("NOT counted"));
  assert.ok(w.el("rejText").all().includes("Match 1: +2 for team B (match already finished)"));
  w.ack({ ok: true, state: {} });                       // the next entry was sent anyway
  w.render(); w.render();                               // later taps and screen updates do not hide it
  assert.strictEqual(w.el("rejBox").style.display, "block", "still visible after a later success");
  w.ctx.ackRejected();
  assert.strictEqual(w.el("rejBox").style.display, "none");
  ok("rejected entry listed until 'OK, I saw it'; later entries still sent");
}

// ---- 3. stuck entry: 20 server retries -> box with Skip; skip asks first and lists it ----
{
  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.act("undo");
  for (let i = 0; i < 20; i++) { w.ack({ ok: false, error: "server error", retry: true }); if (i < 19) w.fireRetry(); }
  assert.strictEqual(w.el("stuckBox").style.display, "block");
  assert.ok(w.el("stuckText").textContent.includes("cannot be sent: Match 1: UNDO"));
  w.setConfirm(false); w.ctx.skipStuck();
  assert.strictEqual(w.el("stuckBox").style.display, "block", "Cancel keeps the entry");
  w.setConfirm(true); w.ctx.skipStuck();
  assert.strictEqual(w.el("stuckBox").style.display, "none");
  assert.ok(w.el("rejText").all().includes("UNDO (skipped by the scorer"));
  ok("stuck entry: Skip asks first, then lists it as not counted");
}

// ---- 4. offline: entries wait, texts change at 30 s and 2 min, reconnect sends at once ----
{
  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect(); w.disconnect();
  assert.ok(w.el("conn").textContent.startsWith("OFFLINE"));
  w.ctx.act("point", "A", 1); w.ctx.act("point", "A", 1); w.ctx.act("point", "A", 1);
  assert.strictEqual(w.sent.length, 0, "nothing is sent while offline");
  w.advance(45000); w.render();
  assert.strictEqual(w.el("pending").textContent, "3 entries waiting. Oldest: 45 s.");
  assert.strictEqual(w.el("pending").className, "slow");
  w.advance(90000); w.render();
  assert.strictEqual(w.el("pending").textContent, "3 entries NOT sent for 2 min. Check your signal. Do not close this page.");
  assert.strictEqual(w.el("pending").className, "alarm");
  w.connect();
  assert.strictEqual(w.sent.length, 1, "back online: sending starts at once");
  w.ack({ ok: true }); w.ack({ ok: true }); w.ack({ ok: true });
  assert.strictEqual(w.el("pending").textContent, "All entries sent");
  ok("offline: entries wait; 30 s and 2 min texts; reconnect sends all");
}

// ---- 4b. top bar: the last entry (sending -> counted / NOT counted), team names, small score, menu ----
{
  const basketball = require("./engines/basketball");
  const { effectivePoints } = require("./engine");
  const st = (events) => ({ matchId: "m1", name: "Match 1", sport: "basketball", teamA: "CSE", teamB: "ECE",
    ...basketball.compute(effectivePoints(events), { config: { quarterMinutes: 7, overtimeMinutes: 5 } }), version: 1 });
  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  assert.strictEqual(w.el("lastEntry").textContent, "", "nothing entered yet: no line");
  w.ctx.showState(st([]));
  w.ctx.act("point", "A", 3);
  assert.strictEqual(w.el("lastEntry").textContent, "⏳ Sending: +3 for CSE", "real team name, no match name");
  assert.strictEqual(w.el("lastEntry").className, "waiting");
  w.ack({ ok: true });
  assert.strictEqual(w.el("lastEntry").textContent, "✓ Counted: +3 for CSE");
  assert.strictEqual(w.el("lastEntry").className, "sent");
  w.ctx.act("point", "B", 2);
  w.ack({ ok: false, error: "match already finished" });
  assert.strictEqual(w.el("lastEntry").textContent, "✗ NOT counted: +2 for ECE (see the red box)");
  assert.strictEqual(w.el("lastEntry").className, "rejected");
  w.disconnect();
  w.ctx.act("undo");
  assert.strictEqual(w.el("lastEntry").textContent, "⏳ Saved on phone, will send: UNDO", "offline wording");
  // the small score is filled in (shown only when the big score has scrolled away; no IntersectionObserver here)
  w.ctx.showState(st([{ type: "point", team: "A", value: 3 }]));
  assert.strictEqual(w.el("mini").textContent, "CSE 3 : 0 ECE");
  assert.strictEqual(w.el("mini").className, "", "not shown while the big score is on screen");
  // the score card: full names + score in the team colours; the match name heading is hidden (no double name)
  assert.strictEqual(w.el("scoreCard").style.display, "flex");
  assert.deepStrictEqual([w.el("scNameA").textContent, w.el("scA").textContent, w.el("scNameB").textContent, w.el("scB").textContent],
    ["CSE", "3", "ECE", "0"]);
  assert.strictEqual(w.el("name").style.display, "none");
  assert.strictEqual(w.el("status").className, "live");
  w.ctx.showState({ ...st([{ type: "point", team: "A", value: 3 }]), status: "finished", winner: "A", version: 2 });
  assert.strictEqual(w.el("status").className, "done");
  // cricket: no card (it keeps its own line). Before the toss its big line says "CSE vs ECE": no heading.
  const cricket = require("./engines/cricket");
  const cr = (events, started, version) => ({ matchId: "m1", name: "Match 1", sport: "cricket", teamA: "CSE", teamB: "ECE",
    ...cricket.compute(effectivePoints(events), { config: { overs: 12, players: 11 } }), started, version });
  w.ctx.showState(cr([], false, 3));
  assert.strictEqual(w.el("scoreCard").style.display, "none");
  assert.strictEqual(w.el("crBig").textContent, "CSE vs ECE");
  assert.strictEqual(w.el("name").style.display, "none", "no double name before the toss");
  assert.strictEqual(w.el("status").className, "soon");
  // after the toss the big line shows only the batting team ("ECE 0/0"): the match name heading shows again
  w.ctx.showState(cr([{ type: "toss", data: { winner: "B", choice: "bat" } }], true, 4));
  assert.strictEqual(w.el("name").style.display, "");
  // "End innings" is grey before the first ball (the server refuses it then), usable after one
  assert.strictEqual(w.el("crEndInn").disabled, true);
  w.ctx.showState(cr([{ type: "toss", data: { winner: "B", choice: "bat" } }, { type: "ball", data: { runs: 1, extra: null, wicket: null } }], true, 5));
  assert.strictEqual(w.el("crEndInn").disabled, false);
  // the menu: Log out is behind the menu button
  w.el("menuBox").style.display = "none";            // as in the page: closed at the start
  w.ctx.toggleMenu();
  assert.strictEqual(w.el("menuBox").style.display, "block");
  w.ctx.toggleMenu();
  assert.strictEqual(w.el("menuBox").style.display, "none");
  ok("top bar: last entry sending / counted / NOT counted / offline, team names, small score, menu");
}

// ---- 4c. buttons that would be refused are grey: UNDO with nothing to undo, a correction bigger than the score ----
{
  const basketball = require("./engines/basketball");
  const { effectivePoints, undoableCount } = require("./engine");
  let version = 0;
  const st = (events) => ({ matchId: "m1", name: "Match 1", sport: "basketball", teamA: "CSE", teamB: "ECE",
    ...basketball.compute(effectivePoints(events), { config: { quarterMinutes: 7, overtimeMinutes: 5 } }),
    started: effectivePoints(events).length > 0, undoable: undoableCount(events), version: ++version });
  const P = (t, v) => ({ type: "point", team: t, value: v });
  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState(st([]));
  assert.strictEqual(w.el("undo").disabled, true, "nothing to undo: grey");
  assert.deepStrictEqual([1, 2, 3].map((n) => w.el("bbFixA" + n).disabled), [true, true, true], "0 points: nothing to take away");
  w.ctx.act("point", "A", 2);                                   // waiting on the phone
  assert.strictEqual(w.el("undo").disabled, false, "a waiting entry can be undone");
  assert.deepStrictEqual([1, 2, 3].map((n) => w.el("bbFixA" + n).disabled), [false, false, false],
    "entries waiting: the score on the phone is not exact, the server decides");
  w.ctx.act("undo");
  assert.strictEqual(w.el("undo").disabled, true, "the waiting UNDO takes the waiting +2: nothing left");
  w.ack({ ok: true }); w.ack({ ok: true });
  w.ctx.showState(st([P("A", 2), { type: "undo" }, P("A", 2)]));
  assert.strictEqual(w.el("undo").disabled, false, "one entry on the server: UNDO possible");
  assert.deepStrictEqual([1, 2, 3].map((n) => w.el("bbFixA" + n).disabled), [false, false, true], "2 points: -1 and -2 only");
  assert.deepStrictEqual([1, 2, 3].map((n) => w.el("bbFixB" + n).disabled), [true, true, true]);
  w.ctx.act("undo");
  assert.strictEqual(w.el("undo").disabled, true, "a waiting UNDO uses up the server's one entry");
  w.ctx.act("undo");                                            // a tap anyway (old page, fast finger): the server refuses it
  w.ack({ ok: true });
  w.ack({ ok: false, error: "nothing to undo" });
  w.ctx.ackRejected();
  w.ctx.showState({ ...st([P("A", 2), { type: "undo" }, P("A", 2), { type: "undo" }]) });
  assert.strictEqual(w.el("undo").disabled, true);
  // an old saved state without "undoable" (before this change): UNDO stays usable, the server decides
  const old = st([]); delete old.undoable;
  w.ctx.showState(old);
  assert.strictEqual(w.el("undo").disabled, false);
  ok("UNDO grey with nothing to undo (waiting entries counted); corrections not bigger than the score");
}

// ---- 4d. END that may finish the match is waiting: the buttons wait for the server (found by scorer-all-buttons on CI:
//      +2 tapped right after END QUARTER 4, before the server's "finished" arrived -> "match already finished") ----
{
  const basketball = require("./engines/basketball");
  const kabaddi = require("./engines/kabaddi");
  const { effectivePoints } = require("./engine");
  let version = 0;
  const bb = (events) => ({ matchId: "m1", name: "Match 1", sport: "basketball", teamA: "CSE", teamB: "ECE",
    ...basketball.compute(effectivePoints(events), { config: { quarterMinutes: 7, overtimeMinutes: 5 } }), started: true, version: ++version });
  const P = (t, v) => ({ type: "point", team: t, value: v });
  const END = (n) => ({ type: "end_period", data: { period: n } });
  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState(bb([P("A", 2), END(1), END(2)]));
  w.ctx.endPeriod();                                            // END QUARTER 3: the match goes on, no waiting
  assert.deepStrictEqual([w.el("bbPlay").style.display, w.el("bbWait").style.display], ["block", "none"], "quarter 3: buttons stay");
  w.ack({ ok: true });
  w.ctx.showState(bb([P("A", 2), END(1), END(2), END(3)]));
  w.ctx.endPeriod();                                            // END QUARTER 4 with A ahead: only the server says "finished"
  assert.deepStrictEqual([w.el("bbPlay").style.display, w.el("bbWait").style.display], ["none", "block"], "quarter 4 waiting: buttons wait");
  assert.ok(w.el("bbWait").textContent.startsWith("Waiting for the server"));
  w.ack({ ok: true });
  w.ctx.showState({ ...bb([P("A", 2), END(1), END(2), END(3), END(4)]), status: "finished" });
  assert.strictEqual(w.el("bbWait").style.display, "none");
  w.ctx.showState(bb([P("A", 2), END(1), END(2), END(3)]));     // UNDO: back in quarter 4, buttons back
  assert.deepStrictEqual([w.el("bbPlay").style.display, w.el("bbWait").style.display], ["block", "none"]);

  // kabaddi: END HALF 2 waiting -> the raid form waits (tie-break or the end?)
  const kb = (events) => ({ matchId: "m1", name: "Match 1", sport: "kabaddi", teamA: "CSE", teamB: "ECE",
    ...kabaddi.compute(effectivePoints(events), { config: { halfMinutes: 15, knockout: true } }), started: true, version: ++version });
  w.ctx.showState(kb([END(1)]));
  assert.deepStrictEqual([w.el("kbPlay").style.display, w.el("kbWait").style.display], ["block", "none"]);
  w.ctx.endHalf();
  assert.deepStrictEqual([w.el("kbPlay").style.display, w.el("kbTie").style.display, w.el("kbWait").style.display], ["none", "none", "block"]);
  w.ack({ ok: true });
  w.ctx.showState(kb([END(1), END(2)]));                        // level knockout: the tie-break box comes
  assert.deepStrictEqual([w.el("kbPlay").style.display, w.el("kbTie").style.display, w.el("kbWait").style.display], ["none", "block", "none"]);
  ok("END that may finish the match: buttons wait for the server (basketball quarter 4, kabaddi half 2)");
}

// ---- 4e. football: PENALTY then UNDO -> the penalty form closes; its Cancel never sends a cancel for no penalty
//      (found with a slow network: "Penalty cancelled (no penalty is waiting)") ----
{
  const football = require("./engines/football");
  const { effectivePoints } = require("./engine");
  let version = 0;
  const fb = (events) => ({ matchId: "m1", name: "Match 1", sport: "football", teamA: "CSE", teamB: "ECE",
    ...football.compute(effectivePoints(events), { config: { halfMinutes: 15, players: 6, knockout: false } }), started: true, version: ++version });
  const KO = { type: "period_start", data: { period: 1 } };
  const PEN = { type: "penalty_start", data: { team: "B" } };
  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState(fb([KO]));
  w.ctx.fbOpen("penalty", "B");
  assert.strictEqual(w.sent.at(-1).payload.type, "penalty_start");
  w.ack({ ok: true });
  w.ctx.showState(fb([KO, PEN]));
  assert.strictEqual(w.el("fbFormCancel").textContent, "Cancel penalty (no kick)", "the penalty form is open");
  w.ctx.act("undo");
  w.ack({ ok: true });
  w.ctx.showState(fb([KO, PEN, { type: "undo" }]));             // the server took the penalty back
  w.ctx.fbCancel();                                             // a tap on the (old) Cancel: nothing to cancel
  assert.strictEqual(w.sent.length, 0, "no 'Penalty cancelled' for a penalty that is gone");
  // a real penalty: Cancel still sends the cancel
  w.ctx.fbOpen("penalty", "A");
  w.ack({ ok: true });
  w.ctx.showState(fb([KO, PEN, { type: "undo" }, { type: "penalty_start", data: { team: "A" } }]));
  w.ctx.fbCancel();
  assert.strictEqual(JSON.stringify(w.sent.at(-1).payload.data), JSON.stringify({ cancel: true }));
  w.ack({ ok: true });
  ok("football: UNDO of a penalty closes its form; Cancel only cancels a real penalty");
}

// ---- 5. reload: a new page on the same storage keeps waiting and rejected entries ----
{
  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.act("point", "A", 1); w.ack({ ok: false, error: "not allowed" });
  w.ctx.act("point", "B", 1); w.ack("TIMEOUT");
  const w2 = makeWorld({ preset: { ...w.store } });      // like pressing reload
  assert.strictEqual(w2.el("pending").textContent, "1 entry waiting to be sent");
  assert.strictEqual(w2.el("rejBox").style.display, "block");
  w2.connect();
  assert.strictEqual(w2.sent.length, 1);
  ok("reload keeps waiting and rejected entries");
}

// ---- 6. another scorer's entries; log out warning ----
{
  const neha = JSON.stringify([{ id: "n1", matchId: "m1", type: "point", team: "A", value: 1, user: "neha", firstAt: 1, tries: 0 }]);
  const w = makeWorld({ preset: { "scorer-session": session, "scorer-queue": neha } });
  w.connect();
  assert.strictEqual(w.sent.length, 0, "neha's entry is not sent under rahul's login");
  assert.strictEqual(w.el("othersBox").style.display, "block");
  assert.ok(w.el("othersText").textContent.includes("1 unsent entries from neha"));
  w.ctx.adoptOthers();
  assert.strictEqual(w.sent.length, 1, "'Send them as me' sends it");
  w.ctx.act("point", "A", 1);
  w.setConfirm(false); w.ctx.logoutClicked();
  assert.ok(w.confirms.at(-1).includes("unsent entries"), "log out warns about waiting entries");
  assert.strictEqual(w.el("app").style.display !== "none", true, "Cancel keeps the scorer logged in");
  ok("other scorer's entries wait; send-as-me works; log out warns");
}

// ---- 7. storage blocked: log in, score, and see the warning ----
const blockedTest = (async () => {
  const w = makeWorld({ storageBlocked: true });
  assert.strictEqual(w.el("loginBox").style.display, "block", "no saved session: login form");
  await w.ctx.login();
  assert.strictEqual(w.el("app").style.display, "block", "logged in although storage is blocked");
  w.connect();
  w.ctx.act("point", "A", 1);
  assert.strictEqual(w.el("storageWarn").style.display, "block", "the scorer is told not to reload");
  assert.strictEqual(w.sent.length, 1, "scoring still works (in memory)");
  w.ack({ ok: true });
  assert.strictEqual(w.el("pending").textContent, "All entries sent");
  ok("blocked storage: login and scoring work in memory, warning shown");
})();

// ---- 8. queue full: refuses the tap with a message, keeps all ----
{
  const many = JSON.stringify(Array.from({ length: 500 }, (_, i) => ({ id: "z" + i, matchId: "m1", type: "point", team: "A", value: 1, user: "rahul", firstAt: 1, tries: 0 })));
  const w = makeWorld({ preset: { "scorer-session": session, "scorer-queue": many } });
  assert.ok(w.el("pending").textContent.startsWith("50+ entries waiting. Please check the network."));
  w.ctx.act("point", "A", 1);
  assert.strictEqual(w.el("err").textContent, "Not sent: 500 entries are already waiting. Wait for the network.");
  assert.strictEqual(JSON.parse(w.store["scorer-queue"]).length, 500);
  ok("50+ warning; 500 = new tap refused with a message, nothing dropped");
}
// ---- 9. cricket toss: the toss box comes first, ball buttons after; undo brings the box back; offline ----
{
  const cricket = require("./engines/cricket");
  const { effectivePoints } = require("./engine");
  let version = 0;
  const crState = (events) => ({ matchId: "m1", name: "Match 1", sport: "cricket", teamA: "CSE", teamB: "ECE",
    ...cricket.compute(effectivePoints(events), { config: { overs: 12, players: 11 } }), version: ++version });
  const tossEv = { type: "toss", data: { winner: "B", choice: "bowl" } };
  const shown = (w, id) => w.el(id).style.display === "block";

  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState(crState([]));
  assert.ok(shown(w, "crToss"), "before the toss: the toss box shows");
  assert.ok(!shown(w, "crControls"), "before the toss: no ball buttons");
  assert.strictEqual(w.el("tossA").textContent, "CSE");
  assert.strictEqual(w.el("tossB").textContent, "ECE");
  assert.strictEqual(w.el("tossStart").disabled, true, "Start needs a winner and a choice");
  w.ctx.pickToss("winner", "B");
  assert.strictEqual(w.el("tossStart").disabled, true);
  w.ctx.pickToss("choice", "bowl");
  assert.strictEqual(w.el("tossStart").disabled, false);
  assert.strictEqual(w.el("tossSummary").textContent, "ECE won the toss and chose to bowl. CSE bats first.");

  w.setConfirm(false); w.ctx.startMatch();
  assert.strictEqual(w.sent.length, 0, "Cancel in the confirm box sends nothing");
  assert.ok(shown(w, "crToss"));
  w.setConfirm(true); w.ctx.startMatch();
  assert.ok(w.confirms.at(-1).startsWith("ECE won the toss and chose to bowl. CSE bats first."));
  assert.strictEqual(w.sent.length, 1);
  // compared as JSON: objects made inside the page's vm context have another Object prototype
  assert.strictEqual(JSON.stringify([w.sent[0].payload.type, w.sent[0].payload.data]), JSON.stringify(["toss", { winner: "B", choice: "bowl" }]));
  assert.ok(!shown(w, "crToss") && shown(w, "crControls"), "right after Start: ball buttons, without waiting for the server");
  w.ack({ ok: true });
  w.ctx.showState(crState([tossEv]));
  assert.ok(!shown(w, "crToss") && shown(w, "crControls"), "server confirms the toss: ball buttons stay");
  assert.ok(w.el("crBig").textContent.startsWith("CSE 0/0"), "CSE bats first");

  // UNDO of the toss: the server says a toss is needed again -> the box comes back, empty
  w.ctx.showState(crState([tossEv, { type: "undo" }]));
  assert.ok(shown(w, "crToss") && !shown(w, "crControls"), "toss undone: the toss box is back");
  assert.strictEqual(w.el("tossStart").disabled, true, "the old choice is not kept");

  // abandoned before the toss: neither box
  w.ctx.showState(crState([{ type: "finish" }]));
  assert.ok(!shown(w, "crToss") && !shown(w, "crControls"), "finished: no toss box, no ball buttons");
  ok("cricket toss: box first, confirm, ball buttons after, undo brings it back");

  // offline: the toss waits on the phone, but the scorer can go on (the queue sends it before the balls)
  const w2 = makeWorld({ preset: { "scorer-session": session } });
  w2.connect();
  w2.ctx.showState(crState([]));
  w2.disconnect();
  w2.ctx.pickToss("winner", "A"); w2.ctx.pickToss("choice", "bat"); w2.ctx.startMatch();
  assert.strictEqual(w2.sent.length, 0, "offline: nothing sent yet");
  assert.ok(!shown(w2, "crToss") && shown(w2, "crControls"), "offline: ball buttons anyway");
  w2.ctx.recordBall(4);
  const w3 = makeWorld({ preset: { ...w2.store } });           // reload while still offline
  w3.connect();
  assert.strictEqual(w3.sent[0].payload.type, "toss", "the toss is sent first");
  w3.ctx.showState(crState([]));                               // the server has not got it yet
  assert.ok(!shown(w3, "crToss"), "after reload: the waiting toss still counts");
  assert.ok(w3.ctx.entryText({ matchId: "m1", type: "toss", data: { winner: "A", choice: "bat" } }).endsWith("Toss: team A won, chose to bat"));
  ok("offline toss: waits in order before the balls; reload keeps it");
}

// ---- 9b. cricket Super Over (tied knockout match) + knockout abandon box (winner + reason) ----
{
  const cricket = require("./engines/cricket");
  const { effectivePoints } = require("./engine");
  let version = 0;
  const KO = { overs: 1, players: 4, firstBatting: "A", freeHit: true, knockout: true };
  const crState = (events, config = KO) => ({ matchId: "m1", name: "Match 1", sport: "cricket", teamA: "CSE", teamB: "ECE",
    ...cricket.compute(effectivePoints(events), { config }), version: ++version });
  const ball = (runs) => ({ type: "ball", data: { runs, extra: null, wicket: null } });
  const balls = (n, runs) => Array(n).fill(0).map(() => ball(runs));
  const tie = [{ type: "toss", data: { winner: "A", choice: "bat" } }, ...balls(6, 1), ...balls(6, 1)];
  const shown = (w, id) => w.el(id).style.display === "block";

  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  // the match before the tie: no banner, normal lines
  w.ctx.showState(crState(tie.slice(0, 12)));
  assert.ok(!shown(w, "crSuper"));
  assert.strictEqual(w.el("crChase").textContent, "Target 7. Need 2 from 1 balls (required rate 12.00)");

  // tied: the Super Over is shown at once, ECE (batted second) bats first, ball buttons stay
  w.ctx.showState(crState(tie));
  assert.ok(shown(w, "crSuper") && shown(w, "crControls"));
  assert.strictEqual(w.el("crSuper").textContent, "MATCH TIED · SUPER OVER");
  assert.strictEqual(w.el("crBig").textContent, "ECE 0/0");
  assert.strictEqual(w.el("crOvers").textContent, "0.0 / 1 over   2 wickets end it");
  assert.strictEqual(w.el("crChase").textContent, "");
  assert.strictEqual(w.el("crFirst").textContent, "Match tied: CSE 6/0, ECE 6/0");
  assert.strictEqual(w.el("status").textContent, "LIVE");

  // Super Over innings 2: the chase
  w.ctx.showState(crState([...tie, ball(4), { type: "end_innings" }, ball(1)]));
  assert.strictEqual(w.el("crBig").textContent, "CSE 1/0");
  assert.strictEqual(w.el("crChase").textContent, "Target 5. Need 4 from 5 balls");
  assert.strictEqual(w.el("crFirst").textContent, "Match tied: CSE 6/0, ECE 6/0 · ECE batted: 4/0 (0.1 overs)");

  // level again: Super Over 2, the first one in the summary line
  w.ctx.showState(crState([...tie, ball(4), { type: "end_innings" }, ball(4), { type: "end_innings" }]));
  assert.strictEqual(w.el("crSuper").textContent, "MATCH TIED · SUPER OVER 2");
  assert.strictEqual(w.el("crBig").textContent, "CSE 0/0", "the order swaps");
  assert.strictEqual(w.el("crFirst").textContent, "Match tied: CSE 6/0, ECE 6/0 · Super Over 1: ECE 4/0, CSE 4/0");

  // won: no more buttons, the result
  w.ctx.showState(crState([...tie, ball(4), { type: "end_innings" }, ball(6)]));
  assert.ok(!shown(w, "crControls"));
  assert.strictEqual(w.el("status").textContent, "FINISHED. Team A won the Super Over (match tied 6-6)");
  ok("cricket Super Over: banner, Super Over innings, chase, summary line, result");

  // ---- knockout: Abandon opens the box; nothing is sent until winner + reason + confirm ----
  const w2 = makeWorld({ preset: { "scorer-session": session } });
  w2.connect();
  w2.ctx.showState(crState([tie[0], ball(1)]));
  w2.ctx.abandonMatch();
  assert.ok(shown(w2, "crAbandon"), "the box opens");
  assert.strictEqual(w2.confirms.length, 0, "no 'no result' question in a knockout match");
  assert.strictEqual(w2.el("abA").textContent, "CSE");
  assert.strictEqual(w2.el("abGo").disabled, true);
  w2.ctx.pickAbandon("winner", "B");
  assert.strictEqual(w2.el("abGo").disabled, true, "needs the reason too");
  w2.ctx.pickAbandon("reason", "toss");
  assert.strictEqual(w2.el("abGo").disabled, false);
  assert.strictEqual(w2.el("abSummary").textContent, "Match abandoned. ECE goes through (toss).");
  w2.setConfirm(false); w2.ctx.abandonKnockout();
  assert.strictEqual(w2.sent.length, 0, "Cancel in the confirm box sends nothing");
  w2.setConfirm(true); w2.ctx.abandonKnockout();
  assert.ok(w2.confirms.at(-1).startsWith("Match abandoned. ECE goes through (toss)."));
  assert.strictEqual(JSON.stringify([w2.sent[0].payload.type, w2.sent[0].payload.data]), JSON.stringify(["finish", { winner: "B", reason: "toss" }]));
  assert.ok(!shown(w2, "crAbandon"), "the box closes after sending");
  // Cancel closes the box and forgets the choice
  w2.ctx.abandonMatch(); w2.ctx.pickAbandon("winner", "A"); w2.ctx.closeAbandon();
  assert.ok(!shown(w2, "crAbandon"));
  w2.ctx.abandonMatch();
  assert.strictEqual(w2.el("abGo").disabled, true, "opened again: empty");
  w2.ctx.closeAbandon();

  // group match: the old question, "no result", no data
  const w3 = makeWorld({ preset: { "scorer-session": session } });
  w3.connect();
  w3.ctx.showState(crState([tie[0], ball(1)], { ...KO, knockout: false }));
  w3.ctx.abandonMatch();
  assert.ok(!shown(w3, "crAbandon"));
  assert.ok(w3.confirms.at(-1).startsWith("Abandon the match (no result)?"));
  assert.strictEqual(w3.sent[0].payload.type, "finish");
  assert.ok(!w3.sent[0].payload.data, "no winner for a group match");
  ok("cricket knockout abandon: box with winner + reason + confirm; group match unchanged");
}

// ---- 10. basketball: +1/+2/+3, End quarter asks first (and says when it ends the match or starts overtime), finish ----
{
  const basketball = require("./engines/basketball");
  const { effectivePoints } = require("./engine");
  let version = 0;
  const bbState = (events) => ({ matchId: "m1", name: "Match 1", sport: "basketball", teamA: "CSE", teamB: "ECE",
    ...basketball.compute(effectivePoints(events), { config: { quarterMinutes: 7, overtimeMinutes: 5 } }), version: ++version });
  const P = (t, v) => ({ type: "point", team: t, value: v });
  const END = { type: "end_period" };
  const shown = (w, id) => w.el(id).style.display === "block";

  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState(bbState([]));
  assert.ok(shown(w, "bbView") && shown(w, "bbControls"), "basketball view and buttons");
  for (const id of ["ttView", "simpleView", "crView", "ttControls", "simpleControls", "crControls", "crToss"]) {
    assert.ok(!shown(w, id), "other sports hidden: " + id);
  }
  // the number is the whole button text (never cut off); the team name is shown once above its row
  assert.strictEqual(w.el("bbA3").textContent, "+3");
  assert.strictEqual(w.el("bbB1").textContent, "+1");
  assert.strictEqual(w.el("bbNameA").textContent, "CSE");
  assert.strictEqual(w.el("bbNameB").textContent, "ECE");
  assert.ok(!shown(w, "bbFix"), "the correction buttons are hidden until asked for");
  assert.strictEqual(w.el("bbPeriod").textContent, "Quarter 1 (7 min)");
  assert.strictEqual(w.el("bbEnd").textContent, "END QUARTER 1");
  assert.strictEqual(w.el("bbFinB").textContent, "Finish: ECE wins");

  // a 3-pointer is sent as point A 3
  w.ctx.act("point", "A", 3);
  assert.strictEqual(JSON.stringify([w.sent[0].payload.type, w.sent[0].payload.team, w.sent[0].payload.value]), JSON.stringify(["point", "A", 3]));
  w.ack({ ok: true });

  // scores and quarter scores on screen
  w.ctx.showState(bbState([P("A", 3), END, P("B", 2)]));
  assert.deepStrictEqual([w.el("bbA").textContent, w.el("bbB").textContent], ["3", "2"]);
  assert.strictEqual(w.el("bbPeriod").textContent, "Quarter 2 (7 min)");
  assert.strictEqual(w.el("bbQuarters").textContent, "Q1 3-0 · Q2 0-2 (now)");

  // End quarter: Cancel sends nothing; OK sends end_period
  w.setConfirm(false); w.ctx.endPeriod();
  assert.strictEqual(w.sent.length, 0, "Cancel sends nothing");
  assert.ok(w.confirms.at(-1).startsWith("End Quarter 2?"), w.confirms.at(-1));
  w.setConfirm(true); w.ctx.endPeriod();
  assert.strictEqual(JSON.stringify([w.sent[0].payload.type, w.sent[0].payload.data]), JSON.stringify(["end_period", { period: 2 }]),
    "END QUARTER says which quarter it ends");
  assert.strictEqual(w.el("bbEnd").textContent, "END QUARTER 3", "the button moves on at once, before the server answers");
  assert.strictEqual(w.el("bbPeriod").textContent, "Quarter 3 (7 min)");
  w.ack({ ok: true });

  // quarter 4, not level: the confirm says it ENDS the match and who wins
  w.ctx.showState(bbState([P("A", 3), END, END, END]));
  w.setConfirm(false); w.ctx.endPeriod();
  assert.ok(w.confirms.at(-1).includes("This ENDS THE MATCH: CSE wins 3-0."), w.confirms.at(-1));
  // quarter 4, level: the confirm says overtime starts
  w.ctx.showState(bbState([P("A", 2), P("B", 2), END, END, END]));
  w.ctx.endPeriod();
  assert.ok(w.confirms.at(-1).includes("The score is level, so a 5-minute overtime starts."), w.confirms.at(-1));
  // in overtime
  w.ctx.showState(bbState([P("A", 2), P("B", 2), END, END, END, END]));
  assert.strictEqual(w.el("bbPeriod").textContent, "Overtime 1 (5 min)");
  assert.strictEqual(w.el("bbEnd").textContent, "END OVERTIME 1");

  // finish early with a winner
  w.setConfirm(true); w.ctx.finishWithWinner("B");
  assert.ok(w.confirms.at(-1).includes("give the win to ECE"));
  assert.strictEqual(JSON.stringify([w.sent[0].payload.type, w.sent[0].payload.data]), JSON.stringify(["finish", { winner: "B" }]));
  w.ack({ ok: true });

  // offline: END QUARTER waits on the phone; the screen counts it, so a second press ends the NEXT quarter (not the same one twice)
  const w2 = makeWorld({ preset: { "scorer-session": session } });
  w2.connect();
  w2.ctx.showState(bbState([P("A", 2)]));
  w2.disconnect();
  w2.setConfirm(true);
  w2.ctx.endPeriod();
  assert.strictEqual(w2.el("bbEnd").textContent, "END QUARTER 2", "offline: the button shows the next quarter");
  assert.ok(w2.confirms.at(-1).startsWith("End Quarter 1?"));
  w2.ctx.endPeriod();
  assert.ok(w2.confirms.at(-1).startsWith("End Quarter 2?"), "the second press asks about quarter 2");
  w2.ctx.act("undo");                                             // UNDO while still offline takes the waiting END QUARTER 2 back
  assert.strictEqual(w2.el("bbEnd").textContent, "END QUARTER 2");
  const w3 = makeWorld({ preset: { ...w2.store } });              // reload while offline: the waiting entries still count
  w3.ctx.showState(bbState([P("A", 2)]));
  assert.strictEqual(w3.el("bbEnd").textContent, "END QUARTER 2");
  w3.connect();
  const periods = [];
  while (w3.sent.length) { const s = w3.ack({ ok: true }); if (s.type === "end_period") periods.push(s.data.period); }
  assert.deepStrictEqual(periods, [1, 2], "sent in order with their quarter numbers (then the UNDO)");

  // corrections: hidden behind "Fix a mistake", ask first, send a negative point
  w.ctx.showState(bbState([P("A", 3), P("B", 2)]));
  w.ctx.toggleFix();
  assert.ok(shown(w, "bbFix"), "Fix a mistake opens the correction buttons");
  assert.strictEqual(w.el("bbFixA2").textContent, "-2");
  w.setConfirm(false); w.ctx.fixPoints("A", 2);
  assert.strictEqual(w.sent.length, 0, "Cancel sends nothing");
  assert.ok(w.confirms.at(-1).startsWith("CORRECTION: take 2 points away from CSE?"), w.confirms.at(-1));
  w.setConfirm(true); w.ctx.fixPoints("A", 2);
  assert.strictEqual(JSON.stringify([w.sent[0].payload.type, w.sent[0].payload.team, w.sent[0].payload.value]), JSON.stringify(["point", "A", -2]));
  assert.ok(!shown(w, "bbFix"), "the correction box closes after one use");
  w.ack({ ok: true });
  assert.ok(w.ctx.entryText({ matchId: "m1", type: "point", team: "A", value: -2 }).endsWith("-2 for team A (correction)"));
  assert.ok(w.ctx.entryText({ matchId: "m1", type: "end_period", data: { period: 5 } }).endsWith("End Overtime 1"));

  // finished: no scoring buttons, UNDO stays, result shown
  w.ctx.showState(bbState([P("A", 3), END, END, END, END]));
  assert.ok(!shown(w, "bbControls") && shown(w, "undoRow"), "finished: only UNDO");
  assert.strictEqual(w.el("status").textContent, "FINISHED. Team A won 3-0");
  assert.ok(w.ctx.entryText({ matchId: "m1", type: "end_period" }).endsWith("End quarter / overtime"));
  ok("basketball: +1/+2/+3, End quarter confirm texts, overtime, finish, finished screen");
}

// ---- 11. kabaddi: the raid form, its limits and summary, END HALF, breaks, fixes, tie-break ----
{
  const kabaddi = require("./engines/kabaddi");
  const { effectivePoints } = require("./engine");
  let version = 0;
  const GROUP = { halfMinutes: 15, knockout: false };
  const KO = { halfMinutes: 15, knockout: true };
  const kbState = (events, config = GROUP) => ({ matchId: "m1", name: "Match 1", sport: "kabaddi", teamA: "CSE", teamB: "ECE",
    ...kabaddi.compute(effectivePoints(events), { config }), version: ++version });
  const R = (team, out = 0, bonus = false, caught = false) => ({ type: "raid", data: { team, out, bonus, caught } });
  const END = (n) => ({ type: "end_period", data: { period: n } });
  const BRK = (data) => ({ type: "break", data });
  const shown = (w, id) => w.el(id).style.display === "block";
  const last = (w) => JSON.stringify([w.sent[0].payload.type, w.sent[0].payload.team, w.sent[0].payload.value, w.sent[0].payload.data]);
  const text = (w, id) => w.el(id).textContent;
  // tap "RAID STARTED" for a team: the page sends raid_start at once; when it is first in the queue, the fake server answers it
  const team = (w, t) => {
    w.ctx.pickRaid("team", t);
    if (w.sent.length && w.sent[0].payload.type === "raid_start") w.ack({ ok: true });
  };

  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState(kbState([]));
  assert.ok(shown(w, "kbView") && shown(w, "kbControls") && shown(w, "kbPlay") && !shown(w, "kbTie"), "kabaddi view and raid form");
  assert.ok(!shown(w, "bbControls") && !shown(w, "simpleControls") && !shown(w, "simpleView"), "no other sport's buttons");
  assert.deepStrictEqual([text(w, "kbRaidA"), text(w, "kbRaidB"), text(w, "kbFinB"), text(w, "kbToA")], ["CSE", "ECE", "Finish: ECE wins", "Timeout: CSE"]);
  assert.deepStrictEqual([text(w, "kbHalf"), text(w, "kbEnd"), text(w, "kbCourt")], ["Half 1 (15 min)", "END HALF 1", "On court: CSE 7 · ECE 7"]);
  assert.strictEqual(text(w, "kbSummary"), "Tap who raided");
  assert.strictEqual(w.el("kbSave").disabled, true, "SAVE RAID waits for the raiding team");
  w.ctx.saveRaid();
  assert.strictEqual(w.sent.length, 0);

  // a raid: CSE raids, 2 out + bonus. Tapping the team sends "raid started" at once (students see "CSE RAIDING NOW")
  w.ctx.pickRaid("team", "A");
  assert.strictEqual(last(w), JSON.stringify(["raid_start", null, null, { team: "A" }]));
  w.ack({ ok: true });
  w.ctx.pickRaid("team", "A");
  assert.strictEqual(w.sent.length, 0, "tapping the same team again sends nothing");
  w.ctx.pickRaid("out", 2); w.ctx.pickRaid("bonus", true);
  assert.deepStrictEqual([w.el("kbRaidA").className, w.el("kbRaidB").className, w.el("kbOut2").className, w.el("kbBonusYes").className],
    ["teamA on", "teamB", "on", "on"], "the chosen buttons are marked");
  assert.strictEqual(text(w, "kbSummary"), "CSE +3 (2 out + bonus)");
  w.ctx.saveRaid();
  assert.strictEqual(last(w), JSON.stringify(["raid", null, null, { team: "A", out: 2, bonus: true, caught: false }]));
  assert.strictEqual(text(w, "kbSent"), "Sent: CSE raid: 2 out + bonus");
  assert.strictEqual(text(w, "kbSummary"), "Tap who raided", "the form is fresh for the next raid");
  assert.ok(text(w, "kbStale").startsWith("1 entry is still waiting to be sent"), text(w, "kbStale"));
  assert.strictEqual(w.el("kbSave").disabled, true, "after a save SAVE RAID is closed until a team is chosen");
  w.ctx.saveRaid();
  assert.strictEqual(w.sent.length, 1, "a double tap on SAVE RAID sends the raid once");
  w.ctx.pickRaid("team", "B");
  w.ctx.saveRaid();
  assert.strictEqual(text(w, "pending"), "3 entries waiting to be sent", "a fast next raid is NOT dropped (no timer): raid A, start B, raid B");
  w.ack({ ok: true });
  assert.strictEqual(last(w), JSON.stringify(["raid_start", null, null, { team: "B" }]));
  w.ack({ ok: true });
  assert.strictEqual(last(w), JSON.stringify(["raid", null, null, { team: "B", out: 0, bonus: false, caught: false }]), "then it is sent");
  w.ack({ ok: true });
  assert.strictEqual(text(w, "kbStale"), "", "all sent: the numbers are up to date again");

  // the server's new state: ECE has 5 on court
  w.ctx.showState(kbState([R("A", 2, true)]));
  assert.deepStrictEqual([text(w, "kbCourt"), text(w, "kbHalves"), text(w, "kbLast"), text(w, "kbA")],
    ["On court: CSE 7 · ECE 5", "H1 3-0 (now)", "Last raid: CSE raid: 2 out + bonus", "3"]);
  team(w, "A");
  assert.deepStrictEqual([w.el("kbOut5").disabled, w.el("kbOut6").disabled, w.el("kbOut7").disabled], [false, true, true], "ECE has only 5 on court");
  assert.strictEqual(w.el("kbBonusYes").disabled, true, "no bonus with fewer than 6 defenders");
  team(w, "B");
  assert.deepStrictEqual([w.el("kbOut7").disabled, w.el("kbBonusYes").disabled], [false, false], "CSE has 7");
  w.ctx.pickRaid("out", 7); w.ctx.pickRaid("bonus", true);
  assert.strictEqual(text(w, "kbSummary"), "ECE +10 (7 out + bonus + ALL OUT +2)", "the biggest raid");
  team(w, "A");
  assert.deepStrictEqual([w.el("kbOut0").className, w.el("kbBonusNo").className], ["on", "on"], "7 out and bonus are reset: ECE has only 5");
  w.ctx.pickRaid("out", 5);
  assert.strictEqual(text(w, "kbSummary"), "CSE +7 (5 out + ALL OUT +2)");
  w.ctx.pickRaid("caught", true);
  assert.strictEqual(w.el("kbOut0").className, "on", "raider OUT: nobody he touched is out");
  for (let n = 1; n <= 7; n++) assert.strictEqual(w.el("kbOut" + n).disabled, true, "out " + n + " closed when the raider is OUT");
  assert.strictEqual(text(w, "kbSummary"), "Raider OUT: ECE +1");
  w.ctx.pickRaid("caught", false);
  assert.strictEqual(w.el("kbOut1").disabled, false);
  assert.strictEqual(text(w, "kbSummary"), "Empty raid: no points");

  // super tackle + all out predicted: ECE has 3 on court, CSE has 1
  w.ctx.showState(kbState([R("A", 4), ...Array(6).fill({ type: "court", data: { team: "A", change: -1 } })]));
  w.ctx.pickRaid("caught", true);
  assert.strictEqual(text(w, "kbSummary"), "Raider OUT: ECE +4 SUPER TACKLE + ALL OUT");
  team(w, "B");
  w.ctx.pickRaid("bonus", true);
  assert.strictEqual(text(w, "kbSummary"), "Raider OUT: CSE +2 SUPER TACKLE", "CSE (1 on court) tackles: super tackle; no bonus with 1 defender");
  assert.strictEqual(w.el("kbBonusNo").className, "on");
  // bonus + raider OUT (the referee gave the bonus first): both shown
  w.ctx.showState(kbState([]));
  team(w, "A"); w.ctx.pickRaid("bonus", true); w.ctx.pickRaid("caught", true);
  assert.strictEqual(text(w, "kbSummary"), "Raider OUT: ECE +1, CSE +1 bonus");
  w.ctx.saveRaid();
  assert.strictEqual(last(w), JSON.stringify(["raid", null, null, { team: "A", out: 0, bonus: true, caught: true }]));
  assert.strictEqual(text(w, "kbSent"), "Sent: CSE raid: raider OUT + bonus");
  w.ack({ ok: true });
  w.advance(700);

  // END HALF: asks first and says what happens
  w.setConfirm(false);
  w.ctx.showState(kbState([R("A", 3), END(1), R("B", 1)]));
  assert.deepStrictEqual([text(w, "kbHalf"), text(w, "kbEnd"), text(w, "kbHalves")], ["Half 2 (15 min)", "END HALF 2", "H1 3-0 · H2 0-1 (now)"]);
  w.ctx.endHalf();
  assert.strictEqual(w.confirms.at(-1), "End Half 2? This ENDS THE MATCH: CSE wins 3-1. You can still press UNDO afterwards.");
  assert.strictEqual(w.sent.length, 0, "Cancel sends nothing");
  w.ctx.showState(kbState([R("A", 1), R("B", 1), END(1)]));
  w.ctx.endHalf();
  assert.ok(w.confirms.at(-1).includes("The score is level: the match ends as a DRAW."), w.confirms.at(-1));
  w.ctx.showState(kbState([R("A", 1), R("B", 1), END(1)], KO));
  w.ctx.endHalf();
  assert.ok(w.confirms.at(-1).includes("The score is level: next you enter the tie-break winner."), w.confirms.at(-1));
  w.ctx.showState(kbState([]));
  w.setConfirm(true);
  w.ctx.endHalf();
  assert.strictEqual(w.confirms.at(-1), "End Half 1? Half time starts. You can still press UNDO afterwards.");
  assert.strictEqual(last(w), JSON.stringify(["end_period", null, null, { period: 1 }]));
  assert.strictEqual(text(w, "kbEnd"), "END HALF 2", "the button moves on at once");
  w.ack({ ok: true });
  w.ctx.showState(kbState([END(1)]));
  assert.ok(shown(w, "kbBreakNow") && text(w, "kbBreakNow") === "HALF TIME", "half time banner");

  // tie-break: a level knockout match asks only for the winner
  const levelKO = [R("A", 1), R("B", 1), END(1), END(2)];
  w.ctx.showState(kbState(levelKO, KO));
  assert.ok(shown(w, "kbControls") && shown(w, "kbTie") && !shown(w, "kbPlay"), "only the tie-break question");
  assert.deepStrictEqual([text(w, "kbHalf"), text(w, "kbTieA"), text(w, "kbTieB"), text(w, "kbHalves")], ["Tie-break", "CSE", "ECE", "H1 1-1 · H2 0-0"]);
  w.setConfirm(false); w.ctx.tieBreakWinner("B");
  assert.strictEqual(w.confirms.at(-1), "ECE won the tie-break? This ENDS THE MATCH. You can still press UNDO afterwards.");
  assert.strictEqual(w.sent.length, 0);
  w.setConfirm(true); w.ctx.tieBreakWinner("B");
  assert.strictEqual(last(w), JSON.stringify(["finish", null, null, { winner: "B" }]));
  w.ack({ ok: true });
  w.ctx.showState(kbState([...levelKO, { type: "finish", data: { winner: "B" } }], KO));
  assert.ok(!shown(w, "kbControls") && shown(w, "undoRow"), "finished: only UNDO");
  assert.strictEqual(text(w, "status"), "FINISHED. Team B won on tie-break (1-1)");

  // breaks: timeout (asks only from the 3rd in a half), other text, break over
  w.ctx.showState(kbState([]));
  assert.deepStrictEqual([w.el("kbOver").disabled, shown(w, "kbBreakNow")], [true, false], "no break on: Break over is closed");
  const asked = w.confirms.length;
  w.ctx.kbTimeout("A");
  assert.strictEqual(w.confirms.length, asked, "the 1st timeout needs no question");
  assert.strictEqual(last(w), JSON.stringify(["break", null, null, { kind: "timeout", team: "A" }]));
  assert.strictEqual(w.el("kbOver").disabled, false, "a break is waiting to be sent: Break over can be pressed");
  w.ack({ ok: true });
  w.ctx.showState(kbState([BRK({ kind: "timeout", team: "A" }), BRK({ kind: "timeout", team: "A" })]));
  assert.strictEqual(text(w, "kbBreakNow"), "TIMEOUT: CSE");
  w.setConfirm(false); w.ctx.kbTimeout("A");
  assert.strictEqual(w.confirms.at(-1), "CSE already had 2 timeouts in this half (AKFI allows 2 of 30 seconds). Show another timeout?");
  assert.strictEqual(w.sent.length, 0);
  w.setConfirm(true);
  w.ctx.breakOver();
  assert.strictEqual(last(w), JSON.stringify(["break", null, null, { kind: "over" }]));
  w.ack({ ok: true });
  w.el("kbBreakText").value = "  Water   break ";
  w.ctx.otherBreak();
  assert.strictEqual(last(w), JSON.stringify(["break", null, null, { kind: "other", text: "Water break" }]));
  assert.strictEqual(w.el("kbBreakText").value, "", "the box is emptied");
  w.ack({ ok: true });
  for (const bad of ["", "   ", "<b>tea</b>", "x".repeat(41), "tea & coffee", "a\nb"]) {
    w.el("kbBreakText").value = bad;
    w.el("err").textContent = "";
    w.ctx.otherBreak();
    assert.strictEqual(w.sent.length, 0, "not sent: " + JSON.stringify(bad));
    assert.strictEqual(text(w, "err"), "Break text: 1 to 40 letters, numbers, spaces and . , ' ! ? : ( ) / -");
  }
  w.ctx.showState(kbState([BRK({ kind: "other", text: "Rain delay" })]));
  assert.strictEqual(text(w, "kbBreakNow"), "BREAK: Rain delay");

  // fix a mistake: hidden until asked for; each asks first, then closes
  assert.ok(!shown(w, "kbFix"));
  w.ctx.toggleKbFix();
  assert.ok(shown(w, "kbFix"));
  assert.deepStrictEqual([text(w, "kbFixNameA"), text(w, "kbFixNameB")], ["CSE", "ECE"]);
  w.setConfirm(false); w.ctx.kbTechnical("A");
  assert.strictEqual(w.confirms.at(-1), "TECHNICAL POINT: +1 for CSE? You can still press UNDO afterwards.");
  assert.ok(w.sent.length === 0 && shown(w, "kbFix"), "Cancel: nothing sent, the box stays open");
  w.setConfirm(true); w.ctx.kbTechnical("A");
  assert.strictEqual(last(w), JSON.stringify(["point", "A", 1, null]));
  assert.ok(!shown(w, "kbFix"), "the box closes after one use");
  w.ack({ ok: true });
  w.ctx.toggleKbFix(); w.ctx.kbMinus("B");
  assert.ok(w.confirms.at(-1).startsWith("CORRECTION: take 1 point away from ECE?"), w.confirms.at(-1));
  assert.strictEqual(last(w), JSON.stringify(["point", "B", -1, null]));
  w.ack({ ok: true });
  w.ctx.toggleKbFix(); w.ctx.kbCourtFix("A", -1);
  assert.ok(w.confirms.at(-1).startsWith("Players on court for CSE: 7 -> 6?"), w.confirms.at(-1));
  assert.strictEqual(last(w), JSON.stringify(["court", null, null, { team: "A", change: -1 }]));
  w.ack({ ok: true });

  // do-or-die: the scorer sees the empty-raid count; the summary says DO-OR-DIE; an empty do-or-die raid asks first
  w.ctx.showState(kbState([R("A"), R("B"), R("A")]));                  // CSE: 2 empty raids, ECE: 1
  assert.strictEqual(text(w, "kbDod"), "Empty raids: CSE 2 (next raid DO-OR-DIE) · ECE 1");
  team(w, "A");
  assert.strictEqual(text(w, "kbSummary"), "DO-OR-DIE, no point: raider OUT, ECE +1");
  w.setConfirm(false); w.ctx.saveRaid();
  assert.strictEqual(w.confirms.at(-1), "DO-OR-DIE raid with no point: the raider is OUT and ECE gets 1 point. Save?");
  assert.strictEqual(w.sent.length, 0, "Cancel: nothing sent, the form stays");
  w.ctx.pickRaid("bonus", true);
  assert.strictEqual(text(w, "kbSummary"), "DO-OR-DIE: CSE +1 (bonus)", "a bonus saves it");
  w.ctx.pickRaid("bonus", false);
  w.setConfirm(true); w.ctx.saveRaid();
  assert.strictEqual(last(w), JSON.stringify(["raid", null, null, { team: "A", out: 0, bonus: false, caught: false }]),
    "stored as an empty raid; the server applies the do-or-die rule");
  w.ack({ ok: true });
  w.ctx.showState(kbState([]));
  assert.strictEqual(text(w, "kbDod"), "", "no empty raids: no line");

  // Cancel raid: only while a raid is started on this phone; sends cancel and empties the form
  assert.strictEqual(w.el("kbCancel").style.display, "none");
  team(w, "B");
  assert.strictEqual(w.el("kbCancel").style.display, "block");
  w.ctx.cancelRaid();
  assert.strictEqual(last(w), JSON.stringify(["raid_start", null, null, { cancel: true }]));
  w.ack({ ok: true });
  assert.deepStrictEqual([text(w, "kbSummary"), w.el("kbCancel").style.display], ["Tap who raided", "none"]);
  {
    // (a fresh page) the raid is ended by a timeout on the server: Cancel raid hides, though the form still has the team
    const w2 = makeWorld({ preset: { "scorer-session": session } });
    w2.connect();
    w2.ctx.showState(kbState([]));
    team(w2, "A");
    assert.strictEqual(w2.el("kbCancel").style.display, "block", "sent, no newer score yet: the raid goes on");
    w2.ctx.showState(kbState([{ type: "raid_start", data: { team: "A" } }]));
    assert.strictEqual(w2.el("kbCancel").style.display, "block", "the server says the raid goes on");
    w2.ctx.showState(kbState([{ type: "raid_start", data: { team: "A" } }, BRK({ kind: "timeout", team: "B" })]));
    assert.strictEqual(w2.el("kbCancel").style.display, "none", "a timeout ended the raid: nothing to cancel");
    // take 1 point away: grey at 0 points
    assert.deepStrictEqual([w2.el("kbMinusA").disabled, w2.el("kbMinusB").disabled], [true, true]);
    w2.ctx.showState(kbState([{ type: "point", team: "B", value: 1 }]));
    assert.deepStrictEqual([w2.el("kbMinusA").disabled, w2.el("kbMinusB").disabled], [true, false]);
    // players on court: +1 grey at 7 (the start), -1 grey at 1
    assert.deepStrictEqual([w2.el("kbCourtUpA").disabled, w2.el("kbCourtDownA").disabled], [true, false]);
  }
  // a raid started on another phone (or before a reload): the form picks the team up, nothing is sent
  w.ctx.showState(kbState([{ type: "raid_start", data: { team: "B" } }]));
  assert.deepStrictEqual([w.el("kbRaidB").className, w.sent.length], ["teamB on", 0]);
  w.ctx.cancelRaid();
  w.ack({ ok: true });

  // the texts of waiting / rejected entries
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "raid_start", data: { team: "B" } }), "Match 1: Raid started: team B");
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "raid_start", data: { cancel: true } }), "Match 1: Raid cancelled");
  const et = (x) => w.ctx.entryText({ matchId: "m1", ...x });
  assert.strictEqual(et(R("A", 2, true)), "Match 1: Raid by team A: 2 out + bonus");
  assert.strictEqual(et(R("B", 0, false, true)), "Match 1: Raid by team B: raider OUT");
  assert.strictEqual(et(R("B")), "Match 1: Raid by team B: empty raid");
  assert.strictEqual(et({ type: "court", data: { team: "A", change: -1 } }), "Match 1: Players on court for team A: -1");
  assert.strictEqual(et(BRK({ kind: "timeout", team: "B" })), "Match 1: Break: timeout team B");
  assert.strictEqual(et(BRK({ kind: "other", text: "Rain delay" })), "Match 1: Break: Rain delay");
  assert.strictEqual(et(BRK({ kind: "over" })), "Match 1: Break over");
  assert.strictEqual(et(END(1)), "Match 1: End Half 1", "a kabaddi match: half, not quarter");

  // offline: the limits open (the phone's numbers may be old) and END HALF counts the presses not sent yet
  const w2 = makeWorld({ preset: { "scorer-session": session } });
  w2.connect();
  w2.ctx.showState(kbState([R("A", 2)]));                        // ECE has 5
  w2.disconnect();
  w2.ctx.pickRaid("team", "B"); w2.ctx.pickRaid("out", 1); w2.ctx.saveRaid();
  w2.advance(700);
  w2.ctx.pickRaid("team", "A");
  assert.deepStrictEqual([w2.el("kbOut7").disabled, w2.el("kbBonusYes").disabled], [false, false],
    "entries wait: the phone does not know the players on court, the server checks the raid");
  w2.ctx.pickRaid("out", 5);
  assert.strictEqual(text(w2, "kbSummary"), "CSE +5 (5 out)", "no ALL OUT guessed from old numbers");
  w2.setConfirm(true);
  w2.ctx.endHalf();
  assert.deepStrictEqual([text(w2, "kbEnd"), text(w2, "kbHalf")], ["END HALF 2", "Half 2 (15 min)"]);
  w2.ctx.endHalf();
  assert.ok(w2.confirms.at(-1).startsWith("End Half 2?"));
  assert.deepStrictEqual([text(w2, "kbEnd"), w2.el("kbEnd").disabled], ["END HALF 2 is waiting to be sent", true]);
  const n = w2.confirms.length;
  w2.ctx.endHalf();
  assert.strictEqual(w2.confirms.length, n, "no third END HALF");
  w2.ctx.act("undo");                                             // takes the waiting END HALF 2 back
  assert.deepStrictEqual([text(w2, "kbEnd"), w2.el("kbEnd").disabled], ["END HALF 2", false]);
  w2.connect();
  const types = [];
  while (w2.sent.length) { const p = w2.ack({ ok: true }); types.push(p.type + (p.data && p.data.period ? p.data.period : "")); }
  assert.deepStrictEqual(types, ["raid_start", "raid", "raid_start", "end_period1", "end_period2", "undo"], "sent in order, with the half numbers");

  // another match chosen: the kabaddi screen and the half-filled form go away
  w.ctx.pickRaid("team", "A");
  w.el("match").onchange();
  assert.ok(!shown(w, "kbView") && !shown(w, "kbControls"));
  w.ctx.showState(kbState([]));
  assert.strictEqual(text(w, "kbSummary"), "Tap who raided", "a fresh form");
  ok("kabaddi: raid form, limits, summary, END HALF, tie-break, breaks, fixes, offline");
}

// ---- 12. football: KICK-OFF, goal / penalty / card forms, END HALF, remove, extra time, shootout (double tap), offline ----
{
  const football = require("./engines/football");
  const { effectivePoints } = require("./engine");
  let version = 0;
  const GROUP = { halfMinutes: 15, players: 6, knockout: false };
  const KNOCK = { halfMinutes: 7, players: 5, knockout: true };
  const fbState = (events, config = GROUP) => ({ matchId: "m1", name: "Match 1", sport: "football", teamA: "CSE", teamB: "ECE",
    ...football.compute(effectivePoints(events.map((e, i) => ({ seq: i + 1, ...e }))), { config }), version: ++version });
  const KO = (n) => ({ type: "period_start", data: { period: n } });
  const END = (n) => ({ type: "end_period", data: { period: n } });
  const G = (team, shirt = 9, kind = "normal") => ({ type: "goal", data: { team, kind, shirt } });
  const shown = (w, id) => w.el(id).style.display === "block";
  const visible = (w, id) => w.el(id).style.display === "inline-block";
  const last = (w) => JSON.stringify([w.sent[0].payload.type, w.sent[0].payload.data]);
  const text = (w, id) => w.el(id).textContent;
  const type = (w, shirt, name = "") => { w.el("fbShirt").value = shirt; w.el("fbPlayerName").value = name; w.ctx.updateFootballUI(); };

  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState(fbState([]));
  assert.ok(shown(w, "fbView") && shown(w, "fbControls") && shown(w, "fbPlay") && !shown(w, "fbDecide") && !shown(w, "fbShoot"), "football view");
  assert.ok(!shown(w, "kbControls") && !shown(w, "simpleControls") && !shown(w, "simpleView"), "no other sport's buttons");
  assert.deepStrictEqual([text(w, "fbNameA"), text(w, "fbNameB"), text(w, "fbFinB"), text(w, "fbPeriod")],
    ["CSE", "ECE", "Finish: ECE wins", "1st half (6-a-side, 2 x 15 min): not kicked off yet"]);
  // before the kick-off: only KICK-OFF and CARD
  assert.ok(visible(w, "fbKickoff") && !visible(w, "fbEnd") && !visible(w, "fbGoalA") && !visible(w, "fbPenB"));
  assert.strictEqual(text(w, "fbKickoff"), "KICK-OFF 1st half");
  w.ctx.fbKickoff();
  assert.strictEqual(last(w), JSON.stringify(["period_start", { period: 1 }]));
  assert.ok(!visible(w, "fbKickoff") && visible(w, "fbEnd") && visible(w, "fbGoalA"), "the kick-off waiting: the phone already plays the half");
  w.ctx.fbKickoff();
  assert.strictEqual(w.sent.length, 1, "a double KICK-OFF tap sends once");
  w.ack({ ok: true });
  w.ctx.showState(fbState([KO(1)]));

  // a goal: GOAL under ECE, shirt number + name, SAVE
  w.ctx.fbOpen("goal", "B");
  assert.ok(shown(w, "fbForm") && !shown(w, "fbTeams") && shown(w, "fbKinds") && !shown(w, "fbColors"), "the goal form");
  assert.deepStrictEqual([text(w, "fbFormTitle"), w.el("fbKind_normal").className, text(w, "fbSummary"), w.el("fbSave").disabled],
    ["GOAL for ECE", "on", "Type the shirt number of the scorer", true]);
  type(w, "1000");
  assert.strictEqual(text(w, "fbSummary"), "Shirt number: 1 to 999");
  type(w, "0");
  assert.strictEqual(text(w, "fbSummary"), "Shirt number: 1 to 999");
  type(w, "999");
  assert.strictEqual(text(w, "fbSummary"), "Will send: GOAL ECE #999", "3-digit shirt numbers are fine");
  type(w, "7", "<b>");
  assert.strictEqual(text(w, "fbSummary"), "Name: up to 20 letters, numbers, spaces and . ' -");
  type(w, "", "Rahul");
  assert.strictEqual(text(w, "fbSummary"), "Type the shirt number (the name is extra)");
  w.ctx.fbPick("kind", "free_kick");
  type(w, " 7 ", "  Ravi   K ");
  assert.deepStrictEqual([text(w, "fbSummary"), w.el("fbSave").disabled, text(w, "fbSave")], ["Will send: GOAL ECE #7 Ravi K (free kick)", false, "SAVE GOAL"]);
  w.ctx.fbSave();
  assert.strictEqual(last(w), JSON.stringify(["goal", { team: "B", kind: "free_kick", shirt: 7, name: "Ravi K" }]));
  assert.deepStrictEqual([shown(w, "fbForm"), text(w, "fbSent")], [false, "Sent: GOAL ECE #7 Ravi K (free kick)"]);
  w.ctx.fbSave();
  assert.strictEqual(w.sent.length, 1, "a double tap on SAVE sends the goal once (the form is closed)");
  w.ack({ ok: true });
  // own goal: the shirt is of the OTHER team's player
  w.ctx.fbOpen("goal", "A");
  w.ctx.fbPick("kind", "own_goal");
  assert.strictEqual(text(w, "fbShirtQ"), "Shirt number of the ECE player who put it in");
  assert.strictEqual(text(w, "fbSummary"), "Type the shirt number of the ECE player");
  type(w, "4");
  w.ctx.fbSave();
  assert.strictEqual(last(w), JSON.stringify(["goal", { team: "A", kind: "own_goal", shirt: 4 }]));
  w.ack({ ok: true });
  // a goal form cancelled sends nothing
  w.ctx.fbOpen("goal", "A");
  w.ctx.fbCancel();
  assert.deepStrictEqual([w.sent.length, shown(w, "fbForm"), shown(w, "fbTeams")], [0, false, true]);

  // a penalty: PENALTY sends "penalty_start" at once (students see "PENALTY TO CSE!"), then the result
  w.ctx.fbOpen("penalty", "A");
  assert.strictEqual(last(w), JSON.stringify(["penalty_start", { team: "A" }]));
  w.ack({ ok: true });
  assert.ok(shown(w, "fbOutcomes") && !shown(w, "fbKinds"));
  assert.strictEqual(text(w, "fbSummary"), "Tap SCORED, SAVED or MISSED");
  w.ctx.fbPick("outcome", "scored");
  assert.strictEqual(text(w, "fbSummary"), "Type the shirt number of the scorer");
  w.ctx.fbPick("outcome", "saved");
  assert.strictEqual(text(w, "fbSummary"), "Will send: Penalty CSE: saved", "a saved penalty needs no shirt");
  w.ctx.fbSave();
  assert.strictEqual(last(w), JSON.stringify(["penalty", { team: "A", outcome: "saved" }]));
  w.ack({ ok: true });
  // Cancel penalty: sends cancel, the banner goes away
  w.ctx.fbOpen("penalty", "B");
  w.ack({ ok: true });
  assert.strictEqual(text(w, "fbFormCancel"), "Cancel penalty (no kick)");
  w.ctx.fbCancel();
  assert.strictEqual(last(w), JSON.stringify(["penalty_start", { cancel: true }]));
  w.ack({ ok: true });
  // a penalty started on another phone (or before a reload): its form opens, nothing is sent
  w.ctx.showState(fbState([KO(1), { type: "penalty_start", data: { team: "B" } }]));
  assert.deepStrictEqual([shown(w, "fbForm"), text(w, "fbFormTitle"), w.sent.length, text(w, "fbPenNow")],
    [true, "PENALTY to ECE (students see it now). What happened?", 0, "PENALTY TO ECE (students see it)"]);
  w.ctx.fbPick("outcome", "scored");
  type(w, "10");
  w.ctx.fbSave();
  assert.strictEqual(last(w), JSON.stringify(["penalty", { team: "B", outcome: "scored", shirt: 10 }]));
  w.ack({ ok: true });

  // a card: colour must be chosen (no default)
  w.ctx.showState(fbState([KO(1)]));
  w.ctx.fbOpen("card", "A");
  type(w, "5");
  assert.strictEqual(text(w, "fbSummary"), "Tap YELLOW or RED");
  w.ctx.fbPick("color", "red");
  assert.strictEqual(text(w, "fbSummary"), "Will send: Red card CSE #5");
  w.ctx.fbSave();
  assert.strictEqual(last(w), JSON.stringify(["card", { team: "A", color: "red", shirt: 5 }]));
  w.ack({ ok: true });

  // the score screen: goals, halves
  const h1 = [KO(1), G("A", 9), G("B", 7, "free_kick")];                // goal seqs 2 and 3
  w.ctx.showState(fbState(h1));
  assert.deepStrictEqual([text(w, "fbA"), text(w, "fbB"), text(w, "fbHalves"), text(w, "fbGoals")],
    ["1", "1", "H1 1-1 (now)", "Last goals: ECE #7 (free kick) · CSE #9"]);

  // remove a wrong goal: the list comes from the server's "removable"
  w.ctx.toggleFbFix();
  assert.ok(shown(w, "fbFix"));
  assert.deepStrictEqual(w.el("fbFixList").children.map((b) => b.textContent),
    ["Remove: GOAL ECE #7 (free kick) (1st half, 1-1)", "Remove: GOAL CSE #9 (1st half, 1-0)"], "newest first");
  w.el("fbFixList").children[0].onclick();
  assert.ok(w.confirms.at(-1).startsWith("REMOVE: GOAL ECE #7 (free kick) (1st half, 1-1)?"));
  assert.strictEqual(last(w), JSON.stringify(["remove", { seq: 3 }]));
  assert.ok(!shown(w, "fbFix"));
  w.ack({ ok: true });

  // END HALF: asks, says what happens, sends the half number; a double tap cannot end the 2nd half
  w.ctx.showState(fbState(h1));
  assert.strictEqual(text(w, "fbEnd"), "END 1ST HALF");
  w.ctx.fbEndHalf();
  assert.ok(w.confirms.at(-1).startsWith("End the 1st half? Half time starts."));
  assert.strictEqual(last(w), JSON.stringify(["end_period", { period: 1 }]));
  assert.deepStrictEqual([visible(w, "fbEnd"), text(w, "fbKickoff")], [false, "KICK-OFF 2nd half"], "the phone is at half time");
  const n = w.sent.length;
  w.ctx.fbEndHalf();
  assert.strictEqual(w.sent.length, n, "a second END tap while waiting sends nothing");
  w.ack({ ok: true });
  w.ctx.showState(fbState([...h1, END(1)]));
  assert.deepStrictEqual([text(w, "fbBreakNow"), shown(w, "fbBreakNow")], ["HALF TIME", true]);
  assert.ok(!visible(w, "fbGoalA") && visible(w, "fbKickoff"), "no goals at half time");
  w.setConfirm(true);
  const h2 = [...h1, END(1), KO(2)];
  w.ctx.showState(fbState(h2));
  w.ctx.fbEndHalf();
  assert.ok(w.confirms.at(-1).includes("The score is level: next you choose DRAW or the PENALTY SHOOTOUT."), w.confirms.at(-1));
  w.ack({ ok: true });

  // a group match level at full time: DRAW or SHOOTOUT, no extra time
  const levelG = [...h2, { type: "end_period", data: { period: 2, ask: true } }];
  w.ctx.showState(fbState(levelG));
  assert.ok(shown(w, "fbDecide") && !shown(w, "fbPlay"));
  assert.deepStrictEqual([visible(w, "fbDrawBtn"), visible(w, "fbEtBtn"), text(w, "fbBreakNow")], [true, false, "FULL TIME: LEVEL"]);
  w.ctx.fbDraw();
  assert.ok(w.confirms.at(-1).startsWith("End the match as a DRAW 1-1? Each team gets 1 point."));
  assert.strictEqual(last(w), JSON.stringify(["finish", { winner: "draw" }]));
  assert.ok(shown(w, "fbWait") && !shown(w, "fbDecide"), "a second tap is not possible while it is sent");
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "finish", data: { winner: "draw" } }), "Match 1: Finish match (draw)");
  w.ack({ ok: true });

  // a knockout match level at full time: EXTRA TIME or SHOOTOUT
  const level = [...h2, END(2)];
  w.ctx.showState(fbState(h2, KNOCK));
  w.ctx.fbEndHalf();
  assert.ok(w.confirms.at(-1).includes("next you choose EXTRA TIME or the PENALTY SHOOTOUT"));
  w.ack({ ok: true });
  w.ctx.showState(fbState(level, KNOCK));
  assert.ok(shown(w, "fbDecide") && !shown(w, "fbPlay") && !shown(w, "fbShoot"));
  assert.deepStrictEqual([w.el("fbEtBtn").style.display, w.el("fbShootBtn").disabled, text(w, "fbBreakNow")], ["inline-block", true, "FULL TIME: LEVEL"]);
  assert.ok(!visible(w, "fbDrawBtn"), "no draw in a knockout match");
  w.ctx.fbExtraTime();
  assert.strictEqual(last(w), JSON.stringify(["extra_time", null]));
  assert.ok(shown(w, "fbPlay") && visible(w, "fbGoalA"), "extra time kicks off at once");
  assert.strictEqual(text(w, "fbEnd"), "END EXTRA TIME 1ST HALF");
  w.ack({ ok: true });
  // after extra time, still level: only the shootout
  const levelET = [...level, { type: "extra_time" }, END(3), KO(4), END(4)];
  w.ctx.showState(fbState(levelET, KNOCK));
  assert.strictEqual(w.el("fbEtBtn").style.display, "none", "no second extra time");
  w.ctx.fbPickShoot("kicks", 3);
  assert.strictEqual(w.el("fbShootBtn").disabled, true, "who kicks first is still missing");
  w.ctx.fbPickShoot("first", "B");
  assert.deepStrictEqual([w.el("fbKicks3").className, w.el("fbFirstB").className, w.el("fbShootBtn").disabled], ["on", "teamB on", false]);
  w.ctx.fbStartShootout();
  assert.ok(w.confirms.at(-1).startsWith("Start the PENALTY SHOOTOUT: 3 kicks each, ECE kicks first?"));
  assert.strictEqual(last(w), JSON.stringify(["shootout_start", { kicks: 3, first: "B" }]));
  assert.ok(shown(w, "fbShoot"), "the phone already shows the shootout");
  assert.strictEqual(text(w, "fbNext"), "Next kick: ECE (kick 1)");
  w.ack({ ok: true });

  // the shootout: a kick, then a double tap within 1.5 s does NOT become the other team's kick
  const so = [...levelET, { type: "shootout_start", data: { kicks: 3, first: "B" } }];
  w.ctx.showState(fbState(so, KNOCK));
  assert.deepStrictEqual([text(w, "fbShootLine"), text(w, "fbNext"), w.el("fbNext").className],
    ["Penalties: CSE 0 - 0 ECE · 3 kicks each", "Next kick: ECE (kick 1)", "bbTeam teamB"]);
  w.ctx.fbKick("scored");
  assert.strictEqual(last(w), JSON.stringify(["kick", { team: "B", outcome: "scored" }]));
  assert.deepStrictEqual([text(w, "fbNext"), w.el("fbKick_saved").disabled, w.el("fbNext").className], ["Next kick: CSE (kick 1)", true, "bbTeam teamA"]);
  w.ctx.fbKick("scored");
  assert.strictEqual(text(w, "pending"), "1 entry waiting to be sent", "a double tap is ignored (it would have been CSE's kick)");
  w.advance(1600);
  w.render();
  assert.strictEqual(w.el("fbKick_saved").disabled, false, "the buttons open again after 1.5 s");
  w.ctx.fbKick("saved");
  assert.strictEqual(text(w, "pending"), "2 entries waiting to be sent");
  assert.deepStrictEqual([text(w, "fbShootA"), text(w, "fbShootB")], ["CSE: X - -", "ECE: O - -"]);
  w.ack({ ok: true });
  w.ctx.showState(fbState([...so, { type: "kick", data: { team: "B", outcome: "scored" } }], KNOCK));   // the server's new state
  assert.strictEqual(last(w), JSON.stringify(["kick", { team: "A", outcome: "saved" }]), "the second kick is CSE's");
  w.advance(1600);
  w.ctx.fbKick("scored");                                        // ECE 2/2, CSE 0/1: CSE can still reach 2
  w.advance(1600);
  w.ctx.fbKick("missed");                                        // CSE 0/2 with 1 left, ECE 2: decided
  assert.ok(shown(w, "fbWait") && !shown(w, "fbShoot"), "decided on the phone: wait for the server's result");
  assert.ok(text(w, "fbWait").startsWith("Waiting for the server (3 entries to send)"), text(w, "fbWait"));
  while (w.sent.length) w.ack({ ok: true });
  w.ctx.showState(fbState(so, KNOCK));
  assert.strictEqual(w.el("fbFixBtn").style.display, "none", "no 'remove' in the shootout");

  // the texts of waiting / rejected entries
  const et = (x) => w.ctx.entryText({ matchId: "m1", ...x });
  assert.strictEqual(et(KO(2)), "Match 1: Kick-off 2nd half");
  assert.strictEqual(et(END(3)), "Match 1: End Extra time 1st half", "a football match: halves, not quarters");
  assert.strictEqual(et({ type: "goal", data: { team: "A", kind: "own_goal", shirt: 4, name: "Ravi" } }), "Match 1: GOAL team A #4 Ravi (own goal)");
  assert.strictEqual(et({ type: "penalty", data: { team: "B", outcome: "missed" } }), "Match 1: Penalty team B: missed");
  assert.strictEqual(et({ type: "card", data: { team: "B", color: "yellow", shirt: 3 } }), "Match 1: Yellow card team B #3");
  assert.strictEqual(et({ type: "kick", data: { team: "A", outcome: "saved" } }), "Match 1: Shootout kick team A: saved");
  assert.strictEqual(et({ type: "shootout_start", data: { kicks: 5, first: "A" } }), "Match 1: Penalty shootout: 5 kicks, team A first");
  assert.strictEqual(et({ type: "remove", data: { seq: 3 } }), "Match 1: Remove a wrong entry");
  assert.strictEqual(et({ type: "penalty_start", data: { cancel: true } }), "Match 1: Penalty cancelled");

  // offline: the phone follows its own waiting entries; after END 2nd half it waits for the server
  const w2 = makeWorld({ preset: { "scorer-session": session } });
  w2.connect();
  w2.ctx.showState(fbState([]));
  w2.disconnect();
  w2.ctx.fbKickoff();
  w2.ctx.fbOpen("goal", "A"); type(w2, "9"); w2.ctx.fbSave();
  w2.ctx.fbEndHalf();
  assert.strictEqual(text(w2, "fbKickoff"), "KICK-OFF 2nd half");
  w2.ctx.fbKickoff();
  assert.strictEqual(text(w2, "fbEnd"), "END 2ND HALF");
  w2.ctx.fbEndHalf();
  assert.ok(w2.confirms.at(-1).includes("entries are still waiting to be sent"), "the question warns that the score may be old");
  assert.ok(shown(w2, "fbWait") && !shown(w2, "fbPlay"), "after END 2nd half only the server knows: draw, win or a decision");
  w2.ctx.act("undo");                                             // takes the waiting END 2nd half back
  assert.ok(!shown(w2, "fbWait") && shown(w2, "fbPlay") && visible(w2, "fbEnd"));
  w2.connect();
  const types = [];
  while (w2.sent.length) { const p = w2.ack({ ok: true }); types.push(p.type + (p.data && p.data.period ? p.data.period : "")); }
  assert.deepStrictEqual(types, ["period_start1", "goal", "end_period1", "period_start2", "end_period2", "undo"], "sent in order, with the half numbers");

  // another match chosen: the football screen and a half-filled form go away
  w.ctx.showState(fbState([KO(1)]));
  w.ctx.fbOpen("goal", "A");
  w.el("match").onchange();
  assert.ok(!shown(w, "fbView") && !shown(w, "fbControls"));
  w.ctx.showState(fbState([KO(1)]));
  assert.ok(!shown(w, "fbForm") && shown(w, "fbTeams"), "a fresh screen");
  ok("football: kick-off, goal / penalty / card forms, END HALF, remove, extra time, shootout double tap, offline");
}

// ---- "Other sport" (Kho-Kho): FINISH says DRAW when level; the scorer can pick the winner ----
{
  const simple = require("./engines/simple");
  const st = (events) => ({ matchId: "m1", name: "Match 1", sport: "simple", teamA: "CSE", teamB: "ECE", ...simple.compute(events), version: events.length });
  const P = (team) => ({ type: "point", team, value: 1 });
  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState(st([P("A"), P("B")]));
  assert.deepStrictEqual([w.el("sFinA").textContent, w.el("sFinB").textContent, w.el("sPick").style.display], ["Finish: CSE wins", "Finish: ECE wins", "block"]);
  w.setConfirm(false);
  w.ctx.finishMatch();
  assert.ok(w.confirms.at(-1).includes("ends as a DRAW"), w.confirms.at(-1));
  w.ctx.finishWithWinner("B");
  assert.strictEqual(w.sent.length, 0, "Cancel sends nothing");
  w.setConfirm(true);
  w.ctx.finishWithWinner("B");
  assert.ok(w.confirms.at(-1).includes("give the win to ECE"), w.confirms.at(-1));
  assert.strictEqual(JSON.stringify([w.sent[0].payload.type, w.sent[0].payload.data]), JSON.stringify(["finish", { winner: "B" }]));
  w.ack({ ok: true, state: {} });
  w.ctx.showState(st([P("A"), P("B"), { type: "finish", data: { winner: "B" } }]));
  assert.strictEqual(w.el("sPick").style.display, "none", "finished: no winner buttons");
  w.ctx.showState(st([P("A")]));
  w.ctx.finishMatch();
  assert.ok(!w.confirms.at(-1).includes("DRAW"), "not level: the old question");
  ok("other sport (Kho-Kho): pick the winner, DRAW warning");
}

// ---- tug of war: who won the pull, the pull number goes with it, double tap, offline, finish ----
{
  const tugOfWar = require("./engines/tugOfWar");
  const { effectivePoints } = require("./engine");
  let version = 0;
  const twState = (events) => ({ matchId: "m1", name: "Match 1", sport: "tug_of_war", teamA: "CSE", teamB: "ECE",
    ...tugOfWar.compute(effectivePoints(events), { config: {} }), version: ++version });
  const P = (team, pull) => ({ type: "point", team, data: { pull } });
  const shown = (w, id) => w.el(id).style.display === "block";
  const text = (w, id) => w.el(id).textContent;

  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState(twState([]));
  assert.ok(shown(w, "twView") && shown(w, "twControls") && !shown(w, "simpleControls"), "tug of war screen, not the simple one");
  assert.deepStrictEqual([text(w, "twWinA"), text(w, "twWinB"), text(w, "twQ")], ["CSE", "ECE", "Who won PULL 1?"]);

  // tap CSE: a question first, then pull 1 is sent with its number
  w.ctx.twPullWon("A");
  assert.ok(w.confirms.at(-1).startsWith("CSE won PULL 1? Pulls will be CSE 1 - 0 ECE."), w.confirms.at(-1));
  assert.strictEqual(JSON.stringify(w.sent[0].payload.data), JSON.stringify({ pull: 1 }));
  assert.deepStrictEqual([w.sent[0].payload.type, w.sent[0].payload.team, w.sent[0].payload.value], ["point", "A", 1]);
  assert.strictEqual(text(w, "twSent"), "Sent: pull 1 won by CSE");

  // a double tap within 1.5 s sends nothing
  const before = w.confirms.length;
  w.ctx.twPullWon("A");
  assert.strictEqual(w.confirms.length, before, "no second question during the lock");
  assert.ok(w.el("twWinA").disabled, "buttons locked for a moment");
  w.ack({ ok: true, state: {} });
  assert.strictEqual(w.sent.length, 0);
  w.advance(1600);
  w.ctx.showState(twState([P("A", 1)]));
  assert.ok(!w.el("twWinA").disabled, "unlocked again");
  assert.strictEqual(text(w, "twQ"), "Who won PULL 2?");
  assert.strictEqual(text(w, "twHistory"), "Pull 1: CSE");

  // "No" in the question sends nothing
  w.setConfirm(false);
  w.ctx.twPullWon("B");
  assert.strictEqual(w.sent.length, 0, "cancelled: nothing sent");
  w.setConfirm(true);

  // offline: pull 2 waits on the phone, the next tap is pull 3 (deciding), then the match is over on the phone
  w.disconnect();
  w.ctx.twPullWon("B");
  w.advance(1600); w.render();
  assert.strictEqual(text(w, "twQ"), "Who won PULL 3 (DECIDING PULL)?");
  w.ctx.twPullWon("B");
  assert.ok(w.confirms.at(-1).includes("This ENDS THE MATCH: ECE wins 2-1."), w.confirms.at(-1));
  w.advance(1600); w.render();
  assert.strictEqual(text(w, "twQ"), "Match over: waiting to send the last pull");
  assert.ok(w.el("twWinA").disabled && w.el("twWinB").disabled, "no pull 4");
  w.ctx.act("undo");                                               // takes the waiting pull 3 back
  assert.strictEqual(text(w, "twQ"), "Who won PULL 3 (DECIDING PULL)?");
  w.connect();
  const sentPulls = [];
  while (w.sent.length) { const p = w.ack({ ok: true }); sentPulls.push(p.type + (p.data && p.data.pull ? p.data.pull : "") + (p.team || "")); }
  assert.deepStrictEqual(sentPulls, ["point2B", "point3B", "undo"], "sent in order, with the pull numbers");

  // waiting / rejected entries read well
  const et = (x) => w.ctx.entryText({ matchId: "m1", ...x });
  assert.strictEqual(et({ type: "point", team: "B", value: 1, data: { pull: 2 } }), "Match 1: Pull 2 won by team B");

  // finished: no buttons; the result line
  w.ctx.showState({ ...twState([P("A", 1), P("B", 2), P("B", 3)]), resultText: "ECE won 2-1" });
  assert.ok(shown(w, "twView") && !shown(w, "twControls"));
  assert.strictEqual(text(w, "status"), "FINISHED. ECE won 2-1");
  assert.strictEqual(text(w, "twPull"), "");

  // walkover / referee decision uses the shared finish buttons
  w.ctx.showState(twState([P("A", 1)]));
  assert.strictEqual(text(w, "twFinB"), "Finish: ECE wins");
  w.ctx.finishWithWinner("B");
  assert.strictEqual(JSON.stringify(w.sent[0].payload.data), JSON.stringify({ winner: "B" }));

  // another match chosen: the tug of war screen goes away
  w.el("match").onchange();
  assert.ok(!shown(w, "twView") && !shown(w, "twControls"));
  ok("tug of war: pull buttons, question, pull number, double tap lock, offline, deciding pull, finish");
}

// ---- badminton: who serves first, then +1 buttons; who serves (also offline); walkover ----
{
  const badminton = require("./engines/badminton");
  const { scoringEvents } = require("./engine");
  let version = 0;
  const bdState = (events) => ({ matchId: "m1", name: "Match 1", sport: "badminton", teamA: "Rahul (CE)", teamB: "Amit (IT)",
    ...badminton.compute(scoringEvents(events), { config: {} }), version: ++version, started: events.length > 0 });
  const P = (team) => ({ type: "point", team });
  const SERVE = (server) => ({ type: "toss", data: { server } });
  const shown = (w, id) => w.el(id).style.display === "block";
  const hidden = (w, id) => w.el(id).style.display === "none";
  const text = (w, id) => w.el(id).textContent;

  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState(bdState([]));
  assert.ok(shown(w, "ttView") && shown(w, "ttControls") && !shown(w, "simpleControls"), "the games screen, not the simple one");
  assert.ok(shown(w, "bdServe"), "first: who serves first?");
  assert.ok(hidden(w, "ttA") && hidden(w, "ttB"), "no point buttons before the pick");
  assert.deepStrictEqual([text(w, "bdServeA"), text(w, "bdServeB")], ["Rahul (CE)", "Amit (IT)"]);
  assert.ok(shown(w, "vbFinish"), "walkover buttons are there from the start");
  assert.ok(shown(w, "startBox"), "START MATCH is offered too (optional)");

  // "No" in the question sends nothing
  w.setConfirm(false);
  w.ctx.pickServer("B");
  assert.strictEqual(w.sent.length, 0, "cancelled: nothing sent");
  w.setConfirm(true);

  // pick Amit: sent as a toss with the server only; the point buttons come at once (before the server answers)
  w.ctx.pickServer("B");
  assert.ok(w.confirms.at(-1).startsWith("Amit (IT) serves first. Correct?"), w.confirms.at(-1));
  assert.deepStrictEqual([w.sent[0].payload.type, JSON.stringify(w.sent[0].payload.data)], ["toss", JSON.stringify({ server: "B" })]);
  assert.ok(!shown(w, "bdServe") && !hidden(w, "ttA"), "point buttons shown while the pick is being sent");
  assert.strictEqual(text(w, "bdServing"), "Serving: Amit (IT)");
  assert.ok(w.el("ttB").className.includes("serving") && !w.el("ttA").className.includes("serving"));
  const n = w.confirms.length;
  w.ctx.pickServer("A");
  assert.strictEqual(w.confirms.length, n, "a second pick while the first waits: nothing happens");
  w.ack({ ok: true });

  w.ctx.showState(bdState([SERVE("B")]));
  assert.ok(!shown(w, "bdServe") && !hidden(w, "ttA"));
  assert.strictEqual(text(w, "vbInfo"), "Game 1, to 15 (win by 2, max 21)");
  assert.strictEqual(text(w, "ttA"), "+1 Rahul (CE)");
  assert.strictEqual(w.el("ttControls").className, "bdMode", "badminton: full names that wrap");

  // offline: the points wait on the phone; "Serving" follows the newest waiting rally
  w.disconnect();
  w.ctx.act("point", "A", 1);
  assert.strictEqual(text(w, "bdServing"), "Serving: Rahul (CE)", "the rally winner serves next, also offline");
  w.ctx.act("point", "B", 1);
  assert.strictEqual(text(w, "bdServing"), "Serving: Amit (IT)");
  w.ctx.act("undo");
  assert.strictEqual(text(w, "bdServing"), "Serving: Rahul (CE)", "a waiting UNDO takes the waiting rally back");
  w.connect();
  const types = [];
  while (w.sent.length) { const p = w.ack({ ok: true }); types.push(p.type + (p.team || "")); }
  assert.deepStrictEqual(types, ["pointA", "pointB", "undo"]);

  // the pick itself waits offline, then UNDO: the question comes back
  w.ctx.showState(bdState([]));
  w.disconnect();
  w.ctx.pickServer("A");
  assert.ok(!shown(w, "bdServe"));
  assert.strictEqual(text(w, "bdServing"), "Serving: Rahul (CE)");
  w.ctx.act("undo");
  assert.ok(shown(w, "bdServe") && hidden(w, "ttA"), "pick + UNDO both waiting: ask again");
  w.connect();
  while (w.sent.length) w.ack({ ok: true });

  // game 2 + finished games in the info line
  const g1 = [SERVE("A"), ...[...Array(15)].map(() => P("B"))];
  w.ctx.showState(bdState(g1));
  assert.strictEqual(text(w, "vbInfo"), "Game 2, to 15 (win by 2, max 21) · Games: 0-15");
  assert.strictEqual(text(w, "bdServing"), "Serving: Amit (IT)", "the game winner serves first in the next game");

  // waiting / rejected entries read well
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "toss", data: { server: "B" } }), "Match 1: First serve: player B");

  // finished: no point buttons, no serving line
  const won = [...g1, ...[...Array(15)].map(() => P("B"))];
  w.ctx.showState({ ...bdState(won), resultText: "Amit (IT) won 2-0" });
  assert.ok(shown(w, "ttView") && !shown(w, "vbFinish") && !shown(w, "bdServing"));
  assert.strictEqual(text(w, "status"), "FINISHED. Amit (IT) won 2-0");

  // walkover uses the shared finish buttons
  w.ctx.showState(bdState([]));
  assert.strictEqual(text(w, "vbFinA"), "Finish: Rahul (CE) wins");
  w.ctx.finishWithWinner("A");
  assert.strictEqual(JSON.stringify(w.sent[0].payload.data), JSON.stringify({ winner: "A" }));
  w.ack({ ok: true });

  // a volleyball match next: no serve box, plain point buttons again
  w.ctx.showState({ matchId: "m1", name: "Match 1", sport: "volleyball", teamA: "CSE", teamB: "ECE", pointsA: 0, pointsB: 0,
    setsA: 0, setsB: 0, finishedSets: [], winner: null, status: "live", version: ++version, started: true });
  assert.ok(!shown(w, "bdServe") && !shown(w, "bdServing") && !hidden(w, "ttA") && !hidden(w, "ttB"));
  assert.strictEqual(w.el("ttA").className, "big names");
  assert.strictEqual(w.el("ttControls").className, "", "volleyball: the normal buttons");
  ok("badminton: who serves first, +1 buttons, serving (also offline), game info, walkover, back to volleyball");
}

// ---- pickleball: who serves first, POINT +1 / SERVE CHANGES, server + side (also offline), double tap, walkover ----
{
  const pickleball = require("./engines/pickleball");
  const { scoringEvents } = require("./engine");
  let version = 0;
  const st = (events) => ({ matchId: "m1", name: "Match 1", sport: "pickleball", teamA: "Rahul (CE)", teamB: "Amit (IT)",
    ...pickleball.compute(scoringEvents(events), { config: {} }), version: ++version, started: events.length > 0, undoable: events.length });
  const R = (text) => [...text].map((team) => ({ type: "point", team }));
  const SERVE = (server) => ({ type: "toss", data: { server } });
  const shown = (w, id) => w.el(id).style.display === "block";
  const text = (w, id) => w.el(id).textContent;
  const now = (w) => text(w, "pkNowName") + " " + text(w, "pkNowSide");

  const w = makeWorld({ preset: { "scorer-session": session } });
  const tap = (won) => { w.ctx.pkRally(won); w.advance(800); };
  w.connect();
  w.ctx.showState(st([]));
  assert.ok(shown(w, "simpleView") && shown(w, "pkControls") && !shown(w, "ttControls") && !shown(w, "simpleControls"));
  assert.ok(shown(w, "pkAsk") && !shown(w, "pkPlay"), "first: who serves?");
  w.ctx.pickServer("B");
  assert.strictEqual(JSON.stringify(w.sent[0].payload.data), JSON.stringify({ server: "B" }));
  assert.ok(!shown(w, "pkAsk") && shown(w, "pkPlay"), "at once, before the server answers");
  assert.strictEqual(now(w), "Amit (IT) Serves from the RIGHT side");
  w.ack({ ok: true });

  w.ctx.showState(st([SERVE("B"), ...R("B")]));
  assert.strictEqual(now(w), "Amit (IT) Serves from the LEFT side");
  assert.strictEqual(w.el("pkNow").className, "teamB", "the colour of the player who serves");
  assert.strictEqual(text(w, "pkPointWho"), "Amit (IT) won the rally");
  assert.strictEqual(text(w, "pkChangeWho"), "Rahul (CE) won the rally and serves next. No point.");
  assert.deepStrictEqual([text(w, "scA"), text(w, "scB"), text(w, "scSubA"), text(w, "scSubB")], ["0", "1", "", "\u25CF SERVING"]);

  // the two buttons send who won the rally; a double tap sends one
  w.ctx.pkRally(true); w.ctx.pkRally(true); w.ctx.pkRally(false);
  assert.ok(w.el("pkPoint").disabled && w.el("pkChange").disabled, "locked for a moment");
  assert.strictEqual(w.sent.length, 1, "double tap: one entry");
  assert.strictEqual(w.sent[0].payload.team, "B", "POINT = the server");
  assert.strictEqual(text(w, "lastEntry").includes("POINT +1 for Amit (IT)"), true, text(w, "lastEntry"));
  w.ack({ ok: true });
  w.ctx.showState(st([SERVE("B"), ...R("BB")]));
  w.advance(800); w.ctx.updatePickleballUI();                  // (the fake clock does not run the timer)
  assert.ok(!w.el("pkPoint").disabled && !w.el("pkChange").disabled, "open again");

  // offline: names and side stay right, also an UNDO of rallies the server already has
  w.disconnect();
  tap(false);
  assert.strictEqual(now(w), "Rahul (CE) Serves from the RIGHT side", "serve changed, 0 points");
  tap(true);
  assert.strictEqual(now(w), "Rahul (CE) Serves from the LEFT side", "1 point");
  w.ctx.act("undo"); w.ctx.act("undo");
  assert.strictEqual(now(w), "Amit (IT) Serves from the RIGHT side", "both taken back: 2 points");
  w.ctx.act("undo");
  assert.strictEqual(now(w), "Amit (IT) Serves from the LEFT side", "takes back a rally the server has");
  w.ctx.act("undo"); w.ctx.act("undo");
  assert.ok(shown(w, "pkAsk") && !shown(w, "pkPlay"), "the first-server pick taken back too: ask again");
  w.connect();
  const types = [];
  while (w.sent.length) { const p = w.ack({ ok: true }); types.push(p.type + (p.team || "")); }
  assert.deepStrictEqual(types, ["pointA", "pointA", "undo", "undo", "undo", "undo", "undo"]);

  // the last point waits offline: no more rallies, so nothing the server would refuse
  w.ctx.showState(st([SERVE("A"), ...R("A".repeat(10))]));
  w.disconnect();
  tap(true);
  assert.strictEqual(text(w, "pkNowSide"), "Match over: waiting to send");
  assert.ok(w.el("pkPoint").disabled && w.el("pkChange").disabled);
  tap(true);
  w.connect();
  assert.strictEqual(w.sent.length, 1, "only the winning point");
  w.ack({ ok: true });

  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "point", team: "A", value: 1, data: { point: false } }), "Match 1: Serve changes to team A");
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "toss", data: { server: "B" } }), "Match 1: First serve: player B");

  w.ctx.showState({ ...st([SERVE("A"), ...R("A".repeat(11))]), resultText: "Rahul (CE) won 11-0" });
  assert.ok(!shown(w, "pkControls"), "finished: no buttons that the server would refuse");
  assert.deepStrictEqual([text(w, "scSubA"), text(w, "scSubB")], ["", ""]);
  assert.strictEqual(text(w, "status"), "FINISHED. Rahul (CE) won 11-0");

  w.ctx.showState(st([]));
  assert.strictEqual(text(w, "pkFinA"), "Finish: Rahul (CE) wins");
  w.ctx.finishWithWinner("A");
  assert.strictEqual(JSON.stringify(w.sent[0].payload.data), JSON.stringify({ winner: "A" }));
  w.ack({ ok: true });

  // table tennis next: no +1 buttons, only the result form (user 2026-12-30)
  const ttNow = () => w.ctx.showState({ matchId: "m1", name: "Match 1", sport: "table_tennis", teamA: "CSE", teamB: "ECE", pointsA: 0, pointsB: 0, bestOf: 3,
    gamesA: 0, gamesB: 0, finishedGames: [], winner: null, status: "live", version: ++version, started: false, resultOnly: true });
  ttNow();
  assert.ok(!shown(w, "pkControls") && !shown(w, "simpleView") && !shown(w, "ttControls") && !shown(w, "startBox") && shown(w, "trControls"));
  assert.strictEqual(w.el("status").textContent, "NO RESULT YET");
  assert.ok(w.el("trSave").disabled);
  const type = (rows) => { rows.forEach(([a, b], i) => { w.el("trA" + (i + 1)).value = String(a); w.el("trB" + (i + 1)).value = String(b); }); w.ctx.updateTTResultUI(); };
  type([[11, 9], ["", ""], [2, 11]]);
  assert.strictEqual(w.el("trMsg").textContent, "Game 3 is typed, but a game before it is empty");
  type([[11, 9], [3, ""], ["", ""]]);
  assert.strictEqual(w.el("trMsg").textContent, "Game 2: type the points of both players");
  type([[11, 9], [3, 11], [2, 11]]);
  assert.strictEqual(w.el("trMsg").textContent, "ECE wins 2-1");
  assert.ok(!w.el("trSave").disabled);
  const before = w.sent.length;
  w.ctx.saveTTResult(); w.ctx.saveTTResult();                    // a double tap sends one entry
  assert.strictEqual(w.sent.length, before + 1);
  assert.strictEqual(JSON.stringify(w.sent[before].payload.data), JSON.stringify({ winner: "B", games: [[11, 9], [3, 11], [2, 11]] }));
  assert.ok(!shown(w, "trForm") && shown(w, "trWait"), "the form hides while the result waits on the phone");
  assert.strictEqual(w.el("lastEntry").textContent, "\u23F3 Sending: Result 11-9, 3-11, 2-11 (ECE wins)");
  w.ack({ ok: true });
  ttNow();
  assert.ok(shown(w, "trForm") && w.el("trA1").value === "11", "after UNDO the typed numbers are still there to correct");
  ok("pickleball: who serves first, POINT +1 / SERVE CHANGES, server and side (also offline), double tap, walkover");
}

// ---- START MATCH: optional button before the first entry (not cricket, not football) ----
{
  const { getEngine } = require("./engines");
  const { scoringEvents, hasStarted } = require("./engine");
  const shown = (w, id) => w.el(id).style.display === "block";
  const rows = (list) => list.map((e, i) => ({ seq: String(i + 1), type: e.type, team: e.team || null, value: e.value === undefined ? null : e.value, data: e.data || null }));
  // the same state as buildState in server.js makes
  const st = (sport, list) => ({ matchId: "m1", name: "Match 1", sport, teamA: "CSE", teamB: "ECE",
    ...getEngine(sport).compute(scoringEvents(rows(list)), { config: {}, best_of: 3 }), version: list.length, started: hasStarted(rows(list)) });

  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState(st("basketball", []));
  assert.ok(shown(w, "startBox"), "basketball, nothing entered: START MATCH shown");
  assert.strictEqual(w.el("status").textContent, "NOT STARTED YET");
  w.ctx.startClicked();
  assert.strictEqual(w.sent.length, 1);
  assert.strictEqual(w.sent[0].payload.type, "start");
  assert.ok(!shown(w, "startBox"), "hidden at once while it waits on the phone");
  w.ctx.startClicked();
  assert.strictEqual(w.el("pending").textContent, "1 entry waiting to be sent", "a second tap adds nothing");
  w.ack({ ok: true, state: {} });
  w.ctx.showState(st("basketball", [{ type: "start" }]));
  assert.ok(!shown(w, "startBox"), "started: no button");
  assert.strictEqual(w.el("status").textContent, "LIVE");
  w.ctx.showState(st("basketball", [{ type: "start" }, { type: "undo" }]));
  assert.ok(shown(w, "startBox"), "START undone: the button is back");
  assert.strictEqual(w.el("status").textContent, "NOT STARTED YET");
  w.ctx.showState(st("basketball", [{ type: "point", team: "A", value: 2 }]));
  assert.ok(!shown(w, "startBox"), "scoring without START also starts the match (START is optional)");

  // an UNDO still waiting on the phone takes back the waiting START: the button comes back
  w.disconnect();
  w.ctx.showState(st("volleyball", []));
  w.ctx.startClicked();
  assert.ok(!shown(w, "startBox"));
  w.ctx.act("undo");
  assert.ok(shown(w, "startBox"), "START + UNDO both waiting: nothing counts, button shown");

  for (const sport of ["cricket", "football", "table_tennis"]) {
    w.ctx.showState(st(sport, []));
    assert.ok(!shown(w, "startBox"), sport + ": no START MATCH (toss / KICK-OFF does it)");
  }
  for (const sport of ["simple", "kabaddi", "tug_of_war", "badminton"]) {
    w.ctx.showState(st(sport, []));
    assert.ok(shown(w, "startBox"), sport + ": START MATCH shown");
  }
  w.ctx.showState({ ...st("simple", []), status: "finished" });
  assert.ok(!shown(w, "startBox"), "finished: no button");
  w.ctx.showState({ ...st("simple", []), started: undefined });
  assert.ok(!shown(w, "startBox"), "state from an older server (no 'started'): no button");
  assert.ok(w.ctx.entryText({ matchId: "m1", type: "start" }).endsWith("START MATCH"));
  w.el("match").onchange();
  assert.ok(!shown(w, "startBox"), "another match chosen: hidden until its state arrives");
  ok("START MATCH: shown before the first entry, hidden while waiting, back after UNDO, not for cricket / football");
}

// ---- 13. handball: THROW-OFF, GOAL +1, card form (warning limit -> 2 min), countdown, END HALF, extra time, shootout, remove, offline ----
{
  const handball = require("./engines/handball");
  const { effectivePoints } = require("./engine");
  let version = 0;
  const GROUP = { halfMinutes: 15, players: 7, knockout: false };
  const KNOCK = { halfMinutes: 15, players: 7, knockout: true };
  // entries at given seconds (created_at), like the database gives them; t0 = the phone's fake clock now
  const hbState = (events, config = GROUP, t0 = 1_000_000) => ({ matchId: "m1", name: "Match 1", sport: "handball", teamA: "CSE", teamB: "ECE",
    ...handball.compute(effectivePoints(events.map((e, i) => ({ seq: i + 1, created_at: t0 + (e.at === undefined ? i : e.at) * 1000, ...e }))), { config }),
    version: ++version });
  const TO = (n, at) => ({ type: "period_start", data: { period: n }, at });
  const END = (n, at) => ({ type: "end_period", data: { period: n }, at });
  const G = (team, at) => ({ type: "goal", data: { team }, at });
  const C = (team, color, shirt, at) => ({ type: "card", data: { team, color, shirt }, at });
  const shown = (w, id) => w.el(id).style.display === "block";
  const visible = (w, id) => w.el(id).style.display === "inline-block";
  const last = (w) => JSON.stringify([w.sent[0].payload.type, w.sent[0].payload.data]);
  const text = (w, id) => w.el(id).textContent;
  const type = (w, shirt, name = "") => { w.el("hbShirt").value = shirt; w.el("hbPlayerName").value = name; w.ctx.updateHandballUI(); };

  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState(hbState([]));
  assert.ok(shown(w, "hbView") && shown(w, "hbControls") && shown(w, "hbPlay") && !shown(w, "hbTie"), "handball view");
  assert.ok(!shown(w, "fbControls") && !shown(w, "kbControls") && !shown(w, "simpleControls") && !shown(w, "simpleView"), "no other sport's buttons");
  assert.ok(!shown(w, "startBox"), "no START MATCH: THROW-OFF does that job");
  assert.deepStrictEqual([text(w, "hbNameA"), text(w, "hbFinB"), text(w, "hbPeriod"), text(w, "hbCourt"), text(w, "hbWarn")],
    ["CSE", "Finish: ECE wins", "1st half (2 x 15 min): no throw-off yet", "On court: CSE 7 · ECE 7", "Warnings: CSE 0 of 3 · ECE 0 of 3"]);
  // before the throw-off: THROW-OFF and CARD, no GOAL
  assert.ok(visible(w, "hbThrowoff") && !visible(w, "hbEnd") && !visible(w, "hbGoalA"));
  w.ctx.hbGoal("A");
  assert.strictEqual(w.sent.length, 0, "no goal before the throw-off");
  w.ctx.hbThrowoff();
  assert.strictEqual(last(w), JSON.stringify(["period_start", { period: 1 }]));
  assert.ok(!visible(w, "hbThrowoff") && visible(w, "hbEnd") && visible(w, "hbGoalA"), "the throw-off waiting: the phone already plays the half");
  w.ctx.hbThrowoff();
  assert.strictEqual(w.sent.length, 1, "a double THROW-OFF tap sends once");
  w.ack({ ok: true });
  w.ctx.showState(hbState([TO(1)]));

  // GOAL +1 sends at once
  w.ctx.hbGoal("B");
  assert.deepStrictEqual([last(w), text(w, "hbSent")], [JSON.stringify(["goal", { team: "B" }]), "Sent: GOAL ECE"]);
  w.ack({ ok: true });

  // a card: CARD under CSE, colour, shirt + name, SAVE CARD
  w.ctx.hbOpen("A");
  assert.ok(shown(w, "hbForm") && !shown(w, "hbTeams") && !visible(w, "hbEnd"), "the card form");
  assert.deepStrictEqual([text(w, "hbFormTitle"), text(w, "hbSummary"), w.el("hbSave").disabled], ["CARD for a CSE player", "Tap WARNING, 2 MIN or RED", true]);
  w.ctx.hbPick("yellow");
  assert.strictEqual(text(w, "hbSummary"), "Type the shirt number of the player");
  type(w, "1000");
  assert.strictEqual(text(w, "hbSummary"), "Shirt number: 1 to 999");
  type(w, "5", "<b>");
  assert.strictEqual(text(w, "hbSummary"), "Name: up to 20 letters, numbers, spaces and . ' -");
  type(w, " 5 ", "  Ravi   K ");
  assert.deepStrictEqual([text(w, "hbSummary"), w.el("hbSave").disabled, w.el("hbColor_yellow").className], ["Will send: Warning CSE #5 Ravi K", false, "on"]);
  w.ctx.hbSave();
  assert.strictEqual(last(w), JSON.stringify(["card", { team: "A", color: "yellow", shirt: 5, name: "Ravi K" }]));
  assert.deepStrictEqual([shown(w, "hbForm"), text(w, "hbSent")], [false, "Sent: Warning CSE #5 Ravi K"]);
  w.ctx.hbSave();
  assert.strictEqual(w.sent.length, 1, "a double tap on SAVE CARD sends once (the form is closed)");
  // the warning still WAITS on the phone: a 2nd warning for #5 already says it counts as 2 MIN
  w.ctx.hbOpen("A");
  w.ctx.hbPick("yellow");
  type(w, "5");
  assert.strictEqual(text(w, "hbSummary"), "Will send: Warning CSE #5: counts as 2 MIN (warning limit: 1 per player, 3 per team)");
  w.ctx.hbCancel();
  assert.deepStrictEqual([w.sent.length, shown(w, "hbForm"), shown(w, "hbTeams")], [1, false, true], "Cancel sends nothing");
  w.ack({ ok: true });
  // 3 team warnings: the 4th (another player) counts as 2 MIN
  w.ctx.showState(hbState([TO(1), G("B"), C("A", "yellow", 5), C("A", "yellow", 6), C("A", "yellow", 7)]));
  assert.strictEqual(text(w, "hbWarn"), "Warnings: CSE 3 of 3 · ECE 0 of 3");
  w.ctx.hbOpen("A"); w.ctx.hbPick("yellow"); type(w, "8");
  assert.ok(text(w, "hbSummary").endsWith(": counts as 2 MIN (warning limit: 1 per player, 3 per team)"));
  w.ctx.hbPick("red");
  assert.strictEqual(text(w, "hbSummary"), "Will send: RED card CSE #8 (disqualified)");
  w.ctx.hbCancel();
  // a disqualified player: SAVE CARD is off
  w.ctx.showState(hbState([TO(1), C("B", "red", 9)]));
  assert.strictEqual(text(w, "hbWarn"), "Warnings: CSE 0 of 3 · ECE 0 of 3 · Disqualified: ECE #9");
  w.ctx.hbOpen("B"); w.ctx.hbPick("yellow"); type(w, "9");
  assert.deepStrictEqual([text(w, "hbSummary"), w.el("hbSave").disabled], ["ECE #9 is disqualified: no more cards", true]);
  w.ctx.hbCancel();
  // the 3rd 2 MIN of a player = RED
  w.ctx.showState(hbState([TO(1), C("B", "two_min", 4), C("B", "two_min", 4)]));
  w.ctx.hbOpen("B"); w.ctx.hbPick("two_min"); type(w, "4");
  assert.strictEqual(text(w, "hbSummary"), "Will send: 2 MIN ECE #4: RED, 3rd 2 MIN of this player (disqualified)");
  w.ctx.hbCancel();

  // the countdown: throw-off 100 s ago, 2 MIN 30 s ago -> 1:30 left, ticking with the phone clock
  const t0 = w.clock - 100000;
  w.ctx.showState(hbState([TO(1, 0), C("B", "two_min", 4, 70)], GROUP, t0));
  assert.deepStrictEqual([text(w, "hbSusp"), text(w, "hbCourt")], ["ECE #4: 2 MIN 1:30", "On court: CSE 7 · ECE 6"]);
  w.advance(45000); w.render();
  assert.strictEqual(text(w, "hbSusp"), "ECE #4: 2 MIN 0:45", "counts down every second (render tick)");
  w.advance(45000); w.render();
  assert.deepStrictEqual([text(w, "hbSusp"), text(w, "hbCourt")], ["", "On court: CSE 7 · ECE 7"], "over: the team is complete again");
  // a phone clock 1 minute fast: the Date header of the server fixes it
  w.ctx.hbClockFrom({ headers: { get: (h) => (h === "Date" ? new Date(w.clock - 60000).toUTCString() : null) } });
  w.ctx.showState(hbState([TO(1, 0), C("B", "two_min", 4, 70)], GROUP, t0));
  const left = text(w, "hbSusp");
  // phone now = throw-off + 190 s, server now = + 130 s: 60 s of the 2 minutes are gone
  assert.ok(left === "ECE #4: 2 MIN 1:00" || left === "ECE #4: 2 MIN 1:01", "server clock used (" + left + ")");
  w.ctx.hbClockFrom({ headers: { get: () => "not a date" } });            // a bad header keeps the offset
  w.ctx.hbClockFrom(null);
  w.ctx.hbClockFrom({ headers: { get: (h) => (h === "Date" ? new Date(w.clock).toUTCString() : null) } });
  // at half time the countdown stops
  const t1 = w.clock - 1000000;
  w.ctx.showState(hbState([TO(1, 0), C("A", "two_min", 3, 800), END(1, 890)], GROUP, t1));
  assert.strictEqual(text(w, "hbSusp"), "CSE #3: 2 MIN 0:30 (stopped: half not being played)");
  w.advance(60000); w.render();
  assert.strictEqual(text(w, "hbSusp"), "CSE #3: 2 MIN 0:30 (stopped: half not being played)", "half time: it does not run");
  assert.deepStrictEqual([shown(w, "hbBreakNow"), text(w, "hbBreakNow"), text(w, "hbThrowoff"), visible(w, "hbGoalA")], [true, "HALF TIME", "THROW-OFF 2nd half", false]);

  // END HALF asks first and says what happens
  w.ctx.showState(hbState([TO(1), G("A"), END(1), TO(2), G("B")]));
  w.setConfirm(false);
  w.ctx.hbEndHalf();
  assert.strictEqual(w.sent.length, 0, "Cancel: nothing sent");
  assert.ok(w.confirms[w.confirms.length - 1].includes("The score is level: next you choose DRAW or EXTRA TIME."));
  w.setConfirm(true);
  w.ctx.hbGoal("A");                                                             // waiting on the phone: counted in the question
  w.ctx.hbEndHalf();
  assert.ok(w.confirms[w.confirms.length - 1].includes("This ENDS THE MATCH: CSE wins 2-1."), w.confirms[w.confirms.length - 1]);
  assert.ok(w.confirms[w.confirms.length - 1].includes("1 entries are still waiting"));
  assert.ok(shown(w, "hbWait") && !shown(w, "hbPlay"), "the end of half 2 waits: the buttons wait for the server");
  w.ack({ ok: true }); w.ack({ ok: true });

  // level group match: DRAW or the extra time throw-off
  const gEnd = [TO(1), END(1), TO(2), { type: "end_period", data: { period: 2, ask: true } }];
  w.ctx.showState(hbState(gEnd));
  assert.ok(shown(w, "hbLevel") && shown(w, "hbPlay") && visible(w, "hbThrowoff"));
  assert.strictEqual(text(w, "hbBreakNow"), "FULL TIME: LEVEL. Next: DRAW or EXTRA TIME");
  w.ctx.hbDraw();
  assert.ok(w.confirms[w.confirms.length - 1].startsWith("End the match as a DRAW 0-0?"));
  assert.strictEqual(last(w), JSON.stringify(["finish", { winner: "draw" }]));
  w.ack({ ok: true });
  w.ctx.showState(hbState(gEnd));
  w.ctx.hbThrowoff();
  assert.ok(!shown(w, "hbLevel"), "extra time waits on the phone: no draw any more");
  w.ack({ ok: true });
  w.ctx.showState(hbState([...gEnd, TO(3), END(3)]));
  assert.ok(shown(w, "hbLevel") && shown(w, "hbDecide") && !shown(w, "hbPlay"), "after extra time: draw or shootout");
  // level knockout: THROW-OFF of extra time, then the shootout
  const lvl = [TO(1), G("A"), END(1), TO(2), G("B")];
  w.ctx.showState(hbState(lvl, KNOCK));
  w.setConfirm(false); w.ctx.hbEndHalf(); w.setConfirm(true);
  assert.ok(w.confirms[w.confirms.length - 1].includes("The score is level: next comes EXTRA TIME."));
  w.ctx.showState(hbState([...lvl, END(2)], KNOCK));
  assert.ok(!shown(w, "hbLevel") && !shown(w, "hbDecide") && !shown(w, "hbShoot") && shown(w, "hbPlay"));
  assert.deepStrictEqual([text(w, "hbThrowoff"), text(w, "hbBreakNow")], ["THROW-OFF Extra time", "FULL TIME: LEVEL. Next: EXTRA TIME"]);
  w.ctx.hbThrowoff();
  assert.strictEqual(last(w), JSON.stringify(["period_start", { period: 3 }]));
  w.ack({ ok: true });
  const aet = [...lvl, END(2), TO(3)];
  w.ctx.showState(hbState(aet, KNOCK));
  assert.deepStrictEqual([text(w, "hbPeriod"), text(w, "hbHalves")], ["Extra time", "H1 1-0 · H2 0-1 · Extra time 0-0 (now)"]);
  w.ctx.hbEndHalf();
  assert.ok(w.confirms[w.confirms.length - 1].includes("next comes the PENALTY SHOOTOUT"));
  assert.ok(shown(w, "hbWait"), "the end of extra time waits for the server");
  w.ack({ ok: true });
  w.ctx.showState(hbState([...aet, END(3)], KNOCK));
  assert.ok(shown(w, "hbDecide") && !shown(w, "hbPlay") && w.el("hbShootBtn").disabled, "who shoots first?");
  w.ctx.hbPickFirst("B");
  assert.ok(!w.el("hbShootBtn").disabled);
  w.ctx.hbStartShootout();
  assert.ok(w.confirms[w.confirms.length - 1].startsWith("Start the PENALTY SHOOTOUT: 5 shots each, ECE shoots first?"));
  assert.strictEqual(last(w), JSON.stringify(["shootout_start", { kicks: 5, first: "B" }]));
  assert.ok(shown(w, "hbShoot"), "the phone already shows the shootout");
  w.ack({ ok: true });
  const so = [...aet, END(3), { type: "shootout_start", data: { kicks: 5, first: "B" } }];
  w.ctx.showState(hbState(so, KNOCK));
  assert.deepStrictEqual([text(w, "hbNext"), text(w, "hbShootLine"), w.el("hbFixBtn").style.display],
    ["Next shot: ECE (shot 1)", "Penalties: CSE 0 - 0 ECE · 5 shots each", "none"]);
  w.ctx.hbKick("scored");
  assert.strictEqual(last(w), JSON.stringify(["kick", { team: "B", outcome: "scored" }]));
  const sentNow = w.sent.length;
  w.ctx.hbKick("scored");
  assert.strictEqual(w.sent.length, sentNow, "a double tap is not the other team's shot");
  assert.strictEqual(text(w, "hbNext"), "Next shot: CSE (shot 1)");
  w.ack({ ok: true });
  w.advance(2000);

  // fix a mistake: goals and cards, newest first
  w.ctx.showState(hbState([TO(1), G("A"), C("B", "yellow", 5), C("B", "yellow", 5)]));
  w.ctx.toggleHbFix();
  assert.deepStrictEqual(w.el("hbFixList").children.map((c) => c.textContent), [
    "Remove: Warning ECE #5: counts as 2 MIN (warning limit: 1 per player, 3 per team) (1st half)",
    "Remove: Warning ECE #5 (1st half)", "Remove: GOAL CSE (1st half, 1-0)"]);
  w.el("hbFixList").children[2].onclick();
  assert.strictEqual(last(w), JSON.stringify(["remove", { seq: 2 }]));
  assert.ok(!shown(w, "hbFix"));
  w.ack({ ok: true });

  // finished: no buttons; entry words for the waiting list
  w.ctx.showState(hbState([TO(1), G("A"), END(1), TO(2), END(2)]));
  assert.ok(!shown(w, "hbControls") && shown(w, "hbView"));
  assert.strictEqual(text(w, "status"), "FINISHED. Team A won 1-0");
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "card", data: { team: "B", color: "two_min", shirt: 4, name: "Ravi" } }), "Match 1: 2 MIN team B #4 Ravi");
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "period_start", data: { period: 2 } }), "Match 1: Throw-off 2nd half");
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "end_period", data: { period: 1 } }), "Match 1: End 1st half");
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "goal", data: { team: "A" } }), "Match 1: GOAL team A");
  // another match chosen: the form and fix list are reset
  w.ctx.showState(hbState([TO(1)]));
  w.ctx.hbOpen("A");
  w.el("match").onchange();
  assert.ok(!shown(w, "hbView") && !shown(w, "hbControls"));
  w.ctx.showState(hbState([TO(1)]));
  assert.ok(!shown(w, "hbForm") && shown(w, "hbTeams"), "the old card form is gone");
  ok("handball: throw-off, goals, card form with the warning limit, countdown, END HALF, extra time, shootout, remove");
}

// ---- 14. frisbee: START HALF, GOAL +1 (lock, winning goal asks), TIMEOUT (1 per half, countdown), HALF TIME, TIME UP, remove ----
{
  const frisbee = require("./engines/frisbee");
  const { effectivePoints } = require("./engine");
  let version = 0;
  const CFG = { cap: 9, players: 7 };
  const frState = (events, config = CFG, t0 = 1_000_000) => ({ matchId: "m1", name: "Match 1", sport: "frisbee", teamA: "CSE", teamB: "ECE",
    ...frisbee.compute(effectivePoints(events.map((e, i) => ({ seq: i + 1, created_at: t0 + (e.at === undefined ? i : e.at) * 1000, ...e }))), { config }),
    version: ++version });
  const ST = (n, at) => ({ type: "period_start", data: { period: n }, at });
  const END = (n, at) => ({ type: "end_period", data: { period: n }, at });
  const G = (team, at) => ({ type: "goal", data: { team }, at });
  const TOUT = (team, at) => ({ type: "break", data: { team }, at });
  const goals = (team, n) => Array.from({ length: n }, () => G(team));
  const shown = (w, id) => w.el(id).style.display === "block";
  const visible = (w, id) => w.el(id).style.display === "inline-block";
  const last = (w) => JSON.stringify([w.sent[0].payload.type, w.sent[0].payload.data]);
  const text = (w, id) => w.el(id).textContent;

  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState(frState([]));
  assert.ok(shown(w, "frView") && shown(w, "frControls") && shown(w, "frPlay"), "frisbee view");
  assert.ok(!shown(w, "hbControls") && !shown(w, "fbControls") && !shown(w, "simpleControls") && !shown(w, "simpleView"), "no other sport's buttons");
  assert.ok(!shown(w, "startBox"), "no START MATCH: START 1st HALF does that job");
  assert.deepStrictEqual([text(w, "frNameA"), text(w, "frFinB"), text(w, "frPeriod"), text(w, "frTarget")],
    ["CSE", "Finish: ECE wins", "1st half (40 min, half at 20): not started yet", "Game to 9"]);
  assert.ok(visible(w, "frStart") && !visible(w, "frHalf") && !visible(w, "frGoalA") && !visible(w, "frToutA"));
  assert.strictEqual(text(w, "frStart"), "START 1st half");
  w.ctx.frGoal("A");
  assert.strictEqual(w.sent.length, 0, "no goal before START");
  w.ctx.frStartHalf();
  assert.strictEqual(last(w), JSON.stringify(["period_start", { period: 1 }]));
  assert.ok(!visible(w, "frStart") && visible(w, "frHalf") && visible(w, "frGoalA"), "START waiting: the phone already plays the half");
  w.ctx.frStartHalf();
  assert.strictEqual(w.sent.length, 1, "a double START tap sends once");
  w.ack({ ok: true });
  w.ctx.showState(frState([ST(1)]));

  // GOAL +1: sent at once, then locked 1.5 s (a double tap is one goal)
  w.ctx.frGoal("B");
  assert.deepStrictEqual([last(w), text(w, "frSent"), w.el("frGoalA").disabled], [JSON.stringify(["goal", { team: "B" }]), "Sent: GOAL ECE", true]);
  w.ctx.frGoal("B");
  assert.strictEqual(w.sent.length, 1, "double tap: one goal");
  w.ack({ ok: true });
  w.advance(1600); w.render();
  assert.strictEqual(w.el("frGoalA").disabled, false, "unlocked after 1.5 s");

  // TIMEOUT: asks, one per team per half (also while the first one still waits on the phone)
  w.ctx.showState(frState([ST(1), G("B")]));
  w.setConfirm(false);
  w.ctx.frTimeout("A");
  assert.strictEqual(w.sent.length, 0, "Cancel: nothing sent");
  w.setConfirm(true);
  w.ctx.frTimeout("A");
  assert.strictEqual(last(w), JSON.stringify(["break", { team: "A" }]));
  assert.deepStrictEqual([w.el("frToutA").disabled, text(w, "frToutA"), w.el("frToutB").disabled], [true, "TIMEOUT used", false]);
  w.ctx.frTimeout("A");
  assert.strictEqual(w.sent.length, 1, "the 2nd timeout of a team in a half is not sent");
  w.ack({ ok: true });

  // the timeout countdown: timeout 30 s ago -> 1:30, then it runs down and goes away
  const t0 = w.clock - 100000;
  w.ctx.showState(frState([ST(1, 0), TOUT("A", 70)], CFG, t0));
  assert.deepStrictEqual([shown(w, "frTimeout"), text(w, "frTimeout")], [true, "TIMEOUT: CSE 1:30"]);
  w.advance(45000); w.render();
  assert.strictEqual(text(w, "frTimeout"), "TIMEOUT: CSE 0:45", "counts down every second (render tick)");
  w.advance(45000); w.render();
  assert.ok(!shown(w, "frTimeout"), "over after 2 minutes");

  // HALF TIME asks, then START 2nd HALF; a new timeout each half
  w.ctx.showState(frState([ST(1), G("A"), TOUT("A")]));
  w.ctx.frEndPeriod();
  assert.ok(w.confirms[w.confirms.length - 1].startsWith("HALF TIME?"));
  assert.strictEqual(last(w), JSON.stringify(["end_period", { period: 1 }]));
  assert.ok(visible(w, "frStart") && !visible(w, "frGoalA") && text(w, "frStart") === "START 2nd half", "half time waiting on the phone");
  w.ack({ ok: true });
  w.ctx.showState(frState([ST(1), G("A"), TOUT("A"), END(1)]));
  assert.deepStrictEqual([text(w, "frBreakNow"), text(w, "frHalves")], ["HALF TIME", "H1 1-0"]);
  w.ctx.showState(frState([ST(1), G("A"), TOUT("A"), END(1), ST(2)]));
  assert.deepStrictEqual([w.el("frToutA").disabled, text(w, "frHalf"), shown(w, "frBreakNow")], [false, "TIME UP (40 min)", false]);

  // TIME UP: says the new target; then the button is gone and the target is shown
  w.ctx.showState(frState([ST(1), ...goals("A", 3), END(1), ST(2), ...goals("B", 4)]));
  w.ctx.frEndPeriod();
  assert.ok(w.confirms[w.confirms.length - 1].includes("The score is 3-4: the first team to 5 now wins."), w.confirms[w.confirms.length - 1]);
  assert.deepStrictEqual([visible(w, "frHalf"), text(w, "frTarget")], [false, "TIME UP: first to 5 wins"], "time up waiting on the phone");
  w.ack({ ok: true });
  w.ctx.showState(frState([ST(1), ...goals("A", 3), END(1), ST(2), ...goals("B", 4), END(2)]));
  // the winning goal asks first; a 2nd goal while it waits is not possible (the result is the server's)
  w.setConfirm(false);
  w.ctx.frGoal("B");
  assert.strictEqual(w.sent.length, 0, "Cancel on the winning goal: nothing sent");
  assert.ok(w.confirms[w.confirms.length - 1].includes("This ENDS THE MATCH: ECE wins 5-3 (first to 5)."), w.confirms[w.confirms.length - 1]);
  w.setConfirm(true);
  w.ctx.frGoal("B");
  assert.strictEqual(last(w), JSON.stringify(["goal", { team: "B" }]));
  assert.ok(shown(w, "frWait") && !shown(w, "frPlay"), "the winning goal waits: the buttons wait for the server");
  w.ack({ ok: true });
  w.ctx.showState(frState([ST(1), ...goals("A", 3), END(1), ST(2), ...goals("B", 4), END(2), G("B")]));
  assert.ok(!shown(w, "frControls") && shown(w, "frView"));
  assert.deepStrictEqual([text(w, "status"), text(w, "frTarget"), text(w, "frHalves")], ["FINISHED. Team B won 5-3", "", "H1 3-0 · H2 0-5"]);

  // fix a mistake: goals and timeouts, newest first
  w.advance(2000);
  w.ctx.showState(frState([ST(1), G("A"), TOUT("B")]));
  w.ctx.toggleFrFix();
  assert.deepStrictEqual(w.el("frFixList").children.map((c) => c.textContent), ["Remove: TIMEOUT ECE (1st half)", "Remove: GOAL CSE (1st half, 1-0)"]);
  w.el("frFixList").children[1].onclick();
  assert.strictEqual(last(w), JSON.stringify(["remove", { seq: 2 }]));
  assert.ok(!shown(w, "frFix"));
  w.ack({ ok: true });

  // entry words for the waiting list
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "break", data: { team: "B" } }), "Match 1: Timeout team B");
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "period_start", data: { period: 2 } }), "Match 1: Start 2nd half");
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "end_period", data: { period: 1 } }), "Match 1: Half time");
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "end_period", data: { period: 2 } }), "Match 1: Time up");
  assert.strictEqual(w.ctx.entryText({ matchId: "m1", type: "goal", data: { team: "A" } }), "Match 1: GOAL team A");
  // another match chosen: views hidden, fix list closed
  w.ctx.toggleFrFix();
  w.el("match").onchange();
  assert.ok(!shown(w, "frView") && !shown(w, "frControls") && !shown(w, "frFix"));
  ok("frisbee: start half, goals with the double-tap lock, timeouts + countdown, half time, time up, winning goal, remove");
}

// ---- Valorant / BGMI on the scorer page (an admin sees every match): a note, no buttons, no UNDO ----
{
  const shown = (w, id) => w.el(id).style.display === "block";
  const w = makeWorld({ preset: { "scorer-session": session } });
  w.connect();
  w.ctx.showState({ matchId: "m1", name: "Valorant Final", sport: "valorant", teamA: "CSE", teamB: "ECE", stream: true, status: "live", winner: null, version: 0, started: false });
  assert.ok(shown(w, "streamNote"), "the 'live stream only' note");
  for (const id of ["simpleView", "simpleControls", "ttControls", "bbControls", "kbControls", "fbControls", "hbControls", "twControls", "crControls", "crToss", "undoRow", "startBox"]) {
    assert.ok(!shown(w, id), "valorant: " + id + " hidden");
  }
  assert.strictEqual(w.el("status").textContent, "LIVE STREAM ONLY: no scoring");
  w.el("match").onchange();
  assert.ok(!shown(w, "streamNote"), "another match chosen: note hidden");
  ok("Valorant / BGMI: no buttons on the scorer page");
}

// ---- 15. team players box: load, open before START / folded after, save, refused, someone else saved, offline, leave ----
{
  const shown = (w, id) => w.el(id).style.display === "block";
  const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
  const calls = [];
  let srv = { enabled: true, players: { A: [{ shirt: 7, name: "Rahul" }], B: [] }, version: 3 };
  let mode = "ok";                                         // ok | bad | conflict | offline | expired
  const fetchFn = async (url, opts = {}) => {
    const method = opts.method || "GET";
    calls.push({ url, method, auth: opts.headers && opts.headers.Authorization, body: opts.body ? JSON.parse(opts.body) : null });
    if (url === "/api/my-matches") return { status: 200, ok: true, json: async () => [{ id: "m1", name: "Match 1" }, { id: "m2", name: "Match 2" }] };
    if (!url.startsWith("/api/match/")) return { status: 200, ok: true, json: async () => ({}) };
    if (mode === "offline") throw new Error("network down");
    if (mode === "expired") return { status: 401, ok: false, json: async () => ({ error: "login required" }) };
    if (method === "GET") return { status: 200, ok: true, json: async () => (url.includes("/m2/") ? { enabled: false, players: { A: [], B: [] }, version: 0 } : srv) };
    if (mode === "bad") return { status: 400, ok: false, json: async () => ({ error: "IT line 1: shirt number must be 1 to 999" }) };
    if (mode === "conflict") return { status: 409, ok: false, json: async () => ({ error: "someone else changed the players. Reload to see their list, then make your change again" }) };
    srv = { enabled: true, players: { A: [{ shirt: 9, name: "Amit Patel" }], B: [{ shirt: null, name: "Dev" }] }, version: srv.version + 1 };
    return { status: 200, ok: true, json: async () => ({ ok: true, players: srv.players, version: srv.version }) };
  };
  const gets = () => calls.filter((c) => c.method === "GET" && c.url.startsWith("/api/match/")).length;
  const puts = () => calls.filter((c) => c.method === "PUT");
  const st = (started) => ({ matchId: "m1", name: "Match 1", sport: "simple", teamA: "CSE", teamB: "IT", scoreA: 0, scoreB: 0, status: "live", winner: null, version: 0, started });

  const w = makeWorld({ preset: { "scorer-session": session }, fetchFn });
  assert.ok(!shown(w, "plBox"), "nothing shown before the list has loaded");
  w.connect();
  await settle();
  assert.deepStrictEqual(calls.find((c) => c.url === "/api/match/m1/players"), { url: "/api/match/m1/players", method: "GET", auth: "Bearer t", body: null });
  assert.ok(shown(w, "plBox") && !shown(w, "plForm"), "loaded; folded also before the start (user 2026-12-06: toss / START near the top)");
  assert.deepStrictEqual([w.el("plA").value, w.el("plB").value], ["7 Rahul", ""]);

  w.ctx.showState(st(false));
  assert.deepStrictEqual([w.el("plLabelA").textContent, w.el("plLabelB").textContent], ["CSE players", "IT players"]);
  assert.ok(!shown(w, "plForm"), "not started: still folded");
  assert.strictEqual(w.el("plToggle").textContent, "Team players: CSE 1, IT 0. Tap to edit");
  w.ctx.plToggle();
  assert.ok(shown(w, "plForm"), "opened before the start");
  w.ctx.showState(st(true));
  assert.ok(!shown(w, "plForm"), "the match started: folded, so the score buttons stay on top");
  assert.strictEqual(w.el("plToggle").textContent, "Team players: CSE 1, IT 0. Tap to edit");
  w.ctx.plToggle();
  assert.ok(shown(w, "plForm"), "no lock: opens after the start");
  assert.strictEqual(w.el("plToggle").textContent, "Hide team players");
  w.ctx.showState(st(true));
  assert.ok(shown(w, "plForm"), "a new score does not close what the scorer opened");

  // typed, refused by the server: message, text kept, still not saved
  w.el("plA").value = "9 Amit Patel"; w.el("plB").value = "Dev"; w.ctx.plEdited();
  assert.strictEqual(w.el("plMsg").textContent, "Not saved yet. Tap SAVE PLAYERS.");
  mode = "bad";
  await w.ctx.plSave();
  assert.deepStrictEqual(puts()[0], { url: "/api/match/m1/players", method: "PUT", auth: "Bearer t", body: { A: "9 Amit Patel", B: "Dev", version: 3 } });
  assert.strictEqual(w.el("plMsg").textContent, "NOT saved: IT line 1: shirt number must be 1 to 999. Your text is kept.");
  assert.deepStrictEqual([w.el("plA").value, w.el("plB").value], ["9 Amit Patel", "Dev"]);
  w.ctx.plToggle();
  assert.strictEqual(w.el("plToggle").textContent, "Team players: CSE 1, IT 0 (NOT SAVED). Tap to edit");
  w.ctx.plToggle();

  // saved: the cleaned list from the server, the new version is used next time; never through the score queue
  mode = "ok";
  const p1 = w.ctx.plSave(), p2 = w.ctx.plSave();          // a double tap
  await Promise.all([p1, p2]);
  assert.strictEqual(puts().length, 2, "the double tap sent ONE more save");
  assert.ok(/^Saved \u2713 \d\d:\d\d$/.test(w.el("plMsg").textContent), w.el("plMsg").textContent);
  assert.deepStrictEqual([w.el("plA").value, w.el("plB").value], ["9 Amit Patel", "Dev"]);
  assert.strictEqual(w.sent.length, 0, "no score entry was sent");

  // the server's live message about our own save: ignored (no reload, message stays)
  const g0 = gets();
  w.serverSays("players:update", { matchId: "m1", players: srv.players, version: 4 });
  await settle();
  assert.strictEqual(gets(), g0);
  // someone else saved (version 5), nothing typed here: the new list is loaded
  srv = { enabled: true, players: { A: [{ shirt: 1, name: "Om" }], B: [] }, version: 5 };
  w.serverSays("players:update", { matchId: "m1", players: srv.players, version: 5 });
  w.serverSays("players:update", { matchId: "m2", players: srv.players, version: 9 });   // another match: ignored
  await settle();
  assert.strictEqual(gets(), g0 + 1);
  assert.strictEqual(w.el("plA").value, "1 Om");
  assert.strictEqual(w.el("plMsg").textContent, "Someone else saved the team players: showing their list.");
  // someone else saved while we were typing: our text stays, a button offers their list
  w.el("plB").value = "Raj"; w.ctx.plEdited();
  srv = { ...srv, version: 6 };
  w.serverSays("players:update", { matchId: "m1", players: srv.players, version: 6 });
  await settle();
  assert.strictEqual(gets(), g0 + 1, "not loaded over the typing");
  assert.strictEqual(w.el("plB").value, "Raj");
  assert.ok(w.el("plMsg").textContent.startsWith("Someone else just saved the team players."));
  assert.strictEqual(w.el("plReload").style.display, "inline-block");

  // saving from the old version is refused (409): text kept; "Load the saved list" asks first
  mode = "conflict";
  await w.ctx.plSave();
  assert.strictEqual(puts().at(-1).body.version, 5);
  assert.ok(w.el("plMsg").textContent.startsWith("NOT saved: someone else changed the players."));
  assert.strictEqual(w.el("plB").value, "Raj");
  w.setConfirm(false);
  w.ctx.plReloadClicked();
  await settle();
  assert.strictEqual(w.el("plB").value, "Raj", "said no: typing kept");
  assert.ok(w.confirms.at(-1).includes("What you typed here will be lost"));
  w.setConfirm(true);
  w.ctx.plReloadClicked();
  await settle();
  assert.deepStrictEqual([w.el("plA").value, w.el("plB").value, w.el("plMsg").textContent], ["1 Om", "", "Loaded the saved list."]);
  assert.strictEqual(w.el("plReload").style.display, "none");
  mode = "ok";
  await w.ctx.plSave();
  assert.strictEqual(puts().at(-1).body.version, 6, "after loading, the save uses the new version");

  // no network: clear message, text kept
  w.el("plA").value = "5 Jay"; w.ctx.plEdited();
  mode = "offline";
  await w.ctx.plSave();
  assert.strictEqual(w.el("plMsg").textContent, "NOT saved: no network. Your text is kept. Tap SAVE PLAYERS again.");
  assert.strictEqual(w.el("plA").value, "5 Jay");

  // another match while names are not saved: asked first; "no" stays on this match
  mode = "ok";
  await settle();                                          // the 30 s match list (m1, m2) is in the select
  w.setConfirm(false);
  w.el("match").value = "m2";
  w.el("match").onchange();
  assert.strictEqual(w.el("match").value, "m1");
  assert.strictEqual(w.confirms.at(-1), "The team players you typed are NOT saved. Leave without saving?");
  assert.strictEqual(w.el("plA").value, "5 Jay");
  w.setConfirm(true);
  w.el("match").value = "m2";
  w.el("match").onchange();
  assert.ok(!shown(w, "plBox"), "box hidden at once for the new match");
  await settle();
  assert.ok(!shown(w, "plBox"), "m2 is badminton / Valorant / BGMI (enabled: false): no box");
  const n = puts().length;
  await w.ctx.plSave();
  assert.strictEqual(puts().length, n, "no save for a match without a players box");

  // login expired while loading: back to the login box
  mode = "expired";
  w.el("match").value = "m1";
  w.el("match").onchange();
  await settle();
  assert.strictEqual(w.el("loginBox").style.display, "block");
  assert.strictEqual(w.el("loginErr").textContent, "Session expired. Please log in again.");
  ok("team players box: open before start, folded after, save / refused / someone else saved / offline / unsaved warning");
}

// ---- 16. team players: offline when the page opens -> the box loads when the phone is back online ----
{
  let online = false;
  const fetchFn = async (url) => {
    if (url === "/api/my-matches") return { status: 200, ok: true, json: async () => [{ id: "m1", name: "Match 1" }] };
    if (!online) throw new Error("network down");
    return { status: 200, ok: true, json: async () => ({ enabled: true, players: { A: [], B: [{ shirt: null, name: "Asha" }] }, version: 0 }) };
  };
  const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
  const w = makeWorld({ preset: { "scorer-session": session }, fetchFn });
  w.connect();
  await settle();
  assert.notStrictEqual(w.el("plBox").style.display, "block");
  online = true;
  w.disconnect(); w.connect();
  await settle();
  assert.strictEqual(w.el("plBox").style.display, "block");
  assert.strictEqual(w.el("plB").value, "Asha");
  ok("team players box loads after the phone comes back online");
}

await blockedTest;
};
