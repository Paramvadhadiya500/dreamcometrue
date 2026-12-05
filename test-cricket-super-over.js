// Cricket Super Over tests (user's choices 2026-12-02, and 2026-12-05: EVERY tied match, group too): a tied match goes
// to a Super Over, scored ball by ball; a level Super Over -> another one; an abandoned knockout match needs a winner +
// reason (an abandoned group match stays "no result").
// Called from test.js. Pure: no database, no server.
const assert = require("assert");
const { effectivePoints } = require("./engine");
const { getEngine } = require("./engines");

module.exports = function testCricketSuperOver() {
  const cr = getEngine("cricket");

  const ball = (runs = 0, extra = null, wicket = null) => ({ type: "ball", data: { runs, extra, wicket: wicket ? { kind: wicket } : null } });
  const balls = (n, runs = 0) => Array(n).fill(0).map(() => ball(runs));
  const W = (kind = "bowled") => ball(0, null, kind);
  const endInn = { type: "end_innings" };
  const undo = { type: "undo" };
  const toss = (winner, choice) => ({ type: "toss", data: { winner, choice } });
  const fin = (winner, reason) => ({ type: "finish", data: { winner, reason } });
  const KO = { overs: 1, players: 4, firstBatting: "A", freeHit: true, knockout: true };
  const GROUP = { ...KO, knockout: false };
  const run = (evs, config = KO) => cr.compute(effectivePoints(evs), { config });
  const check = (evs, action, config = KO) => cr.validate(action, run(evs, config));
  const names = { A: "CSE", B: "ECE" };

  // CSE bats first (toss), 6 runs in the over; ECE 6 runs: level
  const tie = [toss("A", "bat"), ...balls(6, 1), ...balls(6, 1)];

  // ---- the stage decides ----
  for (const stage of ["quarter_final", "semi_final", "final", "knockout"]) assert.strictEqual(cr.isKnockoutStage(stage), true, stage);
  for (const stage of ["group", "", undefined, "toString"]) assert.strictEqual(cr.isKnockoutStage(stage), false, String(stage));

  // ---- group match: a tie goes to a Super Over too (user 2026-12-05: every match, every category) ----
  let s = run(tie, GROUP);
  assert.deepStrictEqual([s.status, s.winner, s.resultText, s.mainTied, s.knockout], ["live", null, null, true, false]);
  assert.deepStrictEqual(s.superOver.innings.map((i) => [i.battingTeam, i.status]), [["B", "live"], ["A", "waiting"]]);
  s = run([...tie, ball(4), endInn, ball(1), endInn], GROUP);
  assert.deepStrictEqual([s.status, s.winner, s.resultText], ["finished", "B", "Team B won the Super Over (match tied 6-6)"]);
  assert.deepStrictEqual(cr.result(s), { finished: true, winner: "B", noResult: false, forA: 6, forB: 6, ballsA: 6, ballsB: 6 },
    "group: the Super Over winner gets the win, the points data keeps the match runs only");
  s = run([...tie, ball(4), endInn, ball(4), endInn], GROUP);
  assert.deepStrictEqual([s.status, s.superOver.number], ["live", 2], "group: a level Super Over -> another one");
  // abandoned during a group Super Over: still no result (the group abandon rule did not change)
  s = run([...tie, ball(4), { type: "finish" }], GROUP);
  assert.deepStrictEqual([s.status, s.winner, s.resultText], ["finished", null, "Match abandoned (no result)"]);

  // ---- knockout: the Super Over starts at once ----
  s = run(tie);
  assert.deepStrictEqual([s.status, s.winner, s.resultText, s.mainTied, s.knockout], ["live", null, null, true, true]);
  assert.deepStrictEqual([s.need, s.ballsLeft, s.requiredRate], [null, null, null], "no main-match chase any more");
  assert.deepStrictEqual([s.superOver.number, s.superOver.inning, s.superOver.target, s.superOver.need, s.superOver.maxWickets], [1, 1, null, null, 2]);
  assert.deepStrictEqual(s.superOver.innings.map((i) => [i.battingTeam, i.status]), [["B", "live"], ["A", "waiting"]],
    "the team that batted second in the match bats first");
  assert.deepStrictEqual(s.superOvers, [{ number: 1, innings: [{ battingTeam: "B", runs: 0, wickets: 0, overs: "0.0" }, { battingTeam: "A", runs: 0, wickets: 0, overs: "0.0" }] }]);
  assert.deepStrictEqual([s.innings[1].status, s.innings[1].runs, s.inning], ["done", 6, 2], "the match innings stay as they were");
  assert.strictEqual(cr.headline(s, names), "CSE 6/0, ECE 6/0 (tied) · Super Over: ECE 0/0 (0.0 ov)");
  assert.deepStrictEqual(cr.result(s), { finished: false, winner: null, noResult: false, forA: 6, forB: 6, ballsA: 6, ballsB: 6 });
  assert.strictEqual(check(tie, endInn), "no balls bowled in this innings yet");
  assert.strictEqual(check(tie, ball(1)), null);
  assert.strictEqual(check(tie, toss("B", "bat")), "toss already recorded");

  // ---- Super Over innings 1: 2 wickets end it ----
  s = run([...tie, ball(4), W()]);
  assert.deepStrictEqual([s.superOver.inning, s.superOver.innings[0].runs, s.superOver.innings[0].wickets], [1, 4, 1], "1 wicket: still batting");
  s = run([...tie, ball(4), W(), W()]);
  assert.deepStrictEqual([s.superOver.inning, s.superOver.target, s.superOver.need, s.superOver.ballsLeft, s.superOver.innings[0].endReason],
    [2, 5, 5, 6, "all out"]);
  assert.strictEqual(cr.headline(s, names), "CSE 6/0, ECE 6/0 (tied) · Super Over: CSE 0/0 (0.0 ov), need 5 from 6 balls");
  // 6 legal balls end it too; wides do not count as balls
  s = run([...tie, ball(1, "wide"), ...balls(6, 0)]);
  assert.deepStrictEqual([s.superOver.inning, s.superOver.innings[0].runs, s.superOver.innings[0].endReason], [2, 2, "overs complete"]);
  // end innings by the scorer
  s = run([...tie, ball(3), endInn]);
  assert.deepStrictEqual([s.superOver.inning, s.superOver.target, s.superOver.innings[0].endReason], [2, 4, "ended by scorer"]);
  // free hit after a no ball, as in the match
  s = run([...tie, ball(0, "noball")]);
  assert.strictEqual(s.freeHit, true);
  assert.strictEqual(cr.validate(W(), s), "free hit: only a run out is possible");
  assert.strictEqual(run([...tie, ball(0, "noball"), ball(1)]).freeHit, false);

  // ---- Super Over winner ----
  s = run([...tie, ball(4), W(), W(), ball(6)]);
  assert.deepStrictEqual([s.status, s.winner, s.resultText], ["finished", "A", "Team A won the Super Over (match tied 6-6)"]);
  assert.deepStrictEqual(cr.result(s), { finished: true, winner: "A", noResult: false, forA: 6, forB: 6, ballsA: 6, ballsB: 6 },
    "the points data keeps the match runs only");
  assert.strictEqual(cr.validate(ball(1), s), "match already finished");
  assert.strictEqual(cr.headline(s, names), "CSE 6/0, ECE 6/0 (tied) · Super Over: CSE 6/0 (0.1 ov)");
  // the team batting first in the Super Over wins: the chasers fall short (2 wickets)
  s = run([...tie, ball(4), endInn, ball(1), W(), W()]);
  assert.deepStrictEqual([s.winner, s.resultText], ["B", "Team B won the Super Over (match tied 6-6)"]);
  // ... or their over runs out
  s = run([...tie, ball(4), endInn, ...balls(6, 0)]);
  assert.strictEqual(s.winner, "B");

  // ---- a level Super Over: another one, the order swaps ----
  const so1Level = [...tie, ball(4), endInn, ball(4), endInn];
  s = run(so1Level);
  assert.deepStrictEqual([s.status, s.superOver.number, s.superOver.inning], ["live", 2, 1]);
  assert.deepStrictEqual(s.superOver.innings.map((i) => i.battingTeam), ["A", "B"], "the team that batted second in Super Over 1 bats first");
  assert.strictEqual(s.superOvers.length, 2);
  assert.deepStrictEqual(s.superOvers[0].innings.map((i) => [i.battingTeam, i.runs]), [["B", 4], ["A", 4]]);
  assert.strictEqual(cr.headline(s, names), "CSE 6/0, ECE 6/0 (tied) · Super Over 2: CSE 0/0 (0.0 ov)");
  s = run([...so1Level, ball(3), endInn, ball(4)]);
  assert.deepStrictEqual([s.winner, s.resultText], ["B", "Team B won the 2nd Super Over (match tied 6-6)"]);
  // a third one
  s = run([...so1Level, ball(2), endInn, ball(2), endInn, ball(1), endInn, ball(2)]);
  assert.deepStrictEqual([s.superOvers.length, s.winner, s.resultText], [3, "A", "Team A won the 3rd Super Over (match tied 6-6)"]);
  assert.deepStrictEqual(s.superOvers[2].innings.map((i) => i.battingTeam), ["B", "A"]);

  // ---- UNDO goes back, even into the match ----
  s = run([...tie, ball(4), undo]);
  assert.deepStrictEqual([s.superOver.innings[0].runs, s.superOver.innings[0].legalBalls], [0, 0]);
  s = run([...tie, undo]);
  assert.deepStrictEqual([s.superOver, s.mainTied, s.status, s.need, s.ballsLeft, s.inning], [null, false, "live", 2, 1, 2],
    "back to the last ball of the match: 5 runs, target 7");
  s = run([...tie, ball(4), W(), W(), ball(6), undo]);
  assert.deepStrictEqual([s.status, s.winner, s.superOver.inning, s.superOver.need], ["live", null, 2, 5]);

  // ---- only 2 players: 1 wicket ends a Super Over innings ----
  const two = { ...KO, players: 2 };
  s = run([...tie, W()], two);
  assert.deepStrictEqual([s.superOver.maxWickets, s.superOver.inning], [1, 2]);
  // the match ends level with an innings that was ended early: still a Super Over
  s = run([toss("A", "bat"), ball(2), endInn, ball(2), endInn]);
  assert.deepStrictEqual([s.status, s.superOver.number], ["live", 1]);
  // the chasers win the match: no Super Over
  s = run([toss("A", "bat"), ball(2), endInn, ball(3)]);
  assert.deepStrictEqual([s.status, s.winner, s.superOver, s.superOvers], ["finished", "B", null, []]);

  // ---- abandoned KNOCKOUT match: the scorer picks the winner + reason ----
  s = run([toss("A", "bat"), ball(1)]);
  assert.strictEqual(cr.validate({ type: "finish" }, s), "knockout match: choose the winner and the reason (toss or college decision)");
  assert.strictEqual(cr.validate(fin("A"), s), "knockout match: choose the winner and the reason (toss or college decision)");
  assert.strictEqual(cr.validate(fin("C", "toss"), s), "knockout match: choose the winner and the reason (toss or college decision)");
  assert.strictEqual(cr.validate(fin("A", "rain"), s), "knockout match: choose the winner and the reason (toss or college decision)");
  assert.strictEqual(cr.validate(fin("A", "toss"), s), null);
  assert.strictEqual(cr.validate(fin("B", "college"), s), null);
  s = run([toss("A", "bat"), ball(1), fin("B", "college")]);
  assert.deepStrictEqual([s.status, s.winner, s.resultText], ["finished", "B", "Match abandoned. Team B won (college decision)"]);
  assert.deepStrictEqual(cr.result(s), { finished: true, winner: "B", noResult: false, forA: 1, forB: 0, ballsA: 1, ballsB: 0 });
  s = run([fin("A", "toss")]);
  assert.deepStrictEqual([s.winner, s.resultText, s.needsToss], ["A", "Match abandoned. Team A won (toss)", false], "rain before the toss");
  assert.strictEqual(check([], fin("A", "toss")), null, "allowed before the toss");
  s = run([...tie, ball(4), fin("A", "toss")]);
  assert.deepStrictEqual([s.winner, s.resultText], ["A", "Match abandoned. Team A won (toss)"], "during the Super Over");
  s = run([toss("A", "bat"), ball(1), fin("B", "college"), undo]);
  assert.deepStrictEqual([s.status, s.winner], ["live", null], "UNDO takes it back");
  // an old stored abandon without a winner (before this change): still "no result", never a crash
  s = run([toss("A", "bat"), ball(1), { type: "finish" }]);
  assert.deepStrictEqual([s.status, s.winner, s.resultText], ["finished", null, "Match abandoned (no result)"]);
  assert.strictEqual(cr.result(s).noResult, true);

  // ---- abandoned GROUP match: no winner, as before ----
  s = run([toss("A", "bat"), ball(1)], GROUP);
  assert.strictEqual(cr.validate({ type: "finish" }, s), null);
  assert.strictEqual(cr.validate({ type: "finish", data: null }, s), null);
  assert.strictEqual(cr.validate(fin("A", "toss"), s), "a group match that is abandoned has no winner");
  s = run([toss("A", "bat"), ball(1), fin("A", "toss")], GROUP);
  assert.deepStrictEqual([s.winner, s.resultText], [null, "Match abandoned (no result)"], "a stored winner is ignored in a group match");

  // ---- the stored copy ----
  assert.deepStrictEqual(cr.clean({ type: "finish", data: { winner: "A", reason: "toss", hack: 1 } }), { winner: "A", reason: "toss" });
  assert.strictEqual(cr.clean({ type: "finish", data: { winner: "A", reason: "x" } }), null);
  assert.strictEqual(cr.clean({ type: "finish" }), null);
  assert.strictEqual(cr.clean({ type: "finish", data: { winner: "A", reason: "toString" } }), null, "not fooled by object built-ins");

  // ---- random knockout games: never a crash, never a tie, always A or B at the end ----
  let seed = 2026;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = (list) => list[Math.floor(rand() * list.length)];
  let superOverGames = 0, secondSuperOvers = 0;
  for (let game = 0; game < 400; game++) {
    const config = { overs: 1, players: 2 + Math.floor(rand() * 3), firstBatting: "A", freeHit: rand() < 0.5, knockout: true };
    const evs = [toss(pick(["A", "B"]), pick(["bat", "bowl"]))];
    let st = run(evs, config);
    for (let step = 0; step < 300 && st.status !== "finished"; step++) {
      const r = rand();
      let ev;
      if (r < 0.04) ev = undo;
      else if (r < 0.08) ev = endInn;
      else if (r < 0.15) ev = W(pick(["bowled", "caught", "runout"]));
      else if (r < 0.22) ev = ball(pick([0, 1]), pick(["wide", "noball", "bye"]));
      else ev = ball(pick([0, 1, 1, 2]));
      if (ev !== undo) {
        const problem = cr.validate({ type: ev.type, data: ev.data }, st);
        if (problem) continue;
        if (ev.type === "ball" && ev.data.extra === "bye" && ev.data.runs < 1) continue;
      }
      evs.push(ev);
      st = run(evs, config);
      if (st.superOver) {
        assert.ok(st.mainTied && st.innings[0].runs === st.innings[1].runs, "a Super Over only after a level match");
        assert.ok(st.superOver.inning === 1 || st.superOver.inning === 2);
        for (const inn of st.superOver.innings) {
          assert.ok(inn.legalBalls <= 6 && inn.wickets <= Math.min(2, config.players - 1), "Super Over limits");
        }
      }
    }
    if (st.status === "finished") {
      assert.ok(st.winner === "A" || st.winner === "B", "a knockout match always has a winner (game " + game + ")");
      if (st.superOver) superOverGames++;
      if (st.superOvers.length > 1) secondSuperOvers++;
    }
  }
  assert.ok(superOverGames > 20, "the random test really played Super Overs (" + superOverGames + ")");
  assert.ok(secondSuperOvers > 2, "the random test really played a 2nd Super Over (" + secondSuperOvers + ")");

  console.log("cricket Super Over tests passed");
};
