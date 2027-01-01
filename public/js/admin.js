// Admin page logic (was the inline <script> in admin.html; moved out so a CSP can forbid inline code).
// A plain script, not a module: its functions stay global, as before. Loaded at the end of <body>.
const $ = (id) => document.getElementById(id);
const SKEY = "admin-session";
let session = JSON.parse(localStorage.getItem(SKEY) || "null");
let overview = { matches: [], users: [], teams: [], competitions: [] };
let editingId = null;

const SPORT_NAMES = { cricket: "Cricket", table_tennis: "Table Tennis", volleyball: "Volleyball", basketball: "Basketball", kabaddi: "Kabaddi", football: "Football", handball: "Handball", frisbee: "Frisbee", tug_of_war: "Tug of War", badminton: "Badminton", pickleball: "Pickleball", valorant: "Valorant", bgmi: "BGMI", simple: "Other sport" };
// live stream only (no scorer, no score): the form asks for a YouTube link instead of scorers
const STREAM_SPORTS = ["valorant", "bgmi"];
const isStream = (sport) => STREAM_SPORTS.includes(sport);

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text !== undefined && text !== null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

// ---------- talking to the server ----------
async function api(method, path, body) {
  const r = await fetch("/api/admin" + path, {
    method,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = {};
  try { data = await r.json(); } catch (e) { /* no body */ }
  if (r.status === 401 || r.status === 403) { logout("Session expired. Please log in again."); throw new Error("login required"); }
  if (!r.ok) throw new Error(data.error || "request failed");
  return data;
}

// ---------- login ----------
async function login() {
  $("loginErr").textContent = "";
  try {
    const r = await fetch("/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: $("u").value.trim(), password: $("p").value }),
    });
    const data = await r.json();
    if (!r.ok) { $("loginErr").textContent = data.error || "login failed"; return; }
    if (data.role !== "admin") { $("loginErr").textContent = "This page is for admins only."; return; }
    session = { token: data.token, username: data.username };
    localStorage.setItem(SKEY, JSON.stringify(session));
    $("p").value = "";
    start();
  } catch (e) {
    $("loginErr").textContent = "Cannot reach the server";
  }
}

function logout(message) {
  localStorage.removeItem(SKEY);
  session = null;
  stopViewers();
  showViewers();
  closeHistory();
  $("app").style.display = "none";
  $("loginBox").style.display = "block";
  $("loginErr").textContent = typeof message === "string" ? message : "";
}

function start() {
  $("loginBox").style.display = "none";
  $("app").style.display = "block";
  $("who").textContent = session.username;
  showTab("matches");
  load();
  startViewers();
}

async function load() {
  try {
    overview = await api("GET", "/overview");
    $("pageErr").textContent = "";
    renderAll();
  } catch (e) {
    if (session) $("pageErr").textContent = "Could not load: " + e.message;
  }
}

function showTab(t) {
  $("matchesTab").style.display = t === "matches" ? "block" : "none";
  $("scorersTab").style.display = t === "scorers" ? "block" : "none";
  $("pointsTab").style.display = t === "points" ? "block" : "none";
  $("tabMatches").className = t === "matches" ? "on" : "";
  $("tabScorers").className = t === "scorers" ? "on" : "";
  $("tabPoints").className = t === "points" ? "on" : "";
  $("linksTab").style.display = t === "links" ? "block" : "none";
  $("tabLinks").className = t === "links" ? "on" : "";
  if (t === "points") loadPoints();
  if (t === "links") loadLinks();
}

// ---------- showing the data ----------
const timeFmt = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };

function renderAll() {
  renderMatches();
  renderScorers();
  fillTeamList();
  fillList("compList", overview.competitions);
}

// The names offered for Team A / Team B: faculty has its own teams.
const isFacultyCat = (cat) => cat === "male_faculty" || cat === "female_faculty";
function fillTeamList() {
  fillList("teamList", (isFacultyCat($("fCat").value) ? overview.facultyTeams : overview.teams) || []);
}

function fillList(id, values) {
  const box = $(id);
  box.innerHTML = "";
  for (const v of values) {
    const o = document.createElement("option");
    o.value = v;
    box.appendChild(o);
  }
}

