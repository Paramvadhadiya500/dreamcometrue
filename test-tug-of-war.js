// Tug of War engine tests (best of 3 pulls, the college rule for every category). Called from test.js.
// Pure: no database, no server.
const assert = require("assert");
const { effectivePoints } = require("./engine");
const { getEngine } = require("./engines");
const { buildStandings } = require("./standings");
const { buildHistory } = require("./audit");
const { scoreSentence, tugOfWarLines, tugOfWarPop } = require("./public/js/match-logic");

module.exports = function testTugOfWar() {
  const tw = getEngine("tug_of_war");
  assert.ok(tw, "the registry returns the tug of war engine");

  const P = (team, pull) => ({ type: "point", team, data: { pull } });
  const FIN = (winner) => ({ type: "finish", data: { winner } });
  const run = (evs) => tw.compute(effectivePoints(evs), { config: {} });

  // ---- before the first pull ----
  let s = run([]);
  assert.deepStrictEqual([s.pullsA, s.pullsB, s.currentPull, s.isDeciding, s.status, s.winner], [0, 0, 1, false, "live", null]);
  assert.deepStrictEqual([s.bestOf, s.pullsToWin], [3, 2]);

  // ---- 2-0 ends the match: no pull 3 ----
  s = run([P("A", 1), P("A", 2)]);
  assert.deepStrictEqual([s.pullsA, s.pullsB, s.status, s.winner, s.ended, s.resultText], [2, 0, "finished", "A", "normal", "Team A won 2-0"]);
  assert.deepStrictEqual(s.pulls, ["A", "A"]);

  // ---- 1-1 = deciding pull, then 2-1 ----
  s = run([P("A", 1), P("B", 2)]);
  assert.deepStrictEqual([s.pullsA, s.pullsB, s.currentPull, s.isDeciding, s.status], [1, 1, 3, true, "live"]);
  s = run([P("A", 1), P("B", 2), P("B", 3)]);
  assert.deepStrictEqual([s.winner, s.resultText, s.isDeciding], ["B", "Team B won 2-1", false]);

  // ---- nothing counts after the match is over ----
  s = run([P("A", 1), P("A", 2), P("B", 3), FIN("B")]);
  assert.deepStrictEqual([s.pullsA, s.pullsB, s.winner, s.ended], [2, 0, "A", "normal"]);

  // ---- undo takes back the last pull (also the match-winning one) ----
  s = run([P("A", 1), P("A", 2), { type: "undo" }]);
  assert.deepStrictEqual([s.pullsA, s.status, s.currentPull], [1, "live", 2]);
  s = run([P("A", 1), { type: "undo" }, P("B", 1)]);
  assert.deepStrictEqual([s.pullsA, s.pullsB, s.pulls], [0, 1, ["B"]]);

  // ---- walkover (before a pull) and referee decision (after a pull) ----
  s = run([FIN("B")]);
  assert.deepStrictEqual([s.winner, s.ended, s.resultText, s.status], ["B", "walkover", "Team B won (walkover)", "finished"]);
  s = run([P("A", 1), FIN("B")]);
  assert.deepStrictEqual([s.winner, s.ended, s.resultText], ["B", "referee", "Team B won (referee decision, pulls 1-0)"]);
  s = run([FIN("C")]);
  assert.strictEqual(s.status, "live", "a bad winner is ignored (the server never stores one)");

  // ---- validate: the pull number protects against a double tap and a second scorer ----
  const live0 = run([]);
  assert.strictEqual(tw.validate(P("A", 1), live0), null);
  assert.strictEqual(tw.validate({ type: "point", team: "A", value: 1, data: { pull: 1 } }, live0), null, "value 1 is fine");
  assert.strictEqual(tw.validate({ type: "point", team: "A", value: 2, data: { pull: 1 } }, live0), "bad value");
  assert.strictEqual(tw.validate({ type: "point", team: "C", data: { pull: 1 } }, live0), "bad team");
  assert.strictEqual(tw.validate({ type: "point", team: "A" }, live0), "pull number missing");
  assert.strictEqual(tw.validate({ type: "point", team: "A", data: { pull: "1" } }, live0), "pull number missing");
  assert.strictEqual(tw.validate({ type: "point", team: "A", data: { pull: 4 } }, live0), "pull number missing");
  assert.strictEqual(tw.validate(P("A", 2), live0), "pull 1 is not recorded yet");
  const live1 = run([P("A", 1)]);
  assert.strictEqual(tw.validate(P("A", 1), live1), "pull 1 is already recorded", "a double tap of pull 1 is refused");
  assert.strictEqual(tw.validate(P("B", 1), live1), "pull 1 is already recorded", "a second scorer's pull 1 is refused");
  assert.strictEqual(tw.validate(P("B", 2), live1), null);
  const done = run([P("A", 1), P("A", 2)]);
  assert.strictEqual(tw.validate(P("A", 3), done), "match already finished");
  assert.strictEqual(tw.validate(FIN("A"), done), "match already finished");
  assert.strictEqual(tw.validate(FIN("A"), live1), null);
  assert.strictEqual(tw.validate({ type: "finish" }, live1), "choose the winner");
  assert.strictEqual(tw.validate({ type: "finish", data: { winner: "X" } }, live1), "choose the winner");
  assert.strictEqual(tw.validate({ type: "end_period", data: { period: 1 } }, live1), "unknown action");
  assert.strictEqual(tw.validate({ type: "ball", data: {} }, live1), "unknown action");

  // ---- clean: only the pull number / the winner is stored ----
  assert.deepStrictEqual(tw.clean({ type: "point", team: "A", data: { pull: 2, extra: "x" } }), { pull: 2 });
  assert.deepStrictEqual(tw.clean({ type: "finish", data: { winner: "B", why: "x" } }), { winner: "B" });
  assert.strictEqual(tw.clean({ type: "point", team: "A" }), null);

  // ---- result() and headline() ----
  const names = { A: "CSE", B: "ECE" };
  assert.strictEqual(tw.headline(run([]), names), "CSE 0-0 ECE (pull 1)");
  assert.strictEqual(tw.headline(run([P("A", 1)]), names), "CSE 1-0 ECE (pull 2)");
  assert.strictEqual(tw.headline(run([P("A", 1), P("B", 2)]), names), "CSE 1-1 ECE (deciding pull)");
  assert.strictEqual(tw.headline(run([P("A", 1), P("B", 2), P("A", 3)]), names), "CSE 2-1 ECE");
  assert.strictEqual(tw.headline(run([FIN("A")]), names), "CSE won (walkover)");
  assert.strictEqual(tw.headline(run([P("B", 1), FIN("A")]), names), "CSE won (referee decision), pulls 0-1");
  assert.deepStrictEqual(tw.result(run([P("A", 1), P("B", 2), P("A", 3)])), { finished: true, winner: "A", forA: 2, forB: 1 });
  assert.deepStrictEqual(tw.result(run([P("A", 1)])), { finished: false, winner: null, forA: 1, forB: 0 });

  // ---- points table: win 2, loss 0, pull difference; grouped per category ----
  const m = (a, b, evs, category = "boys", stage = "group") =>
    ({ competition: "", sport: "tug_of_war", category, stage, teamA: a, teamB: b, result: tw.result(run(evs)) });
  const table = buildStandings([
    m("CSE", "ECE", [P("A", 1), P("A", 2)]),                 // CSE 2-0
    m("ECE", "IT", [P("B", 1), P("A", 2), P("A", 3)]),       // ECE 2-1
    m("IT", "CSE", [P("A", 1)]),                             // not finished: ignored
    m("CSE", "IT", [P("A", 1), P("A", 2)], "boys", "final"), // knockout: not in the table
    m("CSE", "ECE", [FIN("B")], "girls"),                    // other category: own table
  ]);
  const boys = table.find((c) => c.name === "Tug of War (Boys)");
  assert.ok(boys, "table named after the sport and category: " + JSON.stringify(table.map((c) => c.name)));
  const rows = boys.rows.map((r) => [r.team, r.played, r.won, r.lost, r.points]);
  assert.deepStrictEqual(rows, [["CSE", 1, 1, 0, 2], ["ECE", 2, 1, 1, 2], ["IT", 1, 0, 1, 0]]);
  assert.ok(table.find((c) => c.name === "Tug of War (Girls)"), "girls have their own table");

  // ---- admin score history (audit.js) ----
  const ev = [P("A", 1), P("B", 2), { type: "undo" }, P("B", 2), FIN("A")].map((e, i) =>
    ({ seq: String(i + 1), type: e.type, team: e.team || null, value: null, data: e.data || null, by_user: "neha", created_at: new Date(0) }));
  const h = buildHistory({ sport: "tug_of_war", config: {}, team_a: "CSE", team_b: "ECE" }, ev, tw);
  const texts = (h.rows || h).map((r) => r.text);
  assert.ok(texts.includes("Pull 1 won by CSE"), JSON.stringify(texts));
  assert.ok(texts.includes("UNDO (cancels: Pull 2 won by ECE)"), JSON.stringify(texts));
  assert.ok(texts.includes("Finish match (CSE wins)"), JSON.stringify(texts));

  // ---- match page: screen-reader sentence, lines, pop-up ----
  const st = (evs) => ({ matchId: "m1", sport: "tug_of_war", teamA: "CSE", teamB: "ECE", ...run(evs) });
  assert.strictEqual(scoreSentence(st([])), "Pulls: CSE 0, ECE 0. Pull 1 of 3.");
  assert.strictEqual(scoreSentence(st([P("A", 1), P("B", 2)])), "Pulls: CSE 1, ECE 1. Deciding pull (pull 3 of 3).");
  assert.strictEqual(scoreSentence({ ...st([P("A", 1), P("A", 2)]), resultText: "CSE won 2-0" }), "Match finished. CSE won 2-0. Pulls: CSE 2, ECE 0.");
  assert.deepStrictEqual(tugOfWarLines(st([P("A", 1)])), { now: "Pull 2 of 3", history: "Pull 1: CSE" });
  assert.deepStrictEqual(tugOfWarLines(st([P("A", 1), P("B", 2), P("B", 3)])), { now: "", history: "Pull 1: CSE · Pull 2: ECE · Pull 3: ECE" });
  assert.strictEqual(tugOfWarPop(null, st([P("A", 1)])), null, "no pop-up for what was there when the page opened");
  assert.strictEqual(tugOfWarPop(st([]), st([P("A", 1)])), "CSE WIN PULL 1! · 1-0");
  assert.strictEqual(tugOfWarPop(st([P("A", 1)]), st([P("A", 1), P("A", 2)])), "CSE WIN PULL 2! · 2-0 · CSE WIN THE MATCH!");
  assert.strictEqual(tugOfWarPop(st([P("A", 1)]), st([])), null, "an UNDO is no pop-up");
  assert.strictEqual(tugOfWarPop(st([P("A", 1)]), st([P("A", 1)])), null, "same state: nothing new");
  assert.strictEqual(tugOfWarPop(st([]), st([FIN("B")])), null, "a walkover is no pull");

  // ---- random matches: 500 matches with random pulls, undos, double taps and walkovers ----
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let game = 0; game < 500; game++) {
    const stored = [];                                      // what the server stores (only actions that pass validate)
    const mine = [];                                        // my own count of the pulls still counted
    let finished = null;
    for (let step = 0; step < 12; step++) {
      const state = run(stored);
      const r = rnd();
      let action;
      if (r < 0.15) action = { type: "undo" };
      else if (r < 0.2) action = FIN(rnd() < 0.5 ? "A" : "B");
      else if (r < 0.3) action = P(rnd() < 0.5 ? "A" : "B", Math.max(1, state.currentPull - 1));   // a double tap / old pull
      else action = P(rnd() < 0.5 ? "A" : "B", state.currentPull);
      if (action.type === "undo") {
        if (stored.length === 0 || effectivePoints(stored).length === 0) continue;
        stored.push(action);
        const kept = effectivePoints(stored);
        mine.length = 0;
        finished = null;
        for (const e of kept) { if (e.type === "point") mine.push(e.team); else finished = e.data.winner; }
        continue;
      }
      if (tw.validate(action, state)) continue;
      stored.push(action);
      if (action.type === "point") mine.push(action.team); else finished = action.data.winner;
    }
    const s2 = run(stored);
    const a = mine.filter((t) => t === "A").length, b = mine.filter((t) => t === "B").length;
    assert.ok(a <= 2 && b <= 2 && a + b <= 3, "never more than 3 pulls or 2 wins (game " + game + ")");
    assert.deepStrictEqual([s2.pullsA, s2.pullsB], [a, b], "pulls add up (game " + game + ")");
    const expect = a === 2 ? "A" : b === 2 ? "B" : finished;
    assert.strictEqual(s2.winner, expect, "winner (game " + game + ")");
    assert.strictEqual(s2.status, expect ? "finished" : "live");
    s2.pulls.forEach((t, i) => assert.strictEqual(t, mine[i]));
  }
};
