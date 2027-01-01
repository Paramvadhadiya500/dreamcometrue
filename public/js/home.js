const $ = (id) => document.getElementById(id);
const H = HomeLogic;
// Where we are lives in the address (see HomeLogic.parseRoute): "#" = all sports, "#kabaddi/schedule/girls" = one
// sport, one tab, one category. Back/Forward, shared links and QR codes per sport all work.
let route = H.parseRoute(location.hash);
let home = { matches: [], competitions: [] };
let standings = { competitions: [], points: null };
let standingsLoaded = false;   // true once the points table has arrived (it is only fetched on the Points tab)
let loaded = false;
let failed = false;

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text !== undefined && text !== null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

// ---------- icons (inline SVG: nothing to download; drawn with lines in the text color) ----------
const ICONS = {
  other: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M8.5 20.5h7M10 17h4v3.5h-4z"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
};

// An <svg> icon (decoration only: hidden from screen readers; the text next to it says what it means).
function icon(name, cls) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  s.setAttribute("class", "ico" + (cls ? " " + cls : ""));
  s.innerHTML = ICONS[name] || ICONS.other;     // our own fixed strings above, never data from the server
  return s;
}

// ---------- colorful sport icons (home redesign 2026-12-06) ----------
// Filled shapes in the sport's own color (--c, set per sport in home.css), drawn here: nothing to download,
// sharp on every screen, about 300 bytes each. Inside a shape:
//   class "k"  = a line in the BACKGROUND color (--cut): seams of a ball, ribs of a shuttle
//   class "kf" = a shape filled with the background color (the pentagon of a football)
//   class "t"  = a thick line in the sport color (arms and legs, a handle, a rope)
//   class "s"  = a softer part (the skirt of a shuttle)
const RUN = '<circle cx="15" cy="4.5" r="2.3"/><path class="t" d="M14 8l-3 5.5M13.5 9.5l-4.5.5M13 10l3 2.5 2.5-1M11 13.5l3 3-1 5M11 13.5l-3 3H5"/>';
const BALL = '<circle cx="12" cy="12" r="10"/>';
const SPORT_ICONS = {
  cricket: '<rect x="12.4" y="1.4" width="5.6" height="14" rx="2" transform="rotate(45 15.2 8.4)"/>' +
    '<path class="t w30" d="M10.4 13.2L4.6 19"/><circle cx="5.8" cy="5.8" r="3.4"/><path class="k" d="M3.4 4.9c1.5 1 3.3 2 4.9 1.9"/>',
  // the cricket bat and ball inside a box
  "box-cricket": '<rect class="t w18" x="1.6" y="1.6" width="20.8" height="20.8" rx="3.4"/><g transform="translate(3.4 3.4) scale(.72)">' +
    '<rect x="12.4" y="1.4" width="5.6" height="14" rx="2" transform="rotate(45 15.2 8.4)"/>' +
    '<path class="t w30" d="M10.4 13.2L4.6 19"/><circle cx="5.8" cy="5.8" r="3.4"/></g>',
  // a real football pattern (12 pentagons, 20 hexagons on a sphere, the half facing us), drawn by a small script
  // from the user's reference picture 2026-12-06: white body, pentagons and seams in the sport's color
  football: '<circle class="wb" cx="12" cy="12" r="9.6"/>' +
    '<path d="M8.4 14.1L9.5 12.8L10.8 11.4L10.1 9.8L9.4 8.2L7.7 8.4L6.1 8.9L5.7 10.7L5.5 12.5L6.8 13.3zM13.7 3.1L12.2 3.2L10.6 3.6L11.1 4.5L11.7 5.6L13.5 5.8L15.3 6.2L16 5.3L16.5 4.7L15.2 3.7zM19.3 11.2L18.1 10.3L16.7 9.5L15.7 10.7L14.5 12.1L15.1 13.8L15.7 15.4L17.3 15.2L18.7 14.8L19.2 13zM13.9 20.2L13.6 19.3L13.3 18.1L11.4 17.9L9.6 17.4L8.7 18.4L8 19.1L9.2 20.1L10.6 20.8L12.2 20.7z"/>' +
    '<path class="t w06" d="M5.1 17.5L4.3 16L3.8 14.2M9.4 8.2L10.1 9.8L10.8 11.4M12.2 20.7L13.9 20.2M5.1 6.9L6.1 5.5M20.6 9.6L20.1 10.4L19.3 11.2M8.9 3.8L10.6 3.6M16.5 4.7L16 5.3L15.3 6.2M18.7 14.8L19.2 13L19.3 11.2M5.5 12.5L5.7 10.7L6.1 8.9M19.3 16.9L19.2 16L18.7 14.8M10.6 3.6L12.2 3.2M15.7 15.4L15.1 13.8L14.5 12.1M8 19.1L8.7 18.4L9.6 17.4M15.7 15.4L17.3 15.2L18.7 14.8M15.3 6.2L16.1 7.8L16.7 9.5M8.4 14.1L9.5 12.8L10.8 11.4M9.6 17.4L8.9 15.8L8.4 14.1M11.7 5.6L13.5 5.8L15.3 6.2M5.1 6.9L5.5 7.8L6.1 8.9M13.9 20.2L13.6 19.3L13.3 18.1M5.5 12.5L6.8 13.3L8.4 14.1M8 19.1L9.2 20.1M14.5 12.1L15.7 10.7L16.7 9.5M15.2 3.7L16.5 4.7M9.6 17.4L11.4 17.9L13.3 18.1M16.7 9.5L18.1 10.3L19.3 11.2M5.1 17.5L6.4 18.5L8 19.1M3.8 14.2L4.5 13.4L5.5 12.5M13.3 18.1L14.5 16.8L15.7 15.4M10.6 3.6L11.1 4.5L11.7 5.6M9.4 8.2L10.5 6.8L11.7 5.6M10.8 11.4L12.6 11.7L14.5 12.1M6.1 8.9L7.7 8.4L9.4 8.2M13.9 20.2L15.5 20"/>' +
    '<circle class="t w20" cx="12" cy="12" r="9.6"/>',
  kabaddi: '<path class="t w16 s" d="M12 1.5v21" stroke-dasharray="2 2.2"/>' +
    '<circle cx="7.4" cy="5.2" r="2.1"/><path class="t" d="M6.6 7.6L4 12.2M6.2 8.8l7.4-.6M6.2 8.8l-3.8 1.8M4 12.2l3.4 3 .4 5.4M4 12.2l-1.4 3.8-.8 4.8"/>' +
    '<circle cx="18.4" cy="10.6" r="2.1"/><path class="t" d="M19.2 13l2.2 2.6M19.4 13.8l-3.8.4M19.4 13.8l-3.2 2.8M21.4 15.6l-2.8 2.4-1 3.6M21.4 15.6l1.4 2.8-.2 3.4"/>',
  volleyball: BALL + '<path class="k w16" d="M12 12C12 8 10.2 4.6 7 2.9M12 12c3.5 2 7.4 1.9 9.8-.3M12 12c-3.5 2-5.4 5.4-5 8.6M8.9 3.7c2.5 2 3.6 4.9 3.6 8M20.7 15.6c-2.9.9-5.9.4-8.5-1.3M4.2 17.8c.3-2.8 2.2-5.1 4.8-6.4"/>',
  basketball: BALL + '<path class="k" d="M2 12h20M12 2v20M5 4.8c3.6 3.9 3.6 10.5 0 14.4M19 4.8c-3.6 3.9-3.6 10.5 0 14.4"/>',
  badminton: '<path class="s s6" d="M8.4 12.8L12.6 2.8l8.6 8.6-10 4.2z"/><path class="k w16" d="M10 14.2l5.4-8.6M10 14.2l8.6-5.4M9.3 13.4l1.4 1.4"/>' +
    '<circle cx="7" cy="17" r="4.4"/>',
  "table-tennis": '<circle cx="9.6" cy="9.6" r="7.2"/><path class="t w36" d="M14.8 14.8l5.4 5.4"/>' +
    '<circle cx="19.6" cy="4.6" r="2.4"/>',
  pickleball: '<g transform="rotate(-35 9.5 11)"><rect x="4" y="1.6" width="11" height="13.4" rx="4"/><path class="t w36" d="M9.5 15v6"/></g>' +
    '<circle cx="18.8" cy="6.4" r="4"/><circle class="kf" cx="17.5" cy="5.4" r=".8"/><circle class="kf" cx="20.1" cy="5.4" r=".8"/><circle class="kf" cx="18.8" cy="7.9" r=".8"/>',
  chess: '<circle cx="12" cy="5.6" r="3.2"/><path d="M8.8 10h6.4l-.9 1.8c1.3 2.2 2 4.4 2 6.6H7.7c0-2.2.7-4.4 2-6.6z"/>' +
    '<rect x="5.5" y="19" width="13" height="3" rx="1.2"/>',
  handball: '<circle cx="14.6" cy="9.6" r="7"/><path class="k" d="M8 8.3c3.2 1.3 8.4 1.3 13 0M9.2 14c2.7-1.8 8.1-1.8 10.8 0"/>' +
    '<path class="t w22" d="M2.6 15.4h4M3.6 19.4h6"/>',
  "kho-kho": '<g transform="translate(-5.5 1.5) scale(.9)">' + RUN + '</g><g transform="translate(6.5 1.5) scale(.9)">' + RUN + "</g>",
  "tug-of-war": '<path class="t w18" d="M1.2 11.6h21.6"/><path d="M11 11.6h2v4.6l-1 1.4-1-1.4z"/>' +
    '<circle cx="2.9" cy="6.6" r="2.1"/><path class="t" d="M3.8 9l2.4 6M4.6 10.6l3.6 1M6.2 15l2.6 2.6 1 3.8M6.2 15l.2 3.4-1.4 3.2"/>' +
    '<circle cx="21.1" cy="6.6" r="2.1"/><path class="t" d="M20.2 9l-2.4 6M19.4 10.6l-3.6 1M17.8 15l-2.6 2.6-1 3.8M17.8 15l-.2 3.4 1.4 3.2"/>',
  frisbee: '<ellipse cx="12" cy="14" rx="10" ry="4.8"/><path class="k" d="M4.6 13c4.4-2.4 10.4-2.4 14.8 0"/>' +
    '<path class="t w20" d="M6.5 5.4c3.4-1.4 7.6-1.4 11 0"/>',
  valorant: '<path d="M6.4 6.5h11.2a4.4 4.4 0 0 1 4.3 5.3l-1.2 5.4a2.7 2.7 0 0 1-4.5 1.4l-2.4-2.3h-3.6l-2.4 2.3a2.7 2.7 0 0 1-4.5-1.4l-1.2-5.4a4.4 4.4 0 0 1 4.3-5.3z"/>' +
    '<path class="k w18" d="M7.8 10.2v4M5.8 12.2h4"/><circle class="kf" cx="15.6" cy="10.8" r="1.2"/><circle class="kf" cx="17.8" cy="13.2" r="1.2"/>',
  bgmi: BALL + '<circle class="k w18" cx="12" cy="12" r="5.4"/><circle class="kf" cx="12" cy="12" r="1.7"/>' +
    '<path class="k w18" d="M12 2v4.2M12 17.8V22M2 12h4.2M17.8 12H22"/>',
  other: '<path d="M7 2.8h10v5.8a5 5 0 0 1-10 0z"/><path class="t w20" d="M7 5H4.4v1.4a3.2 3.2 0 0 0 3.2 3.2M17 5h2.6v1.4a3.2 3.2 0 0 1-3.2 3.2"/>' +
    '<rect x="10.8" y="13" width="2.4" height="4.5"/><rect x="7.5" y="17.5" width="9" height="3.6" rx="1"/>',
};
function sportIcon(slug, cls) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  s.setAttribute("class", "spi" + (cls ? " " + cls : ""));
  s.innerHTML = SPORT_ICONS[slug] || SPORT_ICONS.other;    // our own fixed strings above, never data from the server
  return s;
}