function renderMatches() {
  const box = $("matchList");
  box.textContent = "";
  if (overview.matches.length === 0) box.appendChild(el("p", "No matches yet. Press + New match.", "small"));
  for (const m of overview.matches) {
    const row = el("div", undefined, "row");
    row.appendChild(el("div", m.name, "title"));
    const bits = [SPORT_NAMES[m.sport] || m.sport];
    if (m.category && overview.categories) bits.push(overview.categories[m.category] || m.category);
    if (m.competition) bits.push(m.competition);
    if (m.stage !== "group") bits.push((overview.stages && overview.stages[m.stage]) || m.stage);
    if (m.sport === "cricket" && m.config) bits.push(m.config.overs + " overs");
    if (m.sport === "basketball" && m.config) bits.push("4 x " + m.config.quarterMinutes + " min");
    if (m.sport === "kabaddi" && m.config) bits.push("2 x " + m.config.halfMinutes + " min");
    if (m.sport === "football" && m.config) bits.push(m.config.players + "-a-side, 2 x " + m.config.halfMinutes + " min");
    if (m.sport === "handball" && m.config) bits.push("2 x " + m.config.halfMinutes + " min");
    if (m.sport === "frisbee" && m.config) bits.push("game to " + m.config.cap);
    if (m.config && m.config.doubles === true) bits.push("Doubles");
    if (m.config && m.config.team === true) bits.push("Team match");
    if (m.practice) bits.push("PRACTICE");
    if (m.teamA) bits.push(m.teamA + " vs " + m.teamB);
    if (m.startTime) bits.push(new Date(m.startTime).toLocaleString([], timeFmt));
    if (m.venue) bits.push(m.venue);
    row.appendChild(el("div", bits.join(" \u00b7 "), "small"));
    if (isStream(m.sport)) {
      // no scorer: LIVE by the clock; the link is shown as text (not a link) so the admin can check it
      row.appendChild(el("div", "Live stream: " + (m.streamUrl || "no link"), "small"));
      row.appendChild(el("div", "No scorer needed. LIVE from the start time until you delete this match.", "small"));
    } else {
      if (m.scorers.length) row.appendChild(el("div", "Scorers: " + m.scorers.join(", "), "small"));
      else row.appendChild(el("div", "No scorer assigned", "small warn"));
      row.appendChild(el("div", m.events === 0 ? "Not started" : m.events + " scoring actions", "small"));
    }
    if (m.teamProblem) row.appendChild(el("div", "Does not count in the points table: " + m.teamProblem, "small warn"));
    const watching = el("div", "", "small viewers");               // filled by showViewers()
    watching.dataset.match = m.id;
    row.appendChild(watching);

    const actions = el("div", undefined, "actions");
    const edit = el("button", "Edit");
    edit.onclick = () => openForm(m);
    const del = el("button", "Delete", "danger");
    del.onclick = () => deleteMatch(m);
    actions.appendChild(edit);
    if (m.events > 0) {
      const hist = el("button", "History");
      hist.onclick = () => openHistory(m);
      actions.appendChild(hist);
    }
    actions.appendChild(del);
    row.appendChild(actions);
    box.appendChild(row);
  }
  showViewers();                                                   // the new rows get the last known counts
}

// ---------- live viewer count ----------
// Every 15 s (only while logged in and this tab is visible) ask how many student phones have a match page open.
// The home page is not counted (it has no live connection); Cloudflare Web Analytics shows visits.
let viewers = null;                                                // last answer: { total, matches: { id: n } }
let viewersTimer = null;
let viewersFailed = false;

async function loadViewers() {
  if (!session || document.hidden) return;
  try {
    viewers = await api("GET", "/viewers");
    viewersFailed = false;
  } catch (e) {
    viewers = null;
    viewersFailed = true;
  }
  showViewers();
}

function showViewers() {
  const line = $("watching");
  if (!session) line.textContent = "";
  else if (!viewers) line.textContent = viewersFailed ? "Watching now: could not load" : "Watching now: ...";
  else line.textContent = "Watching now: " + viewers.total + (viewers.total === 1 ? " phone" : " phones") + " on match pages";
  for (const box of document.querySelectorAll(".viewers")) {
    const n = viewers ? viewers.matches[box.dataset.match] || 0 : 0;
    box.textContent = n ? n + " watching now" : "";
  }
}

function startViewers() {
  stopViewers();
  loadViewers();
  viewersTimer = setInterval(loadViewers, 15000);
}

function stopViewers() {
  clearInterval(viewersTimer);
  viewersTimer = null;
  viewers = null;
  viewersFailed = false;
}

function renderScorers() {
  const box = $("scorerList");
  box.textContent = "";
  const scorers = overview.users.filter((u) => u.role === "scorer");
  if (scorers.length === 0) box.appendChild(el("p", "No scorers yet.", "small"));
  for (const u of scorers) {
    const row = el("div", undefined, "row");
    row.appendChild(el("div", u.username, "title"));
    row.appendChild(el("div", (u.active ? "Active" : "Disabled") + " \u00b7 " + u.matches + " matches", u.active ? "small" : "small warn"));
    const actions = el("div", undefined, "actions");
    const reset = el("button", "New password");
    reset.onclick = () => resetPassword(u.username);
    const toggle = el("button", u.active ? "Disable" : "Enable", u.active ? "danger" : "");
    toggle.onclick = () => setActive(u.username, !u.active);
    const del = el("button", "Delete", "danger");
    del.onclick = () => deleteScorer(u);
    actions.appendChild(reset);
    actions.appendChild(toggle);
    actions.appendChild(del);
    row.appendChild(actions);
    box.appendChild(row);
  }
}

// ---------- the match form ----------
const pad = (n) => String(n).padStart(2, "0");
function toLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
}

