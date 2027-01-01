// The score of ONE match card on the student home page, one line per team (UI redesign of 2026-12-03):
//   CSE    22/1
//   MECH   14/1
//   Need 9 from 68 balls · 0.4 ov
// Pure: takes an engine state (any sport), returns text only. home.js adds it to /api/home next to the old
// `headline` (kept, so an old page still open on a phone works until it reloads).
//
// cardScore(sport, state) -> { scoreA, scoreB, detail }   (sport = matches.sport, e.g. "cricket")
//   scoreA / scoreB: the big number of each team as text ("22/1", "2", "1") or "" (cricket: not batted yet)
//   detail:          one short line about the moment ("Set 2: 12-9", "Half time", "Need 9 from 68 balls · 0.4 ov") or ""
// Unknown sport or no state -> all "" (the card then shows only the team names).

const pair = (a, b) => a + "-" + b;

function cricket(s) {
  // the MAIN match per team (a Super Over goes into the detail line)
  const of = (team) => {
    if (s.needsToss) return "";       // before the toss nobody bats yet (innings 1 is already "live" in the state)
    const inn = (s.innings || []).find((i) => i.battingTeam === team && i.status !== "waiting");
    return inn ? inn.runs + "/" + inn.wickets : "";
  };
  const cur = s.innings[s.inning - 1];
  let detail = "";
  if (s.needsToss) detail = "Waiting for the toss";
  else if (s.superOver) {
    const so = s.superOver;
    const ci = so.innings[so.inning - 1];
    detail = "Super Over" + (so.number > 1 ? " " + so.number : "") + ": " + ci.runs + "/" + ci.wickets + " (" + ci.overs + " ov)";
    if (s.status !== "finished" && so.need !== null) detail += " · need " + so.need + " from " + so.ballsLeft;
  } else if (s.status !== "finished" && s.inning === 2 && s.need !== null) {
    detail = "Need " + s.need + " from " + s.ballsLeft + " balls · " + cur.overs + " ov";
  } else if (cur) detail = cur.overs + " ov";
  return { scoreA: of("A"), scoreB: of("B"), detail };
}

// table tennis / badminton / volleyball (user 2026-12-05): live = the points of the game (set) being played now big,
// "Game 2 of 3 · Games 1-0" in the detail; finished = games (sets) won big, the game scores in the detail
function bestOf(s, wonA, wonB, word, finished) {
  const done = finished || [];
  if (s.status === "finished") {
    return { scoreA: String(wonA), scoreB: String(wonB), detail: done.map((g) => g.join("-")).join(", ") };
  }
  const now = word + " " + (done.length + 1) + (s.bestOf ? " of " + s.bestOf : "");   // an old table tennis state has no bestOf
  const detail = done.length ? now + " · " + word + "s " + pair(wonA, wonB) : now;
  return { scoreA: String(s.pointsA), scoreB: String(s.pointsB), detail };
}

// badminton team match (user 2027-01-01): live = the points of the set being played, "Match 2 of 3 · Set 1 · Matches 1-0";
// finished = matches won big, the sets of every match in the detail
function teamMatch(s) {
  const t = s.tie;
  if (s.status === "finished") {
    const sets = (m) => pair(m.games.filter((g) => g[0] > g[1]).length, m.games.filter((g) => g[1] > g[0]).length);
    const done = t.matches.filter((m) => m.status === "finished");
    return { scoreA: String(t.winsA), scoreB: String(t.winsB), detail: "Sets: " + done.map((m) => (m.ended === "walkover" ? "walkover" : sets(m))).join(", ") };
  }
  return { scoreA: String(s.pointsA), scoreB: String(s.pointsB),
    detail: "Match " + t.current + " of " + t.matches.length + (s.needsServer ? " starts soon" : " · Set " + s.currentGame) + " · Matches " + pair(t.winsA, t.winsB) };
}

const SPORTS = {
  cricket,
  table_tennis: (s) => (s.status !== "finished" ? EMPTY         // only the final result (user 2026-12-30)
    : s.ended === "walkover" ? { ...EMPTY, detail: "No games played" }
    : bestOf(s, s.gamesA, s.gamesB, "Game", s.finishedGames)),
  badminton: (s) => (s.tie ? teamMatch(s) : bestOf(s, s.gamesA, s.gamesB, "Game", s.finishedGames)),
  pickleball: (s) => ({
    scoreA: String(s.scoreA), scoreB: String(s.scoreB), detail: s.status === "finished" ? "" : "Game to " + s.gamePoints,
  }),
  volleyball: (s) => bestOf(s, s.setsA, s.setsB, "Set", s.finishedSets),
  tug_of_war: (s) => ({
    scoreA: String(s.pullsA), scoreB: String(s.pullsB),
    detail: s.status === "finished" ? "" : s.isDeciding ? "Deciding pull" : "Pull " + s.currentPull + " of " + s.bestOf,
  }),
  basketball: (s) => ({
    scoreA: String(s.scoreA), scoreB: String(s.scoreB),
    detail: s.status === "finished" ? (s.periods.length > 4 ? "After overtime" : "") : s.periodName,
  }),
  kabaddi: (s) => ({
    scoreA: String(s.scoreA), scoreB: String(s.scoreB),
    detail: s.status === "finished" ? "" : s.needsTiebreak ? "Tie-break"
      : s.breakNow && s.breakNow.kind === "half_time" ? "Half time" : s.halfName,
  }),
  football: (s) => {
    const so = s.shootout;
    let detail;
    if (s.status === "finished") detail = s.ended === "shootout" ? "Penalties " + pair(so.scoreA, so.scoreB) : s.ended === "extra_time" ? "After extra time" : "";
    else if (so) detail = "Penalties " + pair(so.scoreA, so.scoreB);
    else if (s.needsDecision) detail = "Full time";
    else if (!s.kickedOff) detail = "";
    else if (s.breakNow && s.breakNow.kind === "half_time") detail = "Half time";
    else detail = s.periodName;
    return { scoreA: String(s.scoreA), scoreB: String(s.scoreB), detail };
  },
  handball: (s) => {
    const so = s.shootout, brk = s.breakNow && s.breakNow.kind;
    let detail;
    if (s.status === "finished") detail = s.ended === "shootout" ? "Penalties " + pair(so.scoreA, so.scoreB) : s.ended === "extra_time" ? "After extra time" : "";
    else if (so) detail = "Penalties " + pair(so.scoreA, so.scoreB);
    else if (brk === "full_time" || brk === "extra_time_over") detail = "Full time";
    else if (!s.thrownOff) detail = "";
    else detail = brk === "half_time" ? "Half time" : s.periodName;
    return { scoreA: String(s.scoreA), scoreB: String(s.scoreB), detail };
  },
  frisbee: (s) => ({
    scoreA: String(s.scoreA), scoreB: String(s.scoreB),
    detail: s.status === "finished" ? "" : !s.begun ? "" : s.breakNow ? "Half time"
      : s.timeUp ? "Time up · first to " + s.target : s.periodName + " · game to " + s.target,
  }),
  simple: (s) => ({ scoreA: String(s.scoreA), scoreB: String(s.scoreB), detail: "" }),
};

const EMPTY = { scoreA: "", scoreB: "", detail: "" };

function cardScore(sport, state) {
  const fn = state && Object.hasOwn(SPORTS, sport) ? SPORTS[sport] : null;
  if (!fn) return EMPTY;
  try {
    return fn(state);
  } catch (e) {
    return EMPTY;      // an old cached state with a missing field: the card shows only the names, never breaks the list
  }
}

module.exports = { cardScore };
