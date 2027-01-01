// Team players of one match: read the text the scorer typed, and read a stored list safely.
// Pure functions: no database, no server. Used by server.js, tested in test-players.js.
//
// The scorer types one player per line. A number at the start is the shirt (optional):
//   7 Rahul Sharma      -> { shirt: 7, name: "Rahul Sharma" }
//   #10 Amit            -> { shirt: 10, name: "Amit" }      ("#", and "7." "7)" "7-" "7:" also work)
//   Karan Mehta         -> { shirt: null, name: "Karan Mehta" }
// User decisions 2026-12-03: no lock (edit any time), shirt optional, full names, 30 players per team.

const { isDoubles } = require("./categories");

// Badminton singles: the team name IS the player (no list); badminton DOUBLES has a list (the 2 names,
// user 2026-12-05). Table tennis: always one player per side (user 2026-12-30). Pickleball has the box too (user 2026-12-25). Valorant / BGMI have only a stream link.
const NO_PLAYERS = new Set(["badminton", "table_tennis", "valorant", "bgmi"]);
const MAX_PLAYERS = 30;
const MAX_NAME = 40;          // letters, counted as the reader sees them (so Hindi / Gujarati count fairly)
const SHIRT_MAX = 999;        // same as football
const MAX_TEXT = 4000;        // characters of typed text per team (30 lines x 40 letters + numbers fits easily)

// config = the match settings (only needed for badminton: doubles has players)
const hasPlayers = (sport, config) =>
  typeof sport === "string" && (!NO_PLAYERS.has(sport) || (sport === "badminton" && isDoubles(sport, config)));
const emptyPlayers = () => ({ A: [], B: [] });

// Hidden characters that could break a page or flip text direction. Zero-width joiners are KEPT:
// Indian scripts need them to join letters.
const HIDDEN = /[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩﻿]/g;

function cleanName(s) {
  return s.replace(HIDDEN, " ").replace(/\s+/g, " ").trim();
}
const letters = (s) => [...s].length;

// One team's typed text -> { players } or { error }. label = the team name, used in messages.
function parseTeamText(text, label) {
  if (text === undefined || text === null) text = "";
  if (typeof text !== "string") return { error: label + ": bad list" };
  if (text.length > MAX_TEXT) return { error: label + ": the list is too long" };
  const players = [];
  const shirts = new Map();                                   // shirt -> line number
  const lines = text.split(/\r\n|\r|\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = cleanName(lines[i]);
    if (line === "") continue;                                // empty lines are skipped
    const where = label + " line " + (i + 1);
    let shirt = null;
    let name = line;
    const m = /^#?\s*(\d+)\s*[.):-]?\s*(.*)$/.exec(line);
    if (m) {
      shirt = Number(m[1]);
      name = m[2];
      if (!Number.isInteger(shirt) || shirt < 1 || shirt > SHIRT_MAX || m[1].length > 3) {
        return { error: where + ": shirt number must be 1 to " + SHIRT_MAX };
      }
      if (name === "") return { error: where + ": name is missing after the shirt number" };
      if (shirts.has(shirt)) {
        return { error: label + ": shirt " + shirt + " is used twice (line " + shirts.get(shirt) + " and line " + (i + 1) + ")" };
      }
      shirts.set(shirt, i + 1);
    }
    if (letters(name) > MAX_NAME) return { error: where + ": name is too long (at most " + MAX_NAME + " letters)" };
    players.push({ shirt, name });
    if (players.length > MAX_PLAYERS) return { error: label + ": at most " + MAX_PLAYERS + " players" };
  }
  return { players };
}

// The body of a save: { A: "text", B: "text" } -> { players: {A, B} } or { error }.
// names = { A: "CSE", B: "IT" } for the messages.
function parsePlayersBody(body, names) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "bad request" };
  const a = parseTeamText(body.A, names.A);
  if (a.error) return a;
  const b = parseTeamText(body.B, names.B);
  if (b.error) return b;
  return { players: { A: a.players, B: b.players } };
}

// A stored list (from the database) made safe to send: never crashes, drops anything broken.
function normalizePlayers(stored) {
  const out = emptyPlayers();
  if (!stored || typeof stored !== "object") return out;
  for (const t of ["A", "B"]) {
    if (!Array.isArray(stored[t])) continue;
    for (const p of stored[t].slice(0, MAX_PLAYERS)) {
      if (!p || typeof p.name !== "string") continue;
      const name = cleanName(p.name);
      if (name === "" || letters(name) > MAX_NAME) continue;
      const shirt = Number.isInteger(p.shirt) && p.shirt >= 1 && p.shirt <= SHIRT_MAX ? p.shirt : null;
      out[t].push({ shirt, name });
    }
  }
  return out;
}

// ---------- badminton team match (user 2027-01-01): the names of every small match ----------
// kinds = ["S","D","S"]: 1 name per team for singles, 2 for doubles. Stored and sent as players.tie = [{ A: ["Rahul"], B: ["Amit"] }, ...]
const tieSize = (kind) => (kind === "D" ? 2 : 1);

// The body of a save: { tie: [{ A: ["Rahul"], B: [""] }, ...] } -> { players } or { error }. An empty name = not known yet.
function parseTieBody(body, kinds, names) {
  if (!body || !Array.isArray(body.tie) || body.tie.length !== kinds.length) return { error: "reload this page first" };
  const tie = [];
  for (let i = 0; i < kinds.length; i++) {
    const row = { A: [], B: [] };
    for (const t of ["A", "B"]) {
      const list = body.tie[i] && body.tie[i][t];
      if (!Array.isArray(list) || list.length > tieSize(kinds[i])) return { error: "bad request" };
      for (const x of list) {
        if (typeof x !== "string" || x.length > MAX_TEXT) return { error: "bad request" };
        const name = cleanName(x);
        if (letters(name) > MAX_NAME) return { error: "Match " + (i + 1) + ", " + names[t] + ": name is too long (at most " + MAX_NAME + " letters)" };
        if (name) row[t].push(name);
      }
    }
    tie.push(row);
  }
  return { players: { ...emptyPlayers(), tie } };
}

// A stored team match list made safe to send: always one row per small match, never more names than players.
function normalizeTie(stored, kinds) {
  const rows = stored && Array.isArray(stored.tie) ? stored.tie : [];
  const pick = (list, size) => (Array.isArray(list) ? list : []).filter((n) => typeof n === "string").map(cleanName)
    .filter((n) => n !== "" && letters(n) <= MAX_NAME).slice(0, size);
  return { ...emptyPlayers(), tie: kinds.map((k, i) => ({ A: pick(rows[i] && rows[i].A, tieSize(k)), B: pick(rows[i] && rows[i].B, tieSize(k)) })) };
}

// The list as text again, for the scorer's boxes ("7 Rahul Sharma" / "Karan Mehta").
function playersToText(list) {
  return (Array.isArray(list) ? list : []).map((p) => (p.shirt ? p.shirt + " " : "") + p.name).join("\n");
}

module.exports = {
  NO_PLAYERS, MAX_PLAYERS, MAX_NAME, SHIRT_MAX, MAX_TEXT,
  hasPlayers, emptyPlayers, parseTeamText, parsePlayersBody, normalizePlayers, playersToText, parseTieBody, normalizeTie,
};
