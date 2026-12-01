// Ultimate Frisbee rules engine (college rules of 2026-12-01 + WFDF). Goals, halves, time up, timeouts.
// Pure functions: the same events always give the same result. No sockets, no database.
//
// College format: 7 per side, 40 minutes, half time at 20 minutes, point cap 9, 1 timeout (2 min) per team per half.
// When the 40 minutes are up: finish the point, then the target becomes the highest score + 1.
// The minutes are only SHOWN: the app has no game clock. The scorer presses the buttons when the referee calls it.
//
// POINT CAP NOT DECIDED (user 2026-12-01: "remind me later"): the rules say 9, but their example (10-7 -> 11) goes past 9.
// So the cap is a match setting (default 9) the admin can change before scoring starts.
//
// Events this engine understands (undo is handled by the server before events reach here). The team is inside data.
//   period_start data = { period: 1|2 }: START of that half. Goals, timeouts and HALF TIME / TIME UP need a half being played.
//   goal         data = { team }: +1. A team that reaches the target wins at once.
//   end_period   data = { period: 1 }: HALF TIME.  data = { period: 2 }: TIME UP (40 minutes): the target becomes
//                min(cap, highest score + 1) and play goes on until a team reaches it. A double press is refused.
//   break        data = { team }: TIMEOUT. One per team per half. Shown with a 2-minute countdown from the time the server
//                saved it (events.created_at). A goal, HALF TIME or a newer timeout ends it.
//   remove       data = { seq }: take out a wrong goal or timeout (everything after it is counted again without it).
//   finish       data = { winner: A|B }: walkover.
// No draws: the target is always above both scores.

const HALVES = 2;
const HIGHLIGHTS = 10;
const CAP_MAX = 25;
const TIMEOUT_MS = 2 * 60 * 1000;
const TIMEOUTS_PER_HALF = 1;
const DEFAULT_CONFIG = { cap: 9, players: 7 };
const PERIOD_NAMES = ["1st half", "2nd half"];

const isTeam = (t) => t === "A" || t === "B";
const other = (t) => (t === "A" ? "B" : "A");
const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

// ---------- match settings ----------
function checkConfig(c) {
  if (!isObject(c)) return "settings must be an object";
  if (!Number.isInteger(c.cap) || c.cap < 1 || c.cap > CAP_MAX) return "point cap must be a whole number from 1 to " + CAP_MAX;
  if (!Number.isInteger(c.players) || c.players < 3 || c.players > 7) return "players must be a whole number from 3 to 7";
  return null;
}

function normalizeConfig(raw) {
  const merged = { ...DEFAULT_CONFIG, ...(isObject(raw) ? raw : {}) };
  if (checkConfig(merged)) return { ...DEFAULT_CONFIG };
  return { cap: merged.cap, players: merged.players };
}

// ---------- reading one event safely (compute must never crash on a broken stored row) ----------
const teamOf = (d) => (isObject(d) && isTeam(d.team) ? { team: d.team } : null);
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

