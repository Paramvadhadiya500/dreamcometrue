// The points tables students see: one per sport and category, always with all teams of that category: teams.js (user 2026-12-26).
// Pure functions (no database), so they are easy to test.
//   Every finished match counts: group, knockout, quarter final, semi final and final; singles and doubles together.
//   A PRACTICE match never counts. No table for table tennis (players, not teams: user 2026-12-30)
//   and the sports with only a link: Cricket, Box Cricket, Chess, Valorant, BGMI.
//   Win = 2 points, draw / no result = 1, loss = 0. Order: points, wins, score difference, name.
//   Badminton is different: team against team, see TEAM_FORMATS below.
//   The admin's corrections (points_corrections) are added on top.
//   Medals (gold, silver, bronze) are only typed by the admin (user 2027-01-01): a sign next to the team, never points or order.
// Worked out again from the matches every time: UNDO, a deleted match or a fixed team name repairs the table by itself.
const { CATEGORIES } = require("./categories");
const { teamsFor, teamOf } = require("./teams");
const { POINTS, competitionOf } = require("./standings");
const H = require("./public/js/home-logic");       // the same "which sport is this match" rule as the student page

// The tables that are always there, also before the first match (the owner's list of sports, 2026-12-26).
// Key = the sport's page on the student site ("other" = sports without their own page). A real match in another
// category (for example Frisbee Boys) still opens its own table, so no result is ever lost.
const BGF = ["boys", "girls", "male_faculty", "female_faculty"];
const FIXED = [
  ["football", "Football", ["boys", "girls"]],
  ["handball", "Handball", ["boys", "girls"]],
  ["kho-kho", "Kho-Kho", ["boys", "girls"]],
  ["tug-of-war", "Tug of War", [...BGF, "mix"]],
  ["frisbee", "Frisbee", ["mix"]],
  ["volleyball", "Volleyball", ["boys", "girls", "male_faculty"]],
  ["volleyball", "Shooting Volleyball", ["male_faculty"]],
  ["basketball", "Basketball", ["boys", "girls"]],
  ["kabaddi", "Kabaddi", ["boys", "girls"]],
  ["badminton", "Badminton", BGF],
  ["pickleball", "Pickleball", BGF],
];

// Badminton (user 2026-12-29, faculty 2026-12-30): two teams meet in several small matches (singles and doubles). The first team
// with `need` wins gets the 2 points, the other 0. Boys: S, S, D, S, D, first to 3. Girls: S, D, S, first to 2.
// Male and Female Faculty: 3 singles, no doubles, first to 2.
// A TEAM MATCH (user 2027-01-01: all small matches in one match, result.tie) is a whole meeting and counts when it is finished.
// Before that every small match was its own match; those still count as below, but the two ways never mix in one meeting.
// One meeting = the finished matches of the same table, the same two teams and the same stage (the same two teams never
// meet twice in one stage: user 2026-12-29).
const TEAM_FORMATS = {
  "Badminton (Boys)": { singles: 3, doubles: 2, need: 3 },
  "Badminton (Girls)": { singles: 2, doubles: 1, need: 2 },
  "Badminton (Male Faculty)": { singles: 3, doubles: 0, need: 2 },
  "Badminton (Female Faculty)": { singles: 3, doubles: 0, need: 2 },
};

const num = (x) => (Number.isFinite(x) ? x : 0);

// The table a match belongs to, "Badminton (Boys)", or "" when its sport has no table. The Competition box is not used
// (so "Badminton Pool A" is still in the Badminton table), except for "Other sport" with a name we do not know.
function tableNameOf(m) {
  const slug = H.sportOf(m);
  if (!H.hasPoints(slug)) return "";
  if (H.isShooting(m.competition)) return competitionOf({ competition: "Shooting Volleyball", category: m.category });
  if (slug === H.OTHER.slug) return competitionOf(m);         // made as "Other sport": its name is in the Competition box
  return competitionOf({ competition: H.findSport(slug).name, category: m.category });
}

