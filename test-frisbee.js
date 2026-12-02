// Ultimate Frisbee engine tests (college rules + WFDF). Called from test.js.
// Pure: no database, no server. Entry times are given like the database does (created_at).
const assert = require("assert");
const { effectivePoints, scoringEvents, startProblem } = require("./engine");
const { getEngine } = require("./engines");
const { buildStandings } = require("./standings");

module.exports = function testFrisbee() {
  const fr = getEngine("frisbee");
  assert.ok(fr, "the registry returns the frisbee engine");

  // ---- helpers: each entry gets seq 1, 2, 3 ... and a time (seconds after 10:00:00) ----
  const T0 = Date.UTC(2026, 11, 5, 10, 0, 0);
  const at = (sec, e) => ({ ...e, at: sec });
  const ST = (n = 1) => ({ type: "period_start", data: { period: n } });
  const END = (n) => ({ type: "end_period", data: { period: n } });
  const G = (team) => ({ type: "goal", data: { team } });
  const TOUT = (team) => ({ type: "break", data: { team } });
  const RM = (seq) => ({ type: "remove", data: { seq } });
  const fin = (w) => ({ type: "finish", data: { winner: w } });
  const undo = { type: "undo" };
  const goals = (team, n) => Array.from({ length: n }, () => G(team));
  const rows = (events, timed = true) => {
    let sec = 0;
    return events.map((e, i) => {
      sec = e.at !== undefined ? e.at : sec + 1;
      const { at: _a, ...rest } = e;
      return timed ? { seq: i + 1, ...rest, created_at: new Date(T0 + sec * 1000) } : { seq: i + 1, ...rest };
    });
  };
  const CFG = { cap: 9, players: 7 };              // most tests use cap 9 (an admin can still choose it)
  const DEFAULT = { cap: 11, players: 7 };         // the college rule (user 2026-12-02)
  const run = (events, config = CFG, timed = true) => fr.compute(effectivePoints(rows(events, timed)), { config });
  const check = (events, action, config = CFG) => fr.validate(action, run(events, config));
  const score = (s) => [s.scoreA, s.scoreB];
  const names = { A: "CSE", B: "ECE" };

  // ---- settings ----
  assert.strictEqual(fr.checkConfig(CFG), null);
  assert.ok(fr.checkConfig({ ...CFG, cap: 0 }) && fr.checkConfig({ ...CFG, cap: 26 }) && fr.checkConfig({ ...CFG, cap: "9" }));
  assert.deepStrictEqual(fr.normalizeConfig(null), DEFAULT, "default cap is 11");
  assert.deepStrictEqual(fr.normalizeConfig({}), DEFAULT);
  assert.deepStrictEqual(fr.normalizeConfig({ cap: 13 }), { cap: 13, players: 7 });
  assert.deepStrictEqual(fr.normalizeConfig({ cap: 99 }), DEFAULT, "bad settings -> defaults");
  assert.strictEqual(startProblem("frisbee", []), "press START 1ST HALF to start", "no START MATCH: START 1ST HALF does that job");

  // ---- a fresh match ----
  let s = run([]);
  assert.deepStrictEqual([score(s), s.period, s.periodName, s.begun, s.playing, s.status, s.target, s.timeUp, s.breakNow, s.timeout],
    [[0, 0], 1, "1st half", false, false, "live", 9, false, null, null]);
  assert.strictEqual(check([], G("A")), "tap START 1ST HALF first");
  assert.strictEqual(check([], TOUT("A")), "tap START 1ST HALF first");
  assert.strictEqual(check([], END(1)), "tap START 1ST HALF first");
  assert.strictEqual(check([], END(2)), "TIME UP is for the 2nd half");
  assert.strictEqual(check([], ST(2)), "2nd half cannot start yet");
  assert.strictEqual(check([], ST(1)), null);
  assert.strictEqual(fr.headline(s, names), "CSE 0-0 ECE");

  // ---- goals, half time, 2nd half ----
  s = run([ST(1), G("A"), G("A"), G("B"), END(1)]);
  assert.deepStrictEqual([score(s), s.halves, s.period, s.playing, s.breakNow], [[2, 1], [[2, 1]], 2, false, { kind: "half_time" }]);
  assert.strictEqual(fr.headline(s, names), "CSE 2-1 ECE (half time)");
  assert.strictEqual(check([ST(1), END(1)], G("A")), "tap START 2ND HALF first", "no goal at half time");
  assert.strictEqual(check([ST(1)], ST(1)), "1st half has already started", "a double START is refused");
  assert.strictEqual(check([ST(1), END(1)], END(1)), "it is already half time", "a double HALF TIME is refused");
  assert.strictEqual(check([ST(1), END(1)], ST(1)), "1st half has already started");
  assert.strictEqual(check([ST(1)], ST(2)), "2nd half cannot start yet");
  assert.strictEqual(check([ST(1)], END(2)), "TIME UP is for the 2nd half");
  s = run([ST(1), G("A"), END(1), ST(2), G("B")]);
  assert.deepStrictEqual([score(s), s.currentA, s.currentB, s.playing, s.breakNow], [[1, 1], 0, 1, true, null]);
  assert.strictEqual(fr.headline(s, names), "CSE 1-1 ECE (H2)");

  // ---- point cap: first to 9 wins at once ----
  s = run([ST(1), ...goals("A", 5), G("B"), END(1), ST(2), ...goals("A", 4)]);
  assert.deepStrictEqual([score(s), s.status, s.winner, s.ended, s.resultText, s.halves], [[9, 1], "finished", "A", "normal", "Team A won 9-1", [[5, 1], [4, 0]]]);
  assert.strictEqual(fr.headline(s, names), "CSE 9-1 ECE");
  assert.deepStrictEqual(fr.result(s), { finished: true, winner: "A", forA: 9, forB: 1 });
  assert.strictEqual(check([ST(1), ...goals("B", 9)], G("A")), "match already finished");
  s = run([ST(1), ...goals("B", 9)]);
  assert.deepStrictEqual([s.winner, s.halves, s.removable, s.clockAt], ["B", [], [], null], "cap reached in half 1");
  s = run([ST(1), ...goals("B", 3)], { cap: 3, players: 7 });
  assert.strictEqual(s.winner, "B", "another cap from the admin");

  // ---- TIME UP: target = highest + 1 ----
  const h2 = [ST(1), ...goals("A", 3), ...goals("B", 2), END(1), ST(2), ...goals("B", 2)];   // 3-4
  s = run([...h2, END(2)]);
  assert.deepStrictEqual([s.timeUp, s.target, s.playing, s.status], [true, 5, true, "live"]);
  assert.strictEqual(fr.headline(s, names), "CSE 3-4 ECE (time up, first to 5)");
  assert.strictEqual(s.highlights[0].kind, "time_up");
  assert.strictEqual(check([...h2, END(2)], END(2)), "time is already up: first to 5 wins", "a double TIME UP is refused");
  s = run([...h2, END(2), G("A")]);
  assert.deepStrictEqual([score(s), s.status], [[4, 4], "live"], "4-4: still first to 5");
  s = run([...h2, END(2), G("A"), G("A")]);
  assert.deepStrictEqual([score(s), s.winner, s.resultText], [[5, 4], "A", "Team A won 5-4"]);
  s = run([ST(1), ...goals("A", 5), END(1), ST(2), ...goals("B", 5), END(2), G("B")]);
  assert.deepStrictEqual([s.target, s.winner], [6, "B"], "level 5-5 at time up -> first to 6");
  s = run([ST(1), ...goals("A", 8), END(1), ST(2), END(2)]);
  assert.deepStrictEqual([s.target, s.status], [9, "live"], "8-0 at time up: still 9 (never above the cap)");
  s = run([...h2, END(2), undo]);
  assert.deepStrictEqual([s.timeUp, s.target], [false, 9], "UNDO takes TIME UP back");

  // ---- the college rule: cap 11 (default settings) ----
  s = run([ST(1), ...goals("A", 5), END(1), ST(2), ...goals("A", 5)], DEFAULT);
  assert.deepStrictEqual([score(s), s.target, s.status], [[10, 0], 11, "live"], "10 is not enough with cap 11");
  s = run([ST(1), ...goals("A", 5), END(1), ST(2), ...goals("A", 6)], DEFAULT);
  assert.deepStrictEqual([s.winner, s.resultText], ["A", "Team A won 11-0"], "first to 11 wins");
  const ex = [ST(1), ...goals("A", 5), ...goals("B", 4), END(1), ST(2), ...goals("A", 5), ...goals("B", 3)];   // 10-7
  s = run([...ex, END(2)], DEFAULT);
  assert.deepStrictEqual([score(s), s.target, s.status], [[10, 7], 11, "live"], "college example: 10-7 at time up -> game to 11");
  s = run([...ex, END(2), G("A")], DEFAULT);
  assert.deepStrictEqual([s.winner, s.resultText], ["A", "Team A won 11-7"]);
  s = fr.compute([], {});
  assert.strictEqual(s.target, 11, "a match saved without settings plays to 11");

  // ---- timeouts: 1 per team per half, 2-minute countdown ----
  s = run([at(0, ST(1)), at(60, TOUT("A")), at(100, TOUT("B"))]);
  assert.deepStrictEqual(s.timeout, { seq: 3, team: "B", leftMs: 120000 }, "the newest timeout is shown");
  assert.deepStrictEqual([s.timeoutsLeftA, s.timeoutsLeftB, s.clockAt], [0, 0, T0 + 100000]);
  s = run([at(0, ST(1)), at(60, TOUT("A"))]);
  assert.deepStrictEqual([s.timeout, s.timeoutsLeftA, s.timeoutsLeftB], [{ seq: 2, team: "A", leftMs: 120000 }, 0, 1]);
  assert.strictEqual(check([ST(1), TOUT("A")], TOUT("A")), "Team A already used its timeout this half");
  assert.strictEqual(check([ST(1), TOUT("A")], TOUT("B")), null);
  s = run([at(0, ST(1)), at(60, TOUT("A")), at(140, G("B"))]);
  assert.strictEqual(s.timeout, null, "a goal ends the timeout");
  s = run([at(0, ST(1)), at(60, TOUT("A")), at(500, ST(1))]);
  assert.strictEqual(s.timeout, null, "over after 2 minutes (newest entry later)");
  s = run([at(0, ST(1)), at(60, TOUT("A")), at(90, END(1))]);
  assert.deepStrictEqual([s.timeout, s.timeoutsLeftA], [null, 0], "half time ends it; no timeout at half time");
  assert.strictEqual(check([ST(1), TOUT("A"), END(1)], TOUT("A")), "tap START 2ND HALF first");
  s = run([ST(1), TOUT("A"), END(1), ST(2)]);
  assert.deepStrictEqual([s.timeoutsLeftA, s.timeoutsLeftB], [1, 1], "a new timeout each half");
  assert.strictEqual(check([ST(1), TOUT("A"), END(1), ST(2)], TOUT("A")), null);
  s = run([ST(1), TOUT("A"), TOUT("A")]);
  assert.strictEqual(s.timeouts.length, 1, "a 2nd stored timeout in a half is ignored");
  s = run([ST(1), TOUT("A")], CFG, false);
  assert.deepStrictEqual([s.timeout, s.clockAt, s.timeoutsLeftA], [null, null, 0], "no times: no countdown, never a crash");

  // ---- remove: a wrong goal or timeout ----
  s = run([ST(1), G("A"), G("B"), G("A"), RM(3)]);
  assert.deepStrictEqual([score(s), s.goals.map((g) => [g.seq, g.scoreA, g.scoreB])], [[2, 0], [[2, 1, 0], [4, 2, 0]]]);
  s = run([ST(1), TOUT("A"), RM(2)]);
  assert.deepStrictEqual([s.timeouts, s.timeoutsLeftA, s.timeout], [[], 1, null], "a removed timeout can be used again");
  assert.deepStrictEqual(run([ST(1), G("A"), TOUT("B")]).removable, [2, 3]);
  assert.strictEqual(check([ST(1), G("A"), RM(2)], RM(2)), "that entry can no longer be removed");
  assert.strictEqual(check([ST(1)], RM(1)), "that entry can no longer be removed", "START is not a goal");
  assert.strictEqual(check([ST(1)], { type: "remove", data: {} }), "choose what to remove");
  s = run([ST(1), G("A"), END(1), ST(2), RM(2)]);
  assert.deepStrictEqual([score(s), s.halves], [[0, 0], [[0, 0]]], "a goal of half 1 can be removed in half 2");
  s = run([ST(1), G("A"), RM(2), undo]);
  assert.deepStrictEqual(score(s), [1, 0], "UNDO takes the remove back");

  // ---- walkover ----
  s = run([fin("A")]);
  assert.deepStrictEqual([s.winner, s.ended, s.resultText], ["A", "walkover", "Team A won (walkover)"]);
  assert.strictEqual(fr.headline(run([ST(1), G("B"), fin("A")]), names), "CSE won (walkover), 0-1");
  assert.strictEqual(check([], fin("C")), "choose the winner");

  // ---- validate: other ----
  assert.strictEqual(check([ST(1)], { type: "goal" }), "bad team");
  assert.strictEqual(check([ST(1)], { type: "break", data: { team: "C" } }), "bad team");
  assert.strictEqual(check([ST(1)], { type: "card", data: {} }), "unknown action");
  assert.strictEqual(check([ST(1)], { type: "period_start", data: { period: 3 } }), "bad half number");

  // ---- clean: only the checked details are stored ----
  assert.deepStrictEqual(fr.clean({ type: "goal", data: { team: "A", evil: 1 } }), { team: "A" });
  assert.deepStrictEqual(fr.clean({ type: "break", data: { team: "B", kind: "x" } }), { team: "B" });
  assert.deepStrictEqual(fr.clean({ type: "end_period", data: { period: 2, x: 1 } }), { period: 2 });
  assert.strictEqual(fr.clean({ type: "period_start", data: { period: 3 } }), null);
  assert.deepStrictEqual(fr.clean({ type: "finish", data: { winner: "A" } }), { winner: "A" });

  // ---- broken stored rows never crash compute ----
  const junk = [null, { type: "goal" }, { type: "goal", data: "A" }, { type: "break", data: null },
    { type: "period_start", data: { period: "1" } }, { type: "remove", data: { seq: -1 } }, { type: "end_period" },
    { type: "finish", data: { winner: "draw" } }, { seq: "x", type: "goal", data: { team: "A" } }];
  s = fr.compute(junk, {});
  assert.deepStrictEqual([score(s), s.status], [[0, 0], "live"]);
  s = fr.compute([{ seq: "1", type: "period_start", data: { period: 1 }, created_at: "2026-12-05T10:00:00Z" },
    { seq: "2", type: "goal", data: { team: "B" }, created_at: "not a time" }], null);
  assert.deepStrictEqual([score(s), s.clockAt], [[0, 1], null], "seq as text (Postgres bigint) and a bad time are handled");
  assert.doesNotThrow(() => fr.compute(undefined, undefined));

  // ---- the server's way: START is never seen by the engine; undo of a goal ----
  s = fr.compute(scoringEvents(rows([ST(1), G("A"), G("B"), undo])), { config: CFG });
  assert.deepStrictEqual(score(s), [1, 0]);

  // ---- points table: win 2, loss 0, goals as for/against ----
  const done = (a, c, evs) => ({ stage: "group", competition: "", sport: "frisbee", category: "mix", teamA: a, teamB: c, result: fr.result(run(evs)) });
  const table = buildStandings([
    done("CSE", "ECE", [ST(1), ...goals("A", 9), G("B")]),          // CSE 9-0 (the extra goal is ignored)
    done("ECE", "ME", [fin("B")]),                                    // walkover ME
    done("ME", "CSE", [ST(1), G("A")]),                               // not finished: ignored
  ]);
  assert.strictEqual(table.length, 1);
  assert.strictEqual(table[0].name, "Frisbee (Mix)");
  const tr = Object.fromEntries(table[0].rows.map((r) => [r.team, r]));
  assert.deepStrictEqual([tr.CSE.points, tr.CSE.won, tr.CSE.diff], [2, 1, 9]);
  assert.deepStrictEqual([tr.ECE.points, tr.ECE.lost], [0, 2]);
  assert.deepStrictEqual([tr.ME.points, tr.ME.won], [2, 1]);

  console.log("frisbee engine tests passed");
};