// ---------- the main function ----------
function compute(events, match) {
  const cfg = normalizeConfig(match && match.config);
  const list = Array.isArray(events) ? events.filter((e) => e && typeof e === "object") : [];

  // "remove" first: a removed goal or timeout is left out completely
  const seqOf = (e) => Number(e.seq) || 0;
  const removed = new Set();
  const removable = new Set();                 // seqs of the goals and timeouts seen so far
  for (const e of list) {
    const seq = seqOf(e);
    if (e.type === "goal" || e.type === "break") removable.add(seq);
    else if (e.type === "remove") {
      const r = removeOf(e.data);
      if (r && r.seq < seq && removable.has(r.seq)) removed.add(r.seq);
    }
  }

  const score = { A: 0, B: 0 };
  const current = { A: 0, B: 0 };        // the half being played now
  const halves = [];                     // finished halves: [goalsA, goalsB] (half 2 is added at the end of the match)
  let started = 0;                       // the last half that started (0 = not yet)
  let halfTime = false;                  // half 1 ended
  let timeUp = false;                    // TIME UP pressed in half 2
  let target = cfg.cap;
  const goals = [];
  const timeouts = [];                   // { seq, team, period }
  let timeoutNow = null;                 // { seq, team, at } the timeout still running
  let highlights = [];
  let winner = null;
  let ended = null;
  let timed = true;
  let clockAt = null;

  const period = () => (halfTime ? 2 : 1);
  const playing = () => !winner && started === period();
  const mark = (kind, team, seq) => {
    highlights.unshift({ kind, team, seq, period: period(), scoreA: score.A, scoreB: score.B });
    if (highlights.length > HIGHLIGHTS) highlights = highlights.slice(0, HIGHLIGHTS);
  };

  for (const e of list) {
    if (winner) break;                                       // match is over, ignore extra events
    const seq = seqOf(e);
    if (removed.has(seq)) continue;
    const d = e.data;

    const t = timeOf(e);
    if (Number.isFinite(t)) clockAt = clockAt === null ? t : Math.max(clockAt, t);
    else timed = false;

    if (e.type === "finish") {
      if (isObject(d) && isTeam(d.winner)) { winner = d.winner; ended = "walkover"; }
    } else if (e.type === "period_start") {
      const p = periodOf(d);
      if (p === period() && started < p) started = p;
    } else if (e.type === "goal") {
      const g = teamOf(d);
      if (!g || !playing()) continue;
      score[g.team] += 1; current[g.team] += 1;
      timeoutNow = null;
      goals.push({ seq, team: g.team, period: period(), scoreA: score.A, scoreB: score.B });
      mark("goal", g.team, seq);
      if (score[g.team] >= target) { winner = g.team; ended = "normal"; }
    } else if (e.type === "break") {
      const b = teamOf(d);
      if (!b || !playing()) continue;
      const used = timeouts.filter((x) => x.team === b.team && x.period === period()).length;
      if (used >= TIMEOUTS_PER_HALF) continue;
      timeouts.push({ seq, team: b.team, period: period() });
      timeoutNow = { seq, team: b.team, at: clockAt };
      mark("timeout", b.team, seq);
    } else if (e.type === "end_period") {
      const p = periodOf(d);
      if (!playing() || p !== period()) continue;
      if (p === 1) {
        halfTime = true;
        halves.push([current.A, current.B]);
        current.A = 0; current.B = 0;
        timeoutNow = null;
      } else if (!timeUp) {
        timeUp = true;
        target = Math.min(cfg.cap, Math.max(score.A, score.B) + 1);
        mark("time_up", null, seq);
      }
    }
    // "remove" was handled before the loop; other types are ignored
  }
  if (winner && halfTime && started === 2) halves.push([current.A, current.B]);

  const p = period();
  const isPlaying = playing();
  const used = (team) => timeouts.filter((x) => x.team === team && x.period === p).length;

  // the timeout still running at the newest entry (pages count it down from clockAt)
  let timeout = null;
  if (timeoutNow && !winner && timed && timeoutNow.at !== null) {
    const left = timeoutNow.at + TIMEOUT_MS - clockAt;
    if (left > 0) timeout = { seq: timeoutNow.seq, team: timeoutNow.team, leftMs: left };
  }

  let resultText = null;
  if (ended === "walkover") resultText = "Team " + winner + " won (walkover)";
  else if (ended === "normal") resultText = "Team " + winner + " won " + score[winner] + "-" + score[other(winner)];

  return {
    cap: cfg.cap,
    players: cfg.players,
    target,
    timeUp,
    scoreA: score.A, scoreB: score.B,
    currentA: current.A, currentB: current.B,
    period: p,
    periodName: PERIOD_NAMES[p - 1],
    begun: started >= 1,
    playing: isPlaying,
    halves,
    goals,
    timeouts,
    timeoutsLeftA: isPlaying ? Math.max(0, TIMEOUTS_PER_HALF - used("A")) : 0,
    timeoutsLeftB: isPlaying ? Math.max(0, TIMEOUTS_PER_HALF - used("B")) : 0,
    timeout,
    clockAt: timed && !winner ? clockAt : null,
    highlights,
    removable: winner ? [] : [...goals.map((g) => g.seq), ...timeouts.map((x) => x.seq)].sort((a, b) => a - b),
    breakNow: !winner && halfTime && started < 2 ? { kind: "half_time" } : null,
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

  if (t === "remove") {
    if (!d || !Number.isInteger(d.seq)) return "choose what to remove";
    return state.removable.includes(d.seq) ? null : "that entry can no longer be removed";
  }

  const startText = "tap START " + state.periodName.toUpperCase() + " first";

  if (t === "period_start") {
    const p = d ? d.period : undefined;
    if (!Number.isInteger(p) || p < 1 || p > HALVES) return "bad half number";
    if (p < state.period || (p === state.period && state.playing)) return PERIOD_NAMES[p - 1] + " has already started";
    if (p > state.period) return PERIOD_NAMES[p - 1] + " cannot start yet";
    return null;
  }

  if (t === "end_period") {
    const p = d ? d.period : undefined;
    if (p !== 1 && p !== 2) return "bad half number";
    if (p === 1 && state.period === 2) return "it is already half time";
    if (p === 2 && state.period === 1) return "TIME UP is for the 2nd half";
    if (!state.playing) return startText;
    if (p === 2 && state.timeUp) return "time is already up: first to " + state.target + " wins";
    return null;
  }

  if (t === "goal" || t === "break") {
    if (!state.playing) return startText;
    if (!d || !isTeam(d.team)) return "bad team";
    if (t === "break" && state["timeoutsLeft" + d.team] < 1) return "Team " + d.team + " already used its timeout this half";
    return null;
  }

  return "unknown action";
}

// The cleaned copy of the details that is saved in the database (never the raw input).
function clean(action) {
  const d = action.data;
  const t = action.type;
  if (t === "goal" || t === "break") return teamOf(d);
  if (t === "remove") return removeOf(d);
  if (t === "period_start" || t === "end_period") { const p = periodOf(d); return p ? { period: p } : null; }
  if (t === "finish") return isObject(d) && isTeam(d.winner) ? { winner: d.winner } : null;
  return null;
}

// Facts for the points table: winner A or B, and goals of each side.
function result(state) {
  return { finished: state.status === "finished", winner: state.winner || null, forA: state.scoreA, forB: state.scoreB };
}

// One line for the match lists. names = { A: "...", B: "..." }
function headline(state, names) {
  const score = state.scoreA + "-" + state.scoreB;
  const line = names.A + " " + score + " " + names.B;
  if (state.status === "finished") {
    if (state.ended === "walkover") return names[state.winner] + " won (walkover), " + score;
    return line;
  }
  if (!state.begun) return line;
  if (state.breakNow) return line + " (half time)";
  if (state.timeUp) return line + " (time up, first to " + state.target + ")";
  return line + " (H" + state.period + ")";
}

module.exports = {
  compute, validate, clean, checkConfig, normalizeConfig, result, headline,
  HALVES, PERIOD_NAMES, TIMEOUT_MS, CAP_MAX,
};
