// Table tennis (user 2026-12-30): no live score. After the match the scorer types the points of every game once.
// These are the rules of that result. Used by the server (engines/tableTennis.js, which decides) and by the scorer
// page (to show "Amit wins 2-1" before SAVE RESULT). No page, no network: test-table-tennis.js tests it in Node.
(function (root) {
  "use strict";

  var GAME = 11;        // points to win a game, always 2 ahead: 11-9, 12-10, 15-13
  var MAX = 99;         // a typing mistake such as 111 is refused

  // games = [[11, 9], [3, 11], [2, 11]] (A's points first), bestOf = 1, 3, 5 or 7
  // -> { winner: "A" | "B", wonA, wonB } or { error: "..." } in plain words.
  function check(games, bestOf) {
    var need = Math.ceil(bestOf / 2), wonA = 0, wonB = 0;
    if (!Array.isArray(games) || games.length === 0) return { error: "Type the points of every game" };
    for (var i = 0; i < games.length; i++) {
      var g = games[i], name = "Game " + (i + 1);
      if (wonA === need || wonB === need) return { error: name + " is too many: the match was already won" };
      if (!Array.isArray(g) || g.length !== 2 || !g.every(function (n) { return Number.isInteger(n) && n >= 0 && n <= MAX; })) {
        return { error: name + ": type the points of both players" };
      }
      var top = Math.max(g[0], g[1]), low = Math.min(g[0], g[1]);
      if (top < GAME || top - low < 2 || (top > GAME && top - low !== 2)) {
        return { error: name + ": " + g[0] + "-" + g[1] + " cannot be a final score (11 to win, 2 points ahead)" };
      }
      if (g[0] > g[1]) wonA++; else wonB++;
    }
    if (wonA !== need && wonB !== need) return { error: "Game " + (games.length + 1) + " is missing: a player must win " + need + (need === 1 ? " game" : " games") };
    return { winner: wonA === need ? "A" : "B", wonA: wonA, wonB: wonB };
  }

  var api = { check: check };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TTResult = api;
})(this);
