// Cricket rules engine (team-level scoring, limited overs, two innings).
// Pure functions: the same events always give the same result. No sockets, no database.
//
// Events this engine understands (undo is handled by the server before events reach here):
//   toss         data = { winner: A|B, choice: bat|bowl }   recorded by the scorer before the first ball
//   ball         data = { runs, extra, wicket }   one delivery (see parseBall below)
//   end_innings  the scorer ends the current innings early (also a Super Over innings)
//   finish       the scorer abandons the match. Group match: no data, "no result".
//                Knockout match: data = { winner: A|B, reason: toss|college } is required (the next round needs a team).
//
// SUPER OVER (ICC, the user's choice 2026-12-02; for EVERY match, group too, since 2026-12-05): a match that ends level
// goes on with a Super Over at once (no extra button), scored ball by ball with the same events.
// The team that batted second in the match bats first in Super Over 1; in every next Super Over the order swaps.
// Each Super Over innings: 1 over (6 legal balls), 2 wickets end it. A level Super Over -> another one, until a winner.
// config.knockout now only decides the abandon rule (knockout: the scorer must pick a winner; group: no result).

const KINDS = ["bowled", "caught", "lbw", "stumped", "runout", "hitwicket"];
const EXTRAS = ["wide", "noball", "bye", "legbye"];
const WIDE_KINDS = ["stumped", "runout", "hitwicket"];

const DEFAULT_CONFIG = { overs: 10, players: 11, firstBatting: "A", freeHit: true, knockout: false };
const KNOCKOUT_STAGES = ["quarter_final", "semi_final", "final", "knockout"];
const SUPER_OVER_WICKETS = 2;
const SUPER_OVER_OVERS = 1;
const FINISH_REASONS = { toss: "toss", college: "college decision" };   // why a knockout match without a result has a winner

// quarter final, semi final, final (and old "knockout" matches): a tie goes to a Super Over
function isKnockoutStage(stage) {
  return KNOCKOUT_STAGES.includes(stage);
}

// ---------- match settings ----------
// Returns an error text, or null if the settings are fine. (Used when a match is created.)
function checkConfig(c) {
  if (!c || typeof c !== "object" || Array.isArray(c)) return "settings must be an object";
  if (!Number.isInteger(c.overs) || c.overs < 1 || c.overs > 50) return "overs must be a whole number from 1 to 50";
  if (!Number.isInteger(c.players) || c.players < 2 || c.players > 11) return "players must be a whole number from 2 to 11";
  if (c.firstBatting !== "A" && c.firstBatting !== "B") return "firstBatting must be A or B";
  if (typeof c.freeHit !== "boolean") return "freeHit must be true or false";
  if (typeof c.knockout !== "boolean") return "knockout must be true or false";
  return null;
}

// ---------- college rules: overs per innings ----------
// Cricket (Boys) and Cricket (Male Faculty): 12 overs, Semi Final and Final 14 overs.
// Cricket (Girls): 10 overs, Semi Final and Final 12 overs.
// Other categories have no college rule (the admin does not allow cricket for them).
const COLLEGE_OVERS = {
  boys:         { normal: 12, big: 14 },
  male_faculty: { normal: 12, big: 14 },
  girls:        { normal: 10, big: 12 },
};
const NORMAL_STAGES = ["group", "quarter_final", "knockout"];
const BIG_STAGES = ["semi_final", "final"];

// Returns the number of overs, or null if there is no college rule for this category and stage.
function collegeOvers(category, stage) {
  if (!Object.hasOwn(COLLEGE_OVERS, category)) return null;
  if (BIG_STAGES.includes(stage)) return COLLEGE_OVERS[category].big;
  if (NORMAL_STAGES.includes(stage)) return COLLEGE_OVERS[category].normal;
  return null;
}

// Fills in defaults for anything missing. Falls back to the defaults if the stored settings are invalid.
function normalizeConfig(raw) {
  const given = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const merged = { ...DEFAULT_CONFIG, ...given };
  if (checkConfig(merged)) return { ...DEFAULT_CONFIG };
  return { overs: merged.overs, players: merged.players, firstBatting: merged.firstBatting, freeHit: merged.freeHit,
    knockout: merged.knockout };
}