function sportChanged() {
  const s = $("fSport").value;
  $("crGroup").style.display = s === "cricket" ? "block" : "none";
  $("ttGroup").style.display = s === "table_tennis" ? "block" : "none";
  $("vbGroup").style.display = s === "volleyball" ? "block" : "none";
  $("bbGroup").style.display = s === "basketball" ? "block" : "none";
  $("kbGroup").style.display = s === "kabaddi" ? "block" : "none";
  $("fbGroup").style.display = s === "football" ? "block" : "none";
  $("hbGroup").style.display = s === "handball" ? "block" : "none";
  $("frGroup").style.display = s === "frisbee" ? "block" : "none";
  $("twGroup").style.display = s === "tug_of_war" ? "block" : "none";
  $("bdGroup").style.display = s === "badminton" ? "block" : "none";
  $("pkGroup").style.display = s === "pickleball" ? "block" : "none";
  pickleballStages();
  // only badminton: Team match, Singles or Doubles (same scoring)
  const canDouble = s === "badminton";
  $("dbGroup").style.display = canDouble ? "block" : "none";
  // table tennis and badminton SINGLES are one player against one player: "Name (Institute)" in the two boxes; doubles: team names
  const bd = s === "table_tennis" || (s === "badminton" && $("fDoubles").value === "false");
  $("lblTeamA").textContent = bd ? "Player A (name + institute)" : "Team A";
  $("lblTeamB").textContent = bd ? "Player B (name + institute)" : "Team B";
  $("fTeamA").placeholder = bd ? "e.g. Rahul (CE-CSPIT)" : "e.g. CE-CSPIT";
  $("fTeamB").placeholder = bd ? "e.g. Amit (IT-DEPSTAR)" : "e.g. IT-DEPSTAR";
  if (s === "pickleball") {                              // a team name (the scorer types the player) or the player's own name
    for (const t of ["A", "B"]) $("lblTeam" + t).textContent = "Team " + t + " (team or player name)";
    $("fTeamA").placeholder = "e.g. CE-CSPIT or Rahul (CE-CSPIT)";
    $("fTeamB").placeholder = "e.g. IT-DEPSTAR or Amit (IT-DEPSTAR)";
  }
  $("streamGroup").style.display = isStream(s) ? "block" : "none";
  $("scorerGroup").style.display = isStream(s) ? "none" : "block";
  showStreamHint();
  showLinkNote();
}

// Shooting Volleyball = sport Volleyball with this name in the Competition box (the server knows it by that name).
const SHOOTING = "Shooting Volleyball";
const isShooting = () => $("fSport").value === "volleyball" && $("fShoot").value === "true";
function shootingChanged() {
  if (isShooting()) { $("fComp").value = SHOOTING; $("fCat").value = "male_faculty"; }
  else if ($("fComp").value === SHOOTING) $("fComp").value = "";
  pickleballStages();
  fillCollegeOvers();
  fillTeamList();
}

// Pickleball and Shooting Volleyball are knockout only: "Knockout round" (before the quarter final) instead of "Group". Every other sport: the
// normal list. An option that an old match of another sport brought in (openForm) has no data-pk and stays.
function pickleballStages() {
  const pk = $("fSport").value === "pickleball" || isShooting();
  const list = $("fStage");
  const find = (v) => [...list.options].find((o) => o.value === v);
  let ko = find("knockout");
  if (pk && !ko) {
    ko = document.createElement("option");
    ko.value = "knockout";
    ko.textContent = "Knockout round (before the Quarter Final)";
    ko.dataset.pk = "1";
    list.insertBefore(ko, find("quarter_final"));
  }
  if (pk && list.value === "group") list.value = "knockout";
  if (!pk && ko && ko.dataset.pk) {
    if (list.value === "knockout") list.value = "group";
    ko.remove();
  }
  find("group").disabled = pk;
}

// Pickleball: no Mix (the server refuses it).
function showPickleballHint() {
  const cat = $("fCat").value;
  const warn = cat === "mix";
  $("pkHint").textContent = warn ? "Pickleball is not for Mix" : "";
  $("pkHint").className = warn ? "small warn" : "small";
}

// Valorant / BGMI: only for Student Boys (the server refuses anything else)
function showStreamHint() {
  const cat = $("fCat").value;
  const warn = isStream($("fSport").value) && cat !== "" && cat !== "boys";
  $("streamHint").className = warn ? "small warn" : "small";
  $("streamHint").textContent = warn ? "Valorant and BGMI are only for Student Boys"
    : "No scorer and no score. Only for Student Boys.";
}

// Sports that students only see as a link: a match made here is not on the student page (user 2026-12-26).
function showLinkNote() {
  const sport = $("fSport").value;
  const byName = sport === "simple" && /^(chess|(box)?cricket)/.test($("fComp").value.toLowerCase().replace(/[^a-z0-9]/g, ""));
  $("linkNote").textContent = sport === "cricket" || isStream(sport) || byName
    ? "Students see only the link for this sport (Links tab). They do not see this match in the list." : "";
}

// Basketball: quarter length from the stage (college rule, the table comes from the server; not editable).
function showBasketballHint() {
  const cat = $("fCat").value;
  const minutes = (overview.basketballMinutes || {})[$("fStage").value];
  let hint = minutes ? "College rule: 4 quarters of " + minutes + " minutes (set from the stage)" : "";
  let warn = false;
  if (cat && cat !== "boys" && cat !== "girls") { hint = "Basketball is only for Student Boys and Student Girls"; warn = true; }
  $("bbHint").textContent = hint;
  $("bbHint").className = warn ? "small warn" : "small";
}

// Volleyball: 3rd-set points from the stage (college rule, the table comes from the server; not editable).
// A started match keeps the points it was made with, so show those instead.
function showVolleyballHint() {
  const m = editingId ? overview.matches.find((x) => x.id === editingId) : null;
  const deciding = m && m.sport === "volleyball" && m.events > 0 ? m.config.decidingPoints
    : (overview.volleyballDeciding || {})[$("fStage").value];
  const best = m && m.sport === "volleyball" && m.events > 0 ? m.config.bestOf : 3;
  const started = m && m.sport === "volleyball" && m.events > 0;
  const sets = started ? m.config.setPoints : isFacultyCat($("fCat").value) ? overview.volleyballFacultyPoints : 25;
  if (sets < 25) {
    $("vbHint").textContent = "College rule (faculty): best of " + best + " sets, every set to " + sets + ", win by 2";
    return;
  }
  $("vbHint").textContent = deciding
    ? "College rule: best of " + best + " sets, sets to 25, deciding set to " + deciding + ", win by 2" +
      (m && m.events > 0 ? "" : " (set from the stage)")
    : "";
}