// ---------- times ----------
const timeFmt = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };
const dayFmt = { weekday: "long", day: "numeric", month: "long" };
// One formatter each, made once (making one is the slow part); toLocaleString made a new one per card.
const timeFormat = new Intl.DateTimeFormat([], timeFmt);
const dayFormat = new Intl.DateTimeFormat([], dayFmt);
const shortDayFormat = new Intl.DateTimeFormat([], { weekday: "short", day: "numeric", month: "short" });
const clockFormat = new Intl.DateTimeFormat([], { hour: "numeric", minute: "2-digit" });
const fmtTime = (iso) => (iso ? timeFormat.format(new Date(iso)) : "");
const fmtDay = (iso) => (iso ? dayFormat.format(new Date(iso)) : "Time to be announced");
// "Today" / "Tomorrow" / "Sat, 4 Jan" for the time box on a coming match
function dayWord(iso) {
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === tomorrow.toDateString()) return "Tomorrow";
  return shortDayFormat.format(d);
}

// ---------- one match card ----------
// Only fields in HomeLogic.CARD_FIELDS may be read here (test.js checks it): otherwise a card would not
// update when that field changes.
//   live / finished:  one row per team with its own score (scoreA / scoreB from the server, cardScore.js),
//                     then a short line (red while live: "Need 9 from 68 balls · 0.4 ov") and the result (green)
//   coming:           "CSE vs IT" on one line and a time box ("Today / 7:57 PM")
function card(m) {
  const a = el("a", undefined, "card " + m.status);
  // table tennis before its result: the match page would be empty, so the card is not a link (user 2026-12-30)
  const plain = m.status !== "finished" && H.resultOnly(H.sportOf({ sport: m.sport }));
  if (plain) a.classList.add("plain");
  else a.href = "/match.html?id=" + encodeURIComponent(m.id);

  const top = el("div", undefined, "ctop");
  top.appendChild(el("span", m.competition + (m.formatLabel ? " · " + m.formatLabel : "") +
    (m.stageLabel ? " · " + m.stageLabel : ""), "meta"));
  if (m.status === "live") top.appendChild(el("span", "LIVE", "badge live"));
  // its time has come, the scorer has not begun yet (never shown as LIVE)
  else if (m.status === "soon") top.appendChild(el("span", H.resultOnly(H.sportOf({ sport: m.sport })) ? "RESULT SOON" : "STARTING SOON", "badge soon"));
  else if (m.status === "finished") top.appendChild(el("span", "FINISHED", "badge done"));
  a.appendChild(top);

  const body = el("div", undefined, "cbody");
  const main = el("div", undefined, "cmain");
  const playing = m.status === "live" || m.status === "finished";
  if (!m.hasTeams) main.appendChild(el("div", m.name, "teams"));
  else if (playing) {
    // the team that lost a finished match is grey; a draw keeps both dark
    const row = (name, score, side) => {
      const r = el("div", undefined, "trow" + (m.status === "finished" && (m.winner === "A" || m.winner === "B") && m.winner !== side ? " lost" : ""));
      r.append(el("span", name, "tname"), el("span", score || "", "tscore"));
      return r;
    };
    main.append(row(m.teamA, m.scoreA, "A"), row(m.teamB, m.scoreB, "B"));
  } else {
    const t = el("div", undefined, "teams");
    t.append(el("span", m.teamA), el("span", " vs ", "vs"), el("span", m.teamB));
    main.appendChild(t);
  }

  // the moment ("Set 2: 12-9", "Half time"); Valorant / BGMI: "Watch live on YouTube" (their headline, no score)
  const detail = m.detail || (playing && !m.scoreA && !m.scoreB ? m.headline : "");
  if (playing && detail) main.appendChild(el("div", detail, "detail"));
  if (m.status === "finished" && m.resultText) main.appendChild(el("div", m.resultText, "result"));
  // no ground name on the card (user 2026-12-07: everyone knows where the games are; the match page still shows it)
  body.appendChild(main);

  if (m.status === "upcoming" || m.status === "soon") {
    const when = el("div", undefined, "when");
    if (m.startTime) {
      when.append(el("span", dayWord(m.startTime)), el("span", clockFormat.format(new Date(m.startTime)), "clock"));
      when.title = fmtTime(m.startTime);
    } else when.append(el("span", "Time"), el("span", "TBA", "clock"));
    body.appendChild(when);
  }
  // User 2026-12-07: many students never knew a card opens the match page (the score there is instant; here it can
  // be ~20 s old). A live card ends with a clear blue strip, a finished one with a quieter link; a coming match
  // keeps its small arrow. Valorant / BGMI (no score, only a YouTube link) say "watch" instead.
  const cta = m.status === "live" ? (!m.scoreA && !m.scoreB && m.headline ? "Tap to watch live" : "Tap for live score")
            : m.status === "finished" ? "See full score card" : "";
  if (cta) {
    a.appendChild(body);
    const go = el("div", undefined, "go " + m.status);
    go.append(el("span", cta), icon("chevron", "goarrow"));
    a.appendChild(go);
    return a;
  }
  if (!plain) body.appendChild(icon("chevron", "chev"));
  a.appendChild(body);
  return a;
}

