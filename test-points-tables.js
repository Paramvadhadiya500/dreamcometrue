// Tests of the points tables (teams.js, pointsTables.js). Run by test.js.
const assert = require("assert");
const { TEAMS, FACULTY_TEAMS, teamOf } = require("./teams");
const { buildPointsTables, publicTables, tableNameOf } = require("./pointsTables");
const { formatLabel } = require("./categories");
const { getEngine } = require("./engines");
const { scoringEvents } = require("./engine");
const H = require("./public/js/home-logic");

module.exports = function () {
  // ---- the 17 teams ----
  assert.strictEqual(TEAMS.length, 17);
  for (const t of TEAMS) assert.strictEqual(teamOf(t), t);                 // also: no two of them have the same key
  assert.strictEqual(teamOf(" ce  cspit "), "CE-CSPIT");
  assert.strictEqual(teamOf("CSPIT-CE"), "CE-CSPIT");
  assert.strictEqual(teamOf("Rahul Shah (it-depstar)"), "IT-DEPSTAR");
  assert.strictEqual(teamOf("IIIM (Rahul)"), "IIIM");
  assert.strictEqual(teamOf("Civil and EE-CSPIT"), "CIVIL & EE-CSPIT");
  for (const bad of ["CSE", "CSE Dept", "CIVIL-CSPIT", "Rahul", "", null, undefined]) assert.strictEqual(teamOf(bad), null, String(bad));

  // ---- the 16 faculty teams (Male and Female Faculty) ----
  assert.strictEqual(FACULTY_TEAMS.length, 16);
  for (const cat of ["male_faculty", "female_faculty"]) for (const t of FACULTY_TEAMS) assert.strictEqual(teamOf(t, cat), t);
  assert.strictEqual(teamOf("Rahul (cspit ec+ee+emd)", "male_faculty"), "CSPIT EC + E.E. + E.M.D.");
  assert.strictEqual(teamOf("CE-CSPIT", "male_faculty"), null, "a student team is not a faculty team");
  assert.strictEqual(teamOf("DEPSTAR", "boys"), null);
  assert.strictEqual(teamOf("CE-CSPIT", "mix"), "CE-CSPIT", "Mix uses the student teams");

  // ---- one match ----
  const won = (w, forA = 2, forB = 1) => ({ finished: true, winner: w, forA, forB });
  let id = 0;
  const m = (o) => ({ id: "m" + ++id, name: "M", sport: "football", competition: "", category: "boys", stage: "group",
                      teamA: "IIIM", teamB: "ARIP", practice: false, result: null, ...o });
  const table = (matches, name, corrections) => buildPointsTables(matches, corrections).tables.find((t) => t.name === name);
  const row = (t, team) => { const r = t.rows.find((x) => x.team === team); return [r.played, r.won, r.lost, r.drawn, r.points, r.diff]; };

  // a planned match: the table is there, all 17 teams with 0
  let t = table([m({})], "Football (Boys)");
  assert.strictEqual(t.sport, "football");
  assert.strictEqual(t.rows.length, 17);
  assert.ok(t.rows.every((r) => r.played === 0 && r.points === 0));
  // live: nothing yet; finished: counts
  assert.deepStrictEqual(row(table([m({ result: { finished: false, winner: null, forA: 1, forB: 0 } })], "Football (Boys)"), "IIIM"), [0, 0, 0, 0, 0, 0]);
  t = table([m({ result: won("A", 3, 1) }), m({ result: won("draw", 1, 1) }), m({ stage: "final", result: won("B", 0, 1) })], "Football (Boys)");
  assert.deepStrictEqual(row(t, "IIIM"), [3, 1, 1, 1, 3, 1], "every stage counts, also the final");
  assert.deepStrictEqual(row(t, "ARIP"), [3, 1, 1, 1, 3, -1]);
  assert.deepStrictEqual(t.rows.slice(0, 2).map((r) => r.team), ["IIIM", "ARIP"], "same points and wins: score difference");

  // practice never counts, and does not open a table
  const none = buildPointsTables([]);
  assert.deepStrictEqual(buildPointsTables([m({ practice: true, result: won("A") }), m({ practice: true, sport: "frisbee" })]), none);

  // the fixed tables are there before any match, each with 17 teams (the owner's list, 2026-12-26)
  const B = "Boys", G = "Girls", MF = "Male Faculty", FF = "Female Faculty";
  const want = { Football: [B, G], Handball: [B, G], "Kho-Kho": [B, G], "Tug of War": [B, G, MF, FF, "Mix"], Frisbee: ["Mix"], Volleyball: [B, G, MF],
    "Shooting Volleyball": [MF], Basketball: [B, G], Kabaddi: [B, G], Badminton: [B, G, MF, FF], "Table Tennis": [B, G, MF, FF], Pickleball: [B, G, MF, FF] };
  assert.deepStrictEqual(none.tables.map((x) => x.name).sort(), Object.entries(want).flatMap(([s, cs]) => cs.map((c) => s + " (" + c + ")")).sort());
  assert.ok(none.tables.every((x) => x.rows.length === (/Faculty/.test(x.name) ? 16 : 17)));
  // the page finds each table by the sport of its matches and by its category
  for (const x of none.tables) {
    assert.strictEqual(H.sportOf({ sport: "simple", competition: x.name }), x.sport, x.name);
    assert.ok(H.categoryOf(x.name), x.name);
  }
  assert.deepStrictEqual(none.tables.filter((x) => x.sport === "tug-of-war").map((x) => H.categoryOf(x.name)), ["boys", "girls", "male-faculty", "female-faculty", "mix"]);
  // Shooting Volleyball: on the Volleyball page, with its own table next to the normal one
  const sh = m({ sport: "volleyball", competition: "Shooting Volleyball", category: "male_faculty", teamA: "CHRF", teamB: "DEPSTAR", result: won("A", 2, 0) });
  assert.strictEqual(H.sportOf(sh), "volleyball");
  assert.deepStrictEqual(row(table([sh], "Shooting Volleyball (Male Faculty)"), "CHRF"), [1, 1, 0, 0, 2, 2]);
  assert.deepStrictEqual(row(table([sh], "Volleyball (Male Faculty)"), "CHRF"), [0, 0, 0, 0, 0, 0]);
  const facFix = { table: "Shooting Volleyball (Male Faculty)", team: "CHRF", won: 1, lost: 0, drawn: 0, reason: "r", by: "b", at: "x" };
  assert.deepStrictEqual(row(table([], facFix.table, [facFix]), "CHRF"), [1, 1, 0, 0, 2, 0]);
  // another category still gets its own table; a match without a category is reported
  assert.ok(table([m({ sport: "frisbee" })], "Frisbee (Boys)"));
  const noCat = buildPointsTables([m({ category: "", result: won("A") })]);
  assert.deepStrictEqual([noCat.tables, noCat.notCounted[0].problem], [none.tables, "no category (Boys, Girls, ...) chosen"]);

  // categories apart; doubles and singles together; the Competition box (pool) does not split
  const bd = (o) => m({ sport: "badminton", result: won("A", 2, 0), ...o });
  const all = buildPointsTables([bd({ competition: "Badminton Pool A", teamA: "Rahul (IIIM)" }), bd({ competition: "Badminton Pool B", doubles: true }), bd({ category: "girls" })]).tables;
  assert.deepStrictEqual(all.slice(0, 2).map((x) => x.name), ["Badminton (Boys)", "Badminton (Girls)"]);
  assert.deepStrictEqual(row(all[0], "IIIM"), [2, 2, 0, 0, 4, 4]);

  // which sports have a table
  assert.strictEqual(tableNameOf(m({ sport: "pickleball", stage: "knockout" })), "Pickleball (Boys)");
  assert.strictEqual(tableNameOf(m({ sport: "simple", competition: "Kho Kho", category: "girls" })), "Kho-Kho (Girls)");
  assert.strictEqual(tableNameOf(m({ sport: "simple", competition: "shooting volley ball", category: "male_faculty" })), "Shooting Volleyball (Male Faculty)");
  for (const o of [{ sport: "cricket" }, { sport: "valorant" }, { sport: "bgmi" }, { sport: "simple", competition: "Chess" }, { sport: "simple", competition: "Box Cricket" }]) assert.strictEqual(tableNameOf(m(o)), "");
  assert.deepStrictEqual(["cricket", "box-cricket", "chess", "valorant", "bgmi", "football", "pickleball"].map(H.hasPoints), [false, false, false, false, false, true, true]);
  assert.strictEqual(H.parseRoute("#cricket/points").tab, "live");
  assert.strictEqual(H.parseRoute("#football/points").tab, "points");

  // wrong names: not counted, and listed for the admin
  const bad = buildPointsTables([m({ teamA: "CSE Dept", result: won("A") }), m({ teamA: "Rahul (ARIP)", teamB: "Amit (ARIP)", result: won("A") })]);
  assert.deepStrictEqual(bad.notCounted.map((x) => x.problem), ['"CSE Dept" not in the list of 17 teams', "both sides are ARIP"]);
  assert.ok(bad.tables.find((x) => x.name === "Football (Boys)").rows.every((r) => r.played === 0));

  // ---- corrections: a difference, so a later match still adds up ----
  const fix = { table: "Football (Boys)", team: "IIIM", won: 1, lost: -1, drawn: 0, reason: "wrong winner", by: "boss", at: "x" };
  const lost = m({ result: won("B", 0, 2) });
  assert.deepStrictEqual(row(table([lost], "Football (Boys)", [fix]), "IIIM"), [1, 1, 0, 0, 2, -2]);
  assert.deepStrictEqual(row(table([lost, m({ result: won("A", 1, 0) })], "Football (Boys)", [fix]), "IIIM"), [2, 2, 0, 0, 4, -1]);
  // the corrected match was deleted: never below 0, and the table stays so that the admin can remove the correction
  t = table([], "Football (Boys)", [fix]);
  assert.strictEqual(t.sport, "football");
  assert.deepStrictEqual(row(t, "IIIM"), [1, 1, 0, 0, 2, 0]);
  // students get no reasons and no admin names
  assert.ok(!/wrong winner|boss|correction|auto/.test(JSON.stringify(publicTables([t]))));

  // ---- with a real engine: UNDO after the end takes the match out of the table again ----
  const simple = getEngine("simple");
  const after = (events) => row(table([m({ sport: "simple", competition: "Kho-Kho", result: simple.result(simple.compute(scoringEvents(events), {})) })], "Kho-Kho (Boys)"), "IIIM");
  const ev = [{ type: "point", team: "A", value: 3 }, { type: "finish" }];
  assert.deepStrictEqual(after(ev), [1, 1, 0, 0, 2, 3]);
  assert.deepStrictEqual(after([...ev, { type: "undo" }]), [0, 0, 0, 0, 0, 0]);

  // ---- the words after the competition name ----
  assert.deepStrictEqual([formatLabel("badminton", { doubles: true }, true), formatLabel("football", {}, true), formatLabel("football", {}, false)],
    ["Doubles · Practice", "Practice", ""]);
  console.log("points table tests passed");
};
