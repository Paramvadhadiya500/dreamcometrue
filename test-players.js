// Team players (players.js) tests. Called from test.js. Pure: no database, no server.
const assert = require("assert");
const P = require("./players");

module.exports = function testPlayers() {
  const team = (text) => P.parseTeamText(text, "CSE");
  const ok = (text) => { const r = team(text); assert.ok(!r.error, JSON.stringify(text) + " -> " + r.error); return r.players; };
  const bad = (text, msg) => assert.strictEqual(team(text).error, msg, JSON.stringify(text));

  // ---- which sports have a players box ----
  for (const s of ["cricket", "football", "kabaddi", "basketball", "volleyball", "handball", "frisbee", "tug_of_war", "table_tennis", "simple"]) {
    assert.strictEqual(P.hasPlayers(s), true, s);
  }
  for (const s of ["badminton", "valorant", "bgmi", undefined, null, 5]) assert.strictEqual(P.hasPlayers(s), false, String(s));

  // ---- shirt optional, many ways to write it ----
  assert.deepStrictEqual(ok("7 Rahul Sharma\nAmit Patel\n#10 Karan\n11. Dev\n12) Raj\n13- Om\n14: Jay\n# 15 Sam"), [
    { shirt: 7, name: "Rahul Sharma" }, { shirt: null, name: "Amit Patel" }, { shirt: 10, name: "Karan" },
    { shirt: 11, name: "Dev" }, { shirt: 12, name: "Raj" }, { shirt: 13, name: "Om" }, { shirt: 14, name: "Jay" },
    { shirt: 15, name: "Sam" },
  ]);
  // empty text / nothing typed / only empty lines
  for (const t of ["", undefined, null, "\n\n   \n\t"]) assert.deepStrictEqual(ok(t), []);
  // spaces trimmed and joined, Windows and old Mac line ends, empty lines skipped
  assert.deepStrictEqual(ok("  Rahul    Sharma  \r\n\r\n 9   Amit \rDev"),
    [{ shirt: null, name: "Rahul Sharma" }, { shirt: 9, name: "Amit" }, { shirt: null, name: "Dev" }]);
  // a number INSIDE or at the end of a name is part of the name
  assert.deepStrictEqual(ok("Rahul 2\nAmit Patel Jr"), [{ shirt: null, name: "Rahul 2" }, { shirt: null, name: "Amit Patel Jr" }]);
  // the same name twice is allowed (two players called Rahul)
  assert.strictEqual(ok("Rahul\nRahul").length, 2);
  // Hindi / Gujarati names: kept as typed, letters counted as code points; zero-width joiner kept
  assert.deepStrictEqual(ok("7 राहुल शर्मा\nઅમિત પટેલ"), [{ shirt: 7, name: "राहुल शर्मा" }, { shirt: null, name: "અમિત પટેલ" }]);
  assert.strictEqual(ok("क्‍ष")[0].name, "क्‍ष");
  // a "name" that is code stays plain text here (the page shows it with textContent)
  assert.deepStrictEqual(ok("<script>alert(1)</script>"), [{ shirt: null, name: "<script>alert(1)</script>" }]);
  // hidden characters (control, text direction) become spaces and are trimmed
  assert.deepStrictEqual(ok("Ra\u0000hul‮ X\u0007"), [{ shirt: null, name: "Ra hul X" }]);

  // ---- refused, with a clear message ----
  bad("7", "CSE line 1: name is missing after the shirt number");
  bad("Rahul\n#8", "CSE line 2: name is missing after the shirt number");
  bad("0 Rahul", "CSE line 1: shirt number must be 1 to 999");
  bad("1000 Rahul", "CSE line 1: shirt number must be 1 to 999");
  bad("0007 Rahul", "CSE line 1: shirt number must be 1 to 999");
  bad("7 Rahul\nAmit\n7 Dev", "CSE: shirt 7 is used twice (line 1 and line 3)");
  bad("x".repeat(41), "CSE line 1: name is too long (at most 40 letters)");
  assert.strictEqual(ok("x".repeat(40))[0].name.length, 40);
  assert.strictEqual(ok("अ".repeat(40))[0].name, "अ".repeat(40), "40 Hindi letters are fine");
  bad(Array.from({ length: 31 }, (_, i) => "P" + i).join("\n"), "CSE: at most 30 players");
  assert.strictEqual(ok(Array.from({ length: 30 }, (_, i) => (i + 1) + " P" + i).join("\n")).length, 30);
  bad("x".repeat(4001), "CSE: the list is too long");
  bad(42, "CSE: bad list");
  bad(["Rahul"], "CSE: bad list");

  // ---- the whole save body ----
  const names = { A: "CSE", B: "IT" };
  assert.deepStrictEqual(P.parsePlayersBody({ A: "7 Rahul", B: "Amit" }, names),
    { players: { A: [{ shirt: 7, name: "Rahul" }], B: [{ shirt: null, name: "Amit" }] } });
  assert.deepStrictEqual(P.parsePlayersBody({ A: "Rahul" }, names).players.B, [], "a missing team is an empty list");
  assert.strictEqual(P.parsePlayersBody({ A: "ok", B: "0 Amit" }, names).error, "IT line 1: shirt number must be 1 to 999");
  assert.strictEqual(P.parsePlayersBody({ A: "7 a\n7 b", B: "" }, names).error, "CSE: shirt 7 is used twice (line 1 and line 2)");
  // the same shirt in the OTHER team is fine
  assert.ok(!P.parsePlayersBody({ A: "7 Rahul", B: "7 Amit" }, names).error);
  for (const b of [null, undefined, "text", ["A"]]) assert.strictEqual(P.parsePlayersBody(b, names).error, "bad request");

  // ---- a stored list read back safely (a broken database row never crashes a page) ----
  assert.deepStrictEqual(P.normalizePlayers(null), { A: [], B: [] });
  assert.deepStrictEqual(P.normalizePlayers("x"), { A: [], B: [] });
  assert.deepStrictEqual(P.normalizePlayers({ A: "no", B: [null, 5, { name: 3 }, { name: "  Ok  ", shirt: 7 },
    { name: "Big", shirt: 5000 }, { name: "Half", shirt: 2.5 }, { name: "" }, { name: "y".repeat(41) }] }),
    { A: [], B: [{ shirt: 7, name: "Ok" }, { shirt: null, name: "Big" }, { shirt: null, name: "Half" }] });
  assert.strictEqual(P.normalizePlayers({ A: Array.from({ length: 50 }, () => ({ name: "p" })) }).A.length, 30);

  // ---- back to text for the scorer's box: parse(toText(list)) gives the same list ----
  const list = ok("7 Rahul Sharma\nAmit\n#99 Dev");
  assert.strictEqual(P.playersToText(list), "7 Rahul Sharma\nAmit\n99 Dev");
  assert.deepStrictEqual(ok(P.playersToText(list)), list);
  assert.strictEqual(P.playersToText(undefined), "");

  // ---- match page: what the "Teams" section shows (public/js/match-logic.js) ----
  const { teamsLines } = require("./public/js/match-logic");
  const L = teamsLines({ A: [{ shirt: 7, name: "Rahul Sharma" }, { shirt: null, name: "Amit" }], B: [{ shirt: null, name: "Dev" }] }, "CSE", "IT");
  assert.deepStrictEqual(L, { show: true, teams: [
    { name: "CSE", rows: [{ shirt: "#7", name: "Rahul Sharma" }, { shirt: "", name: "Amit" }], shirts: true, empty: "" },
    { name: "IT", rows: [{ shirt: "", name: "Dev" }], shirts: false, empty: "" },
  ] });
  // only one team typed: the other says so
  const one = teamsLines({ A: [], B: [{ shirt: 3, name: "Asha" }] }, "CSE", "IT");
  assert.deepStrictEqual([one.show, one.teams[0].empty, one.teams[0].rows, one.teams[1].empty], [true, "Not added yet", [], ""]);
  // nothing typed, an old server without "players", or broken data: hidden, never throws
  for (const p of [{ A: [], B: [] }, undefined, null, "x", 5, { A: "no", B: [null, 3, { name: 7 }, { name: "  " }] }]) {
    assert.strictEqual(teamsLines(p, "CSE", "IT").show, false, JSON.stringify(p));
  }
  // odd shirt values are left out, the name stays; missing team names fall back
  const odd = teamsLines({ A: [{ shirt: 0, name: "a" }, { shirt: 1000, name: "b" }, { shirt: 2.5, name: "c" }, { shirt: "7", name: "d" }] }, "", undefined);
  assert.deepStrictEqual(odd.teams[0].rows.map((r) => r.shirt), ["", "", "", ""]);
  assert.strictEqual(odd.teams[0].shirts, false);
  assert.deepStrictEqual(odd.teams.map((t) => t.name), ["Team A", "Team B"]);
  // a "name" that is code is just text (the page puts it in with textContent)
  assert.strictEqual(teamsLines({ A: [{ shirt: null, name: "<img src=x onerror=alert(1)>" }] }, "A", "B").teams[0].rows[0].name, "<img src=x onerror=alert(1)>");

  console.log("team players tests passed");
};
