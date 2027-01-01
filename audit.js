// Score history for the admin page: every scoring action of one match, in plain words, with who did it,
// when the server saved it, whether it was undone, and the score right after it.
// Pure: no database. admin.js reads the rows and calls buildHistory().
const { scoringEvents, NOT_UNDOABLE, START } = require("./engine");

const KIND_NAMES = { bowled: "Bowled", caught: "Caught", lbw: "LBW", stumped: "Stumped", runout: "Run out", hitwicket: "Hit wicket" };

// same rule as teamNames() in server.js: an empty name shows as "Team A" / "Team B"
function teamNames(match) {
  return { A: (match.team_a || "").trim() || "Team A", B: (match.team_b || "").trim() || "Team B" };
}

// one cricket ball in words (same wording as the scorer page, public/scorer.html describe())
function ballText(data) {
  const runs = Number.isInteger(data.runs) ? data.runs : 0;
  let t;
  if (data.extra === "wide") t = "Wide" + (runs ? " + " + runs : "");
  else if (data.extra === "noball") t = "No ball" + (runs ? " + " + runs + " off the bat" : "");
  else if (data.extra === "bye") t = runs + " bye" + (runs > 1 ? "s" : "");
  else if (data.extra === "legbye") t = runs + " leg bye" + (runs > 1 ? "s" : "");
  else t = runs === 0 ? "Dot ball" : runs + (runs === 1 ? " run" : " runs");
  if (data.wicket) t += " + WICKET (" + (KIND_NAMES[data.wicket.kind] || data.wicket.kind) + ")";
  return t;
}

// kabaddi actions in words (same wording as the scorer page will use)
function kabaddiText(e, names) {
  const d = e.data && typeof e.data === "object" ? e.data : {};
  const n = (t) => names[t] || t;
  if (e.type === "raid") {
    let t = d.caught ? "raider caught" : d.out > 0 ? d.out + " out" : d.bonus ? "" : "empty raid";
    if (d.bonus) t += (t ? " + " : "") + "bonus";
    return "Raid by " + n(d.team) + ": " + t;
  }
  if (e.type === "point" && e.value === 1) return "Technical point +1 for " + n(e.team);
  if (e.type === "court") return "Players on court for " + n(d.team) + ": " + (d.change > 0 ? "+1" : "-1");
  if (e.type === "break") {
    if (d.kind === "timeout") return "Break: timeout " + n(d.team);
    if (d.kind === "other") return "Break: " + d.text;
    if (d.kind === "over") return "Break over";
  }
  if (e.type === "end_period" && (d.period === 1 || d.period === 2)) return "End Half " + d.period;
  if (e.type === "raid_start") return d.cancel ? "Raid cancelled" : "Raid started: " + n(d.team);
  return null;                      // the same words as the other sports
}

// football actions in words (same wording as the scorer page)
const FB_PERIODS = ["1st half", "2nd half", "Extra time 1st half", "Extra time 2nd half"];
const FB_KINDS = { normal: "", free_kick: " (free kick)", own_goal: " (own goal)" };
function footballText(e, names) {
  const d = e.data && typeof e.data === "object" ? e.data : {};
  const n = (t) => names[t] || t;
  const who = d.shirt ? " #" + d.shirt + (d.name ? " " + d.name : "") : "";
  const half = FB_PERIODS[d.period - 1];
  if (e.type === "period_start" && half) return "Kick-off: " + half;
  if (e.type === "end_period" && half) return "End " + half;
  if (e.type === "goal") return "GOAL " + n(d.team) + who + (FB_KINDS[d.kind] || "");
  if (e.type === "penalty_start") return d.cancel ? "Penalty cancelled" : "Penalty to " + n(d.team);
  if (e.type === "penalty") return "Penalty " + n(d.team) + ": " + d.outcome + who;
  if (e.type === "card") return (d.color === "red" ? "Red" : "Yellow") + " card " + n(d.team) + who;
  if (e.type === "extra_time") return "Extra time";
  if (e.type === "shootout_start") return "Penalty shootout: " + d.kicks + " kicks each, " + n(d.first) + " first";
  if (e.type === "finish" && d.winner === "draw") return "Finish match (draw)";
  if (e.type === "kick") return "Shootout kick " + n(d.team) + ": " + d.outcome;
  if (e.type === "remove") return "Remove entry #" + d.seq;
  return null;                      // the same words as the other sports
}

// handball actions in words (same wording as the scorer page)
const HB_HALVES = ["1st half", "2nd half", "Extra time"];
const HB_CARDS = { yellow: "Warning (yellow)", two_min: "2 min suspension", red: "Red card (disqualified)" };
function handballText(e, names) {
  const d = e.data && typeof e.data === "object" ? e.data : {};
  const n = (t) => names[t] || t;
  const half = HB_HALVES[d.period - 1];
  if (e.type === "period_start" && half) return "Throw-off: " + half;
  if (e.type === "end_period" && half) return "End " + half;
  if (e.type === "goal") return "GOAL " + n(d.team);
  if (e.type === "card") return (HB_CARDS[d.color] || "Card") + " " + n(d.team) + " #" + d.shirt + (d.name ? " " + d.name : "");
  if (e.type === "shootout_start") return "Penalty shootout: " + d.kicks + " shots each, " + n(d.first) + " first";
  if (e.type === "finish" && d.winner === "draw") return "Finish match (draw)";
  if (e.type === "kick") return "Shootout shot " + n(d.team) + ": " + d.outcome;
  if (e.type === "remove") return "Remove entry #" + d.seq;
  return null;                      // the same words as the other sports
}