// ---------- one delivery ----------
// data.runs  : 0-6. Meaning depends on the extra:
//                none    -> runs off the bat
//                wide    -> EXTRA runs on top of the 1 penalty run (4 if it reaches the boundary)
//                noball  -> runs off the bat on top of the 1 penalty run
//                bye / legbye -> the runs scored (at least 1)
// data.extra : null | "wide" | "noball" | "bye" | "legbye"
// data.wicket: null | { kind }
function parseBall(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return { error: "bad ball" };

  const extra = data.extra === undefined || data.extra === null ? null : data.extra;
  if (extra !== null && !EXTRAS.includes(extra)) return { error: "bad extra" };

  const runs = data.runs;
  if (!Number.isInteger(runs) || runs < 0 || runs > 6) return { error: "bad runs" };
  if ((extra === "bye" || extra === "legbye") && runs < 1) return { error: "bye needs at least 1 run" };

  let wicket = null;
  if (data.wicket !== undefined && data.wicket !== null) {
    const w = data.wicket;
    if (typeof w !== "object" || Array.isArray(w) || !KINDS.includes(w.kind)) return { error: "bad wicket" };
    if (extra === "wide" && !WIDE_KINDS.includes(w.kind)) return { error: "that wicket is not possible on a wide" };
    if ((extra === "noball" || extra === "bye" || extra === "legbye") && w.kind !== "runout") {
      return { error: "only a run out is possible on this ball" };
    }
    if (w.kind !== "runout" && runs !== 0) return { error: "runs do not count with this wicket" };
    wicket = { kind: w.kind };
  }

  return { ball: { runs, extra, wicket } };
}

// ---------- the toss ----------
// data = { winner: "A" | "B", choice: "bat" | "bowl" }. Returns { toss } or { error }.
function parseToss(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return { error: "bad toss" };
  if (data.winner !== "A" && data.winner !== "B") return { error: "bad toss" };
  if (data.choice !== "bat" && data.choice !== "bowl") return { error: "bad toss" };
  return { toss: { winner: data.winner, choice: data.choice } };
}

// ---------- abandoned knockout match: who goes through ----------
// data = { winner: "A" | "B", reason: "toss" | "college" }. Returns the clean copy, or null.
function parseFinish(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  if (data.winner !== "A" && data.winner !== "B") return null;
  if (!Object.hasOwn(FINISH_REASONS, data.reason)) return null;
  return { winner: data.winner, reason: data.reason };
}

const other = (team) => (team === "A" ? "B" : "A");
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");

// ---------- innings bookkeeping ----------
function newInnings(battingTeam) {
  return {
    battingTeam,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    recent: [],            // symbols of the current (or just finished) over, e.g. ["1", "Wd", "4", "W"]
    overComplete: false,
    freeHit: false,
    status: "waiting",     // waiting | live | done
    endReason: null,
  };
}

function applyBall(inn, ball, cfg) {
  if (inn.overComplete) {          // the previous over was finished: start a fresh list
    inn.recent = [];
    inn.overComplete = false;
  }

  let total;
  let legal = true;
  let symbol;
  switch (ball.extra) {
    case "wide":
      total = 1 + ball.runs;
      inn.extras.wides += total;
      legal = false;
      symbol = "Wd" + (ball.runs ? "+" + ball.runs : "");
      break;
    case "noball":
      total = 1 + ball.runs;
      inn.extras.noBalls += 1;
      legal = false;
      symbol = "Nb" + (ball.runs ? "+" + ball.runs : "");
      break;
    case "bye":
      total = ball.runs;
      inn.extras.byes += total;
      symbol = "B" + ball.runs;
      break;
    case "legbye":
      total = ball.runs;
      inn.extras.legByes += total;
      symbol = "Lb" + ball.runs;
      break;
    default:
      total = ball.runs;
      symbol = String(ball.runs);
  }

  inn.runs += total;
  if (legal) inn.legalBalls += 1;

  if (ball.wicket) {
    inn.wickets += 1;
    symbol = symbol === "0" ? "W" : symbol + "+W";
  }

  // free hit: starts after a no-ball, stays through wides and further no-balls, ends after a legal ball
  if (cfg.freeHit) {
    if (ball.extra === "noball") inn.freeHit = true;
    else if (legal) inn.freeHit = false;
  }

  if (legal && inn.legalBalls % 6 === 0) inn.overComplete = true;
  inn.recent.push(symbol);
}