// Kabaddi: half length from the category and the stage (college rule, the table comes from the server; not editable).
function showKabaddiHint() {
  const cat = $("fCat").value;
  const table = overview.kabaddiMinutes || {};
  const minutes = table[cat] ? table[cat][$("fStage").value] : null;
  let hint = minutes ? "College rule: 2 halves of " + minutes + " minutes (set from the category and stage)" : "";
  let warn = false;
  if (cat && cat !== "boys" && cat !== "girls") { hint = "Kabaddi is only for Student Boys and Student Girls"; warn = true; }
  $("kbHint").textContent = hint;
  $("kbHint").className = warn ? "small warn" : "small";
}

// Football: players and half length from the category (college rule, the table comes from the server; not editable).
function showFootballHint() {
  const cat = $("fCat").value;
  const f = (overview.footballFormat || {})[cat];
  let hint = f ? "College rule: " + f.players + "-a-side, 2 halves of " + f.minutes + " minutes (set from the category)" : "";
  let warn = false;
  if (cat && cat !== "boys" && cat !== "girls") { hint = "Football is only for Student Boys and Student Girls"; warn = true; }
  $("fbHint").textContent = hint;
  $("fbHint").className = warn ? "small warn" : "small";
}

// Handball: Boys and Girls only (the server refuses the others); 2 x 15 min for every stage (college rule 2).
function showHandballHint() {
  const cat = $("fCat").value;
  const warn = !!cat && cat !== "boys" && cat !== "girls";
  $("hbHint").textContent = warn ? "Handball is only for Student Boys and Student Girls" : "College rule: 2 halves of 15 minutes";
  $("hbHint").className = warn ? "small warn" : "small";
}

// Frisbee: Boys, Girls and Mix only (the server refuses the others).
function showFrisbeeHint() {
  const cat = $("fCat").value;
  const warn = !!cat && cat !== "boys" && cat !== "girls" && cat !== "mix";
  $("frHint").textContent = warn ? "Frisbee is only for Student Boys, Student Girls and Mix" : "College rule: point cap 11";
  $("frHint").className = warn ? "small warn" : "small";
}

// Table tennis: not for Mix (the server refuses it).
function showTableTennisHint() {
  const warn = $("fCat").value === "mix";
  $("ttHint").textContent = warn ? "Table tennis is not for Mix"
    : "One player against one player. No live score and no points table: the scorer types the points of every game after the match.";
  $("ttHint").className = warn ? "small warn" : "small";
}

// Badminton: every category; Mix only for doubles (the server refuses Mix singles).
function showBadmintonHint() {
  const cat = $("fCat").value, kind = $("fDoubles").value;
  const warn = cat === "mix" && kind !== "true";
  const plan = { boys: "5 matches: single, single, double, single, double. The first team to win 3 wins.",
    girls: "3 matches: single, double, single. The first team to win 2 wins.",
    male_faculty: "3 single matches. The first team to win 2 wins.", female_faculty: "3 single matches. The first team to win 2 wins." }[cat];
  $("tieHint").textContent = kind !== "team" ? "" : plan ? "Inside this one match: " + plan : "Choose the category: it decides how many matches are inside.";
  $("bdHint").textContent = warn ? "Badminton Mix is only for doubles: choose One doubles match, or another category"
    : isFacultyCat($("fCat").value) ? "College rule (faculty): best of 3 sets to 11. From 10-10 play goes on until the scorer ends the set." : "";
  $("bdHint").className = warn ? "small warn" : "small";
}

// College rule: the overs come from the category and the stage (the table comes from the server).
// Only fills the box when the admin changes sport, category or stage; the admin can still type another number.
function collegeRule() {
  const table = overview.collegeOvers || {};
  const cat = $("fCat").value;
  return table[cat] ? table[cat][$("fStage").value] || null : null;
}

function showOversHint() {
  const cat = $("fCat").value;
  const rule = collegeRule();
  let hint = "";
  if ($("fSport").value === "cricket") {
    if (rule) hint = "College rule: " + rule + " overs";
    else if (cat) hint = "Cricket is only for Student Boys, Student Girls and Male Faculty";
    // every cricket match (group too, since 2026-12-05): a tie goes to a Super Over
    if (rule || !cat) hint += (hint ? ". " : "") + "A tie goes to a Super Over";
  }
  $("oversHint").textContent = hint;
  $("oversHint").className = rule || !cat ? "small" : "small warn";
  showBasketballHint();
  showVolleyballHint();
  showKabaddiHint();
  showFootballHint();
  showHandballHint();
  showFrisbeeHint();
  showBadmintonHint();
  showPickleballHint();
  showTableTennisHint();
}

function fillCollegeOvers() {
  const rule = collegeRule();
  if (rule && $("fSport").value === "cricket" && !$("fOvers").disabled) $("fOvers").value = rule;
  showOversHint();
}

