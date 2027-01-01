// Badminton engine tests (singles, best of 3 games to 15, win by 2, cap 21; the college rule). Called from test.js.
// Pure: no database, no server.
const assert = require("assert");
const { effectivePoints, scoringEvents } = require("./engine");
const { getEngine } = require("./engines");
const { buildStandings } = require("./standings");
const { buildHistory } = require("./audit");
const { cardScore } = require("./cardScore");
const { scoreSentence, gameLines, tieMatches } = require("./public/js/match-logic");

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

  // ---- faculty (user 2026-12-30, best of 3 since 2027-01-01): sets to 11; from 10-10 only the scorer ends a set ----
  assert.deepStrictEqual(bd.collegeConfig("boys"), bd.DEFAULT_CONFIG);
  const FC = { bestOf: 3, gamePoints: 11, winBy: 2, cap: 21, openEnd: true };
  for (const c of ["male_faculty", "female_faculty"]) assert.deepStrictEqual(bd.collegeConfig(c), FC);
  assert.deepStrictEqual(bd.normalizeConfig({ ...FC, doubles: true }), FC);
  assert.ok(bd.checkConfig({ ...FC, openEnd: "yes" }));
  const END = (period, winner, match) => ({ type: "end_period", data: { period, winner, ...(match && { match }) } });
  const fac = (evs) => bd.compute(scoringEvents([SERVE("A"), ...evs]), { config: FC });
  s = fac(pts(10, 9));
  assert.deepStrictEqual([s.pointsA, s.pointsB, s.canEndGame], [10, 9, false]);
  s = fac([...pts(10, 9), P("A")]);
  assert.deepStrictEqual([s.finishedGames, s.gamesA, s.status], [[[11, 9]], 1, "live"], "11-9 ends by itself");
  const ten = pts(10, 10);
  assert.strictEqual(bd.validate(END(1, "A"), fac(ten)), "a set can be ended only from 10-10, when one side leads");
  for (const more of [[11, 10], [12, 10], [15, 12], [21, 20], [30, 25]]) {
    const st = fac([...ten, ...pts(more[0] - 10, more[1] - 10)]);
    assert.deepStrictEqual([st.pointsA, st.pointsB, st.canEndGame, st.finishedGames], [...more, true, []], "from 10-10 no automatic end");
    assert.strictEqual(bd.validate(P("B"), st), null);
  }
  const at1311 = [...ten, ...pts(3, 1)];
  s = fac(at1311);
  assert.strictEqual(bd.validate(END(1, "A"), s), null);
  assert.strictEqual(bd.validate(END(1, "B"), s), "the score has changed, look again who leads");
  assert.strictEqual(bd.validate(END(2, "A"), s), "that set has already ended");
  s = fac([...at1311, END(1, "A")]);
  assert.deepStrictEqual([s.finishedGames, s.gamesA, s.pointsA, s.server, s.currentGame], [[[13, 11]], 1, 0, "A", 2]);
  s = fac([...at1311, END(1, "A"), UNDO]);
  assert.deepStrictEqual([s.pointsA, s.pointsB, s.gamesA], [13, 11, 0], "UNDO: play goes on");
  // the owner's example: 11-4, 2-11, 13-11
  const rahul = [...pts(11, 0), ...pts(2, 11), ...ten, ...pts(3, 1), END(3, "A")];
  s = fac(rahul);
  assert.deepStrictEqual([s.winner, s.ended, s.finishedGames, s.resultText], ["A", "normal", [[11, 0], [2, 11], [13, 11]], "Team A won 2-1"]);
  assert.strictEqual(bd.validate(END(1, "A"), run([SERVE("A"), ...pts(14, 14), P("A")])), "unknown action", "only faculty ends a set by hand");

  // ---- team match (user 2027-01-01): all small matches of two teams in one match ----
  assert.deepStrictEqual(bd.teamConfig("girls"), { bestOf: 3, gamePoints: 15, winBy: 2, cap: 21, tie: ["S", "D", "S"] });
  assert.deepStrictEqual(bd.teamConfig("boys").tie, ["S", "S", "D", "S", "D"]);
  for (const c of ["male_faculty", "female_faculty"]) assert.deepStrictEqual(bd.teamConfig(c), { ...FC, tie: ["S", "S", "S"] });
  assert.strictEqual(bd.hasTeamMatch("mix"), false);
  for (const c of ["boys", "girls", "male_faculty"]) assert.deepStrictEqual(bd.normalizeConfig(bd.teamConfig(c)), bd.teamConfig(c));
  for (const tie of [[], ["S"], ["S", "D"], ["S", "X", "S"], "SDS"]) assert.ok(bd.checkConfig({ ...bd.DEFAULT_CONFIG, tie }));
  const tm = (cat, evs) => bd.compute(scoringEvents(evs), { config: bd.teamConfig(cat) });
  const view = (st) => ({ ...st, sport: "badminton", teamA: "IIIM", teamB: "ARIP" });
  const win = (w) => [SERVE("A"), ...Array(30).fill(0).map(() => P(w))];            // 15-0, 15-0
  const shape = (st) => st.tie.matches.map((m) => m.status + (m.winner || ""));
  s = tm("girls", []);
  assert.deepStrictEqual([s.status, s.needsServer, s.tie.current, s.tie.kind, shape(s)], ["live", true, 1, "S", ["next", "later", "later"]]);
  s = tm("girls", win("A"));
  assert.deepStrictEqual([s.status, s.needsServer, s.pointsA, s.tie.current, s.tie.kind, s.tie.winsA, shape(s)], ["live", true, 0, 2, "D", 1, ["finishedA", "next", "later"]]);
  assert.strictEqual(bd.validate(P("A"), s), "pick who serves first", "a double tap after the last point never counts in the next match");
  assert.strictEqual(bd.headline(s, { A: "X", B: "Y" }), "X 1-0 Y (match 2)");
  s = tm("girls", [...win("A"), UNDO]);
  assert.deepStrictEqual([s.tie.current, s.gamesA, s.pointsA, s.tie.winsA], [1, 1, 14, 0], "UNDO goes back into match 1");
  // 2-0: match 3 is not played
  s = tm("girls", [...win("A"), ...win("A")]);
  assert.deepStrictEqual([s.status, s.winner, s.resultText, shape(s)], ["finished", "A", "Team A won 2-0", ["finishedA", "finishedA", "not_played"]]);
  assert.strictEqual(bd.validate(SERVE("A"), s), "match already finished");
  assert.deepStrictEqual(bd.result(s), { finished: true, winner: "A", forA: 4, forB: 0, tie: [{ kind: "S", winner: "A" }, { kind: "D", winner: "A" }] });
  assert.deepStrictEqual(cardScore("badminton", s), { scoreA: "2", scoreB: "0", detail: "Sets: 2-0, 2-0" });
  assert.deepStrictEqual(gameLines(view(s)), { big: [2, 0], label: "", unit: "matches", lead: "", line: "" });
  s = tm("girls", [...win("A"), ...win("B"), ...win("B")]);
  assert.deepStrictEqual([s.winner, s.resultText, shape(s)], ["B", "Team B won 2-1", ["finishedA", "finishedB", "finishedB"]]);
  // boys: first to 3 of 5
  s = tm("boys", [...win("A"), ...win("B"), ...win("A")]);
  assert.deepStrictEqual([s.status, s.tie.current, s.tie.kind, shape(s)], ["live", 4, "S", ["finishedA", "finishedB", "finishedA", "next", "later"]]);
  assert.strictEqual(tm("boys", [...win("A"), ...win("B"), ...win("A"), ...win("A")]).resultText, "Team A won 3-1");
  assert.strictEqual(tm("boys", [...win("A"), ...win("B"), ...win("A"), ...win("B"), ...win("B")]).resultText, "Team B won 3-2");
  // faculty: the owner's example as match 1, then match 2 live
  s = tm("male_faculty", [SERVE("A"), ...rahul.slice(0, -1), END(3, "A", 1), SERVE("B"), ...pts(5, 3)]);
  assert.deepStrictEqual([s.tie.current, s.pointsA, s.pointsB, s.tie.matches[0].games], [2, 5, 3, [[11, 0], [2, 11], [13, 11]]]);
  assert.deepStrictEqual(gameLines(view(s)), { big: [5, 3], label: "Match 2 of 3 · Singles\nSet 1 of 3", unit: "", lead: "Matches: IIIM leads 1-0", line: "" });
  assert.strictEqual(scoreSentence(view(s)), "Match 2 of 3, set 1: IIIM 5, ARIP 3. Matches won: IIIM 1, ARIP 0.");
  assert.deepStrictEqual(cardScore("badminton", s), { scoreA: "5", scoreB: "3", detail: "Match 2 of 3 · Set 1 · Matches 1-0" });
  const L = tieMatches(view(s), { tie: [{ A: ["Rahul"], B: ["Amit"] }, { A: ["Karan"], B: [] }, {}] });
  assert.strictEqual(L.vs, "Karan vs ARIP");
  assert.deepStrictEqual(L.matches.map((m) => [m.title, m.cls, m.badge, m.showSets]),
    [["Match 1 · Singles", "done", "IIIM won", true], ["Match 2 · Singles", "live", "LIVE", true], ["Match 3 · Singles", "wait", "Later", false]]);
  assert.deepStrictEqual(L.matches[0].sides.map((x) => [x.players, x.won, x.sets.map((g) => g.points + (g.won ? "*" : ""))]),
    [["Rahul", true, ["11*", "2", "13*"]], ["Amit", false, ["0", "11*", "11"]]]);
  assert.deepStrictEqual(L.matches[1].sides[0].sets, [{ points: "5", won: false, now: true }, { points: "–", won: false, now: false }, { points: "–", won: false, now: false }]);
  assert.deepStrictEqual(tieMatches(view(s), null).matches[0].sides[0].players, "", "no names typed");
  // "finish" ends only the small match being played; an entry for another small match is refused
  const F = (w, match) => ({ type: "finish", data: { winner: w, match } });
  s = tm("girls", [F("A", 1)]);
  assert.deepStrictEqual([s.status, s.tie.current, s.tie.matches[0].ended], ["live", 2, "walkover"]);
  assert.strictEqual(bd.validate(F("A", 1), s), "that was for match 1, now it is match 2", "sent twice: never match 2 too");
  assert.strictEqual(bd.validate(F("A", 2), s), null);
  assert.strictEqual(bd.validate(FIN("A"), s), "reload this page first");
  assert.strictEqual(bd.validate({ type: "toss", data: { server: "A", match: 1 } }, s), "that was for match 1, now it is match 2");
  s = tm("girls", [...win("B"), SERVE("A"), ...pts(15, 0), P("B"), F("A", 2)]);
  assert.deepStrictEqual([s.tie.matches[1].ended, s.tie.matches[1].games, s.tie.winsA, s.tie.winsB], ["retired", [[15, 0]], 1, 1]);
  assert.deepStrictEqual(bd.clean({ type: "finish", data: { winner: "A", match: 2, x: 1 } }), { winner: "A", match: 2 });
  assert.deepStrictEqual(bd.clean({ type: "end_period", data: { winner: "A", period: 3, match: 1, x: 1 } }), { period: 3, winner: "A", match: 1 });
  assert.deepStrictEqual(bd.clean({ type: "toss", data: { server: "A", match: "2" } }), { server: "A" });
  // the admin's history says which small match
  const hist = buildHistory({ sport: "badminton", team_a: "IIIM", team_b: "ARIP", config: bd.teamConfig("male_faculty") },
    [{ type: "toss", data: { server: "B", match: 1 } }, { type: "finish", data: { winner: "A", match: 1 } }, { type: "end_period", data: { period: 3, winner: "B", match: 2 } }]
      .map((e, i) => ({ seq: i + 1, by_user: "x", created_at: new Date(0), ...e })), bd).rows.reverse().map((r) => r.text);
  assert.deepStrictEqual(hist, ["Match 1: First serve: ARIP", "Match 1: IIIM wins (walkover / retired)", "Match 2: End set 3 (ARIP wins)"]);
  // random taps: the small matches are always played in order, and the winner has exactly the wins needed
  for (let g = 0; g < 60; g++) {
    const cat = ["boys", "girls", "male_faculty"][g % 3];
    const kept = [];
    const strong = rnd() < 0.5 ? 0.75 : 0.5;
    for (let n = 0; n < 900; n++) {
      const st = tm(cat, kept);
      if (st.status === "finished") break;
      const a = rnd() < 0.03 ? UNDO : st.needsServer ? { type: "toss", data: { server: "A", match: st.tie.current } }
        : st.canEndGame && rnd() < 0.5 ? END(st.currentGame, st.pointsA > st.pointsB ? "A" : "B", st.tie.current) : P(rnd() < strong ? "A" : "B");
      if (a.type === "undo") { if (effectivePoints(kept).length) kept.push(a); continue; }
      assert.strictEqual(bd.validate(a, st), null);
      kept.push(a);
    }
    const st = tm(cat, kept);
    const order = st.tie.matches.map((m) => m.status === "finished").join();
    assert.ok(!/false,true/.test(order), "played in order: " + order);
    const wins = (w) => st.tie.matches.filter((m) => m.winner === w).length;
    assert.deepStrictEqual([wins("A"), wins("B")], [st.tie.winsA, st.tie.winsB]);
    if (st.winner) assert.strictEqual(wins(st.winner), st.tie.need);
  }
};
