// Tug of War rules engine: best of 3 pulls (the college rule, every category and every stage).
// Pure functions: the same events always give the same result. No sockets, no database.
//
// Events this engine understands (undo is handled by the server before events reach here):
//   point   one pull is over: team = the team that WON the pull, data = { pull: n } (n = 1, 2 or 3).
//           The pull number must be the pull being played now, so a double tap or a second scorer
//           can never record the same pull twice (the server refuses it).
//   finish  the match ends without all pulls: data = { winner: "A" | "B" }
//           (walkover before the first pull, or the referee's decision, e.g. a team disqualified).
//
// Rules: the first team to win 2 pulls wins the match. A pull always has a winner, so there are no draws.

const BEST_OF = 3;
const PULLS_TO_WIN = 2;

const isTeam = (t) => t === "A" || t === "B";
const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

// ---------- the main function ----------
function compute(events) {
  let pullsA = 0, pullsB = 0;
  const pulls = [];               // the winner of each finished pull, in order: ["A", "B", "A"]
  let winner = null;
  let ended = null;

  for (const e of events) {
    if (winner) break;                                        // match is over, ignore extra events
    if (e.type === "point") {
      if (e.team === "A") pullsA++;
      else if (e.team === "B") pullsB++;
      else continue;
      pulls.push(e.team);
      if (pullsA === PULLS_TO_WIN) { winner = "A"; ended = "normal"; }
      else if (pullsB === PULLS_TO_WIN) { winner = "B"; ended = "normal"; }
    } else if (e.type === "finish") {
      const w = isObject(e.data) ? e.data.winner : null;
      if (isTeam(w)) { winner = w; ended = pulls.length === 0 ? "walkover" : "referee"; }   // the server never stores a bad winner
    }
  }

  let resultText = null;
  if (winner && ended === "walkover") {
    resultText = "Team " + winner + " won (walkover)";
  } else if (winner && ended === "referee") {
    resultText = "Team " + winner + " won (referee decision, pulls " + pullsA + "-" + pullsB + ")";
  } else if (winner) {
    const w = winner === "A" ? pullsA : pullsB;
    const l = winner === "A" ? pullsB : pullsA;
    resultText = "Team " + winner + " won " + w + "-" + l;
  }

  return {
    bestOf: BEST_OF,
    pullsToWin: PULLS_TO_WIN,
    pullsA, pullsB,
    pulls,
    currentPull: pulls.length + 1,                          // the pull being played now (shown only while live)
    isDeciding: !winner && pullsA === PULLS_TO_WIN - 1 && pullsB === PULLS_TO_WIN - 1,
    status: winner ? "finished" : "live",
    winner,
    ended,
    resultText,
  };
}

// ---------- rules check before an action is stored ----------
// Returns an error text, or null if the action is allowed. (Undo is handled by the server.)
function validate(action, state) {
  if (state.status === "finished") return "match already finished";

  if (action.type === "point") {
    if (!isTeam(action.team)) return "bad team";
    if (action.value !== undefined && action.value !== null && action.value !== 1) return "bad value";
    const n = isObject(action.data) ? action.data.pull : undefined;
    if (!Number.isInteger(n) || n < 1 || n > BEST_OF) return "pull number missing";
    if (n < state.currentPull) return "pull " + n + " is already recorded";
    if (n > state.currentPull) return "pull " + state.currentPull + " is not recorded yet";
    return null;
  }

  if (action.type === "finish") {
    if (!isObject(action.data) || !isTeam(action.data.winner)) return "choose the winner";
    return null;
  }

  return "unknown action";
}

// The cleaned copy of the details that is saved in the database (never the raw input).
function clean(action) {
  if (action.type === "point") {
    return isObject(action.data) && Number.isInteger(action.data.pull) ? { pull: action.data.pull } : null;
  }
  if (action.type === "finish") {
    return isObject(action.data) && isTeam(action.data.winner) ? { winner: action.data.winner } : null;
  }
  return null;
}

// Facts for the points table: who won, and pulls won by each side.
function result(state) {
  return { finished: state.status === "finished", winner: state.winner || null, forA: state.pullsA, forB: state.pullsB };
}

// One line for the match lists. names = { A: "...", B: "..." }
function headline(state, names) {
  const pulls = state.pullsA + "-" + state.pullsB;
  if (state.status === "finished") {
    if (state.ended === "walkover") return names[state.winner] + " won (walkover)";
    if (state.ended === "referee") return names[state.winner] + " won (referee decision), pulls " + pulls;
    return names.A + " " + pulls + " " + names.B;
  }
  const label = state.isDeciding ? "deciding pull" : "pull " + state.currentPull;
  return names.A + " " + pulls + " " + names.B + " (" + label + ")";
}

module.exports = { compute, validate, clean, result, headline, BEST_OF, PULLS_TO_WIN };
