// Handball rules engine (IHF rules + the college rules 1-9). Goals, warnings, 2-minute suspensions, disqualifications.
// Pure functions: the same events always give the same result. No sockets, no database.
//
// College format (rules 1-9, user 2026-12-01): 2 halves of 15 minutes, squad up to 12, 7 on court (IHF).
// The minutes are only SHOWN: the app has no game clock. The scorer presses THROW-OFF and END HALF.
//
// Cards (college rules 6-8):
//   yellow  = warning. ONE per player and THREE per team. A yellow beyond these limits is counted as a 2-minute suspension
//             (auto "warning_limit"); the scorer sees it at once.
//   two_min = 2-minute suspension: the team plays one short for 2 minutes of playing time.
//   red     = disqualification: the player is out for the rest of the match; the team plays short for 2 minutes, then a substitute comes on.
//   The 3rd 2-minute suspension of the same player is a disqualification (IHF 16:6, auto "third_suspension").
//   A disqualified player gets no more cards.
//   Not built: "exclusion" (short for the rest of the game; removed by the IHF in 2016), team timeouts, 7-metre counts.
//
// Suspension time runs only while a half is being played (from THROW-OFF to END HALF), so time left at half time carries
// into half 2. It is measured with the time the server saved each entry (events.created_at). A second suspension of a
// player who is still serving one starts when the first one ends. Without times (old rows, tests) there is no countdown.
//
// Events this engine understands (undo is handled by the server before events reach here). The team is inside data.
//   period_start data = { period: 1|2 }: THROW-OFF of that half. Goals and END HALF need a half that has started.
//   goal         data = { team }: +1 goal.
//   card         data = { team, color: yellow|two_min|red, shirt: 1-999, name? }
//   end_period   data = { period: 1|2 }: the scorer ends that half; refused if it already ended (double press).
//   remove       data = { seq }: take out a wrong goal or card (everything after it is counted again without it).
//   finish       data = { winner: A|B }: walkover, or the tie-break winner of a level knockout match (rule 9: the committee decides).
//
// After half 2: the higher score wins. Level: a group match is a draw; a knockout match waits for the scorer to enter
// the winner the referee / Sports Committee gives (the college's tie rule is not decided yet).

const HALVES = 2;
const HIGHLIGHTS = 10;
const NAME_MAX = 20;
const SHIRT_MAX = 999;
const SUSPENSION_MS = 2 * 60 * 1000;
const PLAYER_WARNINGS = 1;              // rule 7: one warning to a player
const TEAM_WARNINGS = 3;                // rule 7: three to a team
const SUSPENSIONS_TO_RED = 3;           // IHF 16:6: the third 2-minute suspension = disqualification
const DEFAULT_CONFIG = { halfMinutes: 15, players: 7, knockout: false };
const KNOCKOUT_STAGES = ["quarter_final", "semi_final", "final", "knockout"];
const COLORS = ["yellow", "two_min", "red"];
const PERIOD_NAMES = ["1st half", "2nd half"];