// matches:     [{ id, name, sport, competition, category, stage, doubles, teamA, teamB, practice, result }]  (result: engine.result(state) or null)
// corrections: [{ table, team, won, lost, drawn, reason, by, at }]
// medals:      [{ table, medal: "gold" | "silver" | "bronze", team }]; a row of such a team also has medal
// Returns { tables: [{ name, sport, rows }], notCounted: [{ id, name, problem }] }.
//   rows (sorted) = { team, played, won, lost, drawn, points, diff, auto: { won, lost, drawn }, correction | null }
//   A table of TEAM_FORMATS also has format: { singles, doubles, need }, and in its rows: played = small matches played,
//   singles / doubles = small matches won, won / lost = MEETINGS won / lost (a correction changes only the meetings won).
//   notCounted = matches whose team names are not two different teams of the list, or one match too many in a meeting
// The tables in FIXED are always there; every team starts with 0. A match without a category (old test matches) does not count.
function buildPointsTables(matches, corrections = [], medals = []) {
  const tables = new Map();
  const notCounted = [];
  const meetings = new Map();                                // TEAM_FORMATS only: table + stage + the two teams -> what was played
  const open = (name, sport, category) => {
    if (!tables.has(name)) {
      tables.set(name, { name, sport, teams: new Map(teamsFor(category).map((t) => [t, { won: 0, lost: 0, drawn: 0, diff: 0, played: 0, singles: 0, doubles: 0, correction: null }])) });
    }
    return tables.get(name).teams;
  };
  for (const [sport, competition, categories] of FIXED) {
    for (const category of categories) open(competitionOf({ competition, category }), sport, category);
  }

  for (const m of matches) {
    const name = m.practice ? "" : tableNameOf(m);
    if (!name) continue;
    if (!m.category) {
      notCounted.push({ id: m.id, name: m.name, problem: "no category (Boys, Girls, ...) chosen" });
      continue;
    }
    const teams = open(name, H.sportOf(m), m.category);
    if (!m.teamA && !m.teamB) continue;                       // teams not known yet
    const a = teamOf(m.teamA, m.category);
    const b = teamOf(m.teamB, m.category);
    if (!a || !b || a === b) {
      notCounted.push({ id: m.id, name: m.name, problem: a && a === b ? "both sides are " + a
        : [!a && m.teamA, !b && m.teamB].filter(Boolean).map((t) => '"' + t + '"').join(" and ") + " not in the list of " + teamsFor(m.category).length + " teams" });
      continue;
    }
    const r = m.result;
    if (!r || !r.finished) continue;
    const format = TEAM_FORMATS[name];
    if (format) {
      if (r.winner !== "A" && r.winner !== "B") continue;     // badminton always has a winner
      const key = JSON.stringify([name, m.stage || "group", ...[a, b].sort()]);
      if (!meetings.has(key)) meetings.set(key, { singles: 0, doubles: 0, wins: { [a]: 0, [b]: 0 } });
      const meeting = meetings.get(key);
      if (r.tie) {
        if (meeting.team || meeting.singles + meeting.doubles > 0) {
          notCounted.push({ id: m.id, name: m.name, problem: a + " and " + b + " already have a badminton result in this stage, so this team match does not count" });
          continue;
        }
        meeting.team = true;
        const [winner, loser] = r.winner === "A" ? [a, b] : [b, a];
        for (const x of r.tie) {
          for (const team of [a, b]) teams.get(team).played += 1;
          teams.get(x.winner === "A" ? a : b)[x.kind === "D" ? "doubles" : "singles"] += 1;
        }
        teams.get(winner).won += 1;
        teams.get(loser).lost += 1;
        teams.get(a).diff += num(r.forA) - num(r.forB);
        teams.get(b).diff += num(r.forB) - num(r.forA);
        continue;
      }
      if (meeting.team) {
        notCounted.push({ id: m.id, name: m.name, problem: a + " and " + b + " already have a team match in this stage, so this match does not count" });
        continue;
      }
      const kind = m.doubles ? "doubles" : "singles";
      if (meeting[kind] === format[kind]) {
        if (format[kind] === 0) {
          notCounted.push({ id: m.id, name: m.name, problem: "this is a doubles match, but " + name + " has only singles" });
          continue;
        }
        notCounted.push({ id: m.id, name: m.name, problem: "one " + kind + " match too many for " + a + " and " + b + " in this stage (only "
          + format.singles + " singles and " + format.doubles + " doubles count). Is Singles / Doubles right?" });
        continue;
      }
      meeting[kind] += 1;
      const [winner, loser] = r.winner === "A" ? [a, b] : [b, a];
      for (const team of [a, b]) teams.get(team).played += 1;
      teams.get(winner)[kind] += 1;
      meeting.wins[winner] += 1;
      if (meeting.wins[winner] === format.need) {              // only one team can get here
        teams.get(winner).won += 1;
        teams.get(loser).lost += 1;
      }
      const diff = num(r.forA) - num(r.forB);
      teams.get(a).diff += diff;
      teams.get(b).diff -= diff;
      continue;
    }
    const drawn = r.noResult || (r.winner !== "A" && r.winner !== "B");
    for (const [side, team] of [["A", a], ["B", b]]) {
      const row = teams.get(team);
      row[drawn ? "drawn" : r.winner === side ? "won" : "lost"] += 1;
      row.diff += (side === "A" ? 1 : -1) * (num(r.forA) - num(r.forB));
    }
  }

  // the row of a correction or a medal; undefined when its table or team is gone
  const savedRow = ({ table, team }) => {
    const sport = H.sportOf({ sport: "simple", competition: table });
    return H.hasPoints(sport) ? open(table, sport, H.categoryOf(table).replace("-", "_")).get(team) : undefined;
  };
  for (const c of corrections) {
    const row = savedRow(c);
    if (row) row.correction = c;
  }
  for (const x of medals) {
    const row = savedRow(x);
    if (row) row.medal = x.medal;
  }

  const out = [...tables.values()].map(({ name, sport, teams }) => {
    const format = TEAM_FORMATS[name];
    const rows = [...teams].map(([team, t]) => {
      const c = t.correction || { won: 0, lost: 0, drawn: 0 };
      const won = Math.max(0, t.won + c.won);                 // never below 0 (e.g. the corrected match was deleted later)
      const lost = Math.max(0, t.lost + c.lost);
      if (format) {
        return {
          team, played: t.played, singles: t.singles, doubles: t.doubles, won, lost: t.lost, drawn: 0,
          points: won * POINTS.win, diff: t.diff,
          auto: { won: t.won, lost: t.lost, drawn: 0 },
          correction: t.correction,
          ...(t.medal && { medal: t.medal }),
        };
      }
      const drawn = Math.max(0, t.drawn + c.drawn);
      return {
        team, played: won + lost + drawn, won, lost, drawn,
        points: won * POINTS.win + drawn * POINTS.draw + lost * POINTS.loss,
        diff: t.diff,
        auto: { won: t.won, lost: t.lost, drawn: t.drawn },
        correction: t.correction,
        ...(t.medal && { medal: t.medal }),
      };
    });
    const wins = (r) => (format ? r.singles + r.doubles : r.won);
    rows.sort((x, y) => y.points - x.points || wins(y) - wins(x) || y.diff - x.diff || x.team.localeCompare(y.team));
    return format ? { name, sport, format, rows } : { name, sport, rows };
  });
  const order = Object.keys(CATEGORIES).map((c) => c.replace("_", "-"));     // Boys, Girls, Male Faculty, ...
  const rank = (t) => order.indexOf(H.categoryOf(t.name));
  out.sort((x, y) => x.sport.localeCompare(y.sport) || rank(x) - rank(y) || x.name.localeCompare(y.name));
  return { tables: out, notCounted };
}

// What students get: no names of admins, no reasons.
const publicTables = (tables) => tables.map((t) => ({
  name: t.name, sport: t.sport, ...(t.format && { format: t.format }),
  rows: t.rows.map(({ auto, correction, ...row }) => row),
}));

module.exports = { tableNameOf, buildPointsTables, publicTables };