// frisbee actions in words (same wording as the scorer page)
function frisbeeText(e, names) {
  const d = e.data && typeof e.data === "object" ? e.data : {};
  const n = (t) => names[t] || t;
  if (e.type === "period_start" && (d.period === 1 || d.period === 2)) return "Start " + HB_HALVES[d.period - 1];
  if (e.type === "end_period" && d.period === 1) return "Half time";
  if (e.type === "end_period" && d.period === 2) return "Time up (40 min)";
  if (e.type === "goal") return "GOAL " + n(d.team);
  if (e.type === "break") return "Timeout " + n(d.team);
  if (e.type === "remove") return "Remove entry #" + d.seq;
  return null;                      // the same words as the other sports
}

function actionText(e, names, sport) {
  if (e.type === START) return "START MATCH (students see it as live)";
  if (sport === "kabaddi") {
    const t = kabaddiText(e, names);
    if (t) return t;
  }
  if (sport === "football") {
    const t = footballText(e, names);
    if (t) return t;
  }
  if (sport === "handball") {
    const t = handballText(e, names);
    if (t) return t;
  }
  if (sport === "frisbee") {
    const t = frisbeeText(e, names);
    if (t) return t;
  }
  if (sport === "tug_of_war" && e.type === "point") {
    const p = e.data && Number.isInteger(e.data.pull) ? "Pull " + e.data.pull : "Pull";
    return p + " won by " + (names[e.team] || e.team);
  }
  if (sport === "pickleball" && e.type === "point") return "Rally won by " + (names[e.team] || e.team);   // a point only if they served
  // badminton team match: every entry except a point says its small match ("Match 2: ...")
  const no = sport === "badminton" && e.data && Number.isInteger(e.data.match) ? "Match " + e.data.match + ": " : "";
  if (sport === "badminton" && e.type === "end_period" && e.data) return no + "End set " + e.data.period + " (" + (names[e.data.winner] || "?") + " wins)";
  if (no && e.type === "finish") return no + names[e.data.winner] + " wins (walkover / retired)";
  if ((sport === "badminton" || sport === "pickleball") && e.type === "toss") {
    const s = e.data ? e.data.server : null;
    return no + "First serve: " + (names[s] || s || "?");
  }
  if (e.type === "point" && Number.isInteger(e.value) && e.value < 0) {
    return e.value + " for " + (names[e.team] || e.team) + " (correction)";             // basketball: take points away
  }
  if (e.type === "point") return "+" + (Number.isInteger(e.value) ? e.value : 1) + " for " + (names[e.team] || e.team);
  if (e.type === "end_period" && e.data && Number.isInteger(e.data.period) && e.data.period >= 1) {
    const p = e.data.period;
    return "End " + (p <= 4 ? "Quarter " + p : "Overtime " + (p - 4));
  }
  if (e.type === "ball" && e.data) return ballText(e.data);
  if (e.type === "finish") {
    // table tennis: "Final result: 11-9, 3-11, 2-11 (ECE wins)"
    if (e.data && Array.isArray(e.data.games)) return "Final result: " + e.data.games.map((g) => g.join("-")).join(", ") + " (" + names[e.data.winner] + " wins)";
    // cricket knockout abandon also has a reason: "Finish match (CSE wins, toss)"
    const why = e.data && (e.data.reason === "toss" || e.data.reason === "college") ? (e.data.reason === "toss" ? ", toss" : ", college decision") : "";
    return "Finish match" + (e.data && names[e.data.winner] ? " (" + names[e.data.winner] + " wins" + why + ")" : "");
  }
  if (e.type === "end_innings") return "End innings";
  if (e.type === "end_period") return "End quarter / overtime";
  if (e.type === "toss" && e.data) return "Toss: " + (names[e.data.winner] || e.data.winner) + " won, chose to " + e.data.choice;
  return String(e.type);
}

// match: the matches row (sport, best_of, config, team_a, team_b); events: rows in seq order
// (seq, type, team, value, data, by_user, created_at); engine: getEngine(match.sport)
function buildHistory(match, events, engine) {
  const names = teamNames(match);
  const rows = [];
  const counted = [];               // rows still counted, newest last (the same stack as effectivePoints)
  const prefix = [];

  for (const e of events) {
    const row = {
      seq: Number(e.seq),
      at: new Date(e.created_at).toISOString(),
      by: e.by_user,
      type: e.type,
      text: "",
      undone: false,
      undoneBySeq: null,
      undoesSeq: null,
      after: null,
    };
    if (e.type === "undo") {
      const target = counted.pop();
      if (target) {
        target.undone = true;
        target.undoneBySeq = row.seq;
        row.undoesSeq = target.seq;
        row.text = "UNDO (cancels: " + target.text + ")";
      } else {
        row.text = "UNDO (nothing to cancel)";
      }
    } else {
      row.text = actionText(e, names, match.sport);
      if (!NOT_UNDOABLE.has(e.type)) counted.push(row);     // UNDO never takes back a raid start (same rule as effectivePoints)
    }

    prefix.push(e);
    try {
      row.after = engine.headline(engine.compute(scoringEvents(prefix), match), names);
    } catch (err) {
      row.after = null;             // a broken old row must not break the whole page
    }
    rows.push(row);
  }

  return { total: events.length, rows: rows.reverse() };
}

module.exports = { buildHistory };