const isTeam = (t) => t === "A" || t === "B";
const other = (t) => (t === "A" ? "B" : "A");
const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isBool = (x) => x === true || x === false;
const isShirt = (n) => Number.isInteger(n) && n >= 1 && n <= SHIRT_MAX;
const NAME_OK = /^[\p{L}\p{M}\p{N} .'-]+$/u;
const NAME_ERROR = "name: up to " + NAME_MAX + " letters, numbers, spaces and . ' -";

// College rule (rule 2): 2 x 15 minutes for every category and stage.
function collegeHalfMinutes() {
  return 15;
}
function isKnockoutStage(stage) {
  return KNOCKOUT_STAGES.includes(stage);
}

// ---------- match settings ----------
function checkConfig(c) {
  if (!isObject(c)) return "settings must be an object";
  if (!Number.isInteger(c.halfMinutes) || c.halfMinutes < 1 || c.halfMinutes > 30) return "half minutes must be a whole number from 1 to 30";
  if (!Number.isInteger(c.players) || c.players < 3 || c.players > 7) return "players must be a whole number from 3 to 7";
  if (!isBool(c.knockout)) return "knockout must be true or false";
  return null;
}

function normalizeConfig(raw) {
  const merged = { ...DEFAULT_CONFIG, ...(isObject(raw) ? raw : {}) };
  if (checkConfig(merged)) return { ...DEFAULT_CONFIG };
  return { halfMinutes: merged.halfMinutes, players: merged.players, knockout: merged.knockout };
}

// ---------- reading one event safely (compute must never crash on a broken stored row) ----------
// optional player name: undefined / "" -> "" (no name); otherwise cleaned text, or null if not allowed
function nameText(t) {
  if (t === undefined || t === null) return "";
  if (typeof t !== "string" || /[\u0000-\u001f\u007f]/.test(t)) return null;
  const s = t.replace(/ +/g, " ").trim();
  if (!s) return "";
  if (s.length > NAME_MAX || !NAME_OK.test(s)) return null;
  return s;
}

function cardOf(d) {
  if (!isObject(d) || !isTeam(d.team) || !COLORS.includes(d.color) || !isShirt(d.shirt)) return null;
  const name = nameText(d.name);
  if (name === null) return null;
  return name ? { team: d.team, color: d.color, shirt: d.shirt, name } : { team: d.team, color: d.color, shirt: d.shirt };
}

const goalOf = (d) => (isObject(d) && isTeam(d.team) ? { team: d.team } : null);
const periodOf = (d) => (isObject(d) && Number.isInteger(d.period) && d.period >= 1 && d.period <= HALVES ? d.period : null);
const removeOf = (d) => (isObject(d) && Number.isInteger(d.seq) && d.seq >= 1 ? { seq: d.seq } : null);

// the time the server saved the entry, in ms; NaN when unknown
function timeOf(e) {
  const t = e.created_at;
  if (t instanceof Date) return t.getTime();
  if (typeof t === "number") return Number.isFinite(t) ? t : NaN;
  if (typeof t === "string") return Date.parse(t);
  return NaN;
}

// a player is a team + shirt number (the name is only shown)
const playerKey = (team, shirt) => team + "#" + shirt;

// ---------- the main function ----------
function compute(events, match) {
  const cfg = normalizeConfig(match && match.config);
  const list = Array.isArray(events) ? events.filter((e) => e && typeof e === "object") : [];

  // "remove" first: a removed goal or card is left out completely, so everything after it is counted again
  // (removing a first warning makes the second one a warning again, not a 2-minute suspension)
  const seqOf = (e) => Number(e.seq) || 0;
  const removed = new Set();
  const removableTypes = new Map();                // seq -> type, of the goals and cards seen so far
  for (const e of list) {
    const seq = seqOf(e);
    if (e.type === "goal" || e.type === "card") removableTypes.set(seq, e.type);
    else if (e.type === "remove") {
      const r = removeOf(e.data);
      if (r && r.seq < seq && removableTypes.has(r.seq)) removed.add(r.seq);
    }
  }

  const score = { A: 0, B: 0 };
  const current = { A: 0, B: 0 };        // the half being played now
  const halves = [];                     // finished halves: [goalsA, goalsB]
  let started = 0;                       // the last half that started (0 = not yet)
  let goals = [];
  const cards = [];
  let highlights = [];
  const warnings = { A: 0, B: 0 };       // real warnings (yellow cards counted as warnings)
  const warned = new Set();              // players with a warning
  const suspCount = new Map();           // player -> 2-minute suspensions so far
  const disqualified = new Map();        // player -> { team, shirt, name?, seq }
  const susp = [];                       // every suspension: { seq, team, shirt, name?, kind, from, to } in playing ms
  let needsTiebreak = false;
  let winner = null;
  let ended = null;

  // playing time (ms) from the entry times: only while a half is being played
  let timed = true;                      // false when an entry has no time: then no countdown at all
  let played = 0;                        // playing time up to the last END HALF
  let runFrom = null;                    // time of the THROW-OFF of the half being played
  let clockAt = null;                    // time of the newest entry
  const playedAt = (t) => played + (runFrom !== null ? Math.max(0, t - runFrom) : 0);

  const period = () => Math.min(halves.length + 1, HALVES);
  const playing = () => started === halves.length + 1 && halves.length < HALVES && !needsTiebreak;
  const mark = (kind, team, seq, extra) => {
    highlights.unshift({ kind, team, seq, ...extra, period: period(), scoreA: score.A, scoreB: score.B });
    if (highlights.length > HIGHLIGHTS) highlights = highlights.slice(0, HIGHLIGHTS);
  };

  // a new suspension of a player still serving one starts when that one ends
  const addSuspension = (seq, team, player, kind, now) => {
    const key = playerKey(team, player.shirt);
    let from = now;
    for (const x of susp) if (playerKey(x.team, x.shirt) === key && x.to > from) from = x.to;
    susp.push({ seq, team, ...player, kind, from, to: from + SUSPENSION_MS });
  };

  for (const e of list) {
    if (winner) break;                                       // match is over, ignore extra events
    const seq = seqOf(e);
    if (removed.has(seq)) continue;
    const d = e.data;

    // the clock of this entry (time never goes back)
    const t = timeOf(e);
    if (Number.isFinite(t)) clockAt = clockAt === null ? t : Math.max(clockAt, t);
    else timed = false;
    const now = clockAt === null ? 0 : clockAt;

    if (e.type === "finish") {
      if (isObject(d) && isTeam(d.winner)) { winner = d.winner; ended = needsTiebreak ? "tiebreak" : "walkover"; }
    } else if (e.type === "card") {
      const c = cardOf(d);
      if (!c) continue;
      const key = playerKey(c.team, c.shirt);
      if (disqualified.has(key)) continue;                   // a disqualified player gets no more cards
      const player = c.name ? { shirt: c.shirt, name: c.name } : { shirt: c.shirt };
      let kind = c.color;
      let auto = null;
      if (kind === "yellow" && (warned.has(key) || warnings[c.team] >= TEAM_WARNINGS)) { kind = "two_min"; auto = "warning_limit"; }
      if (kind === "two_min") {
        const n = (suspCount.get(key) || 0) + 1;
        suspCount.set(key, n);
        if (n >= SUSPENSIONS_TO_RED) { kind = "red"; auto = "third_suspension"; }
      }
      if (kind === "yellow") { warnings[c.team] += 1; warned.add(key); }
      if (kind === "red") disqualified.set(key, { team: c.team, ...player, seq });
      if (kind !== "yellow") addSuspension(seq, c.team, player, kind, playedAt(now));
      const card = { seq, team: c.team, color: c.color, kind, ...player, period: period() };
      if (auto) card.auto = auto;
      cards.push(card);
      mark(kind === "yellow" ? "yellow_card" : kind === "red" ? "red_card" : "two_min", c.team, seq, auto ? { ...player, auto } : player);
    } else if (needsTiebreak) {
      continue;                                              // level knockout: only a card or the winner now
    } else if (e.type === "period_start") {
      const p = periodOf(d);
      if (p === halves.length + 1 && started < p && p <= HALVES) { started = p; runFrom = now; }
    } else if (e.type === "goal") {
      const g = goalOf(d);
      if (!g || !playing()) continue;
      score[g.team] += 1; current[g.team] += 1;
      goals.push({ seq, team: g.team, period: period(), scoreA: score.A, scoreB: score.B });
      mark("goal", g.team, seq, {});
    } else if (e.type === "end_period") {
      const p = periodOf(d);
      if (p !== halves.length + 1 || started !== p) continue;
      if (runFrom !== null) { played += Math.max(0, now - runFrom); runFrom = null; }
      halves.push([current.A, current.B]);
      current.A = 0; current.B = 0;
      if (halves.length === HALVES) {
        if (score.A !== score.B) { winner = score.A > score.B ? "A" : "B"; ended = "normal"; }
        else if (cfg.knockout) needsTiebreak = true;
        else { winner = "draw"; ended = "draw"; }
      }
    }
    // "remove" was handled before the loop; other types are ignored
  }

  // suspensions still running at the newest entry (a page counts them down from clockAt while a half is played)
  const isPlaying = !winner && playing();
  const playedNow = clockAt === null ? 0 : playedAt(clockAt);
  const suspensions = [];
  if (timed && !winner) {
    for (const x of susp) {
      if (x.to <= playedNow) continue;
      const s = { seq: x.seq, team: x.team, shirt: x.shirt, kind: x.kind, leftMs: x.to - playedNow };
      if (x.name) s.name = x.name;
      if (x.from > playedNow) s.startsInMs = x.from - playedNow;     // waits for the earlier suspension of the same player to end
      suspensions.push(s);
    }
  }
  // players off at this moment (a suspension waiting for an earlier one of the same player does not count twice)
  const offNow = (team) => suspensions.filter((x) => x.team === team && !x.startsInMs).length;

  const p = period();
  let breakNow = null;
  if (!winner) {
    if (needsTiebreak) breakNow = { kind: "full_time" };
    else if (halves.length === 1 && started < 2) breakNow = { kind: "half_time" };
  }

  // what the scorer may still take out (goals and cards; nothing once the match is over)
  const removable = winner ? [] : [...goals.map((g) => g.seq), ...cards.map((c) => c.seq)];

  let resultText = null;
  const line = (w) => score[w] + "-" + score[other(w)];
  if (ended === "walkover") resultText = "Team " + winner + " won (walkover)";
  else if (ended === "draw") resultText = "Draw " + score.A + "-" + score.B;
  else if (ended === "normal") resultText = "Team " + winner + " won " + line(winner);
  else if (ended === "tiebreak") resultText = "Team " + winner + " won on tie-break (" + score.A + "-" + score.B + ")";

  return {
    halfMinutes: cfg.halfMinutes,
    players: cfg.players,
    knockout: cfg.knockout,
    scoreA: score.A, scoreB: score.B,
    currentA: current.A, currentB: current.B,
    period: p,
    periodName: PERIOD_NAMES[p - 1],
    thrownOff: started >= 1,
    playing: isPlaying,
    halves,
    goals,
    cards,
    warningsA: warnings.A, warningsB: warnings.B,
    disqualified: [...disqualified.values()],
    suspensions,
    onCourtA: Math.max(0, cfg.players - offNow("A")),
    onCourtB: Math.max(0, cfg.players - offNow("B")),
    clockAt: timed && !winner ? clockAt : null,
    clockRunning: timed && isPlaying,
    highlights,
    removable,
    breakNow,
    needsTiebreak: !winner && needsTiebreak,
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
  const d = isObject(action.data) ? action.data : null;
  const t = action.type;

  if (t === "finish") return d && isTeam(d.winner) ? null : "choose the winner";

  if (t === "card") {
    if (!d || !isTeam(d.team)) return "bad team";
    if (!COLORS.includes(d.color)) return "choose warning, 2 min or red";
    if (!isShirt(d.shirt)) return "shirt number must be 1 to " + SHIRT_MAX;
    if (nameText(d.name) === null) return NAME_ERROR;
    if ((state.disqualified || []).some((x) => x.team === d.team && x.shirt === d.shirt)) return "shirt " + d.shirt + " is disqualified";
    return null;
  }

  if (t === "remove") {
    if (!d || !Number.isInteger(d.seq)) return "choose what to remove";
    return state.removable.includes(d.seq) ? null : "that entry can no longer be removed";
  }

  if (state.needsTiebreak) return "the match is level: choose the winner (referee / Sports Committee)";

  if (t === "period_start") {
    const p = d ? d.period : undefined;
    if (!Number.isInteger(p) || p < 1 || p > HALVES) return "bad half number";
    if (state.playing || p < state.halves.length + 1) return PERIOD_NAMES[p - 1] + " has already started";
    if (p > state.halves.length + 1) return PERIOD_NAMES[p - 1] + " cannot start yet";
    return null;
  }

  if (t === "end_period") {
    const p = d ? d.period : undefined;
    if (!Number.isInteger(p) || p < 1 || p > HALVES) return "bad half number";
    if (p < state.halves.length + 1) return PERIOD_NAMES[p - 1] + " has already ended";
    if (p > state.halves.length + 1) return PERIOD_NAMES[p - 1] + " has not started yet";
    if (!state.playing) return PERIOD_NAMES[p - 1] + " has not started: tap THROW-OFF first";
    return null;
  }

  if (t === "goal") {
    if (!state.playing) return "tap THROW-OFF first";
    if (!d || !isTeam(d.team)) return "bad team";
    return null;
  }

  return "unknown action";
}

// The cleaned copy of the details that is saved in the database (never the raw input).
function clean(action) {
  const d = action.data;
  const t = action.type;
  if (t === "goal") return goalOf(d);
  if (t === "card") return cardOf(d);
  if (t === "remove") return removeOf(d);
  if (t === "period_start" || t === "end_period") { const p = periodOf(d); return p ? { period: p } : null; }
  if (t === "finish") return isObject(d) && isTeam(d.winner) ? { winner: d.winner } : null;
  return null;
}

// Facts for the points table: winner A, B or "draw", and goals of each side.
function result(state) {
  return { finished: state.status === "finished", winner: state.winner || null, forA: state.scoreA, forB: state.scoreB };
}

// One line for the match lists. names = { A: "...", B: "..." }
function headline(state, names) {
  const score = state.scoreA + "-" + state.scoreB;
  const line = names.A + " " + score + " " + names.B;
  if (state.status === "finished") {
    if (state.ended === "walkover") return names[state.winner] + " won (walkover), " + score;
    if (state.ended === "tiebreak") return names[state.winner] + " won on tie-break, " + score;
    if (state.ended === "draw") return line + " (draw)";
    return line;
  }
  if (state.needsTiebreak) return line + " (full time)";
  if (!state.thrownOff) return line;
  if (state.breakNow && state.breakNow.kind === "half_time") return line + " (half time)";
  return line + " (H" + state.period + ")";
}

module.exports = {
  compute, validate, clean, checkConfig, normalizeConfig, result, headline,
  collegeHalfMinutes, isKnockoutStage, HALVES, PERIOD_NAMES, SUSPENSION_MS,
};
