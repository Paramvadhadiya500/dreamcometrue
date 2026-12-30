// Table tennis (user 2026-12-30): one player against one player, and only the FINAL result: no live score.
//
// Events this engine understands (undo is handled by the server before events reach here):
//   finish  the whole result in one entry:
//             data = { winner, games: [[11, 9], [3, 11], [2, 11]] }   the points of every game, A first
//             data = { winner }                                      walkover: no games
//   point   only matches scored before 2026-12-30: if those points finished the match, its result stays.
//           An unfinished one shows nothing until the final result is entered.
const { computeTableTennis } = require("../engine");
const { check } = require("../public/js/tt-result");

const isTeam = (t) => t === "A" || t === "B";
const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

function compute(events, match) {
  const bestOf = match.best_of || 3;
  // resultOnly: the pages never show this sport as live (server.js, home.js, match-logic.js)
  const base = { pointsA: 0, pointsB: 0, gamesA: 0, gamesB: 0, bestOf, finishedGames: [], winner: null, status: "live",
    ended: null, resultText: null, resultOnly: true };
  const won = (s, ended) => {
    const [w, l] = s.winner === "A" ? [s.gamesA, s.gamesB] : [s.gamesB, s.gamesA];
    return { ...base, ...s, status: "finished", ended,
      resultText: "Team " + s.winner + " won " + (ended === "walkover" ? "(walkover)" : w + "-" + l) };
  };

  const old = computeTableTennis(events, bestOf);
  if (old.winner) return won(old, "normal");
  const f = events.find((e) => e.type === "finish" && isObject(e.data) && isTeam(e.data.winner));
  if (!f) return base;
  if (!f.data.games) return won({ winner: f.data.winner }, "walkover");
  const r = check(f.data.games, bestOf);
  if (r.error) return base;                                  // never stored: validate() refuses it
  return won({ winner: r.winner, gamesA: r.wonA, gamesB: r.wonB, finishedGames: f.data.games }, "normal");
}

// Returns an error text, or null if the action is allowed. (Undo is handled by the server.)
function validate(action, state) {
  if (action.type === "point") return "table tennis has only the final result now: reload this page";   // a page opened before 2026-12-30
  if (action.type !== "finish") return "unknown action";
  if (state.status === "finished") return "match already finished";
  if (!isObject(action.data) || !isTeam(action.data.winner)) return "choose the winner";
  if (action.data.games === undefined || action.data.games === null) return null;       // walkover
  const r = check(action.data.games, state.bestOf);
  if (r.error) return r.error;
  return r.winner === action.data.winner ? null : "the winner does not fit the games";
}

// The cleaned copy of the details that is saved in the database (never the raw input).
function clean(action) {
  if (action.type !== "finish") return null;
  const { winner, games } = action.data;
  return games ? { winner, games: games.map((g) => [g[0], g[1]]) } : { winner };
}

// Short facts: who won, and games won by each side.
function result(state) {
  return { finished: state.status === "finished", winner: state.winner || null, forA: state.gamesA, forB: state.gamesB };
}

// One line for the match lists. names = { A: "...", B: "..." }. "" = no result yet.
function headline(state, names) {
  if (state.status !== "finished") return "";
  if (state.ended === "walkover") return names[state.winner] + " won (walkover)";
  return names.A + " " + state.gamesA + "-" + state.gamesB + " " + names.B;
}

module.exports = { compute, validate, clean, result, headline };
