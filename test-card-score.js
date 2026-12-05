// Tests of cardScore.js (one score per team on the home page cards, UI redesign 2026-12-03). Called from test.js.
// Pure: no database, no server.
const assert = require("assert");
const { effectivePoints } = require("./engine");
const { getEngine } = require("./engines");
const { cardScore } = require("./cardScore");

module.exports = function testCardScore() {
  const run = (sport, events, match) => getEngine(sport).compute(effectivePoints(events), match || { config: {} });
  const card = (sport, events, match) => cardScore(sport, run(sport, events, match));

  // ---- cricket: each team's own innings; the chase in the detail line ----
  const cr = { config: { overs: 2, players: 4, freeHit: true } };
  const toss = (winner, choice) => ({ type: "toss", data: { winner, choice } });
  const ball = (runs, wicket) => ({ type: "ball", data: { runs, extra: null, wicket: wicket ? { kind: wicket } : null } });
  const endInn = { type: "end_innings" };
  assert.deepStrictEqual(card("cricket", [], cr), { scoreA: "", scoreB: "", detail: "Waiting for the toss" });
  // B bats first (A won the toss and bowls)
  assert.deepStrictEqual(card("cricket", [toss("A", "bowl"), ball(4), ball(0, "bowled")], cr),
    { scoreA: "", scoreB: "4/1", detail: "0.2 ov" }, "A has not batted yet: empty");
  assert.deepStrictEqual(card("cricket", [toss("A", "bowl"), ball(6), ball(4), endInn, ball(2)], cr),
    { scoreA: "2/0", scoreB: "10/0", detail: "Need 9 from 11 balls · 0.1 ov" });
  const won = card("cricket", [toss("A", "bowl"), ball(6), ball(4), endInn, ball(6), ball(6)], cr);
  assert.deepStrictEqual(won, { scoreA: "12/0", scoreB: "10/0", detail: "0.2 ov" }, "finished: no 'need' any more");

  // ---- volleyball / table tennis (2026-12-05): live = points of the set / game now big, sets or games in the detail;
  //      finished = sets or games big, the scores in the detail ----
  const P = (team) => ({ type: "point", team });
  const vbm = { config: getEngine("volleyball").collegeConfig("group") };
  assert.deepStrictEqual(card("volleyball", [P("A"), P("A"), P("B")], vbm), { scoreA: "2", scoreB: "1", detail: "Set 1 of 3" });
  const set1 = Array.from({ length: 25 }, () => P("A"));
  assert.deepStrictEqual(card("volleyball", [...set1, P("B")], vbm), { scoreA: "0", scoreB: "1", detail: "Set 2 of 3 · Sets 1-0" });
  const tt1 = card("table_tennis", [...Array.from({ length: 11 }, () => P("A")), P("B"), P("B")], { best_of: 3 });
  assert.deepStrictEqual(tt1, { scoreA: "0", scoreB: "2", detail: "Game 2 of 3 · Games 1-0" });
  const tt = card("table_tennis", [...Array.from({ length: 22 }, () => P("A"))], { best_of: 3 });
  assert.deepStrictEqual(tt, { scoreA: "2", scoreB: "0", detail: "11-0, 11-0" }, "finished: the games in the detail");

  // ---- football: goals per team, the half in the detail ----
  const fbm = { config: { halfMinutes: 15, players: 6, knockout: false } };
  const KO = (period) => ({ type: "period_start", data: { period } });
  const G = (team) => ({ type: "goal", data: { team, kind: "normal", shirt: 7 } });
  assert.deepStrictEqual(card("football", [KO(1), G("B")], fbm), { scoreA: "0", scoreB: "1", detail: "1st half" });

  // ---- simple ("Other sport") ----
  assert.deepStrictEqual(card("simple", [{ type: "point", team: "A", value: 3 }]), { scoreA: "3", scoreB: "0", detail: "" });

  // ---- never breaks the list: unknown sport, no state, a state with missing fields ----
  const EMPTY = { scoreA: "", scoreB: "", detail: "" };
  assert.deepStrictEqual(cardScore("valorant", { status: "live" }), EMPTY);
  assert.deepStrictEqual(cardScore("cricket", null), EMPTY);
  assert.deepStrictEqual(cardScore("cricket", { innings: null }), EMPTY);
  assert.deepStrictEqual(cardScore("__proto__", {}), EMPTY);
};