function openForm(m) {
  editingId = m ? m.id : null;
  $("formTitle").textContent = m ? "Edit match" : "New match";
  $("fErr").textContent = "";
  $("fSport").value = m ? m.sport : "cricket";
  $("fComp").value = m ? m.competition : "";
  $("fTeamA").value = m ? m.teamA : "";
  $("fTeamB").value = m ? m.teamB : "";
  $("fTime").value = m ? toLocalInput(m.startTime) : "";
  $("fVenue").value = m ? m.venue : "";
  $("fCat").value = m ? m.category || "" : "";
  $("fShoot").value = String(!!(m && m.sport === "volleyball" && m.competition === SHOOTING));
  fillTeamList();
  pickleballStages();                  // first: a pickleball match needs its "Knockout round" in the list
  // an old match can have stage "knockout", which the list no longer offers: add it so saving keeps it
  const stage = m ? m.stage : "group";
  if (![...$("fStage").options].some((o) => o.value === stage)) {
    const o = document.createElement("option");
    o.value = stage;
    o.textContent = (overview.stages && overview.stages[stage]) || stage;
    $("fStage").appendChild(o);
  }
  $("fStage").value = stage;
  $("fName").value = m ? m.name : "";
  $("fPractice").checked = !!(m && m.practice);
  $("fStream").value = m ? m.streamUrl || "" : "";
  const c = m && m.sport === "cricket" ? m.config : { overs: 12, players: 11, firstBatting: "A", freeHit: true };
  $("fOvers").value = c.overs;
  $("fPlayers").value = c.players;
  $("fFree").value = String(c.freeHit);
  $("fBest").value = String(m ? m.bestOf : 3);
  $("fFrCap").value = String(m && m.sport === "frisbee" ? m.config.cap : 11);
  $("fDoubles").value = !m || m.sport !== "badminton" || (m.config && m.config.team === true) ? "team" : String(!!(m.config && m.config.doubles === true));
  sportChanged();

  const locked = !!(m && m.events > 0);
  $("lockNote").style.display = locked ? "block" : "none";
  for (const id of ["fSport", "fOvers", "fPlayers", "fFree", "fBest", "fFrCap"]) $(id).disabled = locked;
  showOversHint();                     // an existing match keeps its saved overs; only the hint is shown

  const box = $("fScorers");
  box.textContent = "";
  const scorers = overview.users.filter((u) => u.role === "scorer");
  if (scorers.length === 0) box.appendChild(el("span", "No scorers yet. Create them in the Scorers tab.", "small"));
  for (const u of scorers) {
    const label = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.value = u.username;
    cb.checked = !!(m && m.scorers.includes(u.username));
    label.appendChild(cb);
    label.appendChild(document.createTextNode(" " + u.username + (u.active ? "" : " (disabled)")));
    box.appendChild(label);
  }
  $("formBox").style.display = "block";
  $("formBox").scrollIntoView && $("formBox").scrollIntoView({ block: "start" });
}

function closeForm() {
  $("formBox").style.display = "none";
  editingId = null;
}

function readForm() {
  const sport = $("fSport").value;
  const body = {
    sport,
    competition: $("fComp").value,
    category: $("fCat").value,
    stage: $("fStage").value,
    teamA: $("fTeamA").value,
    teamB: $("fTeamB").value,
    venue: $("fVenue").value,
    name: $("fName").value,
    practice: $("fPractice").checked,
    startTime: $("fTime").value ? new Date($("fTime").value).toISOString() : null,
    scorers: [...document.querySelectorAll("#fScorers input:checked")].map((c) => c.value),
  };
  if (sport === "cricket") {
    body.config = {
      overs: parseInt($("fOvers").value, 10),
      players: parseInt($("fPlayers").value, 10),
      // who bats first comes from the toss (recorded by the scorer); "A" is only the fallback for old matches.
      // An existing match keeps its saved value, so editing it never changes its settings.
      firstBatting: editingId ? (overview.matches.find((x) => x.id === editingId) || { config: {} }).config.firstBatting || "A" : "A",
      freeHit: $("fFree").value === "true",
    };
  }
  if (isStream(sport)) body.streamUrl = $("fStream").value.trim();
  if (sport === "table_tennis") body.bestOf = parseInt($("fBest").value, 10);
  if (sport === "frisbee") body.config = { cap: Number($("fFrCap").value) };
  if (sport === "badminton") {
    body.team = $("fDoubles").value === "team";
    body.doubles = $("fDoubles").value === "true";
  }
  return body;
}

async function saveForm() {
  $("fErr").textContent = "";
  $("fSave").disabled = true;
  try {
    const body = readForm();
    // a new match must have a category (old matches without one can still be edited)
    if (!editingId && !body.category) throw new Error("Choose a category");
    if (editingId) await api("PUT", "/matches/" + encodeURIComponent(editingId), body);
    else await api("POST", "/matches", body);
    closeForm();
    await load();
  } catch (e) {
    $("fErr").textContent = e.message;
  } finally {
    $("fSave").disabled = false;
  }
}

async function deleteMatch(m) {
  if (!confirm('Delete "' + m.name + '"?')) return;
  let body;
  if (m.events > 0) {
    const word = prompt("This match has " + m.events + " scoring actions. They will be deleted too.\nType DELETE to continue.");
    if (word !== "DELETE") return;
    body = { confirm: "DELETE" };
  }
  try {
    await api("DELETE", "/matches/" + encodeURIComponent(m.id), body);
    if (editingId === m.id) closeForm();
    if (historyMatch && historyMatch.id === m.id) closeHistory();
    await load();
  } catch (e) {
    $("pageErr").textContent = e.message;
  }
}

