// Table tennis tests: only the final result, player against player (user 2026-12-30). Called from test.js.
// Pure: no database, no server.
const assert = require("assert");
const { effectivePoints, startProblem } = require("./engine");
const { getEngine } = require("./engines");
const { buildHistory } = require("./audit");
const { cardScore } = require("./cardScore");
const { homeStatus } = require("./home");
const { parseMatch } = require("./admin");
const { buildPointsTables } = require("./pointsTables");
const { check } = require("./public/js/tt-result");
const H = require("./public/js/home-logic");
const L = require("./public/js/match-logic");

module.exports = function testTableTennis() {
  const tt = getEngine("table_tennis");
  const names = { A: "Rahul", B: "Amit" };
  const run = (evs, best_of = 3) => tt.compute(effectivePoints(evs), { best_of });
  const FIN = (winner, games) => ({ type: "finish", data: { winner, ...(games && { games }) } });
  const page = (s) => ({ matchId: "m", teamA: "Rahul", teamB: "Amit", ...s, resultText: s.resultText && s.resultText.replace(/Team ([AB])/g, (_, t) => names[t]) });
  const GAMES = [[11, 9], [3, 11], [2, 11]];                                   // the owner's example: 1-2

  // ---- the rules of a result ----
  assert.deepStrictEqual(check(GAMES, 3), { winner: "B", wonA: 1, wonB: 2 });
  assert.deepStrictEqual(check([[11, 0], [15, 13]], 3), { winner: "A", wonA: 2, wonB: 0 });
  assert.deepStrictEqual(check([[11, 0], [11, 0], [12, 10]], 5), { winner: "A", wonA: 3, wonB: 0 });
  const bad = (games, text, bestOf = 3) => assert.ok(String(check(games, bestOf).error).includes(text), JSON.stringify(games) + " -> " + check(games, bestOf).error);
  bad([], "every game"); bad(undefined, "every game"); bad("x", "every game");
  bad([[11, 9]], "Game 2 is missing"); bad([[11, 9], [3, 11]], "Game 3 is missing"); bad([[11, 0], [11, 0]], "Game 3 is missing", 5);
  bad([[11, 9], [11, 9], [11, 9]], "Game 3 is too many");
  for (const g of [[11, 10], [10, 8], [12, 9], [15, 11], [0, 0], [11, 11]]) bad([g], "Game 1: " + g.join("-") + " cannot be");
  for (const g of [[11], [11, "9"], [11, 9.5], [-1, 11], [101, 99], null, [11, 9, 1]]) bad([g], "Game 1: type the points");

  // ---- before the result: never live, no score anywhere ----
  const none = run([]);
  assert.strictEqual(tt.headline(none, names), "");
  assert.deepStrictEqual(cardScore("table_tennis", none), { scoreA: "", scoreB: "", detail: "" });
  assert.strictEqual(L.statusPill({ ...none, started: false }).text, "RESULT AFTER THE MATCH");
  assert.deepStrictEqual(L.gameLines(page(none)).big, ["–", "–"]);
  assert.strictEqual(L.scoreSentence({ ...page(none), sport: "table_tennis" }), "Rahul against Amit. The result comes after the match.");
  assert.ok(startProblem("table_tennis", []), "START is refused");
  const past = "2026-12-30T04:00:00Z", now = Date.parse("2026-12-30T05:00:00Z");
  assert.strictEqual(homeStatus({ sport: "table_tennis", hasEvents: true, state: { ...none, started: false }, startTime: past, now }), "soon");

  // ---- the result ----
  const done = run([FIN("B", GAMES)]);
  assert.deepStrictEqual([done.status, done.winner, done.gamesA, done.gamesB, done.resultText], ["finished", "B", 1, 2, "Team B won 2-1"]);
  assert.deepStrictEqual(tt.result(done), { finished: true, winner: "B", forA: 1, forB: 2 });
  assert.strictEqual(tt.headline(done, names), "Rahul 1-2 Amit");
  assert.deepStrictEqual(cardScore("table_tennis", done), { scoreA: "1", scoreB: "2", detail: "11-9, 3-11, 2-11" });
  assert.deepStrictEqual(L.gameLines(page(done)), { big: [1, 2], label: "", unit: "games", lead: "", line: "Game 1: 11-9\nGame 2: 3-11\nGame 3: 2-11" });
  assert.strictEqual(L.scoreSentence({ ...page(done), sport: "table_tennis" }), "Match finished. Amit won 2-1. Games: Rahul 1, Amit 2.");
  assert.strictEqual(run([FIN("B", GAMES), { type: "undo" }]).status, "live", "UNDO takes the result back");

  // ---- walkover ----
  const wo = run([FIN("A")]);
  assert.deepStrictEqual([wo.status, wo.winner, wo.resultText], ["finished", "A", "Team A won (walkover)"]);
  assert.deepStrictEqual(cardScore("table_tennis", wo), { scoreA: "", scoreB: "", detail: "No games played" });
  assert.strictEqual(L.scoreSentence({ ...page(wo), sport: "table_tennis" }), "Match finished. Rahul won (walkover).");

  // ---- what the server accepts and stores ----
  assert.strictEqual(tt.validate(FIN("B", GAMES), none), null);
  assert.strictEqual(tt.validate(FIN("A"), none), null);
  assert.strictEqual(tt.validate(FIN("A", GAMES), none), "the winner does not fit the games");
  assert.strictEqual(tt.validate(FIN("draw"), none), "choose the winner");
  assert.strictEqual(tt.validate({ type: "finish" }, none), "choose the winner");
  assert.strictEqual(tt.validate(FIN("B", GAMES), done), "match already finished");
  assert.match(tt.validate(FIN("A", []), none), /every game/);
  assert.match(tt.validate(FIN("B", GAMES), run([], 5)), /must win 3 games/);
  assert.match(tt.validate({ type: "point", team: "A" }, none), /reload this page/);
  assert.deepStrictEqual(tt.clean({ type: "finish", data: { winner: "B", games: GAMES, hack: 1 } }), { winner: "B", games: GAMES });
  assert.deepStrictEqual(tt.clean({ type: "finish", data: { winner: "A", hack: 1 } }), { winner: "A" });

  // ---- matches scored point by point before 2026-12-30 ----
  const P = (team, n) => Array.from({ length: n }, () => ({ type: "point", team }));
  assert.deepStrictEqual([run([...P("A", 22)]).resultText, run([...P("A", 22)]).finishedGames], ["Team A won 2-0", [[11, 0], [11, 0]]]);
  assert.deepStrictEqual([run(P("A", 15)).status, run(P("A", 15)).gamesA, run(P("A", 15)).pointsA], ["live", 0, 0], "half scored: nothing is shown");
  assert.strictEqual(run([...P("A", 15), FIN("B", GAMES)]).winner, "B", "and the final result can still be entered");

  // ---- history, tabs, points tables, admin ----
  const evs = [FIN("B", GAMES), { type: "undo" }, FIN("A")].map((e, i) => ({ seq: String(i + 1), by_user: "s", created_at: now, ...e }));
  const h = buildHistory({ sport: "table_tennis", best_of: 3, team_a: "Rahul", team_b: "Amit" }, evs, tt);
  assert.deepStrictEqual([h.rows[2].text, h.rows[0].text], ["Final result: 11-9, 3-11, 2-11 (Amit wins)", "Finish match (Rahul wins)"]);
  for (const x of ["#table-tennis", "#table-tennis/live", "#table-tennis/points/boys"]) assert.strictEqual(H.parseRoute(x).tab, "schedule", x);
  assert.strictEqual(H.parseRoute("#table-tennis/results").tab, "results");
  assert.strictEqual(H.parseRoute("#badminton/points").tab, "points");
  // ---- search: player, department, category ----
  const sm = { teamA: "Rahul Shah (CSPIT-CE)", teamB: "Amit Patel (DEPSTAR-IT)", name: "x", competition: "Table Tennis (Boys)", stageLabel: "Final" };
  for (const w of ["", "  ", "rahul", "RAHUL sh", "patel rahul", "cspit-ce", "cspit ce", "cspitce", "(depstar", "boys", "final amit"]) assert.ok(H.matchesSearch(sm, w), "finds: " + w);
  for (const w of ["ravi", "rahul ravi", "girls", "cspit me"]) assert.ok(!H.matchesSearch(sm, w), "not: " + w);
  assert.ok(H.matchesSearch({ teamA: "राहुल शाह" }, "राहुल"));
  const m = { id: "t", name: "t", sport: "table_tennis", competition: "", category: "boys", stage: "group", teamA: "IIIM", teamB: "ARIP", result: tt.result(done) };
  const all = buildPointsTables([m], [{ table: "Table Tennis (Boys)", team: "IIIM", won: 1, lost: 0, drawn: 0 }]);
  assert.ok(!all.tables.some((t) => /table tennis/i.test(t.name)), "no table, also with an old correction");
  assert.deepStrictEqual(all.notCounted, []);
  const body = (o) => ({ sport: "table_tennis", teamA: "Rahul (IIIM)", teamB: "Amit (ARIP)", category: "boys", stage: "group", ...o });
  const problem = (o) => { try { parseMatch(body(o)); return null; } catch (e) { return e.message; } };
  assert.strictEqual(parseMatch(body({})).bestOf, 3);
  assert.strictEqual(parseMatch(body({ bestOf: 5 })).bestOf, 5);
  for (const n of [1, 2, 7, "3"]) assert.strictEqual(problem({ bestOf: n }), "best of must be 3 or 5");
  assert.match(problem({ category: "mix" }), /only for Boys, Girls/);
  assert.strictEqual(problem({ doubles: true }), "only badminton has doubles");
  console.log("table tennis tests passed");
};
