// Badminton rules engine: best of 3 games (sets), each to 15 points (the college rule; faculty: to 11, see openEnd below).
// Pure functions: the same events always give the same result. No sockets, no database.
//
// Events this engine understands (undo is handled by the server before events reach here):
//   toss       who serves first in game 1: data = { server: "A" | "B" }. Must come before the first point.
//   point      player A or B wins one rally (value is ignored, it always counts 1)
//   end_period openEnd only: the scorer ends the game now, the leader wins it: data = { period: game number, winner, match? }
//   finish     the match ends early and the scorer picks the winner: data = { winner: "A" | "B", match? }
//              (walkover before the first point, or a player retired / referee decision later)
//
// Rules: a game is won at 15 points with a lead of 2. At 14-14 play goes on until one player leads by 2,
// but the first player to reach the cap (21) wins the game, even 21-20.
// The first player to win 2 games wins the match.
// Serve: game 1 = the player picked by the scorer; then the winner of each rally serves;
// games 2 and 3 start with the winner of the last game serving.
//
// openEnd (faculty, user 2026-12-30 and 2027-01-01): games to 11. 11 points win while the other side has 9 or less. From 10-10 a
// game never ends by itself (no lead of 2, no maximum): the scorer ends it with "end_period", the leader wins it.
//
// TEAM MATCH (user 2027-01-01): config.tie = ["S","D","S"]: two teams play several small matches, one after the other, all in
// ONE match of the site (S = singles, D = doubles). The team that wins most of them wins (2 of 3, 3 of 5); the rest is not played.
// Every small match has its own toss and games. "finish" ends only the small match being played. data.match = its number (1, 2, ...):
// an entry that comes late (sent after that small match ended) is refused, never counted for the next one.
// state.tie = the whole team match; the other fields (gamesA, pointsA, needsServer, ...) = the small match being played now.

// College rule, not editable in the admin form (cap 21 confirmed by the user on 2026-12-01).
const DEFAULT_CONFIG = { bestOf: 3, gamePoints: 15, winBy: 2, cap: 21 };

const FACULTY_CONFIG = { bestOf: 3, gamePoints: 11, winBy: 2, cap: 21, openEnd: true };   // cap: not used with openEnd
const collegeConfig = (category) => ({ ...(category === "male_faculty" || category === "female_faculty" ? FACULTY_CONFIG : DEFAULT_CONFIG) });

// The small matches of a team match, in playing order
const TEAM_KINDS = {
  boys: ["S", "S", "D", "S", "D"],
  girls: ["S", "D", "S"],
  male_faculty: ["S", "S", "S"],
  female_faculty: ["S", "S", "S"],
};
const hasTeamMatch = (category) => Object.hasOwn(TEAM_KINDS, category);
const teamConfig = (category) => ({ ...collegeConfig(category), tie: [...TEAM_KINDS[category]] });
const isTieKinds = (t) => Array.isArray(t) && (t.length === 3 || t.length === 5) && t.every((k) => k === "S" || k === "D");
// the kinds of a stored match, or null when it is not a team match
const tieOf = (sport, config) => (sport === "badminton" && config !== null && typeof config === "object" && isTieKinds(config.tie) ? config.tie : null);

const isTeam = (t) => t === "A" || t === "B";
const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

// ---------- match settings ----------
// Returns an error text, or null if the settings are fine.
function checkConfig(c) {
  if (!isObject(c)) return "settings must be an object";
  if (c.bestOf !== 1 && c.bestOf !== 3 && c.bestOf !== 5) return "best of must be 1, 3 or 5";
  if (!Number.isInteger(c.gamePoints) || c.gamePoints < 5 || c.gamePoints > 30) return "points per game must be a whole number from 5 to 30";
  if (c.winBy !== 1 && c.winBy !== 2) return "win by must be 1 or 2";
  if (c.openEnd !== undefined && typeof c.openEnd !== "boolean") return "open end must be true or false";
  if (c.tie !== undefined && !isTieKinds(c.tie)) return "a team match has 3 or 5 small matches, singles or doubles";
  if (!Number.isInteger(c.cap) || c.cap < c.gamePoints || c.cap > 50) return "the points cap must be a whole number from the game points to 50";
  return null;
}

// Fills in defaults for anything missing. Falls back to the defaults if the stored settings are invalid.
function normalizeConfig(raw) {
  const given = isObject(raw) ? raw : {};
  const merged = { ...DEFAULT_CONFIG, ...given };
  if (checkConfig(merged)) return { ...DEFAULT_CONFIG };
  return { bestOf: merged.bestOf, gamePoints: merged.gamePoints, winBy: merged.winBy, cap: merged.cap,
    ...(merged.openEnd && { openEnd: true }), ...(merged.tie && { tie: [...merged.tie] }) };
}