// ---------- points tables: automatic, plus the admin's corrections ----------
let points = { tables: [], notCounted: [] };
let ptEditing = null;                    // { table, row }: the team whose numbers are being corrected

async function loadPoints() {
  try {
    points = await api("GET", "/points");
    $("ptErr").textContent = "";
    renderPoints();
  } catch (e) {
    if (session) $("ptErr").textContent = "Could not load: " + e.message;
  }
}

function renderPoints() {
  const list = $("ptTable");
  const chosen = list.value;
  list.textContent = "";
  for (const t of points.tables) {
    const o = el("option", t.name);
    o.value = t.name;
    list.appendChild(o);
  }
  if (points.tables.some((t) => t.name === chosen)) list.value = chosen;
  const table = points.tables.find((t) => t.name === list.value);
  renderMedals(table);

  const box = $("ptRows");
  box.textContent = "";
  if (!table) box.appendChild(el("p", "No table yet. It comes with the first match of a sport (not the sports in the Links tab).", "small"));
  else {
    const t = el("table", undefined, "ptable");
    const head = el("tr");
    const f = table.format;                      // badminton: team against team (pointsTables.js); faculty has no doubles
    for (const h of f ? ["Team", "P", "S", ...(f.doubles ? ["Db"] : []), "Pts", "Diff", ""] : ["Team", "P", "W", "L", "D", "Pts", "Diff", ""]) head.appendChild(el("th", h));
    t.appendChild(head);
    for (const r of table.rows) {
      const tr = el("tr", undefined, r.correction ? "fixed" : "");
      const name = el("td", r.team);
      if (r.correction) {
        const c = r.correction;
        const parts = [["won", "W"], ["lost", "L"], ["drawn", "D"]].filter(([k]) => c[k]).map(([k, s]) => (c[k] > 0 ? "+" : "") + c[k] + " " + s);
        name.appendChild(el("div", "Corrected " + parts.join(", ") + " by " + c.by + ", " + new Date(c.at).toLocaleString([], timeFmt) + ": " + c.reason, "small"));
      }
      tr.appendChild(name);
      for (const v of f ? [r.played, r.singles, ...(f.doubles ? [r.doubles] : []), r.points, r.diff] : [r.played, r.won, r.lost, r.drawn, r.points, r.diff]) tr.appendChild(el("td", String(v)));
      const cell = el("td");
      const edit = el("button", "Edit");
      edit.setAttribute("aria-label", "Edit " + r.team);
      edit.onclick = () => openPointsForm(table, r);
      cell.appendChild(edit);
      if (r.correction) {
        const undo = el("button", "Remove");
        undo.setAttribute("aria-label", "Remove correction of " + r.team);
        undo.onclick = () => savePoints({ table: table.name, team: r.team, won: 0, lost: 0, drawn: 0 }, $("ptErr"));
        cell.appendChild(undo);
      }
      tr.appendChild(cell);
      t.appendChild(tr);
    }
    const wrap = el("div", undefined, "scroll");
    wrap.appendChild(t);
    box.appendChild(wrap);
  }

  const bad = $("ptProblems");
  bad.textContent = "";
  if (points.notCounted.length) {
    const b = el("div", undefined, "box");
    b.appendChild(el("h3", "Matches that do not count (fix them in Matches)"));
    for (const m of points.notCounted) b.appendChild(el("div", m.name + ": " + m.problem, "small warn"));
    bad.appendChild(b);
  }
}

// ---------- medals: only the admin sets them ----------
const MEDALS = [["gold", "mdGold"], ["silver", "mdSilver"], ["bronze", "mdBronze"]];

function renderMedals(table) {
  $("mdBox").style.display = table ? "" : "none";
  $("mdErr").textContent = "";
  if (!table) return;
  $("mdTitle").textContent = "Medals: " + table.name;
  const teams = table.rows.map((r) => r.team).sort((a, b) => a.localeCompare(b));
  for (const [medal, id] of MEDALS) {
    $(id).replaceChildren(...["", ...teams].map((team) => {
      const o = el("option", team || "None");
      o.value = team;
      return o;
    }));
    const has = table.rows.find((r) => r.medal === medal);
    $(id).value = has ? has.team : "";
  }
}

async function saveMedals() {
  const body = { table: $("ptTable").value };
  for (const [medal, id] of MEDALS) body[medal] = $(id).value;
  $("mdErr").textContent = "";
  $("mdSave").disabled = true;
  try {
    points = await api("PUT", "/medals", body);
    renderPoints();
    $("mdErr").textContent = "Saved";
  } catch (e) {
    $("mdErr").textContent = e.message;
  } finally {
    $("mdSave").disabled = false;
  }
}

function openPointsForm(table, row) {
  const f = table.format;
  ptEditing = { table: table.name, row, format: f };
  $("ptTitle").textContent = row.team + " in " + table.name;
  $("ptAuto").textContent = f ? "From the matches: " + row.auto.won + " team wins (first to win " + f.need + " matches against the other team)"
    : "From the matches: won " + row.auto.won + ", lost " + row.auto.lost + ", draw " + row.auto.drawn;
  // badminton: only the team wins can be corrected (2 points each); P, S and Db come from the matches
  $("ptWonLabel").textContent = f ? "Team wins" : "Won";
  $("ptLostBox").style.display = $("ptDrawnBox").style.display = f ? "none" : "";
  $("ptHint").textContent = f ? "Each team win is 2 points. " + (f.doubles ? "P, S and Db" : "P and S") + " always come from the matches: correct those in Matches."
    : "Played and points are worked out from these three.";
  $("ptWon").value = row.won;
  $("ptLost").value = row.lost;
  $("ptDrawn").value = row.drawn;
  $("ptReason").value = row.correction ? row.correction.reason : "";
  $("ptFormErr").textContent = "";
  $("ptForm").style.display = "block";
  $("ptForm").scrollIntoView({ block: "start" });
}

