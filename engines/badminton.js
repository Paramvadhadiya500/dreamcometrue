// Badminton rules engine (singles): best of 3 games, each game to 15 points (the college rule, every category).
// Pure functions: the same events always give the same result. No sockets, no database.
//
// Events this engine understands (undo is handled by the server before events reach here):
//   toss    who serves first in game 1: data = { server: "A" | "B" }. Must come before the first point.
//   point   player A or B wins one rally (value is ignored, it always counts 1)
//   finish  the match ends early and the scorer picks the winner: data = { winner: "A" | "B" }
//           (walkover before the first point, or a player retired / referee decision later)
//
// Rules: a game is won at 15 points with a lead of 2. At 14-14 play goes on until one player leads by 2,
// but the first player to reach the cap (21) wins the game, even 21-20.
// The first player to win 2 games wins the match.
// Serve: game 1 = the player picked by the scorer; then the winner of each rally serves;
// games 2 and 3 start with the winner of the last game serving.

// College rule, not editable in the admin form (cap 21 confirmed by the user on 2026-12-01).
const DEFAULT_CONFIG = { bestOf: 3, gamePoints: 15, winBy: 2, cap: 21 };

const isTeam = (t) => t === "A" || t === "B";
const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

// ---------- match settings ----------
// Returns an error text, or null if the settings are fine.
function checkConfig(c) {
  if (!isObject(c)) return "settings must be an object";
  if (c.bestOf !== 1 && c.bestOf !== 3 && c.bestOf !== 5) return "best of must be 1, 3 or 5";
  if (!Number.isInteger(c.gamePoints) || c.gamePoints < 5 || c.gamePoints > 30) return "points per game must be a whole number from 5 to 30";
  if (c.winBy !== 1 && c.winBy !== 2) return "win by must be 1 or 2";
  if (!Number.isInteger(c.cap) || c.cap < c.gamePoints || c.cap > 50) return "the points cap must be a whole number from the game points to 50";
  return null;
}

// Fills in defaults for anything missing. Falls back to the defaults if the stored settings are invalid.
function normalizeConfig(raw) {
  const given = isObject(raw) ? raw : {};
  const merged = { ...DEFAULT_CONFIG, ...given };
  if (checkConfig(merged)) return { ...DEFAULT_CONFIG };
  return { bestOf: merged.bestOf, gamePoints: merged.gamePoints, winBy: merged.winBy, cap: merged.cap };
}

// ---------- the main function ----------
function compute(events, match) {
  const cfg = normalizeConfig(match && match.config);
  const gamesToWin = (cfg.bestOf + 1) / 2;

  let pointsA = 0, pointsB = 0;
  let gamesA = 0, gamesB = 0;
  const finishedGames = [];
  let firstServer = null;          // picked by the scorer (the toss)
  let server = null;               // who serves the next rally
  let rallies = 0;                 // rallies played in the whole match (a toss is only allowed before the first)
  let winner = null;
  let ended = null;

  for (const e of events) {
    if (winner) break;                                        // match is over, ignore extra events
    if (e.type === "toss") {
      const s = isObject(e.data) ? e.data.server : null;
      if (isTeam(s) && !firstServer && rallies === 0) { firstServer = s; server = s; }   // the server never stores a bad one
    } else if (e.type === "point") {
      if (!isTeam(e.team)) continue;
      if (e.team === "A") pointsA++; else pointsB++;
      rallies++;
      server = e.team;                                        // the rally winner serves next

      const top = Math.max(pointsA, pointsB);
      const lead = Math.abs(pointsA - pointsB);
      if ((top >= cfg.gamePoints && lead >= cfg.winBy) || top >= cfg.cap) {   // game finished
        if (pointsA > pointsB) gamesA++; else gamesB++;
        finishedGames.push([pointsA, pointsB]);
        pointsA = 0;
        pointsB = 0;
        // server stays = the game winner: they serve first in the next game
        if (gamesA === gamesToWin) { winner = "A"; ended = "normal"; }
        else if (gamesB === gamesToWin) { winner = "B"; ended = "normal"; }
      }
    } else if (e.type === "finish") {
      const w = isObject(e.data) ? e.data.winner : null;
      if (isTeam(w)) { winner = w; ended = rallies === 0 ? "walkover" : "retired"; }   // the server never stores a bad winner
    }
  }

  let resultText = null;
  if (winner && ended === "walkover") {
    resultText = "Team " + winner + " won (walkover)";
  } else if (winner && ended === "retired") {
    resultText = "Team " + winner + " won (opponent retired / referee decision, games " + gamesA + "-" + gamesB + ")";
  } else if (winner) {
    const w = winner === "A" ? gamesA : gamesB;
    const l = winner === "A" ? gamesB : gamesA;
    resultText = "Team " + winner + " won " + w + "-" + l;
  }

  const isDeciding = !winner && gamesA === gamesToWin - 1 && gamesB === gamesToWin - 1 && cfg.bestOf > 1;

  return {
    bestOf: cfg.bestOf,
    gamesToWin,
    gamePoints: cfg.gamePoints,
    winBy: cfg.winBy,
    cap: cfg.cap,
    gamesA, gamesB,
    pointsA, pointsB,
    currentGame: gamesA + gamesB + 1,
    isDeciding,
    finishedGames,
    firstServer,
    server: winner ? null : server,
    needsServer: !winner && !firstServer && rallies === 0,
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

// Facts for the points table: who won, and games won by each side.
function result(state) {
  return { finished: state.status === "finished", winner: state.winner || null, forA: state.gamesA, forB: state.gamesB };
}

// One line for the match lists. names = { A: "...", B: "..." }
function headline(state, names) {
  const games = state.gamesA + "-" + state.gamesB;
  if (state.status === "finished") {
    if (state.ended === "walkover") return names[state.winner] + " won (walkover)";
    if (state.ended === "retired") return names[state.winner] + " won (retired), games " + games;
    return names.A + " " + games + " " + names.B;
  }
  const label = state.isDeciding ? "deciding game" : "game " + state.currentGame;
  return names.A + " " + games + " " + names.B + " (" + label + ": " + state.pointsA + "-" + state.pointsB + ")";
}

module.exports = { compute, validate, clean, checkConfig, normalizeConfig, result, headline, DEFAULT_CONFIG };