// ---------- one sport card (home view, 2 per row on a phone, 3 on a laptop) ----------
// User 2026-12-06: ONLY the big colorful icon and the sport's name, centered; no other text. While a match of
// the sport is live: a small red LIVE badge on the corner (small: the eye sees the name first).
function sportTile(s, live) {
  const a = el("a", undefined, "sport" + (live ? " haslive" : ""));
  a.href = "#" + s.slug;
  a.dataset.sport = s.slug;            // its color (home.css)
  const box = el("span", undefined, "sbox");
  box.appendChild(sportIcon(s.slug, "sicon"));
  a.append(box, el("span", s.name, "sname"));
  if (live) a.appendChild(el("span", "LIVE", "badge live corner"));
  return a;
}

// The matches of the open sport, every category together (no category chips since 2026-12-03: each card
// says its category, e.g. "Cricket (Boys)"; an old link "#cricket/live/girls" simply shows all).
function visible() {
  return home.matches.filter((m) => H.sportOf(m) === route.sport);
}

// Table tennis (user 2026-12-30): the first thing a student reads, on both tabs: no live score, and where to look.
function noLiveBox(name) {
  const box = el("div", undefined, "nolive");
  box.appendChild(el("strong", name + " has no live score"));
  const line = (text, tab, label) => {
    const p = el("p", text);
    const a = el("a", label);
    a.href = H.routeHash({ sport: route.sport, tab, cat: "" });
    p.appendChild(a);
    return p;
  };
  box.append(el("p", "We show only the final result, after the match."),
    line("Upcoming matches: see ", "schedule", "Schedule"), line("Scores and winners: see ", "results", "Results"));
  return box;
}