function closePointsForm() {
  $("ptForm").style.display = "none";
  ptEditing = null;
}

// Sends the DIFFERENCE to the automatic numbers this page showed: a match that ends at this moment is still added.
function submitPoints() {
  const { table, row, format } = ptEditing;
  const body = { table, team: row.team, reason: $("ptReason").value };
  for (const [k, id] of [["won", "ptWon"], ["lost", "ptLost"], ["drawn", "ptDrawn"]]) {
    if (format && k !== "won") { body[k] = 0; continue; }
    if (!/^\d+$/.test($(id).value.trim())) { $("ptFormErr").textContent = "Type whole numbers, 0 or more"; return; }
    body[k] = Number($(id).value) - row.auto[k];
  }
  savePoints(body, $("ptFormErr"));
}

async function savePoints(body, errBox) {
  errBox.textContent = "";
  $("ptSave").disabled = true;
  try {
    points = await api("PUT", "/points", body);
    closePointsForm();
    renderPoints();
  } catch (e) {
    errBox.textContent = e.message;
  } finally {
    $("ptSave").disabled = false;
  }
}

// ---------- links: the sports students only see as one link ----------
async function loadLinks() {
  try {
    renderLinks((await api("GET", "/links")).links);
    $("lkErr").textContent = "";
  } catch (e) {
    if (session) $("lkErr").textContent = "Could not load: " + e.message;
  }
}

function renderLinks(links) {
  $("lkRows").replaceChildren(...links.map(linkRow));
}

// One box with its own Save: saving one sport never touches what is typed in another box.
function linkRow(k) {
  const row = el("div", undefined, "row");
  const label = el("label", k.name);
  const input = el("input", undefined, "wide");
  input.id = "lk-" + k.sport;
  label.htmlFor = input.id;
  input.type = "url";
  input.maxLength = 500;
  input.placeholder = "https://...";
  input.autocapitalize = "none";
  input.spellcheck = false;
  input.value = k.url;
  const info = el("div", (k.url ? "Set by " + k.by + ", " + new Date(k.at).toLocaleString([], timeFmt) : "No link yet") +
    ". Allowed: " + k.site, "small");
  const err = el("div", undefined, "err");
  err.setAttribute("role", "status");
  const save = el("button", "Save", "primary");
  save.setAttribute("aria-label", "Save " + k.name);
  save.onclick = async () => {
    err.textContent = "";
    save.disabled = true;
    try {
      const { links } = await api("PUT", "/links", { sport: k.sport, url: input.value });
      const fresh = linkRow(links.find((x) => x.sport === k.sport));
      fresh.querySelector(".small").prepend("Saved. ");
      row.replaceWith(fresh);
    } catch (e) {
      err.textContent = e.message;
      save.disabled = false;
    }
  };
  const actions = el("div", undefined, "actions");
  actions.appendChild(save);
  if (k.url) {                                   // try it before students do
    const open = el("a", "Open the link");
    open.href = k.url;
    open.target = "_blank";
    open.rel = "noopener noreferrer";
    actions.appendChild(open);
  }
  row.append(label, input, info, err, actions);
  return row;
}

