// Badminton engine tests (singles, best of 3 games to 15, win by 2, cap 21; the college rule). Called from test.js.
// Pure: no database, no server.
const assert = require("assert");
const { effectivePoints, scoringEvents } = require("./engine");
const { getEngine } = require("./engines");
const { buildStandings } = require("./standings");
const { buildHistory } = require("./audit");
const { scoreSentence, gameLines } = require("./public/js/match-logic");

module.exports = function testBadminton() {
  const bd = getEngine("badminton");
  assert.ok(bd, "the registry returns the badminton engine");

  const P = (team) => ({ type: "point", team });
  const SERVE = (server) => ({ type: "toss", data: { server } });
  const FIN = (winner) => ({ type: "finish", data: { winner } });
  const UNDO = { type: "undo" };
  const pts = (a, b) => [...Array(a)].map(() => P("A")).concat([...Array(b)].map(() => P("B")));
  // points one after the other: "AABA" = A, A, B, A
  const seq = (text) => [...text].map((t) => P(t));
  const run = (evs) => bd.compute(scoringEvents(evs), { config: {} });

  // ---- the college rule is the default; bad stored settings fall back to it ----
  assert.deepStrictEqual(bd.normalizeConfig({}), { bestOf: 3, gamePoints: 15, winBy: 2, cap: 21 });
  assert.deepStrictEqual(bd.normalizeConfig({ cap: 10 }), { bestOf: 3, gamePoints: 15, winBy: 2, cap: 21 }, "cap below 15 is not allowed");
  assert.deepStrictEqual(bd.normalizeConfig(null), bd.DEFAULT_CONFIG);
  assert.strictEqual(bd.checkConfig({ bestOf: 3, gamePoints: 15, winBy: 2, cap: 21 }), null);
  assert.ok(bd.checkConfig({ bestOf: 2, gamePoints: 15, winBy: 2, cap: 21 }));

  // ---- before anything: the scorer must pick who serves first ----
  let s = run([]);
  assert.deepStrictEqual([s.gamesA, s.gamesB, s.pointsA, s.pointsB, s.currentGame, s.needsServer, s.server, s.status],
    [0, 0, 0, 0, 1, true, null, "live"]);
  assert.deepStrictEqual([s.bestOf, s.gamesToWin, s.gamePoints, s.winBy, s.cap], [3, 2, 15, 2, 21]);
  assert.strictEqual(bd.validate(P("A"), s), "pick who serves first", "no point before the first server is picked");
  assert.strictEqual(bd.validate(SERVE("B"), s), null);
  assert.strictEqual(bd.validate(SERVE("C"), s), "choose who serves first");
  assert.strictEqual(bd.validate({ type: "toss" }, s), "choose who serves first");
  assert.strictEqual(bd.validate(FIN("A"), s), null, "a walkover is allowed before the first serve");

  s = run([SERVE("B")]);
  assert.deepStrictEqual([s.needsServer, s.server, s.firstServer], [false, "B", "B"]);
  assert.strictEqual(bd.validate(SERVE("A"), s), "first server already picked", "never twice");
  assert.strictEqual(bd.validate(P("A"), s), null);

  // ---- undo takes the pick back ----
  s = run([SERVE("B"), UNDO]);
  assert.deepStrictEqual([s.needsServer, s.server], [true, null]);
  s = run([SERVE("B"), UNDO, SERVE("A")]);
  assert.strictEqual(s.server, "A");
  // START MATCH before the pick changes nothing
  s = run([{ type: "start" }, SERVE("A")]);
  assert.deepStrictEqual([s.needsServer, s.server], [false, "A"]);

  // ---- the rally winner serves next ----
  s = run([SERVE("A"), P("B")]);
  assert.strictEqual(s.server, "B");
  s = run([SERVE("A"), P("B"), P("A")]);
  assert.strictEqual(s.server, "A");

  // ---- a game: 15 with a lead of 2 ----
  s = run([SERVE("A"), ...seq("AB".repeat(13) + "AA")]);      // 15-13
  assert.deepStrictEqual([s.gamesA, s.gamesB, s.pointsA, s.pointsB, s.currentGame], [1, 0, 0, 0, 2]);
  assert.deepStrictEqual(s.finishedGames, [[15, 13]]);
  s = run([SERVE("A"), ...pts(14, 0)]);
  assert.deepStrictEqual([s.gamesA, s.pointsA], [0, 14], "14 is not enough");

  // ---- 14-14: play on until a lead of 2 ----
  const deuce = [SERVE("A"), ...seq("AB".repeat(14))];       // 14-14
  s = run(deuce);
  assert.deepStrictEqual([s.pointsA, s.pointsB, s.gamesA, s.gamesB], [14, 14, 0, 0]);
  s = run([...deuce, P("A")]);
  assert.deepStrictEqual([s.pointsA, s.pointsB, s.gamesA], [15, 14, 0], "15-14 is not a game");
  s = run([...deuce, P("A"), P("A")]);
  assert.deepStrictEqual([s.gamesA, s.finishedGames], [1, [[16, 14]]], "16-14 wins the game");
  s = run([...deuce, ...seq("AB".repeat(5)), P("B"), P("B")]);
  assert.deepStrictEqual([s.gamesB, s.finishedGames], [1, [[19, 21]]], "21-19 wins the game");

  // ---- the cap: at 20-20 the first to 21 wins ----
  const twenty = [SERVE("A"), ...seq("AB".repeat(20))];      // 20-20
  s = run(twenty);
  assert.deepStrictEqual([s.pointsA, s.pointsB, s.gamesA, s.gamesB], [20, 20, 0, 0]);
  s = run([...twenty, P("B")]);
  assert.deepStrictEqual([s.gamesB, s.finishedGames, s.pointsA, s.pointsB], [1, [[20, 21]], 0, 0], "21-20 wins the game (cap)");

  // ---- a new game: the winner of the last game serves first ----
  s = run([SERVE("A"), ...pts(0, 15)]);                     // B wins game 1 15-0
  assert.deepStrictEqual([s.gamesB, s.server, s.currentGame], [1, "B", 2]);
  s = run([SERVE("B"), ...seq("B".repeat(14) + "AA" + "A".repeat(13) + "A")]);
  // B 14-0, then A wins 16 in a row: A wins game 1 16-14 -> A serves first in game 2
  assert.deepStrictEqual([s.gamesA, s.finishedGames, s.server], [1, [[16, 14]], "A"]);

  // ---- the match: 2 games wins; 1-1 = deciding game ----
  s = run([SERVE("A"), ...pts(15, 0), ...pts(15, 0)]);
  assert.deepStrictEqual([s.gamesA, s.gamesB, s.status, s.winner, s.ended, s.resultText, s.server],
    [2, 0, "finished", "A", "normal", "Team A won 2-0", null]);
  s = run([SERVE("A"), ...pts(15, 0), ...pts(0, 15)]);
  assert.deepStrictEqual([s.gamesA, s.gamesB, s.isDeciding, s.currentGame, s.server], [1, 1, true, 3, "B"]);
  s = run([SERVE("A"), ...pts(15, 0), ...pts(0, 15), ...pts(3, 15)]);
  assert.deepStrictEqual([s.winner, s.resultText, s.finishedGames, s.isDeciding], ["B", "Team B won 2-1", [[15, 0], [0, 15], [3, 15]], false]);

  // ---- nothing counts after the match is over; the engine refuses it too ----
  const over = [SERVE("A"), ...pts(15, 0), ...pts(15, 0)];
  s = run([...over, P("B"), FIN("B")]);
  assert.deepStrictEqual([s.gamesA, s.gamesB, s.winner, s.pointsB], [2, 0, "A", 0]);
  assert.strictEqual(bd.validate(P("B"), run(over)), "match already finished");
  assert.strictEqual(bd.validate(FIN("B"), run(over)), "match already finished");
  // undo the match-winning point: live again
  s = run([...over, UNDO]);
  assert.deepStrictEqual([s.status, s.gamesA, s.pointsA, s.winner], ["live", 1, 14, null]);

  // ---- walkover (no rally yet) and retired (after a rally) ----
  s = run([FIN("B")]);
  assert.deepStrictEqual([s.winner, s.ended, s.resultText, s.status], ["B", "walkover", "Team B won (walkover)", "finished"]);
  s = run([SERVE("A"), FIN("B")]);
  assert.strictEqual(s.ended, "walkover", "picking the server is no rally yet");
  s = run([SERVE("A"), ...pts(15, 0), P("B"), FIN("B")]);
  assert.deepStrictEqual([s.winner, s.ended, s.resultText],
    ["B", "retired", "Team B won (opponent retired / referee decision, games 1-0)"]);
  s = run([FIN("C")]);
  assert.strictEqual(s.status, "live", "a bad winner is ignored (the server never stores one)");

  // ---- validate: other checks ----
  const live = run([SERVE("A")]);
  assert.strictEqual(bd.validate({ type: "point", team: "C" }, live), "bad team");
  assert.strictEqual(bd.validate({ type: "point", team: "A", value: 1 }, live), null);
  assert.strictEqual(bd.validate({ type: "point", team: "A", value: 2 }, live), "bad value");
  assert.strictEqual(bd.validate({ type: "finish" }, live), "choose the winner");
  assert.strictEqual(bd.validate({ type: "ball", data: {} }, live), "unknown action");
  assert.strictEqual(bd.validate({ type: "end_period" }, live), "unknown action");
  assert.strictEqual(bd.validate(SERVE("B"), run([SERVE("A"), UNDO])), null, "after UNDO the pick is allowed again");

  // a toss stored after a point (never by the server) is ignored
  s = run([SERVE("A"), P("B"), SERVE("A")]);
  assert.strictEqual(s.server, "B");

  // ---- clean: only the server / the winner is stored ----
  assert.deepStrictEqual(bd.clean({ type: "toss", data: { server: "A", extra: 1 } }), { server: "A" });
  assert.strictEqual(bd.clean({ type: "toss", data: { server: "X" } }), null);
  assert.deepStrictEqual(bd.clean({ type: "finish", data: { winner: "B", why: "x" } }), { winner: "B" });
  assert.strictEqual(bd.clean({ type: "point", team: "A" }), null);

  // ---- result() and headline() ----
  const names = { A: "Rahul (CE)", B: "Amit (IT)" };
  assert.strictEqual(bd.headline(run([SERVE("A"), ...pts(5, 3)]), names), "Rahul (CE) 0-0 Amit (IT) (game 1: 5-3)");
  assert.strictEqual(bd.headline(run([SERVE("A"), ...pts(15, 0), ...pts(0, 15), P("A")]), names), "Rahul (CE) 1-1 Amit (IT) (deciding game: 1-0)");
  assert.strictEqual(bd.headline(run(over), names), "Rahul (CE) 2-0 Amit (IT)");
  assert.strictEqual(bd.headline(run([FIN("B")]), names), "Amit (IT) won (walkover)");
  assert.strictEqual(bd.headline(run([SERVE("A"), P("A"), FIN("B")]), names), "Amit (IT) won (retired), games 0-0");
  assert.deepStrictEqual(bd.result(run(over)), { finished: true, winner: "A", forA: 2, forB: 0 });
  assert.deepStrictEqual(bd.result(run([SERVE("A"), ...pts(15, 0)])), { finished: false, winner: null, forA: 1, forB: 0 });

  // ---- points table: per pool (competition) and category; win 2, loss 0 ----
  const m = (a, b, evs, competition, category = "boys") =>
    ({ competition, sport: "badminton", category, stage: "group", teamA: a, teamB: b, result: bd.result(run(evs)) });
  const table = buildStandings([
    m("Rahul (CE)", "Amit (IT)", over, "Badminton Pool A"),
    m("Amit (IT)", "Ravi (ME)", [SERVE("A"), ...pts(0, 15), ...pts(15, 0), ...pts(15, 0)], "Badminton Pool A"),
    m("Neha (CE)", "Riya (IT)", [FIN("A")], "Badminton Pool A", "girls"),
    m("Karan (EC)", "Jay (CL)", over, "Badminton Pool B"),
  ]);
  const poolA = table.find((c) => c.name === "Badminton Pool A (Boys)");
  assert.ok(poolA, "a table per pool and category: " + JSON.stringify(table.map((c) => c.name)));
  const byName = (x, y) => (x[0] < y[0] ? -1 : 1);
  assert.deepStrictEqual(poolA.rows.map((r) => [r.team, r.played, r.won, r.points]).sort(byName),
    [["Amit (IT)", 2, 1, 2], ["Rahul (CE)", 1, 1, 2], ["Ravi (ME)", 1, 0, 0]]);
  assert.ok(table.find((c) => c.name === "Badminton Pool A (Girls)"));
  assert.ok(table.find((c) => c.name === "Badminton Pool B (Boys)"));
  // without a competition the table is named after the sport
  assert.ok(buildStandings([m("X", "Y", over, "")]).find((c) => c.name === "Badminton (Boys)"));

  // ---- admin score history (audit.js) ----
  const ev = [SERVE("B"), P("A"), UNDO, P("B"), FIN("A")].map((e, i) =>
    ({ seq: String(i + 1), type: e.type, team: e.team || null, value: null, data: e.data || null, by_user: "neha", created_at: new Date(0) }));
  const h = buildHistory({ sport: "badminton", config: {}, team_a: "Rahul", team_b: "Amit" }, ev, bd);
  const texts = (h.rows || h).map((r) => r.text);
  assert.ok(texts.includes("First serve: Amit"), JSON.stringify(texts));
  assert.ok(texts.includes("UNDO (cancels: +1 for Rahul)"), JSON.stringify(texts));
  assert.ok(texts.includes("Finish match (Rahul wins)"), JSON.stringify(texts));

  // ---- match page: lines and screen-reader sentence ----
  const st = (evs) => ({ matchId: "m1", sport: "badminton", teamA: "Rahul", teamB: "Amit", ...run(evs) });
  // only the game number and scores (user 2026-12-05: no "to 15 (max 21)", no "serves" on the student page);
  // live: the points of the game now big, "Game 2 of 3", who leads + finished games; finished: games big, one row per game
  assert.deepStrictEqual(gameLines(st([])), { big: [0, 0], label: "Game 1: waiting for the first serve", unit: "", lead: "", line: "" });
  assert.deepStrictEqual(gameLines(st([SERVE("B"), ...seq("AB".repeat(12) + "AAA"), P("B")])),
    { big: [0, 1], label: "Game 2 of 3", unit: "", lead: "Rahul leads 1-0", line: "Game 1: 15-12" });
  assert.deepStrictEqual(gameLines(st([SERVE("A"), ...pts(15, 0), ...pts(0, 15)])),
    { big: [0, 0], label: "Game 3 of 3", unit: "", lead: "Level at 1-1", line: "Game 1: 15-0\nGame 2: 0-15" });
  assert.deepStrictEqual(gameLines(st(over)), { big: [2, 0], label: "", unit: "games", lead: "", line: "Game 1: 15-0\nGame 2: 15-0" });
  assert.strictEqual(scoreSentence(st([SERVE("A"), P("A"), P("A"), P("B")])),
    "Games: Rahul 0, Amit 0. Game 1 of 3: 2 to 1.");
  assert.strictEqual(scoreSentence({ ...st(over), resultText: "Rahul won 2-0" }), "Match finished. Rahul won 2-0. Games: Rahul 2, Amit 0.");

  // ---- random matches: compare with a simple model of the rules ----
  let seed = 11;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  let finishedNormally = 0;
  for (let game = 0; game < 400; game++) {
    const stored = [];
    for (let step = 0; step < 130; step++) {
      const state = run(stored);
      const r = rnd();
      let action;
      if (r < 0.08) action = UNDO;
      else if (r < 0.09) action = FIN(rnd() < 0.5 ? "A" : "B");
      else if (r < 0.12) action = SERVE(rnd() < 0.5 ? "A" : "B");
      else action = P(rnd() < 0.5 ? "A" : "B");
      if (action.type === "undo") {
        if (effectivePoints(stored).length === 0) continue;
        stored.push(action);
        continue;
      }
      if (bd.validate(action, state)) continue;
      stored.push(action);
    }
    // the model: replay the kept entries by hand
    const kept = effectivePoints(stored);
    let a = 0, b = 0, ga = 0, gb = 0, srv = null, win = null;
    for (const e of kept) {
      if (win) break;
      if (e.type === "toss") { srv = e.data.server; continue; }
      if (e.type === "finish") { win = e.data.winner; continue; }
      if (e.team === "A") a++; else b++;
      srv = e.team;
      const done = (Math.max(a, b) >= 15 && Math.abs(a - b) >= 2) || Math.max(a, b) === 21;
      if (done) {
        if (a > b) ga++; else gb++;
        a = 0; b = 0;
        if (ga === 2) win = "A"; else if (gb === 2) win = "B";
        if (win) finishedNormally++;
      }
      assert.ok(a <= 21 && b <= 21, "never more than 21 points");
    }
    const s2 = run(stored);
    assert.deepStrictEqual([s2.pointsA, s2.pointsB, s2.gamesA, s2.gamesB, s2.winner], [a, b, ga, gb, win], "same as the model (game " + game + ")");
    if (!win) assert.strictEqual(s2.server, srv, "server (game " + game + ")");
    assert.ok(kept.findIndex((e) => e.type === "point") === -1 || kept.findIndex((e) => e.type === "toss") < kept.findIndex((e) => e.type === "point"),
      "the server pick always comes before the first point");
  }
  assert.ok(finishedNormally > 30, "the random test really finished matches (" + finishedNormally + ")");
};