// Table tennis and badminton have many matches in a day: search by team or player (user 2026-12-31). The words stay when the
// student changes the tab, and are cleared on another sport page.
let query = "";
function searchBox(hint) {
  const box = el("div", undefined, "search");
  const input = el("input");
  input.type = "search";
  input.id = "search";
  input.placeholder = hint;
  input.setAttribute("aria-label", hint);
  input.autocomplete = "off";
  input.spellcheck = false;
  input.maxLength = 60;
  input.enterKeyHint = "search";
  input.value = query;
  input.addEventListener("input", () => { query = input.value; render(); });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });    // closes the phone's keyboard
  box.appendChild(input);
  return box;
}

// The whole page of a sport with only a link (user 2026-12-26): one sentence and one button to the other site.
// url "" = the admin has not set the link yet.
function linkBox(kind, url) {
  const box = el("div", undefined, "linkbox");
  box.appendChild(el("p", url ? kind.text : "The link will come soon."));
  if (url) {
    const a = el("a", kind.button, "linkbtn");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    box.appendChild(a);
  }
  return box;
}

// What the short column names mean, in one small box above the tables (user 2026-12-26). The points come from the server.
// format: only badminton, team against team (user 2026-12-29; TEAM_FORMATS in pointsTables.js), else undefined.
function pointsGuide(points, format) {
  const pts = (n) => " = " + n + (n === 1 ? " point" : " points");
  const list = el("dl", undefined, "guide");
  for (const [short, text] of format ? [
    ["P", "Matches played" + (format.doubles ? " (singles + doubles)" : "")],
    ["S", "Singles won"],
    ...(format.doubles ? [["Db", "Doubles won"]] : []),       // faculty: only singles, no Db column
    ["Pts", "Total points"],
  ] : [                                               // same order as the columns of the table
    ["P", "Played"],
    ["W", "Won" + pts(points.win)],
    ["L", "Lost" + pts(points.loss)],
    ["D", "Draw" + pts(points.draw)],
    ["Pts", "Total points"],
  ]) {
    const item = el("div");
    item.append(el("dt", short), el("dd", text));
    list.appendChild(item);
  }
  return list;
}

