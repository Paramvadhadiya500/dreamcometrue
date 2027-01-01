// Handball engine tests (IHF + college rules 1-9). Called from test.js.
// Pure: no database, no server. Entry times are given like the database does (created_at).
const assert = require("assert");
const { effectivePoints, scoringEvents, startProblem } = require("./engine");
const { getEngine } = require("./engines");
const { buildStandings } = require("./standings");
const hbModule = require("./engines/handball");

module.exports = function testHandball() {
  const hb = getEngine("handball");
  assert.ok(hb, "the registry returns the handball engine");

  // ---- helpers: each entry gets seq 1, 2, 3 ... and a time (seconds after 10:00:00) ----
  const T0 = Date.UTC(2026, 11, 5, 10, 0, 0);
  const at = (sec, e) => ({ ...e, at: sec });                     // an entry at a given second
  const TO = (n = 1) => ({ type: "period_start", data: { period: n } });
  const END = (n) => ({ type: "end_period", data: { period: n } });
  const G = (team) => ({ type: "goal", data: { team } });
  const C = (team, color, shirt = 4, name) => ({ type: "card", data: { team, color, shirt, ...(name ? { name } : {}) } });
  const RM = (seq) => ({ type: "remove", data: { seq } });
  const fin = (w) => ({ type: "finish", data: { winner: w } });
  const SO = (first = "A", kicks = 5) => ({ type: "shootout_start", data: { kicks, first } });
  const K = (team, outcome = "scored") => ({ type: "kick", data: { team, outcome } });
  const undo = { type: "undo" };
  // rows like the database: time = the "at" second, or 1 s after the entry before
  const rows = (events, timed = true) => {
    let sec = 0;
    return events.map((e, i) => {
      sec = e.at !== undefined ? e.at : sec + 1;
      const { at: _a, ...rest } = e;
      return timed ? { seq: i + 1, ...rest, created_at: new Date(T0 + sec * 1000) } : { seq: i + 1, ...rest };
    });
  };
  const GROUP = { halfMinutes: 15, players: 7, knockout: false };
  const KNOCK = { halfMinutes: 15, players: 7, knockout: true };
  const run = (events, config = GROUP, timed = true) => hb.compute(effectivePoints(rows(events, timed)), { config });
  const check = (events, action, config = GROUP) => hb.validate(action, run(events, config));
  const score = (s) => [s.scoreA, s.scoreB];
  const kinds = (s) => s.cards.map((c) => c.kind + (c.auto ? ":" + c.auto : ""));

  // ---- college settings ----
  assert.strictEqual(hbModule.collegeHalfMinutes(), 15, "rule 2: halves of 15 minutes");
  assert.ok(hbModule.isKnockoutStage("final") && !hbModule.isKnockoutStage("group"));
  assert.strictEqual(hb.checkConfig(GROUP), null);
  assert.ok(hb.checkConfig({ ...GROUP, halfMinutes: 0 }) && hb.checkConfig({ ...GROUP, players: 8 }) && hb.checkConfig({ ...GROUP, knockout: 1 }));
  assert.deepStrictEqual(hb.normalizeConfig(null), GROUP);
  assert.deepStrictEqual(hb.normalizeConfig({ halfMinutes: 99 }), GROUP, "bad settings -> defaults");
  assert.strictEqual(startProblem("handball", []), "press THROW-OFF to start", "no START MATCH: THROW-OFF does that job");

  // ---- a fresh match ----
  let s = run([]);
  assert.deepStrictEqual([score(s), s.period, s.periodName, s.thrownOff, s.playing, s.status, s.breakNow, s.onCourtA, s.onCourtB],
    [[0, 0], 1, "1st half", false, false, "live", null, 7, 7]);
  assert.deepStrictEqual([s.goals, s.cards, s.suspensions, s.highlights, s.removable, s.disqualified], [[], [], [], [], [], []]);
  assert.strictEqual(check([], G("A")), "tap THROW-OFF first");
  assert.strictEqual(check([], END(1)), "1st half has not started: tap THROW-OFF first");
  assert.strictEqual(check([], TO(2)), "2nd half cannot start yet");
  assert.strictEqual(check([], TO(1)), null);
  assert.strictEqual(check([], C("A", "yellow", 5)), null, "a card is allowed before the throw-off (the referee may give one)");

  // ---- goals and halves ----
  s = run([TO(1), G("A"), G("A"), G("B"), END(1)]);
  assert.deepStrictEqual([score(s), s.halves, s.period, s.playing, s.breakNow], [[2, 1], [[2, 1]], 2, false, { kind: "half_time" }]);
  assert.strictEqual(hb.headline(s, { A: "CSE", B: "ECE" }), "CSE 2-1 ECE (half time)");
  assert.strictEqual(check([TO(1), END(1)], G("A")), "tap THROW-OFF first", "no goal at half time");
  assert.strictEqual(check([TO(1)], TO(1)), "1st half has already started", "a double THROW-OFF is refused");
  assert.strictEqual(check([TO(1), END(1)], END(1)), "1st half has already ended", "a double END HALF is refused");
  s = run([TO(1), G("A"), END(1), TO(2), G("B"), G("B"), END(2)]);
  assert.deepStrictEqual([score(s), s.status, s.winner, s.ended, s.resultText], [[1, 2], "finished", "B", "normal", "Team B won 2-1"]);
  assert.strictEqual(check([TO(1), END(1), TO(2), G("A"), END(2)], G("A")), "match already finished");
  assert.deepStrictEqual(hb.result(s), { finished: true, winner: "B", forA: 1, forB: 2 });
  assert.strictEqual(hb.headline(run([TO(1), G("A"), END(1), TO(2), G("A")]), { A: "CSE", B: "ECE" }), "CSE 2-0 ECE (H2)");

  // level: group = draw, knockout = extra time next
  const level = [TO(1), G("A"), END(1), TO(2), G("B"), END(2)];
  s = run(level);
  assert.deepStrictEqual([s.status, s.winner, s.ended, s.resultText], ["finished", "draw", "draw", "Draw 1-1"]);
  s = run(level, KNOCK);
  assert.deepStrictEqual([s.status, s.needsShootout, s.breakNow, s.playing, s.period], ["live", false, { kind: "full_time" }, false, 3]);
  assert.strictEqual(hb.headline(s, { A: "CSE", B: "ECE" }), "CSE 1-1 ECE (full time)");
  assert.strictEqual(check(level, G("A"), KNOCK), "tap THROW-OFF first");
  assert.strictEqual(check(level, TO(1), KNOCK), "1st half has already started");
  assert.strictEqual(check(level, TO(3), KNOCK), null);
  assert.strictEqual(check(level, SO(), KNOCK), "only when the match is level after extra time", "no shootout before extra time");
  assert.strictEqual(check(level, fin("B"), KNOCK), null);
  s = run([...level, fin("B")], KNOCK);
  assert.deepStrictEqual([s.status, s.winner, s.ended, s.resultText], ["finished", "B", "tiebreak", "Team B won on tie-break (1-1)"]);
  assert.strictEqual(hb.headline(s, { A: "CSE", B: "ECE" }), "ECE won on tie-break, 1-1");
  s = run([...level, fin("B"), undo], KNOCK);
  assert.deepStrictEqual([s.status, s.breakNow.kind], ["live", "full_time"], "UNDO takes the winner back");

  // ---- level knockout (user 2026-12-29, 5 shots since 2027-01-01): extra time, then 5 shots each, then one each until one team leads ----
  const names = { A: "CSE", B: "ECE" };
  s = run([...level, TO(3), G("A")], KNOCK);
  assert.deepStrictEqual([s.playing, s.isExtraTime, s.periodName, s.currentA, score(s)], [true, true, "Extra time", 1, [2, 1]]);
  assert.strictEqual(hb.headline(s, names), "CSE 2-1 ECE (extra time)");
  assert.deepStrictEqual(s.removable, [8], "in extra time only its own goals can be removed");
  assert.strictEqual(check([...level, TO(3)], RM(2), KNOCK), "that entry can no longer be removed");
  assert.strictEqual(check([...level, TO(3)], TO(4), KNOCK), "bad half number", "extra time is one period");
  s = run([...level, TO(3), G("A"), END(3)], KNOCK);
  assert.deepStrictEqual([s.winner, s.ended, s.resultText], ["A", "extra_time", "Team A won 2-1 after extra time"]);
  assert.strictEqual(hb.headline(s, names), "CSE 2-1 ECE (after extra time)");
  assert.strictEqual(check(level.slice(0, 5), TO(3)), "Extra time cannot start yet", "not before the end of half 2");
  // a 2-minute suspension goes on in extra time
  s = run([at(0, TO(1)), at(10, END(1)), at(20, TO(2)), at(30, C("A", "two_min", 4)), at(60, END(2)), at(300, TO(3)), at(310, G("B"))], KNOCK);
  assert.deepStrictEqual([s.suspensions[0].leftMs, s.onCourtA], [80000, 6]);

  const aet = [...level, TO(3), G("A"), G("B"), END(3)];          // 2-2 after extra time
  s = run(aet, KNOCK);
  assert.deepStrictEqual([s.status, s.needsShootout, s.breakNow, s.shootout], ["live", true, { kind: "extra_time_over" }, null]);
  assert.strictEqual(check(aet, G("A"), KNOCK), "level after extra time: start the penalty shootout");
  assert.strictEqual(check(aet, SO("C"), KNOCK), "choose who shoots first");
  assert.strictEqual(check(aet, SO("B"), KNOCK), null);
  assert.strictEqual(check(aet, K("A"), KNOCK), "level after extra time: start the penalty shootout");
  assert.strictEqual(run([...aet, fin("A")], KNOCK).ended, "tiebreak", "the referee may still give the winner");
  // level GROUP match: the scorer chooses DRAW or extra time (END half 2 as the server stores it: ask)
  const glevel = [...level.slice(0, 5), { type: "end_period", data: hb.clean(END(2)) }];
  s = run(glevel);
  assert.deepStrictEqual([s.status, s.canDraw, s.breakNow, s.needsShootout], ["live", true, { kind: "full_time" }, false]);
  assert.strictEqual(check(glevel, fin("draw")), null);
  assert.strictEqual(check(glevel, TO(3)), null);
  s = run([...glevel, fin("draw")]);
  assert.deepStrictEqual([s.winner, s.ended, s.resultText, s.canDraw], ["draw", "draw", "Draw 1-1", false]);
  assert.strictEqual(run([...glevel, fin("draw"), undo]).canDraw, true, "UNDO takes the draw back");
  assert.strictEqual(check([...glevel, TO(3)], fin("draw")), "a draw is only possible in a level group match", "not while extra time is played");
  s = run([...glevel, TO(3), G("A"), END(3)]);
  assert.deepStrictEqual([s.winner, s.ended], ["A", "extra_time"]);
  const gaet = [...glevel, TO(3), END(3)];
  s = run(gaet);
  assert.deepStrictEqual([s.needsShootout, s.canDraw], [true, true], "still level: draw or shootout");
  assert.strictEqual(run([...gaet, fin("draw")]).winner, "draw");
  assert.strictEqual(run([...gaet, SO("A"), K("A"), K("B", "saved"), K("A"), K("B", "saved"), K("A"), K("B", "saved")]).winner, "A");
  assert.strictEqual(run([...gaet, SO("A")]).canDraw, false);
  assert.strictEqual(check(level, fin("draw"), KNOCK), "a draw is only possible in a level group match", "never in a knockout match");
  assert.strictEqual(run([...level, fin("draw")], KNOCK).status, "live");
  assert.deepStrictEqual(hb.clean(END(1)), { period: 1 });
  const pens = (...k) => run([...aet, SO("B"), ...k], KNOCK);
  s = pens();
  assert.deepStrictEqual([s.needsShootout, s.shootout.kicks, s.shootout.next, s.removable], [false, 5, "B", []]);
  const inSo = [...aet, SO("B")];
  assert.strictEqual(check(inSo, K("A"), KNOCK), "it is Team B's shot");
  assert.strictEqual(check(inSo, K("B", "post"), KNOCK), "choose scored, saved or missed");
  assert.strictEqual(check(inSo, G("B"), KNOCK), "the penalty shootout is on: enter the shots");
  assert.strictEqual(check([TO(1)], K("A"), KNOCK), "no penalty shootout is on");
  // decided within the 5 shots, also early (3-0 after 3 each: A has 2 shots left), not too early (2-0 after 2 each)
  const two = [K("B"), K("A", "saved"), K("B"), K("A", "missed")];
  assert.strictEqual(pens(...two).status, "live", "A can still reach 2");
  s = pens(...two, K("B"), K("A", "missed"));
  assert.deepStrictEqual([s.status, s.winner, s.ended, s.resultText], ["finished", "B", "shootout", "Team B won 3-0 on penalties (2-2)"]);
  assert.strictEqual(hb.headline(s, names), "ECE won on penalties 3-0, 2-2");
  assert.deepStrictEqual(hb.result(s), { finished: true, winner: "B", forA: 2, forB: 2 }, "shootout goals are not match goals");
  // 5 each and level: one shot each until one team leads after the same number of shots
  const three = [K("B"), K("A"), K("B", "saved"), K("A", "missed"), K("B"), K("A")];
  const five = [...three, K("B"), K("A"), K("B", "saved"), K("A", "missed")];
  s = pens(...three);
  assert.deepStrictEqual([s.status, s.shootout.suddenDeath, s.shootout.next], ["live", false, "B"], "3 each: two more each to come");
  s = pens(...five);
  assert.deepStrictEqual([s.status, s.shootout.suddenDeath, s.shootout.scoreA, s.shootout.scoreB], ["live", true, 3, 3]);
  assert.strictEqual(hb.headline(s, names), "CSE 2-2 ECE (penalties 3-3)");
  s = pens(...five, K("B"));
  assert.strictEqual(s.status, "live", "the other team still has its shot");
  s = pens(...five, K("B"), K("A"), K("B", "saved"), K("A", "saved"));
  assert.deepStrictEqual([s.status, s.shootout.next], ["live", "B"], "both the same: one more each");
  s = pens(...five, K("B"), K("A"), K("B", "saved"), K("A"));
  assert.deepStrictEqual([s.winner, s.resultText, s.shootout.suddenDeath], ["A", "Team A won 5-4 on penalties (2-2)", true]);
  s = pens(...five, K("B"), K("A", "saved"), undo);
  assert.deepStrictEqual([s.status, s.shootout.next], ["live", "A"], "UNDO takes the last shot back");
  assert.deepStrictEqual(hb.clean({ type: "shootout_start", data: { kicks: 9, first: "A", x: 1 } }), { kicks: 5, first: "A" });
  assert.deepStrictEqual(hb.clean(SO("A", 3)), { kicks: 5, first: "A" }, "an old scorer page that sends 3 also gets 5");
  // a shootout saved before 2027-01-01 (3 shots each) keeps its length and its result
  const old = (...k) => run([...aet, SO("B", 3), ...k], KNOCK);
  s = old(...two);
  assert.deepStrictEqual([s.shootout.kicks, s.winner, s.resultText], [3, "B", "Team B won 2-0 on penalties (2-2)"]);
  s = old(...three, K("B"), K("A", "saved"));
  assert.deepStrictEqual([s.winner, s.resultText, s.shootout.suddenDeath], ["B", "Team B won 3-2 on penalties (2-2)", true]);
  assert.deepStrictEqual(hb.clean({ type: "kick", data: { team: "A", outcome: "saved", x: 1 } }), { team: "A", outcome: "saved" });
  // walkover
  s = run([fin("A")]);
  assert.deepStrictEqual([s.winner, s.ended, s.resultText], ["A", "walkover", "Team A won (walkover)"]);
  assert.strictEqual(check([], fin("C")), "choose the winner");

  // ---- warnings: one per player, three per team (rule 7) ----
  s = run([TO(1), C("A", "yellow", 4), C("A", "yellow", 4)]);
  assert.deepStrictEqual(kinds(s), ["yellow", "two_min:warning_limit"], "a 2nd warning for the same player = 2 min");
  assert.deepStrictEqual([s.warningsA, s.onCourtA, s.suspensions.length], [1, 6, 1]);
  assert.strictEqual(s.highlights[0].kind, "two_min");
  assert.strictEqual(s.highlights[0].auto, "warning_limit");
  s = run([TO(1), C("A", "yellow", 1), C("A", "yellow", 2), C("A", "yellow", 3), C("A", "yellow", 5), C("B", "yellow", 5)]);
  assert.deepStrictEqual(kinds(s), ["yellow", "yellow", "yellow", "two_min:warning_limit", "yellow"],
    "the 4th team warning = 2 min; the other team still has its own 3");
  assert.deepStrictEqual([s.warningsA, s.warningsB], [3, 1]);
  // a warning is not needed before 2 min (rule 7)
  s = run([TO(1), C("B", "two_min", 9)]);
  assert.deepStrictEqual([kinds(s), s.onCourtB], [["two_min"], 6]);

  // ---- the 3rd 2-min of a player = disqualification (IHF 16:6) ----
  s = run([TO(1), C("A", "two_min", 7), C("A", "two_min", 7), C("A", "two_min", 7)]);
  assert.deepStrictEqual(kinds(s), ["two_min", "two_min", "red:third_suspension"]);
  assert.deepStrictEqual(s.disqualified.map((x) => [x.team, x.shirt]), [["A", 7]]);
  assert.strictEqual(check([TO(1), C("A", "red", 7)], C("A", "yellow", 7)), "shirt 7 is disqualified", "no more cards for that player");
  assert.strictEqual(check([TO(1), C("A", "red", 7)], C("B", "yellow", 7)), null, "the same shirt of the other team is someone else");
  // a warning beyond the limit counts as a suspension towards the 3
  s = run([TO(1), C("A", "yellow", 8), C("A", "yellow", 8), C("A", "two_min", 8), C("A", "yellow", 8)]);
  assert.deepStrictEqual(kinds(s), ["yellow", "two_min:warning_limit", "two_min", "red:third_suspension"]);

  // ---- countdown: 2 minutes of PLAYING time ----
  // throw-off at 0 s, 2 min at 60 s, newest entry at 100 s -> 80 s left, clock running
  s = run([at(0, TO(1)), at(60, C("A", "two_min", 4)), at(100, G("B"))]);
  assert.deepStrictEqual(s.suspensions, [{ seq: 2, team: "A", shirt: 4, kind: "two_min", leftMs: 80000 }]);
  assert.deepStrictEqual([s.clockAt, s.clockRunning, s.onCourtA, s.onCourtB], [T0 + 100000, true, 6, 7]);
  // after 2 minutes it is over (expired at the newest entry)
  s = run([at(0, TO(1)), at(60, C("A", "two_min", 4)), at(181, G("B"))]);
  assert.deepStrictEqual([s.suspensions, s.onCourtA], [[], 7]);
  // END HALF stops it: 30 s left at half time, still 30 s after a 10-minute break, then it runs again
  const ht = [at(0, TO(1)), at(800, C("B", "two_min", 11, "Ravi")), at(890, END(1))];
  s = run(ht);
  assert.deepStrictEqual([s.suspensions[0].leftMs, s.suspensions[0].name, s.clockRunning, s.onCourtB], [30000, "Ravi", false, 6]);
  s = run([...ht, at(1490, TO(2))]);
  assert.deepStrictEqual([s.suspensions[0].leftMs, s.clockRunning], [30000, true], "the break does not count");
  s = run([...ht, at(1490, TO(2)), at(1510, G("A"))]);
  assert.strictEqual(s.suspensions[0].leftMs, 10000);
  s = run([...ht, at(1490, TO(2)), at(1521, G("A"))]);
  assert.deepStrictEqual(s.suspensions, [], "over 30 s into half 2");
  // a card at half time starts its 2 minutes at the next throw-off
  s = run([at(0, TO(1)), at(10, END(1)), at(20, C("A", "red", 3)), at(500, TO(2)), at(530, G("A"))]);
  assert.deepStrictEqual([s.suspensions[0].kind, s.suspensions[0].leftMs, s.onCourtA], ["red", 90000, 6]);
  // a red card: short for 2 minutes only, then the team is complete again (rule 8)
  s = run([at(0, TO(1)), at(10, C("A", "red", 3)), at(200, G("A"))]);
  assert.deepStrictEqual([s.suspensions, s.onCourtA, s.disqualified.length], [[], 7, 1]);
  // two players of one team off at once
  s = run([at(0, TO(1)), at(10, C("A", "two_min", 3)), at(20, C("A", "two_min", 5)), at(30, G("B"))]);
  assert.deepStrictEqual([s.onCourtA, s.suspensions.map((x) => x.leftMs)], [5, [100000, 110000]]);
  // a second suspension of a player still serving one starts when the first ends (team stays one short)
  s = run([at(0, TO(1)), at(10, C("A", "two_min", 3)), at(20, C("A", "two_min", 3)), at(30, G("B"))]);
  assert.deepStrictEqual(s.suspensions.map((x) => [x.leftMs, x.startsInMs]), [[100000, undefined], [220000, 100000]]);
  assert.strictEqual(s.onCourtA, 6, "the same player twice = one player off");
  // no times (old rows / broken clock): no countdown, never a crash
  s = run([TO(1), C("A", "two_min", 4)], GROUP, false);
  assert.deepStrictEqual([s.suspensions, s.clockAt, s.clockRunning, s.onCourtA, kinds(s)], [[], null, false, 7, ["two_min"]]);
  // finished match: no countdown
  s = run([at(0, TO(1)), at(10, C("A", "two_min", 4)), at(20, fin("B"))]);
  assert.deepStrictEqual([s.suspensions, s.clockAt], [[], null]);

  // ---- remove: a wrong goal or card; everything after it is counted again ----
  s = run([TO(1), G("A"), G("B"), G("A"), RM(3)]);
  assert.deepStrictEqual([score(s), s.goals.map((g) => [g.seq, g.scoreA, g.scoreB]), s.highlights.some((h) => h.seq === 3)],
    [[2, 0], [[2, 1, 0], [4, 2, 0]], false]);
  s = run([TO(1), C("A", "yellow", 4), C("A", "yellow", 4), RM(2)]);
  assert.deepStrictEqual([kinds(s), s.warningsA, s.onCourtA], [["yellow"], 1, 7], "removing the 1st warning makes the 2nd a warning again");
  s = run([TO(1), G("A"), END(1), TO(2), RM(2)]);
  assert.deepStrictEqual([score(s), s.halves], [[0, 0], [[0, 0]]], "a goal of half 1 can be removed in half 2");
  assert.deepStrictEqual(run([TO(1), G("A"), C("B", "yellow", 2)]).removable, [2, 3]);
  assert.strictEqual(check([TO(1), G("A"), RM(2)], RM(2)), "that entry can no longer be removed", "removed twice");
  assert.strictEqual(check([TO(1)], RM(1)), "that entry can no longer be removed", "the throw-off is not a goal or card");
  assert.strictEqual(check([TO(1)], { type: "remove", data: {} }), "choose what to remove");
  s = run([TO(1), G("A"), RM(2), undo]);
  assert.deepStrictEqual(score(s), [1, 0], "UNDO takes the remove back");
  s = run([TO(1), RM(5), G("A")]);
  assert.deepStrictEqual(score(s), [1, 0], "a remove of a later seq does nothing");
  // at a level knockout full time a wrong goal can still be removed: then the match has a winner
  s = run([...level, RM(2)], KNOCK);
  assert.deepStrictEqual([s.status, s.winner, s.resultText], ["finished", "B", "Team B won 1-0"]);

  // ---- validate: cards ----
  assert.strictEqual(check([TO(1)], C("A", "blue", 4)), "choose warning, 2 min or red");
  assert.strictEqual(check([TO(1)], C("A", "yellow", 0)), "shirt number must be 1 to 999");
  assert.strictEqual(check([TO(1)], C("A", "yellow", 1000)), "shirt number must be 1 to 999");
  assert.strictEqual(check([TO(1)], C("A", "yellow", 4, "<b>x</b>")), "name: up to 20 letters, numbers, spaces and . ' -");
  assert.strictEqual(check([TO(1)], C("C", "yellow", 4)), "bad team");
  assert.strictEqual(check([TO(1)], C("A", "yellow", 4, "Ravi K.")), null);
  assert.strictEqual(check([...level, ], C("A", "yellow", 4), KNOCK), null, "a card at a level full time is allowed");
  assert.strictEqual(check([TO(1)], { type: "ball", data: {} }), "unknown action");
  assert.strictEqual(check([TO(1)], { type: "goal" }), "bad team");

  // ---- clean: only the checked details are stored ----
  assert.deepStrictEqual(hb.clean({ type: "goal", data: { team: "A", evil: 1 } }), { team: "A" });
  assert.deepStrictEqual(hb.clean({ type: "card", data: { team: "B", color: "red", shirt: 7, name: "  Ravi   K " } }), { team: "B", color: "red", shirt: 7, name: "Ravi K" });
  assert.deepStrictEqual(hb.clean({ type: "card", data: { team: "B", color: "yellow", shirt: 7, name: "" } }), { team: "B", color: "yellow", shirt: 7 });
  assert.deepStrictEqual(hb.clean({ type: "period_start", data: { period: 2, x: 1 } }), { period: 2 });
  assert.strictEqual(hb.clean({ type: "period_start", data: { period: 4 } }), null);
  assert.deepStrictEqual(hb.clean({ type: "finish", data: { winner: "A" } }), { winner: "A" });

  // ---- broken stored rows never crash compute ----
  const junk = [null, { type: "goal" }, { type: "goal", data: "A" }, { type: "card", data: { team: "A", color: "yellow", shirt: "4" } },
    { type: "period_start", data: { period: "1" } }, { type: "remove", data: { seq: -1 } }, { type: "end_period" },
    { type: "finish", data: { winner: "draw" } }, { type: "card", data: null }, { seq: "x", type: "goal", data: { team: "A" } }];
  s = hb.compute(junk, {});
  assert.deepStrictEqual([score(s), s.status, s.cards], [[0, 0], "live", []]);
  s = hb.compute([{ seq: "1", type: "period_start", data: { period: 1 }, created_at: "2026-12-05T10:00:00Z" },
    { seq: "2", type: "goal", data: { team: "B" }, created_at: "not a time" }], null);
  assert.deepStrictEqual([score(s), s.clockAt], [[0, 1], null], "seq as text (Postgres bigint) and a bad time are handled");
  assert.doesNotThrow(() => hb.compute(undefined, undefined));

  // ---- the server's way: START is never seen by the engine; undo of a goal ----
  s = hb.compute(scoringEvents(rows([TO(1), G("A"), G("B"), undo])), { config: GROUP });
  assert.deepStrictEqual(score(s), [1, 0]);

  // ---- points table: win 2, draw 1, goals as for/against ----
  const hbDone = (a, c, evs) => ({ stage: "group", competition: "", sport: "handball", category: "boys", teamA: a, teamB: c, result: hb.result(run(evs)) });
  const table = buildStandings([
    hbDone("CSE", "ECE", [TO(1), G("A"), G("A"), END(1), TO(2), G("B"), END(2)]),   // CSE 2-1
    hbDone("ECE", "ME", level),                                                      // draw 1-1
    hbDone("ME", "CSE", [TO(1), G("A")]),                                            // not finished: ignored
  ]);
  assert.strictEqual(table.length, 1);
  assert.strictEqual(table[0].name, "Handball (Boys)");
  const tr = Object.fromEntries(table[0].rows.map((r) => [r.team, r]));
  assert.deepStrictEqual([tr.CSE.points, tr.CSE.won, tr.CSE.diff], [2, 1, 1]);
  assert.deepStrictEqual([tr.ECE.points, tr.ECE.drawn, tr.ECE.lost], [1, 1, 1]);
  assert.deepStrictEqual([tr.ME.points, tr.ME.drawn], [1, 1]);

  console.log("handball engine tests passed");
};