function endReason(inn, cfg, target) {
  if (target !== null && inn.runs >= target) return "target reached";
  if (inn.wickets >= cfg.players - 1) return "all out";
  if (inn.legalBalls >= cfg.overs * 6) return "overs complete";
  return null;
}

const round2 = (x) => Math.round(x * 100) / 100;
const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");

function publicInnings(inn) {
  const e = inn.extras;
  return {
    battingTeam: inn.battingTeam,
    runs: inn.runs,
    wickets: inn.wickets,
    legalBalls: inn.legalBalls,
    overs: Math.floor(inn.legalBalls / 6) + "." + (inn.legalBalls % 6),
    runRate: inn.legalBalls ? round2((inn.runs * 6) / inn.legalBalls) : 0,
    extras: { wides: e.wides, noBalls: e.noBalls, byes: e.byes, legByes: e.legByes, total: e.wides + e.noBalls + e.byes + e.legByes },
    recent: inn.recent.slice(),
    status: inn.status,
    endReason: inn.endReason,
  };
}

// ---------- the main function ----------
function compute(events, match) {
  const cfg = normalizeConfig(match && match.config);

  // the toss (the first one, before any ball) decides who bats first; old matches without a toss use the setting
  let toss = null;
  let played = false;                                  // a ball or "end innings" was recorded
  for (const e of events) {
    if (e.type === "ball" || e.type === "end_innings") { played = true; break; }
    if (e.type === "toss") {
      const t = parseToss(e.data);
      if (!t.error) { toss = t.toss; break; }
    }
  }
  const first = toss ? (toss.choice === "bat" ? toss.winner : other(toss.winner)) : cfg.firstBatting;
  const second = other(first);
  const maxWickets = cfg.players - 1;

  const innings = [newInnings(first), newInnings(second)];
  innings[0].status = "live";
  let cur = 0;
  let target = null;
  let over = false;
  let abandoned = false;
  let decided = null;            // knockout match abandoned: { winner, reason } chosen by the scorer
  let mainTied = false;

  // Super Overs: same innings bookkeeping, 1 over and 2 wickets (never more than the match allows)
  const soWickets = Math.min(SUPER_OVER_WICKETS, maxWickets);
  const soCfg = { ...cfg, overs: SUPER_OVER_OVERS, players: soWickets + 1 };
  const superOvers = [];         // every Super Over so far: { innings: [inn, inn], cur, target }
  let so = null;                 // the Super Over being played (or the last one)
  let soWinner = null;

  function startSuperOver() {
    // Super Over 1: the team that batted second in the match bats first; after that the order swaps each time
    const bats = so ? so.innings[1].battingTeam : innings[1].battingTeam;
    so = { innings: [newInnings(bats), newInnings(other(bats))], cur: 0, target: null };
    so.innings[0].status = "live";
    superOvers.push(so);
  }

  function closeInnings(reason) {
    innings[cur].status = "done";
    innings[cur].endReason = reason;
    if (cur === 0) {
      cur = 1;
      target = innings[0].runs + 1;
      innings[1].status = "live";
    } else if (innings[1].runs === innings[0].runs) {
      mainTied = true;           // every match (group too, user 2026-12-05): a tie is not the end, the Super Over starts at once
      startSuperOver();
    } else {
      over = true;
    }
  }

  function closeSuperOverInnings(reason) {
    const inn = so.innings[so.cur];
    inn.status = "done";
    inn.endReason = reason;
    if (so.cur === 0) {
      so.cur = 1;
      so.target = inn.runs + 1;
      so.innings[1].status = "live";
      return;
    }
    const r1 = so.innings[0].runs;
    const r2 = so.innings[1].runs;
    if (r2 === r1) { startSuperOver(); return; }          // level again: another Super Over
    soWinner = r2 > r1 ? so.innings[1].battingTeam : so.innings[0].battingTeam;
    over = true;
  }

  for (const e of events) {
    if (over) break;
    if (e.type === "ball") {
      const parsed = parseBall(e.data);
      if (parsed.error) continue;                       // the server never stores these
      if (so) {
        const inn = so.innings[so.cur];
        applyBall(inn, parsed.ball, soCfg);
        const reason = endReason(inn, soCfg, so.cur === 1 ? so.target : null);
        if (reason) closeSuperOverInnings(reason);
      } else {
        applyBall(innings[cur], parsed.ball, cfg);
        const reason = endReason(innings[cur], cfg, cur === 1 ? target : null);
        if (reason) closeInnings(reason);
      }
    } else if (e.type === "end_innings") {
      if (so) closeSuperOverInnings("ended by scorer");
      else closeInnings("ended by scorer");
    } else if (e.type === "finish") {
      // knockout: the winner chosen by the scorer (an old entry without one stays "no result")
      decided = cfg.knockout ? parseFinish(e.data) : null;
      abandoned = true;
      over = true;
    }
  }

  // result
  let winner = null;
  let resultText = null;
  if (over && abandoned) {
    if (decided) {
      winner = decided.winner;
      resultText = "Match abandoned. Team " + winner + " won (" + FINISH_REASONS[decided.reason] + ")";
    } else {
      resultText = "Match abandoned (no result)";
    }
  } else if (over && soWinner) {
    const n = superOvers.length;
    winner = soWinner;
    resultText = "Team " + winner + " won the " + (n > 1 ? ordinal(n) + " " : "") + "Super Over (match tied " +
      innings[0].runs + "-" + innings[1].runs + ")";
  } else if (over) {
    const r1 = innings[0].runs;
    const r2 = innings[1].runs;
    if (r2 >= target) {
      winner = second;
      resultText = "Team " + second + " won by " + plural(maxWickets - innings[1].wickets, "wicket");
    } else if (r2 < r1) {
      winner = first;
      resultText = "Team " + first + " won by " + plural(r1 - r2, "run");
    } else {
      winner = "tie";
      resultText = "Match tied";
    }
  }

  // chase information (the main match only; the Super Over has its own below)
  let need = null;
  let ballsLeft = null;
  let requiredRate = null;
  if (cur === 1 && !over && innings[1].status === "live") {
    need = target - innings[1].runs;
    ballsLeft = cfg.overs * 6 - innings[1].legalBalls;
    requiredRate = ballsLeft > 0 ? round2((need * 6) / ballsLeft) : null;
  }

  let superOver = null;
  if (so) {
    const chasing = so.cur === 1 && !over;
    superOver = {
      number: superOvers.length,
      inning: so.cur + 1,
      innings: [publicInnings(so.innings[0]), publicInnings(so.innings[1])],
      target: so.target,
      need: chasing ? so.target - so.innings[1].runs : null,
      ballsLeft: chasing ? SUPER_OVER_OVERS * 6 - so.innings[1].legalBalls : null,
      maxWickets: soWickets,
    };
  }
  const short = (inn) => ({ battingTeam: inn.battingTeam, runs: inn.runs, wickets: inn.wickets, overs: publicInnings(inn).overs });
  const playingNow = so ? so.innings[so.cur] : innings[cur];

  return {
    maxOvers: cfg.overs,
    maxWickets,
    inning: cur + 1,
    innings: [publicInnings(innings[0]), publicInnings(innings[1])],
    target,
    need,
    ballsLeft,
    requiredRate,
    freeHit: !over && playingNow.freeHit,             // the innings being played now (Super Over too)
    status: over ? "finished" : "live",
    winner,
    resultText,
    toss,                                             // { winner, choice } or null
    needsToss: !toss && !played && !over,             // true = the scorer must record the toss before the first ball
    knockout: cfg.knockout,                           // true = a tie goes to a Super Over, an abandon needs a winner
    mainTied,                                         // the match itself ended level (knockout: Super Over)
    superOver,                                        // the Super Over being played (or the last one), else null
    superOvers: superOvers.map((x, i) => ({ number: i + 1, innings: x.innings.map(short) })),
  };
}

