// Pickleball rules engine (singles): one game to 11 points, win by 2, no maximum (the college rule, Boys and Girls).
// Pure functions: the same events always give the same result. No sockets, no database.
//
// Events this engine understands (undo is handled by the server before events reach here):
//   toss    who serves first: data = { server: "A" | "B" }. Must come before the first rally.
//   point   player A or B WON ONE RALLY (value is ignored). Not always a point:
//           the server won it = +1 for the server; the other player won it = no point, only the serve changes.
//   finish  the match ends early and the scorer picks the winner: data = { winner: "A" | "B" }
//           (walkover before the first rally, or a player retired / referee decision later)
//
// Serve side: the server serves from the right when their own score is even, from the left when it is odd.
// Faults (Kitchen, two-bounce, out, net...) are decided by the referee: the scorer only taps who won the rally.

// College rule, not editable in the admin form (user 2026-12-25: one game in every round, no maximum).
const DEFAULT_CONFIG = { gamePoints: 11, winBy: 2 };

const isTeam = (t) => t === "A" || t === "B";
const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

// ---------- match settings ----------
// Returns an error text, or null if the settings are fine.
function checkConfig(c) {
  if (!isObject(c)) return "settings must be an object";
  if (!Number.isInteger(c.gamePoints) || c.gamePoints < 5 || c.gamePoints > 30) return "points per game must be a whole number from 5 to 30";
  if (c.winBy !== 1 && c.winBy !== 2) return "win by must be 1 or 2";
  return null;
}

// Fills in defaults for anything missing. Falls back to the defaults if the stored settings are invalid.
function normalizeConfig(raw) {
  const merged = { ...DEFAULT_CONFIG, ...(isObject(raw) ? raw : {}) };
  if (checkConfig(merged)) return { ...DEFAULT_CONFIG };
  return { gamePoints: merged.gamePoints, winBy: merged.winBy };
}

// ---------- the main function ----------
function compute(events, match) {
  const cfg = normalizeConfig(match && match.config);

  let scoreA = 0, scoreB = 0;
  let firstServer = null;          // picked by the scorer (the toss)
  let server = null;               // who serves the next rally
  let rallyLog = "";               // who won each rally, "AAB": the scorer's phone replays it (UNDO without internet)
  let winner = null;
  let ended = null;

  for (const e of events) {
    if (winner) break;                                        // match is over, ignore extra events
    if (e.type === "toss") {
      const s = isObject(e.data) ? e.data.server : null;
      if (isTeam(s) && !firstServer) { firstServer = s; server = s; }   // the server never stores a bad one
    } else if (e.type === "point") {
      if (!isTeam(e.team) || !server) continue;               // without a first server nobody can score (never stored)
      rallyLog += e.team;
      if (e.team !== server) { server = e.team; continue; }   // side out: only the serve changes
      if (e.team === "A") scoreA++; else scoreB++;
      if (Math.max(scoreA, scoreB) >= cfg.gamePoints && Math.abs(scoreA - scoreB) >= cfg.winBy) {
        winner = e.team;
        ended = "normal";
      }
    } else if (e.type === "finish") {
      const w = isObject(e.data) ? e.data.winner : null;
      if (isTeam(w)) { winner = w; ended = rallyLog === "" ? "walkover" : "retired"; }   // the server never stores a bad winner
    }
  }

  let resultText = null;
  if (winner && ended === "walkover") {
    resultText = "Team " + winner + " won (walkover)";
  } else if (winner) {
    const score = winner === "A" ? scoreA + "-" + scoreB : scoreB + "-" + scoreA;      // the winner's points first
    resultText = "Team " + winner + " won " + (ended === "retired" ? "(opponent retired / referee decision, score " + score + ")" : score);
  }

  const serving = winner ? null : server;
  return {
    gamePoints: cfg.gamePoints,
    winBy: cfg.winBy,
    scoreA, scoreB,
    rallyLog,
    firstServer,
    server: serving,
    serveSide: serving ? ((serving === "A" ? scoreA : scoreB) % 2 === 0 ? "right" : "left") : null,
    needsServer: !winner && !firstServer,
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

  if (action.type === "toss") {
    if (!isObject(action.data) || !isTeam(action.data.server)) return "choose who serves first";
    if (!state.needsServer) return "first server already picked";
    return null;
  }

  if (action.type === "point") {
    if (!isTeam(action.team)) return "bad team";
    if (action.value !== undefined && action.value !== null && action.value !== 1) return "bad value";
    if (state.needsServer) return "pick who serves first";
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
  if (action.type === "toss") {
    return isObject(action.data) && isTeam(action.data.server) ? { server: action.data.server } : null;
  }
  if (action.type === "finish") {
    return isObject(action.data) && isTeam(action.data.winner) ? { winner: action.data.winner } : null;
  }
  return null;
}

// Facts for the lists: who won, and the points of each side.
function result(state) {
  return { finished: state.status === "finished", winner: state.winner || null, forA: state.scoreA, forB: state.scoreB };
}

// One line for the match lists. names = { A: "...", B: "..." }
function headline(state, names) {
  if (state.status === "finished" && state.ended === "walkover") return names[state.winner] + " won (walkover)";
  const score = names.A + " " + state.scoreA + "-" + state.scoreB + " " + names.B;
  return state.status === "finished" && state.ended === "retired" ? score + " (" + names[state.winner] + " won, retired)" : score;
}

module.exports = { compute, validate, clean, checkConfig, normalizeConfig, result, headline, DEFAULT_CONFIG };