// Badminton: how a team gets its points, in one line under the guide
function formatRule(points, f) {
  const kinds = f.doubles ? ": " + f.singles + " singles and " + f.doubles + (f.doubles === 1 ? " double" : " doubles") : ", all singles";
  return el("p", "Two teams play up to " + (f.singles + f.doubles) + " matches" + kinds + ". The first team to win "
    + f.need + " gets " + points.win + " points, the other team " + points.loss + ".", "rule");
}

// One button per category (Boys, Girls, ...) above the table: 17 teams each, so only one table at a time.
function categoryChips(cats, chosen) {
  const nav = el("nav", undefined, "chips");
  nav.setAttribute("aria-label", "Category");
  for (const c of cats) {
    const a = el("a", c.name);
    a.href = H.routeHash({ sport: route.sport, tab: "points", cat: c.slug });
    if (c.slug === chosen) a.setAttribute("aria-current", "true");
    nav.appendChild(a);
  }
  return nav;
}

// Medals come from the admin only (user 2027-01-01); they do not change the order of the table.
const MEDALS = { gold: ["🥇", "Gold medal"], silver: ["🥈", "Silver medal"], bronze: ["🥉", "Bronze medal"] };

function renderTable(c) {
  const wrap = el("div");
  wrap.appendChild(el("h2", c.name, "comp"));
  const t = el("table");
  const head = el("tr");
  const cols = c.format ? ["Team", "P", "S", ...(c.format.doubles ? ["Db"] : []), "Pts"] : ["Team", "P", "W", "L", "D", "Pts"];      // score difference: not shown (user 2026-12-26), it still decides the order of equal teams
  cols.forEach((h, i) => head.appendChild(el("th", h, i === 0 ? "team" : "")));
  t.appendChild(head);
  c.rows.forEach((r) => {
    const tr = el("tr");
    const team = el("td", r.team, "team");
    if (MEDALS[r.medal]) {
      const [sign, label] = MEDALS[r.medal];
      const medal = el("span", sign, "medal");
      medal.setAttribute("role", "img");
      medal.setAttribute("aria-label", label);
      medal.title = label;
      team.prepend(medal);
    }
    tr.appendChild(team);
    (c.format ? [r.played, r.singles, ...(c.format.doubles ? [r.doubles] : [])] : [r.played, r.won, r.lost, r.drawn]).forEach((v) => tr.appendChild(el("td", String(v))));
    tr.appendChild(el("td", String(r.points), "pts"));
    t.appendChild(tr);
  });
  wrap.appendChild(t);
  return wrap;
}

// ---------- keyed update: touch only what changed ----------
// Every element in the list has a KEY (which thing it is: "card:<match id>", "h:<heading>", ...) and a
// SIGNATURE (what it shows; for a card HomeLogic.cardSignature). On each render:
//   same key, same signature as last time -> the SAME element stays, untouched;
//   same key, new signature               -> the same element gets the new content (in place); a card flashes;
//   new key -> a new element;  a key not used any more -> its element is removed.
// Keeping the elements keeps keyboard focus and a screen reader's place; rebuilding the list lost both.
let shown = new Map();           // key -> { sig, node } of the last render
let next = null;                 // the same, filled by the render in progress

// A flash is over (or stopped): take "changed" away, so moving the card later does not flash it again.
// The "stopped" event of an OLD flash arrives a moment AFTER a new flash started (a card that changed twice
// quickly): so only remove the class when no animation is running on the card any more.
function endFlash(x) {
  if (x.target.getAnimations().length === 0) x.target.classList.remove("changed");
}