// ---------- rules check before an action is stored ----------
// Returns an error text, or null if the action is allowed. (Undo is handled by the server.)
function validate(action, state) {
  if (state.status === "finished") return "match already finished";

  if (action.type === "toss") {
    const t = parseToss(action.data);
    if (t.error) return t.error;
    if (!state.needsToss) return "toss already recorded";      // also: no toss in the middle of an old match
    return null;
  }

  // nothing is bowled before the toss (abandon is still allowed, e.g. rain before the toss)
  if ((action.type === "ball" || action.type === "end_innings") && state.needsToss) return "record the toss first";

  if (action.type === "ball") {
    const p = parseBall(action.data);
    if (p.error) return p.error;
    if (state.freeHit && p.ball.wicket && p.ball.wicket.kind !== "runout") {
      return "free hit: only a run out is possible";
    }
    return null;
  }

  if (action.type === "end_innings") {
    const so = state.superOver;
    const inn = so ? so.innings[so.inning - 1] : state.innings[state.inning - 1];
    if (inn.legalBalls === 0 && inn.runs === 0) return "no balls bowled in this innings yet";
    return null;
  }

  if (action.type === "finish") {
    const d = action.data;
    // knockout: the next round needs a team, so the scorer must say who goes through and why
    if (state.knockout) return parseFinish(d) ? null : "knockout match: choose the winner and the reason (toss or college decision)";
    if (d && typeof d === "object" && d.winner !== undefined) return "a group match that is abandoned has no winner";
    return null;
  }
  return "unknown action";
}

