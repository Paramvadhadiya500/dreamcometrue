// Builds the data for the student home page (schedule, live scores, results) and the points tables.
// The result is cached for 3 seconds, so thousands of students cost one rebuild, not thousands.
const zlib = require("zlib");
const crypto = require("crypto");
const { competitionOf, POINTS } = require("./standings");
const { tableNameOf, buildPointsTables, publicTables } = require("./pointsTables");
const { stageLabel, isDoubles, formatLabel } = require("./categories");
const stream = require("./engines/stream");
const { tieOf } = require("./engines/badminton");
const { normalizeTie } = require("./players");
const { cardScore } = require("./cardScore");
const { LINK_SPORTS } = require("./public/js/home-logic");

// The JSON text, its compressed copy and an ETag are made once per rebuild, not once per student.
function makePacket(object) {
  const raw = Buffer.from(JSON.stringify(object));
  return {
    raw,
    gzip: zlib.gzipSync(raw, { level: 6 }),
    etag: 'W/"' + crypto.createHash("sha1").update(raw).digest("base64url").slice(0, 20) + '"',
  };
}

// Status of a match on the home page:
//   "upcoming" = not started, its time has not come yet (or no time is set)
//   "soon"     = not started, but its time has come ("Starting soon"): never LIVE before the scorer begins,
//                because a match often starts late. It stays "soon" until the scorer begins (the admin deletes
//                or moves a match that never happens).
//   "live"     = the scorer began: START MATCH or any score (and not everything undone again)
//   "finished" = the state says so
//   Valorant / BGMI (live stream only, no scorer): LIVE from the start time until the admin deletes it.
// hasEvents: the database has events for it; state: its state (null if it could not be read); now: ms.
function homeStatus({ sport, hasEvents, state, startTime, now }) {
  if (stream.isStreamSport(sport)) return stream.streamStatus(startTime, now);
  if (hasEvents) {
    if (!state) return "live";                                 // cannot tell: as before START MATCH existed
    if (state.status === "finished") return "finished";
    if (state.started !== false) return "live";               // an old cached state has no "started": live, as before
  }
  return startTime && new Date(startTime).getTime() <= now ? "soon" : "upcoming";
}

// { players: "Rahul Amit ..." } for a badminton team match with names typed by the scorer, else {} (nothing extra is sent)
function playerWords(m) {
  const kinds = tieOf(m.sport, m.config);
  const words = kinds ? normalizeTie(m.players, kinds).tie.flatMap((x) => [...x.A, ...x.B]) : [];
  return words.length ? { players: [...new Set(words)].join(" ") } : {};
}

function createHome({ pool, getState, getEngine }) {
  const TTL = 3000;
  let cache = { at: 0, promise: null };

  async function build() {
    const r = await pool.query(
      `SELECT m.id, m.name, m.sport, m.config, m.team_a, m.team_b, m.competition, m.category, m.stage, m.venue, m.start_time, m.practice, m.players,
              EXISTS (SELECT 1 FROM events e WHERE e.match_id = m.id) AS started
       FROM matches m
       ORDER BY m.start_time ASC NULLS LAST, m.created_at ASC, m.id ASC
       LIMIT 1000`          // more would be missing on the page AND in the points tables
    );
    const corrections = await pool.query(
      `SELECT table_name AS "table", team, won, lost, drawn, reason, by_user AS by, created_at AS at FROM points_corrections`
    );
    const medals = await pool.query(`SELECT table_name AS "table", medal, team FROM medals`);

    const saved = new Map((await pool.query("SELECT sport, url FROM sport_links")).rows.map((x) => [x.sport, x.url]));
    // the sports students only see as a link: { cricket: "https://...", chess: "" }; "" = not set yet
    const links = Object.fromEntries(LINK_SPORTS.map((s) => [s.slug, saved.get(s.slug) || ""]));

    const forStandings = [];
    const now = Date.now();
    const matches = await Promise.all(
      r.rows.map(async (m) => {
        const hasTeams = m.team_a.trim() !== "" && m.team_b.trim() !== "";
        const names = { A: m.team_a.trim() || "Team A", B: m.team_b.trim() || "Team B" };
        const engine = getEngine(m.sport);
        const competition = competitionOf(m);
        const doubles = isDoubles(m.sport, m.config);         // badminton / table tennis doubles (a label)

        let headline = "";
        let resultText = "";
        let result = null;
        let state = null;
        let score = { scoreA: "", scoreB: "", detail: "" };   // one score per team on the card (cardScore.js)
        let winner = null;                                     // "A" | "B" | "draw" | null: the card greys the loser

        const isStream = stream.isStreamSport(m.sport);
        if (m.started && !isStream) {
          try { state = await getState(m.id); } catch (e) { console.error("home: state failed for", m.id, e.message); }
        }
        const status = homeStatus({ sport: m.sport, hasEvents: m.started, state, startTime: m.start_time, now });
        if (isStream && status === "live") headline = stream.headline();   // no score: the card says where to watch
        if ((status === "live" || status === "finished") && state && engine) {
          result = engine.result ? engine.result(state) : null;
          headline = engine.headline ? engine.headline(state, names) : "";
          score = cardScore(m.sport, state);
          if (status === "finished") {
            winner = result && result.winner ? result.winner : state.winner || null;
            if (state.resultText) resultText = state.resultText;
            else if (result && (result.winner === "A" || result.winner === "B")) resultText = names[result.winner] + " won";
            else if (result && result.winner === "draw") resultText = "Draw";
            else resultText = "No result";
          }
        }

        forStandings.push({ id: m.id, name: m.name, competition: m.competition, category: m.category, sport: m.sport,
          stage: m.stage, doubles, teamA: m.team_a.trim(), teamB: m.team_b.trim(), practice: m.practice, result });

        return {
          id: m.id,
          name: m.name,
          sport: m.sport,
          competition,
          formatLabel: formatLabel(m.sport, m.config, m.practice),   // after the competition: "Badminton (Boys) · Doubles · Final"
          table: tableNameOf(m),         // its points table ("" = none); only read by pages opened before 2026-12-26
          stage: m.stage,
          stageLabel: stageLabel(m.stage),
          venue: m.venue,
          startTime: m.start_time ? new Date(m.start_time).toISOString() : null,
          hasTeams,
          teamA: names.A,
          teamB: names.B,
          status,
          headline,                      // old one-line score: kept for pages still open from before 2026-12-03
          scoreA: score.scoreA,
          scoreB: score.scoreB,
          detail: score.detail,
          winner,
          resultText,
          ...playerWords(m),             // badminton team match: the names, for the search box
        };
      })
    );

    const competitions = [...new Set(matches.map((m) => m.competition))].sort((a, b) => a.localeCompare(b));
    const home = { matches, competitions, links };      // no timestamp inside: the ETag only changes when something changed
    const points = buildPointsTables(forStandings, corrections.rows, medals.rows);      // for the admin page (with corrections)
    const standings = { points: POINTS, competitions: publicTables(points.tables) };
    return { home, standings, points, homePacket: makePacket(home), standingsPacket: makePacket(standings) };
  }

  function get() {
    const now = Date.now();
    if (cache.promise && now - cache.at < TTL) return cache.promise;
    const promise = build();
    cache = { at: now, promise };
    promise.catch(() => { if (cache.promise === promise) cache = { at: 0, promise: null }; });
    return promise;
  }

  function invalidate() {
    cache = { at: 0, promise: null };
  }

  return { get, invalidate };
}

module.exports = { createHome, homeStatus };