function keep(key, sig, build, flash) {
  while (next.has(key)) key += "+";              // the same key twice in one list: keep them apart
  const old = shown.get(key);
  let node;
  if (old && old.sig === sig) {
    node = old.node;
  } else if (old) {
    node = old.node;
    const fresh = build();
    node.className = fresh.className;            // also takes away an old "changed"
    if (fresh.hasAttribute("href")) node.setAttribute("href", fresh.getAttribute("href"));
    else node.removeAttribute("href");
    node.replaceChildren(...fresh.childNodes);
    if (flash) {
      void node.offsetWidth;                     // the browser must see the class gone, or the flash would not play again
      node.classList.add("changed");
    }
  } else {
    node = build();
    if (flash) {                                 // once per card: take "changed" away when its flash is over
      node.addEventListener("animationend", endFlash);
      node.addEventListener("animationcancel", endFlash);
    }
  }
  next.set(key, { sig, node });
  return node;
}

function skeletonCard() {
  const d = el("div", undefined, "card skeleton");
  d.setAttribute("aria-hidden", "true");         // only a shape: nothing for a screen reader to read
  d.append(el("div", undefined, "bone short"), el("div", undefined, "bone long"), el("div", undefined, "bone"));
  return d;
}

// Put exactly `nodes` into `box`, in this order, moving as few elements as possible.
function setChildren(box, nodes) {
  const wanted = new Set(nodes);
  for (const c of [...box.children]) if (!wanted.has(c)) c.remove();
  let at = box.firstElementChild;
  for (const n of nodes) {
    if (n === at) at = at.nextElementSibling;    // already in the right place: do not touch it
    else box.insertBefore(n, at);
  }
}

