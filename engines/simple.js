// "Simple score" mode: works for any sport where a scorer just adds points to a team (Kho-Kho, every "Other sport").
//
// Events (undo is handled by the server before events reach here):
//   point    team, value 1-10
//   finish   no data: the higher score wins, a level score is a draw
//            data = { winner: "A" | "B" }: the scorer picks the winner (walkover, or the tie-break of a level match);
//            the score stays as it is

const isTeam = (t) => t === "A" || t === "B";
const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

function compute(events) {
  let scoreA = 0, scoreB = 0, finished = false, picked = null;
  for (const e of events) {
    if (e.type === "point") {
      const v = Number.isInteger(e.value) ? e.value : 1;
      if (e.team === "A") scoreA += v;
      else if (e.team === "B") scoreB += v;
    } else if (e.type === "finish") {
      finished = true;
      picked = isObject(e.data) && isTeam(e.data.winner) ? e.data.winner : null;
    }
  }
  const byScore = scoreA > scoreB ? "A" : scoreB > scoreA ? "B" : "draw";
  const winner = finished ? picked || byScore : null;
  // why the winner is not simply the higher score; the picked team was ahead anyway = a normal win
  const ended = !finished ? null : !picked || picked === byScore ? "normal" : byScore === "draw" && scoreA > 0 ? "tiebreak" : "walkover";
  const resultText = ended === "tiebreak" ? "Team " + winner + " won on tie-break (" + scoreA + "-" + scoreB + ")"
    : ended === "walkover" ? "Team " + winner + " won (walkover)" : null;
  return { scoreA, scoreB, winner, status: finished ? "finished" : "live", ended, resultText };
}

function validate(action, state) {
  if (action.type === "point") {
    if (action.team !== "A" && action.team !== "B") return "bad team";
    if (!Number.isInteger(action.value) || action.value < 1 || action.value > 10) return "bad value";
    if (state.status === "finished") return "match already finished";
    return null;
  }
  if (action.type === "finish") {
    if (state.status === "finished") return "match already finished";
    if (action.data !== undefined && action.data !== null && !(isObject(action.data) && isTeam(action.data.winner))) return "choose the winner";
    return null;
  }
  return "unknown action";
}

// The cleaned copy of the details that is saved in the database (never the raw input).
function clean(action) {
  return action.type === "finish" && isObject(action.data) && isTeam(action.data.winner) ? { winner: action.data.winner } : null;
}

function result(state) {
  return { finished: state.status === "finished", winner: state.winner || null, forA: state.scoreA, forB: state.scoreB };
}

function headline(state, names) {
  if (state.ended === "walkover") return names[state.winner] + " won (walkover), " + state.scoreA + "-" + state.scoreB;
  if (state.ended === "tiebreak") return names[state.winner] + " won on tie-break, " + state.scoreA + "-" + state.scoreB;
  return names.A + " " + state.scoreA + " - " + state.scoreB + " " + names.B;
}

module.exports = { compute, validate, clean, result, headline };