// ---------- score history of one match (read-only) ----------
let historyMatch = null;
const histFmt = { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" };
const clock = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

function openHistory(m) {
  historyMatch = { id: m.id, name: m.name };
  $("historyTitle").textContent = "History: " + m.name;
  $("historySummary").textContent = "Loading...";
  $("historyList").textContent = "";
  $("historyErr").textContent = "";
  $("historyBox").style.display = "block";
  $("historyBox").scrollIntoView && $("historyBox").scrollIntoView({ block: "start" });
  loadHistory();
}

function closeHistory() {
  $("historyBox").style.display = "none";
  $("historyList").textContent = "";
  historyMatch = null;
}

async function loadHistory() {
  if (!historyMatch) return;
  const asked = historyMatch.id;
  $("historyErr").textContent = "";
  $("historyRefresh").disabled = true;
  try {
    const h = await api("GET", "/matches/" + encodeURIComponent(asked) + "/history");
    if (!historyMatch || historyMatch.id !== asked) return;       // closed or another match opened meanwhile
    renderHistory(h);
    load();                                                        // keep the "N scoring actions" counts on the cards in step
  } catch (e) {
    $("historyErr").textContent = "Could not load the history: " + e.message;
  } finally {
    $("historyRefresh").disabled = false;
  }
}

function renderHistory(h) {
  const perScorer = {};
  let undone = 0;
  for (const r of h.rows) {
    perScorer[r.by] = (perScorer[r.by] || 0) + 1;
    if (r.undone) undone++;
  }
  const who = Object.entries(perScorer).sort((a, b) => b[1] - a[1]).map(([u, n]) => u + " " + n).join(", ");
  let summary = h.total + (h.total === 1 ? " action" : " actions");
  if (who) summary += " · " + who;
  summary += " · " + undone + " undone";
  if (h.truncated) summary += " · showing only the first " + h.rows.length;
  $("historySummary").textContent = summary;

  const bySeq = {};
  for (const r of h.rows) bySeq[r.seq] = r;
  const box = $("historyList");
  box.textContent = "";
  if (h.rows.length === 0) box.appendChild(el("p", "No scoring actions yet.", "small"));
  for (const r of h.rows) {
    const row = el("div", undefined, "hrow" + (r.undone ? " undone" : "") + (r.type === "undo" ? " undo" : ""));
    row.appendChild(el("div", new Date(r.at).toLocaleString([], histFmt) + " · " + r.by, "small"));
    const what = el("div", r.text, "what");
    if (r.undone) {
      const by = bySeq[r.undoneBySeq];
      what.appendChild(el("span", "undone" + (by ? " at " + clock(by.at) : ""), "tag"));
    }
    if (r.type === "undo" && bySeq[r.undoesSeq]) what.appendChild(el("span", "action from " + clock(bySeq[r.undoesSeq].at), "tag"));
    row.appendChild(what);
    if (r.after) row.appendChild(el("div", "Score after: " + r.after, "small"));
    box.appendChild(row);
  }
}

// ---------- scorers ----------
function showSecret(who, password) {
  const box = $("secret");
  box.textContent = "";
  const d = el("div", undefined, "good");
  d.appendChild(el("div", "Password for " + who + ":"));
  d.appendChild(el("b", password));
  d.appendChild(el("div", "Copy it now. It is shown only once.", "small"));
  box.appendChild(d);
}

async function createScorer() {
  $("newErr").textContent = "";
  try {
    const r = await api("POST", "/users", { username: $("newUser").value.trim() });
    $("newUser").value = "";
    showSecret(r.username, r.password);
    await load();
  } catch (e) {
    $("newErr").textContent = e.message;
  }
}

async function resetPassword(username) {
  if (!confirm("Make a new password for " + username + "? The old one stops working.")) return;
  try {
    const r = await api("POST", "/users/" + encodeURIComponent(username) + "/reset");
    showSecret(r.username, r.password);
    await load();
  } catch (e) {
    $("newErr").textContent = e.message;
  }
}

// The server refuses while the scorer is assigned to a live match (the message says which one).
async function deleteScorer(u) {
  const assigned = u.matches > 0
    ? " They are assigned to " + u.matches + (u.matches === 1 ? " match" : " matches") + " (they will be removed from " + (u.matches === 1 ? "it" : "them") + ")."
    : "";
  if (!confirm("Delete scorer " + u.username + "?" + assigned + "\nScores they entered stay in the history. This cannot be undone.")) return;
  $("newErr").textContent = "";
  try {
    await api("DELETE", "/users/" + encodeURIComponent(u.username));
    // a password still shown for THIS scorer is useless now (one shown for another scorer stays)
    if ($("secret").textContent.includes("Password for " + u.username + ":")) $("secret").textContent = "";
    await load();
  } catch (e) {
    $("newErr").textContent = e.message;
  }
}

async function setActive(username, active) {
  try {
    await api("POST", "/users/" + encodeURIComponent(username) + "/active", { active });
    await load();
  } catch (e) {
    $("newErr").textContent = e.message;
  }
}

// ---------- buttons (were onclick="..." / onchange="..." attributes in admin.html; a CSP blocks those) ----------
// Wrapped in () => ... so each function gets the same arguments as before, not the click event.
$("loginBtn").addEventListener("click", () => login());
$("logoutBtn").addEventListener("click", () => logout());
$("tabMatches").addEventListener("click", () => showTab("matches"));
$("tabScorers").addEventListener("click", () => showTab("scorers"));
$("tabPoints").addEventListener("click", () => showTab("points"));
$("tabLinks").addEventListener("click", () => showTab("links"));
$("fComp").addEventListener("input", () => showLinkNote());
$("ptTable").addEventListener("change", () => { closePointsForm(); renderPoints(); });
$("ptRefresh").addEventListener("click", () => loadPoints());
$("mdSave").addEventListener("click", () => saveMedals());
$("ptSave").addEventListener("click", () => submitPoints());
$("ptCancel").addEventListener("click", () => closePointsForm());
$("newBtn").addEventListener("click", () => openForm(null));
$("fShoot").addEventListener("change", () => shootingChanged());
$("fSport").addEventListener("change", () => {
  if ($("fComp").value === SHOOTING) { $("fComp").value = ""; $("fShoot").value = "false"; }
  sportChanged(); fillCollegeOvers(); });
$("fCat").addEventListener("change", () => { fillCollegeOvers(); showStreamHint(); fillTeamList(); });
$("fStage").addEventListener("change", () => fillCollegeOvers());
$("fDoubles").addEventListener("change", () => { sportChanged(); showBadmintonHint(); });   // labels + Mix hint
$("fSave").addEventListener("click", () => saveForm());
$("formCancel").addEventListener("click", () => closeForm());
$("historyRefresh").addEventListener("click", () => loadHistory());
$("historyClose").addEventListener("click", () => closeHistory());
$("createBtn").addEventListener("click", () => createScorer());
// coming back to this tab: show a fresh viewer count at once instead of waiting up to 15 s
document.addEventListener("visibilitychange", () => { if (!document.hidden) loadViewers(); });

if (session) start(); else $("loginBox").style.display = "block";