// The cleaned copy of the ball or toss details that is saved in the database (never the raw input).
function clean(action) {
  if (action.type === "toss") {
    const t = parseToss(action.data);
    return t.error ? null : t.toss;
  }
  if (action.type === "finish") return parseFinish(action.data);   // group match: nothing to store
  if (action.type !== "ball") return null;
  const p = parseBall(action.data);
  return p.error ? null : p.ball;
}

// Facts for the points table. Runs and balls are per TEAM (A or B), not per innings.
// A team that was all out counts as having faced its full quota of overs (net run rate rule).
function result(state) {
  const finished = state.status === "finished";
  const byTeam = {};
  for (const inn of state.innings) byTeam[inn.battingTeam] = inn;
  const full = state.maxOvers * 6;
  const balls = (inn) => (inn.endReason === "all out" ? full : inn.legalBalls);
  return {
    finished,
    winner: state.winner === "tie" ? "draw" : state.winner,
    noResult: finished && state.winner === null,
    forA: byTeam.A.runs,
    forB: byTeam.B.runs,
    ballsA: balls(byTeam.A),
    ballsB: balls(byTeam.B),
  };
}

// "CSE won the toss and chose to bat". names = { A: "...", B: "..." }
function tossText(toss, names) {
  return names[toss.winner] + " won the toss and chose to " + toss.choice;
}

// One line for the match lists. names = { A: "...", B: "..." }
function headline(state, names) {
  const cur = state.innings[state.inning - 1];
  const part = (inn) => names[inn.battingTeam] + " " + inn.runs + "/" + inn.wickets;
  if (state.needsToss) return "Waiting for the toss";
  if (state.toss && state.inning === 1 && cur.recent.length === 0) return tossText(state.toss, names);
  if (state.inning === 1) return part(cur) + " (" + cur.overs + " ov)";
  if (state.superOver) {
    // "CSE 120/5, ECE 120/8 (tied) · Super Over: ECE 8/1 (0.4 ov), need 3 from 2 balls"
    const so = state.superOver;
    const ci = so.innings[so.inning - 1];
    let text = part(state.innings[0]) + ", " + part(state.innings[1]) + " (tied) · Super Over" +
      (so.number > 1 ? " " + so.number : "") + ": " + part(ci) + " (" + ci.overs + " ov)";
    if (state.status !== "finished" && so.need !== null) text += ", need " + so.need + " from " + so.ballsLeft + " balls";
    return text;
  }
  let text = part(state.innings[0]) + ", " + part(cur) + " (" + cur.overs + " ov)";
  if (state.status !== "finished" && state.need !== null) text += ", need " + state.need + " from " + state.ballsLeft + " balls";
  return text;
}

module.exports = { compute, validate, clean, checkConfig, normalizeConfig, parseBall, parseToss, parseFinish, tossText, result, headline,
  collegeOvers, COLLEGE_OVERS, isKnockoutStage, FINISH_REASONS, SUPER_OVER_WICKETS };