// ---------- one match (or one small match of a team match) ----------
// Reads events[from], events[from + 1], ... and stops after the entry that ends it. no = its number in a team match (1 otherwise).
// Returns { state, next }: next = the index of the first entry that was not read.
function playOne(events, from, cfg, no) {
  const gamesToWin = (cfg.bestOf + 1) / 2;

  let pointsA = 0, pointsB = 0;
  let gamesA = 0, gamesB = 0;
  const finishedGames = [];
  let firstServer = null;          // picked by the scorer (the toss)
  let server = null;               // who serves the next rally
  let rallies = 0;                 // rallies played in the whole match (a toss is only allowed before the first)
  let winner = null;
  let ended = null;

  const deuce = () => Math.min(pointsA, pointsB) >= cfg.gamePoints - 1;      // 10-10 or later (openEnd)
  const leader = () => (pointsA > pointsB ? "A" : pointsB > pointsA ? "B" : null);
  const endGame = () => {
    if (pointsA > pointsB) gamesA++; else gamesB++;
    finishedGames.push([pointsA, pointsB]);
    pointsA = 0;
    pointsB = 0;
    // server stays = the game winner: they serve first in the next game
    if (gamesA === gamesToWin) { winner = "A"; ended = "normal"; }
    else if (gamesB === gamesToWin) { winner = "B"; ended = "normal"; }
  };

  let i = from;
  for (; i < events.length && !winner; i++) {                 // match is over: the rest is not for this match
    const e = events[i];
    const d = isObject(e.data) ? e.data : {};
    if (e.type === "toss") {
      if (isTeam(d.server) && !firstServer && rallies === 0) { firstServer = d.server; server = d.server; }   // the server never stores a bad one
    } else if (e.type === "point") {
      if (!isTeam(e.team)) continue;
      if (e.team === "A") pointsA++; else pointsB++;
      rallies++;
      server = e.team;                                        // the rally winner serves next

      const top = Math.max(pointsA, pointsB);
      const lead = Math.abs(pointsA - pointsB);
      if (cfg.openEnd ? top >= cfg.gamePoints && !deuce()
        : (top >= cfg.gamePoints && lead >= cfg.winBy) || top >= cfg.cap) endGame();
    } else if (e.type === "end_period") {
      if (cfg.openEnd && deuce() && leader() && d.winner === leader() && d.period === finishedGames.length + 1) {
        server = leader();                                    // the game winner serves first in the next game
        endGame();
      }
    } else if (e.type === "finish") {
      if (isTeam(d.winner) && (d.match === undefined || d.match === no)) {   // the server never stores a bad winner
        winner = d.winner;
        ended = rallies === 0 ? "walkover" : "retired";
      }
    }
  }

  let resultText = null;
  if (winner && ended === "walkover") {
    resultText = "Team " + winner + " won (walkover)";
  } else if (winner && ended === "retired") {
    resultText = "Team " + winner + " won (opponent retired / referee decision, games " + gamesA + "-" + gamesB + ")";
  } else if (winner) {
    resultText = "Team " + winner + " won " + Math.max(gamesA, gamesB) + "-" + Math.min(gamesA, gamesB);
  }

  const isDeciding = !winner && gamesA === gamesToWin - 1 && gamesB === gamesToWin - 1 && cfg.bestOf > 1;

  return { next: i, state: {
    bestOf: cfg.bestOf,
    gamesToWin,
    gamePoints: cfg.gamePoints,
    winBy: cfg.winBy,
    cap: cfg.cap,
    // canEndGame: from 10-10 with a leader, the scorer may end the game now
    ...(cfg.openEnd && { openEnd: true, canEndGame: !winner && deuce() && leader() !== null }),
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
  } };
}