// ---------- the header of each view ----------
function renderHeader() {
  const sport = route.sport ? H.findSport(route.sport) : null;
  document.body.className = sport ? "view-sport" : "view-home";
  $("homeHead").hidden = !!sport;
  $("sportHead").hidden = !sport;
  $("tabs").hidden = !sport || !!H.linkKind(sport.slug);       // a sport with only a link has no tabs
  if (!sport) {
    document.title = "Spoural – CHARUSAT Sports Live Scores";   // same as <title> in index.html (Google reads it)
    return;
  }
  document.title = sport.name + " – Spoural";
  if ($("sportName").textContent !== sport.name) {
    $("sportName").textContent = sport.name;
    $("sportHead").dataset.sport = sport.slug;     // the sport's color (home.css)
    $("sportArt").replaceChildren(sportIcon(sport.slug));
  }

  // the chosen tab has aria-current (look and screen reader always agree)
  document.querySelectorAll("#tabs a").forEach((a) => {
    a.hidden = !H.tabsOf(route.sport).includes(a.dataset.tab);    // table tennis: only Schedule and Results
    a.href = H.routeHash({ sport: route.sport, tab: a.dataset.tab, cat: "" });
    if (a.dataset.tab === route.tab) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

function render() {
  renderHeader();
  next = new Map();
  const nodes = [];
  const message = (text) => nodes.push(keep("msg:" + text, text, () => el("p", text, "empty")));
  // a heading with an optional mark in front: "dot" (red, live) or an icon name
  const heading = (text, mark) => nodes.push(keep("h:" + text, text + "|" + (mark || ""), () => {
    const h = el("h2", undefined, "day" + (mark ? " sec" : ""));
    if (mark === "dot") h.appendChild(el("span", undefined, "dot"));
    else if (mark) h.appendChild(icon(mark));
    h.appendChild(document.createTextNode(text));
    return h;
  }));
  const matchCard = (m) => nodes.push(keep("card:" + m.id, H.cardSignature(m), () => card(m), true));

  (function fill() {
    // ----- home view: one card per sport -----
    if (!route.sport) {
      const counts = loaded ? H.sportCounts(home.matches, Date.now()) : null;
      const list = H.SPORTS.slice();
      if (counts && counts.other.total > 0) list.push(H.OTHER);   // only when a match fits no other sport
      if (!loaded && failed) message("Cannot load the scores. Trying again...");
      if (!loaded) nodes.push(keep("loading", "", () => el("p", "Loading...", "sr-only")));

      nodes.push(keep("allhead", "", () => {
        const d = el("div", undefined, "secthead");
        d.appendChild(el("h2", "All Sports"));
        return d;
      }));
      list.forEach((s) => {
        const live = !!(counts && counts[s.slug].live > 0) && !H.linkKind(s.slug);   // scored elsewhere: never LIVE here
        nodes.push(keep("sport:" + s.slug, String(live), () => sportTile(s, live)));
      });
      return;
    }

    // ----- a sport with only a link -----
    const kind = H.linkKind(route.sport);
    if (kind) {
      if (!loaded) {
        message(failed ? "Cannot load the link. Trying again..." : "Loading...");
        return;
      }
      const url = H.checkLink(route.sport, (home.links || {})[route.sport]).url || "";
      nodes.push(keep("link:" + route.sport, url, () => linkBox(kind, url)));
      return;
    }

    // ----- sport view -----
    if (H.resultOnly(route.sport)) nodes.push(keep("nolive", "", () => noLiveBox(H.findSport(route.sport).name)));
    if (!loaded && failed) {
      message("Cannot load the scores. Trying again...");
      return;
    }
    if (!loaded) {               // first answer on its way: 3 grey card shapes; screen readers hear "Loading..."
      nodes.push(keep("loading", "", () => el("p", "Loading...", "sr-only")));
      for (let i = 0; i < 3; i++) nodes.push(keep("skeleton:" + i, "", skeletonCard));
      return;
    }
    let list = visible();
    const hint = H.searchHint(route.sport);
    let none = (text) => text;                             // the words of an empty list
    if (hint && list.length && route.tab !== "points") {
      nodes.push(keep("search:" + route.sport, "", () => searchBox(hint)));
      list = list.filter((m) => H.matchesSearch(m, query));
      if (query.trim()) none = (text, searched) => searched + ' for "' + query.trim() + '".';
      if (!list.length) { message('No match found for "' + query.trim() + '".'); return; }
    }

    if (route.tab === "live") {
      const live = list.filter((m) => m.status === "live");
      const soon = list.filter((m) => m.status === "soon");   // time has come, scorer not begun yet
      const coming = list.filter((m) => m.status === "upcoming").slice(0, 5);
      heading("Live Now · " + live.length, "dot");
      if (live.length === 0) message(none("No match is live right now.", "No live match"));
      else live.forEach(matchCard);
      if (soon.length) {
        heading("Starting Soon", "calendar");
        soon.forEach(matchCard);
      }
      if (coming.length) {
        heading("Coming Up", "calendar");
        coming.forEach(matchCard);
      }
    } else if (route.tab === "schedule") {
      // only matches still to come; live ones are on the Live tab, finished ones on the Results tab
      // (a sport without a Live tab shows everything that is not finished here, so no match is ever missing)
      const noLive = !H.tabsOf(route.sport).includes("live");
      const ahead = list.filter((m) => m.status === "upcoming" || m.status === "soon" || (noLive && m.status === "live"));
      if (ahead.length === 0) message(none("No upcoming matches.", "No upcoming match"));
      let lastDay = null;
      ahead.forEach((m) => {
        const day = fmtDay(m.startTime);
        if (day !== lastDay) { heading(day); lastDay = day; }
        matchCard(m);
      });
    } else if (route.tab === "results") {
      const done = list.filter((m) => m.status === "finished").reverse();
      if (done.length === 0) message(none("No results yet.", "No result yet"));
      done.forEach(matchCard);
    } else {
      if (!standingsLoaded) {    // not arrived yet: say "loading", not "no matches" (that would be wrong)
        message(failed ? "Cannot load the points table. Trying again..." : "Loading the points table...");
        return;
      }
      let tables = standings.competitions.filter((x) => x.sport === route.sport);
      // a sport with its own page: only the chosen category (none or a wrong one in the address = the first one);
      // "Other" has different sports together: show all its tables
      if (route.sport !== H.OTHER.slug) {
        const cats = H.CATEGORIES.filter((c) => tables.some((x) => H.categoryOf(x.name) === c.slug));
        const chosen = cats.some((c) => c.slug === route.cat) ? route.cat : cats.length ? cats[0].slug : "";
        if (cats.length > 1) nodes.push(keep("chips", chosen + "|" + cats.map((c) => c.slug), () => categoryChips(cats, chosen)));
        tables = tables.filter((x) => H.categoryOf(x.name) === chosen);
      }
      if (tables.length === 0) message("The points table comes with the first match of this sport.");
      if (tables.length && standings.points) {
        const format = tables[0].format;           // a sport with a format shows one table at a time
        const sig = JSON.stringify([standings.points, format]);
        nodes.push(keep("points-guide", sig, () => pointsGuide(standings.points, format)));
        if (format) nodes.push(keep("points-rule", sig, () => formatRule(standings.points, format)));
      }
      tables.forEach((x) => nodes.push(keep("table:" + x.name, JSON.stringify(x), () => renderTable(x))));
    }
  })();

  setChildren($("list"), nodes);
  shown = next;
}

// One request at a time. On a slow network a reply can take longer than 10 s; without this,
// requests pile up and an OLD reply that arrives last would put old scores back on the screen.
let busy = false;
let failures = 0;                // errors in a row (0 = the last request worked)
let timer = null;                // the next planned refresh

// Plan the next refresh. The wait comes from HomeLogic.nextDelay (public/js/home-logic.js, tested in test.js):
// 15 s while a match is live, 60 s when nothing is, 15-30-60 s after errors, each +-20 % random spread.
// A hidden tab sends nothing but keeps planning (so polling never stops for good, even on a phone that
// does not send "visibilitychange" after a pause); coming back to the tab refreshes at once (below).
function schedule() {
  clearTimeout(timer);
  // a match "starting soon" also counts: it can turn LIVE any moment, so ask every 15 s, not 60 s
  const anyLive = home.matches.some((m) => m.status === "live" || m.status === "soon");
  const wait = H.nextDelay(failures, anyLive, Math.random());
  timer = setTimeout(() => { if (document.visibilityState === "hidden") schedule(); else refresh(); }, wait);
}

async function refresh() {
  if (busy) return;              // a request is still running: it plans the next one when it ends
  busy = true;
  try {
    const r = await fetch("/api/home", { cache: "no-cache" });
    if (!r.ok) throw new Error("bad status " + r.status);
    home = await r.json();
    if (route.tab === "points" && route.sport) {
      const s = await fetch("/api/standings", { cache: "no-cache" });
      if (s.ok) { standings = await s.json(); standingsLoaded = true; }
    }
    loaded = true;
    failed = false;
    failures = 0;
    $("note").textContent = "";
  } catch (e) {
    failed = true;
    failures++;
    $("note").textContent = loaded ? "Connection problem. Showing the last scores." : "";
  } finally {
    busy = false;                // always, after success AND after an error, or the page would never ask again
  }
  render();
  restoreScroll();               // once, after the first real cards are on screen
  schedule();
}

// Show what the address says. Called on "hashchange" (the phone's Back / Forward, a typed address) and by go().
function onRoute() {
  const r = H.parseRoute(location.hash);
  const viewChanged = r.sport !== route.sport;
  if (r.sport === route.sport && r.tab === route.tab && r.cat === route.cat) return;
  route = r;
  if (viewChanged) query = "";
  render();
  if (viewChanged) window.scrollTo(0, 0);        // a new page for the eye: start at its top
  if (r.tab === "points" && r.sport) refresh();
}
window.addEventListener("hashchange", onRoute);

// ---------- the phone's Back (user 2026-12-06) ----------
// Back must go: match page -> its sport page (the tab the student was on) -> all sports -> out of the site.
// So the browser history holds at most 2 steps of ours: "all sports" and ONE sport page under it.
//   - a sport card ADDS a step (marked fromHome)
//   - a tab (Live / Schedule / Results / Points) or a category button REPLACES the step: Back never walks through old tabs
//   - "‹ Sports" = the phone's Back (no new step)
//   - a sport page opened straight (QR code, shared link, the match page's back pill) puts "all sports" under
//     itself first, so Back still goes to all sports and then out
function go(hash, add) {
  if (add) history.pushState({ fromHome: true }, "", hash);
  else history.replaceState(history.state, "", hash);       // pushState/replaceState send no "hashchange":
  onRoute();                                                // so we show the new view ourselves
}
if (route.sport && !(history.state && history.state.fromHome)) {
  const here = location.hash;
  history.replaceState(null, "", "#");
  history.pushState({ fromHome: true }, "", here);
}
document.addEventListener("click", (e) => {
  // a new tab / window (Ctrl, Shift, middle click...) works as a normal link
  if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest && e.target.closest("a.sport, #tabs a, .nolive a, .chips a, #sportHead a.back");
  if (!a) return;
  e.preventDefault();
  if (a.classList.contains("back")) {
    if (history.state && history.state.fromHome) history.back();   // "all sports" is the step under us
    else go("#", false);
  } else if (a.classList.contains("sport")) go(a.getAttribute("href"), true);
  else go(a.getAttribute("href"), false);
});

// ---------- scroll position when coming back from a match page ("← Back" or the phone's Back button) ----------
// The browser's own scroll restore runs before our cards exist (they come after /api/home), so it often
// lands at the top. So: remember the position per address when leaving, put it back after the first render.
const SCROLL_KEY = "homeScroll:";
window.addEventListener("pagehide", () => {
  try { sessionStorage.setItem(SCROLL_KEY + location.hash, String(Math.round(window.scrollY))); } catch (e) { /* private mode: no restore */ }
});
let scrollRestored = false;
function restoreScroll() {
  if (scrollRestored || !loaded) return;
  scrollRestored = true;
  try {
    const y = Number(sessionStorage.getItem(SCROLL_KEY + location.hash));
    sessionStorage.removeItem(SCROLL_KEY + location.hash);       // only once: a later normal visit starts at the top
    if (y > 0) window.scrollTo(0, y);
  } catch (e) { /* private mode: no restore */ }
}
if ("scrollRestoration" in history) history.scrollRestoration = "manual";   // we do it ourselves (above)
// Page kept in the browser's memory (back/forward cache): its scroll position is still right, but the scores
// may be old: ask at once.
window.addEventListener("pageshow", (e) => { if (e.persisted) refresh(); });

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refresh(); });
window.addEventListener("online", () => refresh());   // the phone's network is back: do not wait up to 60 s
render();
refresh();
