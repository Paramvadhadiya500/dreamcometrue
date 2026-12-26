// Pickleball tests (singles, one game to 11, win by 2, only the server scores; the college rule). Called from test.js.
// Pure: no database, no server.
const assert = require("assert");
const { effectivePoints } = require("./engine");
const { getEngine } = require("./engines");
const { buildHistory } = require("./audit");
const { buildStandings, competitionOf } = require("./standings");
const { cardScore } = require("./cardScore");
const { hasPlayers } = require("./players");
const { parseMatch } = require("./admin");
const { scoreSentence, serveLine } = require("./public/js/match-logic");

module.exports = function testPickleball() {
  const pk = getEngine("pickleball");
  const SERVE = (server) => ({ type: "toss", data: { server } });
  const FIN = (winner) => ({ type: "finish", data: { winner } });
  const UNDO = { type: "undo" };
  const seq = (text) => [...text].map((team) => ({ type: "point", team }));     // rally winners, "AAB"
  const run = (evs, config) => pk.compute(effectivePoints(evs), { config });
  const has = (evs, want) => { const s = run(evs); for (const k of Object.keys(want)) assert.deepStrictEqual(s[k], want[k], k); return s; };

  // only the server scores; the other player winning the rally = side out (no point)
  has([], { scoreA: 0, scoreB: 0, needsServer: true, server: null, serveSide: null, status: "live" });
  has([SERVE("A")], { needsServer: false, server: "A", serveSide: "right" });
  has([SERVE("A"), ...seq("A")], { scoreA: 1, scoreB: 0, server: "A", serveSide: "left" });
  has([SERVE("A"), ...seq("AB")], { scoreA: 1, scoreB: 0, server: "B", serveSide: "right" });    // B has 0: right
  has([SERVE("A"), ...seq("ABBA")], { scoreA: 1, scoreB: 1, server: "A", serveSide: "left" });   // A back on 1: left
  // UNDO takes back one rally, also a serve change, also the first-server pick
  has([SERVE("A"), ...seq("AB"), UNDO], { scoreA: 1, server: "A", serveSide: "left" });
  has([SERVE("A"), UNDO], { needsServer: true, server: null });

  // end of the game
  const ten = "A".repeat(10) + "B" + "B".repeat(10);                             // 10-10, B serves
  has([SERVE("A"), ...seq("A".repeat(10))], { scoreA: 10, status: "live" });
  has([SERVE("A"), ...seq("A".repeat(11))], { status: "finished", winner: "A", ended: "normal", resultText: "Team A won 11-0", server: null, serveSide: null });
  has([SERVE("A"), ...seq("A".repeat(9) + "B" + "B".repeat(11))], { scoreA: 9, scoreB: 11, winner: "B", resultText: "Team B won 11-9" });
  has([SERVE("A"), ...seq(ten)], { scoreA: 10, scoreB: 10, status: "live", server: "B" });
  has([SERVE("A"), ...seq(ten + "B")], { scoreB: 11, status: "live" });                          // 10-11: not yet
  has([SERVE("A"), ...seq(ten + "BB")], { scoreB: 12, status: "finished", winner: "B" });
  has([SERVE("A"), ...seq(ten + "BAAA")], { scoreA: 12, scoreB: 11, status: "live" });
  let long = ten;
  for (let i = 0; i < 15; i++) long += "BAAB";                                    // level every time: no maximum
  has([SERVE("A"), ...seq(long)], { scoreA: 25, scoreB: 25, status: "live" });
  has([SERVE("A"), ...seq("A".repeat(11) + "BBB")], { scoreA: 11, scoreB: 0 });   // after the end: ignored
  has([SERVE("A"), ...seq("A".repeat(11)), UNDO], { scoreA: 10, status: "live", winner: null });

  // walkover / retired
  has([FIN("B")], { winner: "B", ended: "walkover", resultText: "Team B won (walkover)" });
  has([SERVE("A"), FIN("B")], { ended: "walkover" });
  has([SERVE("A"), ...seq("AAB"), FIN("B")], { ended: "retired", resultText: "Team B won (opponent retired / referee decision, score 0-2)" });

  // what the server accepts
  const v = (a, evs) => pk.validate(a, run(evs));
  const pt = { type: "point", team: "A", value: 1 };
  assert.strictEqual(v(pt, []), "pick who serves first");
  assert.strictEqual(v(pt, [SERVE("A")]), null);
  assert.strictEqual(v({ ...pt, value: 2 }, [SERVE("A")]), "bad value");
  assert.strictEqual(v({ ...pt, team: "C" }, [SERVE("A")]), "bad team");
  assert.strictEqual(v(SERVE("A"), []), null);
  assert.strictEqual(v(SERVE("X"), []), "choose who serves first");
  assert.strictEqual(v(SERVE("B"), [SERVE("A")]), "first server already picked");
  assert.strictEqual(v(FIN(null), []), "choose the winner");
  assert.strictEqual(v(pt, [FIN("A")]), "match already finished");
  assert.strictEqual(v({ type: "goal" }, []), "unknown action");
  assert.deepStrictEqual(pk.clean({ type: "toss", data: { server: "A", x: 1 } }), { server: "A" });
  assert.strictEqual(pk.clean(pt), null);
  assert.deepStrictEqual(pk.normalizeConfig({ gamePoints: "x" }), { gamePoints: 11, winBy: 2 });

  // random games against a separate, simple model of the rules
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let g = 0; g < 300; g++) {
    const first = rnd() < 0.5 ? "A" : "B", evs = [SERVE(first)], pts = { A: 0, B: 0 };
    let srv = first, over = false;
    while (!over) {
      const w = rnd() < 0.5 ? "A" : "B";
      evs.push(...seq(w));
      if (w === srv) pts[w]++; else srv = w;
      over = (pts.A >= 11 || pts.B >= 11) && Math.abs(pts.A - pts.B) >= 2;
      if (rnd() < 0.1) evs.push(...seq("A"), UNDO);                               // a wrong tap taken back
      if (over) has(evs, { scoreA: pts.A, scoreB: pts.B, status: "finished", winner: pts.A > pts.B ? "A" : "B" });
      else has(evs, { scoreA: pts.A, scoreB: pts.B, status: "live", server: srv, serveSide: pts[srv] % 2 ? "left" : "right" });
    }
  }

  // admin form
  const form = (o) => ({ sport: "pickleball", teamA: "Rahul (CE)", teamB: "Amit (IT)", category: "boys", stage: "knockout", ...o });
  const m = parseMatch(form({}));
  assert.deepStrictEqual([m.config, m.stage, m.name], [{ gamePoints: 11, winBy: 2 }, "knockout", "Pickleball (Boys): Rahul (CE) vs Amit (IT)"]);
  assert.deepStrictEqual(parseMatch(form({ config: { gamePoints: 5 } })).config, m.config, "settings from the page are ignored");
  for (const stage of ["quarter_final", "semi_final", "final"]) assert.strictEqual(parseMatch(form({ stage, category: "girls" })).stage, stage);
  assert.throws(() => parseMatch(form({ stage: "group" })), /knockout only/);
  assert.throws(() => parseMatch(form({ stage: undefined })), /knockout only/);
  assert.throws(() => parseMatch(form({ category: "mix" })), /only for Boys, Girls, Male Faculty and Female Faculty/);
  for (const category of ["male_faculty", "female_faculty"]) assert.deepStrictEqual(parseMatch(form({ category })).config, m.config);
  assert.throws(() => parseMatch(form({ doubles: true })), /doubles/);
  assert.strictEqual(hasPlayers("pickleball", {}), true, "the Team players box, like cricket");

  // lists, history, student page
  const won = [SERVE("A"), ...seq("A".repeat(11))], names = { A: "Rahul", B: "Amit" };
  assert.deepStrictEqual(pk.result(run(won)), { finished: true, winner: "A", forA: 11, forB: 0 });
  assert.strictEqual(pk.headline(run(won), names), "Rahul 11-0 Amit");
  assert.strictEqual(pk.headline(run([FIN("B")]), names), "Amit won (walkover)");
  assert.strictEqual(competitionOf({ sport: "pickleball", category: "girls" }), "Pickleball (Girls)");
  assert.strictEqual(buildStandings([{ sport: "pickleball", stage: "knockout", teamA: "R", teamB: "A", result: pk.result(run(won)) }]).length, 0);
  assert.deepStrictEqual(cardScore("pickleball", run([SERVE("A"), ...seq("AA")])), { scoreA: "2", scoreB: "0", detail: "Game to 11" });
  assert.deepStrictEqual(cardScore("pickleball", run(won)), { scoreA: "11", scoreB: "0", detail: "" });

  const rows = [SERVE("B"), ...seq("A"), UNDO].map((e, i) =>
    ({ seq: String(i + 1), type: e.type, team: e.team || null, value: null, data: e.data || null, by_user: "neha", created_at: new Date(0) }));
  const h = buildHistory({ sport: "pickleball", config: {}, team_a: "Rahul", team_b: "Amit" }, rows, pk);
  const texts = (h.rows || h).map((r) => r.text);
  for (const t of ["First serve: Amit", "Rally won by Rahul", "UNDO (cancels: Rally won by Rahul)"]) assert.ok(texts.includes(t), t + " in " + JSON.stringify(texts));

  const st = (evs) => ({ sport: "pickleball", teamA: "Rahul", teamB: "Amit", ...run(evs) });
  assert.strictEqual(serveLine(st([])), "Waiting for the first serve");
  assert.strictEqual(serveLine(st([SERVE("A"), ...seq("AB")])), "Serving: Amit");
  assert.strictEqual(serveLine(st(won)), "");
  assert.strictEqual(serveLine({ sport: "badminton", status: "live", server: "A" }), "", "other sports: no line");
  assert.strictEqual(scoreSentence(st([SERVE("A"), ...seq("AB")])), "Rahul 1, Amit 0. Serving: Amit.");
  console.log("pickleball tests passed");
};