// ---------- the main function ----------
function compute(events, match) {
  const cfg = normalizeConfig(match && match.config);
  if (!cfg.tie) return playOne(events, 0, cfg, 1).state;

  // team match: one small match after the other
  const need = (cfg.tie.length + 1) / 2;
  const wins = { A: 0, B: 0 };
  let winner = null;
  let now = null;                                             // the small match being played (or the last one played)
  let current = 0;
  let next = 0;
  const matches = cfg.tie.map((kind, i) => {
    const no = i + 1;
    // "later" = after the one being played; "not_played" = a team already won
    if (winner || (now && now.status !== "finished")) return { no, kind, status: winner ? "not_played" : "later", winner: null, ended: null, games: [] };
    const one = playOne(events, next, cfg, no);
    next = one.next;
    now = one.state;
    current = no;
    if (now.winner) {
      wins[now.winner]++;
      if (wins[now.winner] === need) winner = now.winner;
    }
    return {
      no, kind,
      status: now.winner ? "finished" : now.needsServer ? "next" : "live",
      winner: now.winner, ended: now.ended, games: now.finishedGames,
    };
  });

  return {
    ...now,
    status: winner ? "finished" : "live",
    winner,
    ended: winner ? "normal" : null,
    resultText: winner ? "Team " + winner + " won " + wins[winner] + "-" + wins[winner === "A" ? "B" : "A"] : null,
    tie: { need, current, kind: cfg.tie[current - 1], winsA: wins.A, winsB: wins.B, matches },
  };
}

// ---------- rules check before an action is stored ----------
// Returns an error text, or null if the action is allowed. (Undo is handled by the server.)
function validate(action, state) {
  if (state.status === "finished") return "match already finished";

  // team match: an entry made for another small match than the one being played now (sent late, or tapped twice)
  const no = isObject(action.data) ? action.data.match : undefined;
  if (state.tie && no !== undefined && no !== state.tie.current) return "that was for match " + Number(no) + ", now it is match " + state.tie.current;
  if (state.tie && action.type === "finish" && no === undefined) return "reload this page first";     // a page from before team matches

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

  if (action.type === "end_period" && state.openEnd) {
    if (!state.canEndGame) return "a set can be ended only from " + (state.gamePoints - 1) + "-" + (state.gamePoints - 1) + ", when one side leads";
    const d = isObject(action.data) ? action.data : {};
    if (d.period !== state.currentGame) return "that set has already ended";
    if (d.winner !== (state.pointsA > state.pointsB ? "A" : "B")) return "the score has changed, look again who leads";
    return null;
  }

  return "unknown action";
}

// The cleaned copy of the details that is saved in the database (never the raw input).
function clean(action) {
  const d = action.data;
  if (!isObject(d)) return null;
  const match = Number.isInteger(d.match) && d.match >= 1 && d.match <= 5 ? { match: d.match } : {};
  if (action.type === "toss") return isTeam(d.server) ? { server: d.server, ...match } : null;
  if (action.type === "finish") return isTeam(d.winner) ? { winner: d.winner, ...match } : null;
  if (action.type === "end_period") return isTeam(d.winner) && Number.isInteger(d.period) ? { period: d.period, winner: d.winner, ...match } : null;
  return null;
}

// Facts for the points table: who won, and games won by each side.
// A team match: games of all small matches together, and tie = the small matches that were played.
function result(state) {
  if (state.tie) {
    const played = state.tie.matches.filter((m) => m.status === "finished").map((m) => ({ kind: m.kind, winner: m.winner }));
    const games = state.tie.matches.flatMap((m) => m.games);
    return { finished: state.status === "finished", winner: state.winner || null,
      forA: games.filter((g) => g[0] > g[1]).length, forB: games.filter((g) => g[1] > g[0]).length, tie: played };
  }
  return { finished: state.status === "finished", winner: state.winner || null, forA: state.gamesA, forB: state.gamesB };
}

// One line for the match lists. names = { A: "...", B: "..." }
function headline(state, names) {
  const games = state.gamesA + "-" + state.gamesB;
  if (state.tie) {
    const t = state.tie;
    const won = names.A + " " + t.winsA + "-" + t.winsB + " " + names.B;
    return state.status === "finished" ? won
      : won + " (match " + t.current + (state.needsServer ? "" : ", set " + state.currentGame + ": " + state.pointsA + "-" + state.pointsB) + ")";
  }
  if (state.status === "finished") {
    if (state.ended === "walkover") return names[state.winner] + " won (walkover)";
    if (state.ended === "retired") return names[state.winner] + " won (retired), games " + games;
    return names.A + " " + games + " " + names.B;
  }
  const label = state.isDeciding ? "deciding game" : "game " + state.currentGame;
  return names.A + " " + games + " " + names.B + " (" + label + ": " + state.pointsA + "-" + state.pointsB + ")";
}

module.exports = { compute, validate, clean, checkConfig, normalizeConfig, result, headline, DEFAULT_CONFIG, FACULTY_CONFIG, collegeConfig,
  TEAM_KINDS, hasTeamMatch, teamConfig, tieOf };
