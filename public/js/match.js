const $ = (id) => document.getElementById(id);
const matchId = new URLSearchParams(location.search).get("id");
if (!matchId) location.replace("/");

// WebSocket first: much less work for the server than starting with "polling" when thousands open one match together.
const socket = io({ transports: ["websocket", "polling"] });
let latest = 0;                          // newest version seen for this match

const teamName = (s, t) => (t === "A" ? s.teamA : s.teamB) || "Team " + t;

// ---------- connection bar ----------
// Text from MatchLogic.connectionText (tested in test.js). The bar has role="status": screen readers
// read it out. Empty = no problem: it takes no space but stays in the page (so the next message is read).
let offline = false;                     // the phone says it has no network ("offline" event)
let problem = false;                     // the live connection is down or could not be made
let lastScore = null;                    // time the last score arrived, e.g. "14:05:12"
const timeOfDay = new Intl.DateTimeFormat([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
function showConn() {
  $("conn").textContent = MatchLogic.connectionText(offline, problem, lastScore);
}

function join() { if (matchId) socket.emit("join-match", matchId); }
let connectedBefore = false;
socket.on("connect", () => {
  problem = false; showConn(); join();
  if (connectedBefore) refreshPlayers();   // back after a drop: a players save may have been missed meanwhile
  connectedBefore = true;
});
socket.on("disconnect", () => { problem = true; showConn(); });
// The server cannot be reached. This also happens when the page OPENS while the server is down:
// without this the page said "Loading..." forever. Socket.IO keeps trying again by itself.
// Some networks block WebSocket: after a failed try, the next try starts the other way.
socket.on("connect_error", () => {
  problem = true; showConn();
  socket.io.opts.transports = socket.io.opts.transports.slice().reverse();
});

// Reconnect at once when it can work again, instead of waiting for Socket.IO's next try (up to ~5 s), and
// also when Socket.IO gave up on its own (a connection closed while the phone slept). connect() does
// nothing harmful when a connection is already being made.
function reconnectNow() { if (!socket.connected) socket.connect(); }
// The phone's network: "offline" says so at once (the live connection notices only after its heartbeat
// runs out, up to ~45 s); "online" tries again at once. navigator.onLine can say "online" on Wi-Fi
// without internet, so it is only a hint: the bar for that case comes from the socket itself.
window.addEventListener("offline", () => { offline = true; showConn(); });
window.addEventListener("online", () => { offline = false; showConn(); reconnectNow(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reconnectNow(); });

// Put a score number on the page. If it really changed (and it is not the first score after opening),
// it flashes once. Same number again (a repeated or newer update with the same score): nothing happens.
let firstScore = true;
function setNum(id, value) {
  const e = $(id);
  const text = String(value);
  if (e.textContent === text) return;
  e.textContent = text;
  if (firstScore) return;
  e.classList.remove("bump");
  void e.offsetWidth;                    // the browser must see the class gone, or the animation would not play again
  e.classList.add("bump");
}
// When the flash ends (or is stopped), take the class away again. But the "stopped" event of an OLD flash
// arrives a moment AFTER a new flash has started (a number that changed twice quickly): so only remove the
// class when no animation is running on the element any more.
function endFlash(x) {
  if (x.target.getAnimations().length === 0) x.target.classList.remove("bump");
}
for (const id of ["sA", "sB", "pA", "pB", "crBig"]) {
  $(id).addEventListener("animationend", endFlash);
  $(id).addEventListener("animationcancel", endFlash);
}

// Long team names beside the big score (2026-12-05): break only between words; when the longest word is wider
// than its column, step the font down 17 -> 11 px (classes fs16..fs11 in match.css). Still too wide at 11 px
// (one very long word): .squeeze lets it break inside the word. Measured again only when the names, the
// big numbers' length or the screen width change.
const NAME_SIZES = ["fs16", "fs15", "fs14", "fs13", "fs12", "fs11"];
let fittedFor = "";
function fitNames() {
  if ($("duel").hidden) return;
  const key = [$("nameA").textContent, $("nameB").textContent, $("sA").textContent.length, $("sB").textContent.length, innerWidth].join("|");
  if (key === fittedFor) return;
  fittedFor = key;
  // Both names get the SAME size (the smaller one needed), so the row looks even. When even 11 px is too wide,
  // the big numbers get smaller (.tight, then .tighter, e.g. "100 : 99" with "Communication").
  const names = [$("nameA"), $("nameB")];
  const fits = () => names.every((e) => e.scrollWidth <= e.clientWidth);
  const setSize = (cls) => names.forEach((e) => { e.classList.remove("squeeze", ...NAME_SIZES); if (cls) e.classList.add(cls); });
  const duel = $("duel");
  for (const level of ["", "tight", "tighter"]) {
    duel.classList.remove("tight", "tighter");
    if (level) duel.classList.add(level);
    setSize("");
    for (const cls of NAME_SIZES) {
      if (fits()) return;
      setSize(cls);
    }
    if (fits()) return;
  }
  names.forEach((e) => { if (e.scrollWidth > e.clientWidth) e.classList.add("squeeze"); });   // one very long word
}
window.addEventListener("resize", fitNames);
if (document.fonts) document.fonts.ready.then(() => { fittedFor = ""; fitNames(); });   // a font that arrives late changes widths

// Screen readers: "CSE 3, ECE 1." when the score changes, at most one sentence per 8 s, the newest wins
// (MatchLogic in public/js/match-logic.js, tested in test.js). Nothing for the first score after opening
// (the page itself is read then) and nothing when the score did not change (e.g. resent after a reconnect).
const announce = MatchLogic.createAnnouncer({
  minGapMs: 8000,
  now: () => Date.now(),
  setTimer: (fn, ms) => setTimeout(fn, ms),
  say: (text) => { $("announcer").textContent = text; },
});
let lastSentence = null;

// "CSE won", "Draw", or the engine's own text (cricket: "CSE won by 5 runs")
function resultText(s) {
  if (s.resultText) return s.resultText;
  if (s.winner === "draw") return "Draw";
  return teamName(s, s.winner) + " won";
}

// "This over": one small circle per ball (MatchLogic.ballKind gives its color). The screen reader hears the
// whole over once ("This over: 4, W, 6, 4"), not each circle.
let shownBalls = "";
function showBalls(balls) {
  const key = balls.join(" ");
  $("crOverTitle").hidden = balls.length === 0;
  if (key === shownBalls) return;          // same over as shown: touch nothing
  shownBalls = key;
  const box = $("crOver");
  box.textContent = "";
  if (balls.length) {
    box.setAttribute("role", "img");
    box.setAttribute("aria-label", "This over: " + balls.join(", "));
  } else {
    box.removeAttribute("role");
    box.removeAttribute("aria-label");
  }
  for (const b of balls) {
    const span = document.createElement("span");
    span.className = "ball " + MatchLogic.ballKind(b);
    span.textContent = b;                  // text only (engine symbols such as "Wd+1")
    box.appendChild(span);
  }
}

function showCricket(s) {
  // the lines come from MatchLogic.cricketLines (tested in test.js); a tied knockout match shows its Super Over
  const L = MatchLogic.cricketLines(s);
  $("crSuper").textContent = L.banner;
  $("crSuper").hidden = !L.banner;
  setNum("crBig", L.big);
  $("crOvers").textContent = L.overs;
  $("crChase").textContent = L.chase;
  $("crFirst").textContent = L.first;
  showBalls(L.balls);
  $("crFree").hidden = !s.freeHit;
  $("crExtras").textContent = L.extras;

  // the toss: "Waiting for the toss" before it, then who won it and what they chose
  $("crToss").textContent = MatchLogic.tossLine(s);
  if (s.needsToss) {
    setNum("crBig", teamName(s, "A") + " vs " + teamName(s, "B"));
    $("crOvers").textContent = s.maxOvers + " overs per innings";
    $("crExtras").textContent = "";
  }
  // under the card: "CSE batted: ..." and the chase banner; nothing at all while both are empty
  $("crAfter").hidden = !L.first && !L.chase;
}

socket.on("score:update", (s) => {
  if (s.matchId !== matchId) return;
  if (s.stream) return;                  // Valorant / BGMI: no score; the stream box (showStream) is the whole page
  if (s.version < latest) return;        // old news, ignore
  latest = s.version;
  lastScore = timeOfDay.format(new Date());

  $("name").textContent = s.name;
  document.title = s.name;
  $("board").hidden = false;
  if (teamsNames.A !== teamName(s, "A") || teamsNames.B !== teamName(s, "B")) {
    teamsNames = { A: teamName(s, "A"), B: teamName(s, "B") };
    showTeams();
  }
  const finished = s.status === "finished";
  const pill = MatchLogic.statusPill(s);            // FINISHED / LIVE / NOT STARTED YET
  $("status").textContent = pill.text;
  $("status").className = pill.cls;
  $("result").textContent = finished ? resultText(s) : "";
  $("result").hidden = !finished;

  const isTT = s.sport === "table_tennis";
  const isVB = s.sport === "volleyball";
  const isCR = s.sport === "cricket";
  const isBB = s.sport === "basketball";
  const isKB = s.sport === "kabaddi";
  const isFB = s.sport === "football";
  const isTW = s.sport === "tug_of_war";
  const isBD = s.sport === "badminton";
  const isHB = s.sport === "handball";
  const isFR = s.sport === "frisbee";
  // table tennis without games (no result yet, or a walkover): no empty "– : –"; the heading already has both names
  $("duel").hidden = isCR || (isTT && !!s.resultOnly && !(s.finishedGames || []).length);
  $("current").hidden = !((isBB && !finished) || (isKB && !finished && !s.needsTiebreak));
  const isGames = isTT || isVB || isBD;              // the points of the game now big (2026-12-05)
  $("history").classList.toggle("games", isGames || isHB);     // one line per game / per break
  if (!isGames) { $("gameNow").hidden = true; $("gameLead").hidden = true; }
  showTie(s);
  $("history").hidden = !(isTT || isVB || isBD || isBB || isKB || isFB || isTW || isHB || isFR);
  $("cricket").hidden = !isCR;
  if (!isCR) $("crAfter").hidden = true;
  $("kabaddi").hidden = !isKB;
  $("football").hidden = !isFB;
  $("handball").hidden = !isHB;
  $("frisbee").hidden = !isFR;
  if (!isKB && !isFB && !isTW && !isHB && !isFR) $("kbPop").hidden = true;  // the pop-up box is shared by kabaddi, football, tug of war, handball, frisbee
  if (!isHB) { lastHandball = null; clearInterval(hbTimer); hbTimer = null; }
  if (!isFR) { lastFrisbee = null; clearInterval(frTimer); frTimer = null; }
  $("pkServe").textContent = MatchLogic.serveLine(s);     // pickleball only, "" for every other sport
  $("pkServe").hidden = !$("pkServe").textContent;
  if (!isKB) $("kbRaiding").hidden = true;
  if (!isFB) $("fbPenalty").hidden = true;

  if (isCR) {
    showCricket(s);
  } else if (isBB) {
    showBasketball(s);
  } else if (isKB) {
    showKabaddi(s);
  } else if (isFB) {
    showFootball(s);
  } else if (isHB) {
    showHandball(s);
  } else if (isFR) {
    showFrisbee(s);
  } else if (isTW) {
    showTugOfWar(s);
  } else if (isGames) {
    showGames(s);
  } else {
    showDuel(s);
  }
  fitNames();
  const sentence = MatchLogic.scoreSentence(s);
  if (!firstScore && sentence !== lastSentence) announce(sentence);
  lastSentence = sentence;
  firstScore = false;
});

function showDuel(s) {
  $("nameA").textContent = teamName(s, "A");
  $("nameB").textContent = teamName(s, "B");
  setNum("sA", s.scoreA);
  setNum("sB", s.scoreB);
  $("unit").textContent = "";
}

// table tennis / badminton / volleyball (2026-12-05): live = "Game 2 of 3", the points of that game big, then
// "ECE leads 1-0" in a box, then one row per finished game; finished = games (sets) won big, one row per game
function showGames(s) {
  const g = MatchLogic.gameLines(s);
  $("nameA").textContent = teamName(s, "A");
  $("nameB").textContent = teamName(s, "B");
  $("gameNow").textContent = g.label;
  $("gameNow").hidden = !g.label;
  setNum("sA", g.big[0]);
  setNum("sB", g.big[1]);
  $("unit").textContent = g.unit;
  // "CSE leads " + "1-0" in a no-wrap span, so a long name never leaves "1-" on one line and "0" on the next
  const cut = g.lead.lastIndexOf(" ") + 1;
  const score = document.createElement("span");
  score.className = "nowrap";
  score.textContent = g.lead.slice(cut);
  $("gameLead").replaceChildren(g.lead.slice(0, cut), score);
  $("gameLead").hidden = !g.lead;
  $("history").textContent = g.line;
}

// badminton team match (user 2027-01-01): every small match under the score, the one being played marked LIVE
let tieState = null;                     // the newest score, or null: the names can arrive later ("players:update")
function showTie(s) {
  tieState = s && s.tie ? s : null;
  $("tie").hidden = !tieState;
  if (!tieState) { $("tieVs").hidden = true; return; }
  const L = MatchLogic.tieMatches(s, teamsPlayers);
  // each side stays together: a line breaks before or after "vs", not inside a pair of names
  const cut = L.vs.indexOf(" vs ");
  const part = (t) => { const e = document.createElement("span"); e.textContent = t; return e; };
  $("tieVs").replaceChildren(...(cut < 0 ? [] : [part(L.vs.slice(0, cut)), " vs ", part(L.vs.slice(cut + 4))]));
  $("tieVs").hidden = !L.vs;
  $("tieRule").textContent = "First team to win " + s.tie.need + " matches wins. Each match is best of " + s.bestOf + " sets to " + s.gamePoints + ".";
  const make = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  $("tieList").replaceChildren(...L.matches.map((m) => {
    const box = make("div", "", "tie-match " + m.cls);
    const top = make("div", "", "tie-top");
    top.append(make("h3", m.title), make("span", m.badge, "tie-badge"));
    const table = make("table", "", "tie-table");
    if (m.showSets) {
      const head = make("tr");
      const first = make("th", "Team");
      first.scope = "col";
      head.appendChild(first);
      m.sides[0].sets.forEach((x, i) => { const th = make("th", "Set " + (i + 1), x.now ? "now" : ""); th.scope = "col"; head.appendChild(th); });
      table.appendChild(head);
    }
    for (const side of m.sides) {
      const tr = make("tr", "", side.won ? "won" : "");
      const who = make("td", "", "tie-who");
      who.appendChild(make("span", side.team, "tie-team"));
      if (side.players) who.appendChild(make("span", side.players, "tie-players"));
      tr.appendChild(who);
      if (m.showSets) for (const x of side.sets) tr.appendChild(make("td", x.points, (x.won ? "won " : "") + (x.now ? "now" : "")));
      table.appendChild(tr);
    }
    box.append(top, table);
    if (m.note) box.appendChild(make("p", m.note, "tie-note"));
    return box;
  }));
}

// tug of war: pulls won big, the pull being played now, then who won each pull; a pop-up for a NEW pull result
let lastTug = null;                      // the state shown before, to find a pull result that is NEW
function showTugOfWar(s) {
  const pop = firstScore ? null : MatchLogic.tugOfWarPop(lastTug, s);
  lastTug = s;
  if (pop) showPop(pop);
  $("nameA").textContent = teamName(s, "A");
  $("nameB").textContent = teamName(s, "B");
  setNum("sA", s.pullsA);
  setNum("sB", s.pullsB);
  $("unit").textContent = "pulls (best of " + s.bestOf + ")";
  const lines = MatchLogic.tugOfWarLines(s);
  $("history").textContent = [lines.now, lines.history].filter(Boolean).join(" · ");
}

// basketball: total score big, the quarter being played now below it, then the points of each finished quarter
function showBasketball(s) {
  $("nameA").textContent = teamName(s, "A");
  $("nameB").textContent = teamName(s, "B");
  setNum("sA", s.scoreA);
  setNum("sB", s.scoreB);
  $("unit").textContent = "";
  const lines = MatchLogic.basketballLines(s);
  $("curLabel").textContent = lines.current || "";
  setNum("pA", s.currentA);
  setNum("pB", s.currentB);
  $("history").textContent = lines.history;
}

// kabaddi: total score big, the half now (with its points), finished halves, a break banner,
// the players on court of each team, a danger line, points by type, and the big moments
// (super raid, super tackle, all out, technical point) with a big pop-up when one happens
let lastKabaddi = null;                  // the state shown before, to find moments that are NEW
let popTimer = null;
function showPop(text) {
  const e = $("kbPop");
  setShirtText(e, text);
  e.hidden = false;
  e.classList.remove("kb-pop-in");
  void e.offsetWidth;                    // play the animation again for the next moment
  e.classList.add("kb-pop-in");
  clearTimeout(popTimer);
  popTimer = setTimeout(() => { e.hidden = true; }, 6000);
}

// Writes a text where "#9" is a shirt number: the number is drawn inside a small shirt, so it is clear what is the number
// and what is the name (user 2026-12-27). The "#" stays for screen readers ("number 9"). Text only: never HTML from a typed name.
const SHIRT_SVG = '<svg viewBox="0 0 38 28" aria-hidden="true"><path d="M13 2L3 6.5l3.5 7L9 12.4V26h20V12.4l2.5 1.1 3.5-7L25 2c-2 3.5-10 3.5-12 0z"/></svg>';
function setShirtText(e, text) {
  e.textContent = "";
  text.split(/#(\d{1,3})(?!\d)/).forEach((part, i) => {
    if (i % 2 === 0) { e.append(part); return; }      // the text between the numbers
    const shirt = document.createElement("span");
    shirt.className = "jersey" + (part.length > 2 ? " long" : "");
    shirt.innerHTML = SHIRT_SVG + '<span class="sr-only">#</span>';
    const n = document.createElement("span");
    n.className = "jersey-no";
    n.textContent = part;
    shirt.appendChild(n);
    e.appendChild(shirt);
  });
}

// Kabaddi big moments, football match events, handball cards: plain rows under a heading per half.
// Left: "Super raid +6" and under it "CSE  5 out + bonus". Right: the score after it, the team that scored in bold.
// groups = [{ title, rows: [{ title, points, team, text, side, scoreA, scoreB, card }] }]
// playerOnTop (football): the player is beside the title ("Goal (9) Param") and only the team is under it: always two short lines.
function showRows(box, groups, playerOnTop) {
  box.textContent = "";
  const add = (parent, tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;     // text only: typed names can never become HTML
    parent.appendChild(e);
    return e;
  };
  for (const g of groups || []) {
    add(box, "h3", "ev-half", g.title);
    const list = add(box, "ol", "ev-list");
    for (const r of g.rows) {
      const li = add(list, "li", "ev");
      const main = add(li, "div", "ev-main");
      const title = add(main, "p", "ev-title");
      if (r.card) add(title, "span", "fb-card " + r.card).setAttribute("aria-hidden", "true");
      title.append(r.title + (r.points ? " " + r.points : ""));
      if (playerOnTop && r.text) { title.append(" "); setShirtText(add(title, "span", "ev-player"), r.text); }
      const text = add(main, "p", "ev-text");
      add(text, "span", "", r.team);
      if (!playerOnTop && r.text) { text.append(" "); setShirtText(add(text, "span", "ev-detail"), r.text); }   // goes to the next line as a whole when both do not fit
      if (typeof r.scoreA !== "number") continue;     // a card or a saved penalty: no score
      const score = add(li, "p", "ev-score");
      add(score, "span", r.side === "A" ? "got" : "", r.scoreA);
      score.append(" - ");
      add(score, "span", r.side === "B" ? "got" : "", r.scoreB);
    }
  }
}

function showKabaddi(s) {
  // no pop-up for moments that were already there when the page opened
  const pop = firstScore ? null : MatchLogic.kabaddiPop(lastKabaddi, s);
  lastKabaddi = s;
  if (pop) showPop(pop);
  $("nameA").textContent = teamName(s, "A");
  $("nameB").textContent = teamName(s, "B");
  setNum("sA", s.scoreA);
  setNum("sB", s.scoreB);
  $("unit").textContent = "";
  const lines = MatchLogic.kabaddiLines(s);
  $("curLabel").textContent = lines.current || "";
  setNum("pA", s.currentA);
  setNum("pB", s.currentB);
  $("history").textContent = lines.history;
  $("kbBanner").textContent = lines.banner;
  $("kbBanner").hidden = !lines.banner;
  $("kbCourtA").textContent = lines.courtA;
  $("kbCourtB").textContent = lines.courtB;
  const groups = lines.momentGroups || [];
  showRows($("kbMoments"), groups);
  $("kbMomentsTitle").hidden = groups.length === 0;

  const raiding = lines.raiding;
  $("kbRaiding").hidden = !raiding;
  $("kbRaidingTitle").textContent = raiding ? raiding.title : "";
  const badges = $("kbRaidingBadges");
  badges.textContent = "";
  for (const b of raiding ? raiding.badges : []) {
    const span = document.createElement("span");
    span.className = "kb-badge";
    span.textContent = b;
    badges.appendChild(span);
  }

  const danger = $("kbDanger");
  danger.textContent = "";
  for (const d of lines.danger) {
    const p = document.createElement("p");
    p.textContent = d;
    danger.appendChild(p);
  }

  $("kbTable").hidden = lines.table.length === 0;
  $("kbTableA").textContent = teamName(s, "A");
  $("kbTableB").textContent = teamName(s, "B");
  const body = $("kbTableBody");
  body.textContent = "";
  for (const [label, a, b] of lines.table) {
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = label;
    tr.appendChild(th);
    for (const v of [a, b]) {
      const td = document.createElement("td");
      td.textContent = v;
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
}

// football: total goals big, the half, a banner, "PENALTY TO CSE!" while a penalty waits, the shootout kick by
// kick, every goal / penalty / card under a heading per half (newest first), and a big pop-up for a NEW moment
let lastFootball = null;                 // the state shown before, to find moments that are NEW
function fillList(box, items) {
  box.textContent = "";
  for (const t of items) {
    const li = document.createElement("li");
    setShirtText(li, t);                 // text only: names typed by the scorer can never become HTML
    box.appendChild(li);
  }
}

function showFootball(s) {
  const pop = firstScore ? null : MatchLogic.footballPop(lastFootball, s);
  lastFootball = s;
  if (pop) showPop(pop);
  const lines = MatchLogic.footballLines(s);
  $("nameA").textContent = teamName(s, "A");
  $("nameB").textContent = teamName(s, "B");
  setNum("sA", s.scoreA);
  setNum("sB", s.scoreB);
  $("unit").textContent = "";
  $("history").textContent = lines.history;
  $("fbPeriod").textContent = lines.period || "";
  $("fbPeriod").hidden = !lines.period;
  $("fbBanner").textContent = lines.banner;
  $("fbBanner").hidden = !lines.banner || !!lines.shootout;     // the shootout has its own heading: not the same words twice
  $("fbPenaltyTitle").textContent = lines.penalty;
  $("fbPenalty").hidden = !lines.penalty;

  showShootout("fb", lines.shootout);
  showRows($("fbEvents"), lines.eventGroups, true);
  $("fbEventsTitle").hidden = lines.eventGroups.length === 0;
}

// the penalty shootout rows of football ("fb") and handball ("hb"); so = MatchLogic's lines, null = no shootout
function showShootout(prefix, so) {
  $(prefix + "Shootout").hidden = !so;
  const rows = $(prefix + "ShootRows");
  rows.textContent = "";
  if (so) {
    $(prefix + "ShootScore").textContent = so.score;
    $(prefix + "ShootNote").textContent = so.note;
    for (const r of so.rows) {
      const row = document.createElement("div");
      row.className = "fb-shoot-row";
      const name = document.createElement("span");
      name.className = "fb-shoot-name";
      name.textContent = r.team;
      const marks = document.createElement("span");
      marks.className = "fb-marks";
      marks.setAttribute("role", "img");
      marks.setAttribute("aria-label", r.label);
      // one mark per kick already taken: a tick or a cross (no circles, user 2026-12-27), then the goals as a number
      for (const m of r.marks) {
        if (m === "todo") continue;
        const d = document.createElement("span");
        d.className = "fb-mark " + (m === "scored" ? "scored" : "missed");
        d.textContent = m === "scored" ? "✓" : "✗";
        marks.appendChild(d);
      }
      const goals = document.createElement("b");
      goals.className = "fb-shoot-goals";
      goals.setAttribute("aria-hidden", "true");      // the marks' label already says it
      goals.textContent = r.marks.filter((m) => m === "scored").length;
      row.append(name, marks, goals);
      rows.appendChild(row);
    }
  }
}

// handball: total goals big, the half, a banner, who plays short with the 2-minute countdown, every card (newest first),
// and a big pop-up for a NEW 2 minutes / red card. The countdown redraws every second only while one runs.
let lastHandball = null;                 // the state shown now (the countdown redraws it; also finds NEW moments)
let hbTimer = null;
let serverOffset = 0;                    // server time - phone time, from the Date header of /api/match (a phone clock can be wrong)
function handballClock() {
  const s = lastHandball;
  if (!s) return false;
  const lines = MatchLogic.handballLines(s, Date.now() + serverOffset);
  const short = $("hbShort");
  short.textContent = "";
  for (const t of lines.short) {
    const p = document.createElement("p");
    p.textContent = t;                   // text only: names typed by the scorer can never become HTML
    short.appendChild(p);
  }
  fillList($("hbSusp"), lines.suspensions);
  return lines;
}
function showHandball(s) {
  const pop = firstScore ? null : MatchLogic.handballPop(lastHandball, s);
  lastHandball = s;
  if (pop) showPop(pop);
  $("nameA").textContent = teamName(s, "A");
  $("nameB").textContent = teamName(s, "B");
  setNum("sA", s.scoreA);
  setNum("sB", s.scoreB);
  $("unit").textContent = "";
  const lines = handballClock();
  $("history").textContent = lines.history;
  $("hbPeriod").textContent = lines.period || "";
  $("hbPeriod").hidden = !lines.period;
  $("hbBanner").textContent = lines.banner;
  $("hbBanner").hidden = !lines.banner || !!lines.shootout;     // the shootout has its own heading
  showShootout("hb", lines.shootout);
  showRows($("hbEvents"), lines.eventGroups);
  $("hbEventsTitle").hidden = lines.events.length === 0;
  // tick every second while a suspension runs down; stop when nothing does
  clearInterval(hbTimer);
  hbTimer = lines.ticking ? setInterval(() => { const l = handballClock(); if (!l || !l.ticking) { clearInterval(hbTimer); hbTimer = null; } }, 1000) : null;
}

// frisbee: total goals big, the HT score, "game to 9" / HALF TIME / TIME UP, the timeout countdown (no events list),
// and a pop-up for a NEW goal, timeout or TIME UP. The countdown redraws every second only while a timeout runs.
let lastFrisbee = null;
let frTimer = null;
function frisbeeClock() {
  const s = lastFrisbee;
  if (!s) return false;
  const lines = MatchLogic.frisbeeLines(s, Date.now() + serverOffset);
  $("frTimeout").textContent = lines.timeout;
  $("frTimeout").hidden = !lines.timeout;
  return lines;
}
function showFrisbee(s) {
  const pop = firstScore ? null : MatchLogic.frisbeePop(lastFrisbee, s);
  lastFrisbee = s;
  if (pop) showPop(pop);
  $("nameA").textContent = teamName(s, "A");
  $("nameB").textContent = teamName(s, "B");
  setNum("sA", s.scoreA);
  setNum("sB", s.scoreB);
  $("unit").textContent = "";
  const lines = frisbeeClock();
  $("history").textContent = lines.history;
  $("frPeriod").textContent = lines.period || "";
  $("frPeriod").hidden = !lines.period;
  $("frBanner").textContent = lines.banner;
  $("frBanner").hidden = !lines.banner;
  // no "Match events" list for frisbee (user 2026-12-05): lines.events is not shown
  clearInterval(frTimer);
  frTimer = lines.ticking ? setInterval(() => { const l = frisbeeClock(); if (!l || !l.ticking) { clearInterval(frTimer); frTimer = null; } }, 1000) : null;
}

// ---------- team players: the names the scorer typed (no lock: they can change during the match) ----------
// The list comes with the match details (/api/match) and then live ("players:update") when a scorer saves.
// Each save has a version number: an older list (a slow answer, a resent message) never replaces a newer one.
let teamsPlayers = null;                 // { A: [...], B: [...] } or null
let teamsVersion = -1;
let teamsNames = { A: "", B: "" };       // from the details, then from every score update (the admin may rename)
function setPlayers(players, version) {
  const v = Number.isInteger(version) ? version : 0;
  if (v < teamsVersion) return;
  teamsVersion = v;
  teamsPlayers = players;
  showTeams();
  if (tieState) showTie(tieState);
}
function showTeams() {
  const L = MatchLogic.teamsLines(teamsPlayers, teamsNames.A, teamsNames.B);
  $("teams").hidden = !L.show;
  if (!L.show) return;
  L.teams.forEach((t, i) => {
    const side = i === 0 ? "A" : "B";
    $("teamsName" + side).textContent = t.name;
    const list = $("teams" + side);
    list.textContent = "";
    if (t.empty) {
      const li = document.createElement("li");
      li.className = "none";
      li.textContent = t.empty;
      list.appendChild(li);
      return;
    }
    for (const r of t.rows) {
      const li = document.createElement("li");
      if (t.shirts) {
        const shirt = document.createElement("span");
        shirt.className = "shirt";
        shirt.textContent = r.shirt;
        li.appendChild(shirt);
      }
      const name = document.createElement("span");
      name.className = "pname";
      name.textContent = r.name;           // text only: a typed name can never become HTML
      li.appendChild(name);
      list.appendChild(li);
    }
  });
}
async function refreshPlayers() {
  try {
    const r = await fetch("/api/match/" + encodeURIComponent(matchId));
    if (!r.ok) return;
    const m = await r.json();
    if (!m.streamUrl) setPlayers(m.players, m.playersVersion);
  } catch (e) { /* offline again: the next reconnect tries again */ }
}
socket.on("players:update", (m) => {
  if (!m || m.matchId !== matchId) return;
  setPlayers(m.players, m.version);
});

// place, time and competition
async function loadMeta() {
  if (!matchId) return;
  try {
    const r = await fetch("/api/match/" + encodeURIComponent(matchId));
    const serverDate = Date.parse(r.headers.get("Date") || "");
    if (Number.isFinite(serverDate)) { serverOffset = serverDate + 500 - Date.now(); handballClock(); frisbeeClock(); }   // whole seconds: + 0.5 s
    if (r.status === 404) { $("name").textContent = "Match not found"; return; }
    const m = await r.json();
    // "← Back" goes to this match's sport page ("/#cricket/live"); until now it went to "/" (all sports)
    // "‹ Cricket": the sport's name on the back button (the sport page it opens)
    const sport = HomeLogic.findSport(HomeLogic.sportOf(m));
    $("back").href = "/" + HomeLogic.routeHash({ sport: sport.slug, tab: HomeLogic.tabsOf(sport.slug)[0], cat: "" });
    $("backName").textContent = sport.name;
    const parts = [m.competition];
    if (m.formatLabel) parts.push(m.formatLabel);      // "Doubles" (badminton), "" for singles
    if (m.stageLabel) parts.push(m.stageLabel);
    if (m.venue) parts.push(m.venue);
    if (m.startTime) parts.push(new Date(m.startTime).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }));
    $("meta").textContent = parts.join(" · ");
    if (m.streamUrl) { showStream(m); return; }
    if (!teamsNames.A) teamsNames = { A: m.teamA || "", B: m.teamB || "" };   // a score update may already have set them
    setPlayers(m.players, m.playersVersion);
  } catch (e) { /* the score still works without this line */ }
}

// Valorant / BGMI: no score, only the YouTube link. LIVE / UPCOMING follows the clock (checked every 30 s).
let streamTimer = null;
function showStream(m) {
  $("name").textContent = m.name;
  document.title = m.name;
  $("board").hidden = true;
  $("stream").hidden = false;
  const url = MatchLogic.safeStreamUrl(m.streamUrl);
  $("streamLink").hidden = !url;
  if (url) $("streamLink").href = url;
  const when = m.startTime ? new Date(m.startTime).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  const update = () => {
    const p = MatchLogic.streamPill(m.startTime, Date.now());
    $("streamStatus").textContent = p.text;
    $("streamStatus").className = p.cls;
    $("streamText").textContent = !url ? "The stream link is not available."
      : p.live ? "The match is live now. Tap the button to watch it on YouTube."
      : "The stream starts " + (when ? "at " + when : "soon") + ". The link works from then.";
  };
  update();
  clearInterval(streamTimer);
  streamTimer = setInterval(update, 30000);
}
loadMeta();

// "‹ Cricket" (back): the student came from our home page (any sport page, tab, category) -> the same as the phone's
// Back button: they return to exactly where they were (home.js puts the scroll position back).
// Opened from a QR code, a shared link or a new tab -> there is no page of ours to go back to: the link's
// address is used (this match's sport page, set in loadMeta; "/" until then), and it REPLACES this step.
$("back").addEventListener("click", (e) => {
  let fromHome = false;
  try {
    const ref = new URL(document.referrer);
    fromHome = ref.origin === location.origin && (ref.pathname === "/" || ref.pathname === "/index.html");
  } catch (x) { /* no referrer (typed, QR code, privacy setting): fromHome stays false */ }
  e.preventDefault();
  if (fromHome && history.length > 1) history.back();
  // replace (not add) this step: then the phone's Back goes sport page -> all sports -> out of the site
  // (home.js puts "all sports" under the sport page), never back to this match (user 2026-12-06)
  else location.replace($("back").href);
});
