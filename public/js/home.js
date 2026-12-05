const $ = (id) => document.getElementById(id);
const H = HomeLogic;
// Where we are lives in the address (see HomeLogic.parseRoute): "#" = all sports, "#cricket/schedule/girls" = one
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
const RUNNER = '<circle cx="15" cy="4.5" r="2"/><path d="M14 7.5l-3 5.5M13.5 9l-4.5.5M13 9.5l3 2.5 2.5-1M11 13l3 3-1 5M11 13l-3 3H5"/>';
const ICONS = {
  cricket: '<path d="M18 2.5l3.5 3.5L10 17.5 6.5 14z"/><path d="M8.2 15.8L3.5 20.5"/><circle cx="6" cy="6" r="2.5"/>',
  football: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5l4.3 3.1-1.6 5H9.3l-1.6-5z"/><path d="M12 3v4.5M16.3 10.6l4.3-1.4M14.7 15.6l2.6 3.7M9.3 15.6l-2.6 3.7M7.7 10.6L3.4 9.2"/>',
  kabaddi: '<circle cx="6.5" cy="5" r="2"/><circle cx="17.5" cy="5" r="2"/><path d="M6.5 8v6M6.5 14l-2 6.5M6.5 14l2.5 6.5M6.5 10l4.5 2M17.5 8v6M17.5 14l2 6.5M17.5 14L15 20.5M17.5 10L13 12"/>',
  volleyball: '<circle cx="12" cy="12" r="9"/><path d="M12 3c-3 3-3.5 7-1 9s7 2 10 .5M12 12c-2 2.5-5.5 4.5-9 3.5M12 12c2.5 1 4 4.5 3.5 8.5"/>',
  basketball: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3.2 3.4 3.2 9.4 0 12.8M18.4 5.6c-3.2 3.4-3.2 9.4 0 12.8"/>',
  badminton: '<circle cx="6.5" cy="17.5" r="2.5"/><path d="M8.3 15.7l3.4-9.2 7.3-1.5-1.5 7.3-9.2 3.4M8.3 15.7L19 5M11 9.5l3.5 3.5M13.5 7l3.5 3.5"/>',
  "table-tennis": '<circle cx="10" cy="10" r="6.5"/><path d="M14.6 14.6L20 20"/><circle cx="19" cy="5.5" r="1.8"/>',
  chess: '<circle cx="12" cy="6" r="2.5"/><path d="M9.5 10.5h5M10.5 10.5l-1 7h5l-1-7M7 20.5h10M8 17.5h8"/>',
  handball: '<circle cx="14" cy="10" r="6"/><path d="M8.5 8.5c3 1 7.5 1 11 0M10 14.5c2-1.5 6-1.5 8 0M3 15h4M4 19h5"/>',
  "kho-kho": '<g transform="translate(-5 2) scale(.85)">' + RUNNER + '</g><g transform="translate(6 2) scale(.85)">' + RUNNER + "</g>",
  "tug-of-war": '<circle cx="4.5" cy="6" r="1.8"/><circle cx="19.5" cy="6" r="1.8"/><path d="M5.5 8.5l2 5-2.5 6.5M7.5 13.5l2 6.5M18.5 8.5l-2 5 2.5 6.5M16.5 13.5l-2 6.5M2 11.5h20M12 10v3"/>',
  frisbee: '<ellipse cx="12" cy="12" rx="9" ry="4"/><path d="M3 12v1.5c0 2.2 4 4 9 4s9-1.8 9-4V12M8 5c2-1 6-1 8 0"/>',
  valorant: '<path d="M6.5 8h11a4 4 0 0 1 3.9 4.9l-1 4.4a2.5 2.5 0 0 1-4.2 1.2L14 16.5h-4l-2.2 2a2.5 2.5 0 0 1-4.2-1.2l-1-4.4A4 4 0 0 1 6.5 8z"/><path d="M8 11v3M6.5 12.5h3M15.5 11.5h.01M17 13.5h.01"/>',
  bgmi: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  other: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M8.5 20.5h7M10 17h4v3.5h-4z"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z"/><circle cx="12" cy="10" r="2.3"/>',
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
  a.href = "/match.html?id=" + encodeURIComponent(m.id);

  const top = el("div", undefined, "ctop");
  top.appendChild(el("span", m.competition + (m.stageLabel ? " · " + m.stageLabel : ""), "meta"));
  if (m.status === "live") top.appendChild(el("span", "LIVE", "badge live"));
  // its time has come, the scorer has not begun yet (never shown as LIVE)
  else if (m.status === "soon") top.appendChild(el("span", "STARTING SOON", "badge soon"));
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
  if (m.venue) {
    const v = el("div", undefined, "venue");
    v.append(icon("pin"), el("span", m.venue));
    main.appendChild(v);
  }
  body.appendChild(main);

  if (m.status === "upcoming" || m.status === "soon") {
    const when = el("div", undefined, "when");
    if (m.startTime) {
      when.append(el("span", dayWord(m.startTime)), el("span", clockFormat.format(new Date(m.startTime)), "clock"));
      when.title = fmtTime(m.startTime);
    } else when.append(el("span", "Time"), el("span", "TBA", "clock"));
    body.appendChild(when);
  }
  body.appendChild(icon("chevron", "chev"));
  a.appendChild(body);
  return a;
}

// ---------- one sport card (home view, 2 per row) ----------
// icon in a small grey square, the name, "1 live" and "4 today"; a red LIVE badge on the corner while one is live
function sportTile(s, count) {
  const a = el("a", undefined, "sport" + (count && count.live > 0 ? " haslive" : ""));
  a.href = "#" + s.slug;
  const box = el("span", undefined, "sbox");
  box.appendChild(icon(s.slug, "sicon"));
  const text = el("span", undefined, "stext");
  text.appendChild(el("span", s.name, "sname"));
  // before the first answer we do not know the numbers yet: show nothing rather than a wrong "0"
  text.appendChild(el("span", count ? count.live + " live" : " ", "scount"));
  text.appendChild(el("span", count ? count.today + " today" : " ", "scount"));
  a.append(box, text);
  if (count && count.live > 0) a.appendChild(el("span", "LIVE", "badge live corner"));
  return a;
}

// The matches of the open sport, every category together (no category chips since 2026-12-03: each card
// says its category, e.g. "Cricket (Boys)"; an old link "#cricket/live/girls" simply shows all).
function visible() {
  return home.matches.filter((m) => H.sportOf(m) === route.sport);
}

function renderTable(c, points) {
  const wrap = el("div");
  wrap.appendChild(el("h2", c.name, "comp"));
  const t = el("table");
  const head = el("tr");
  const cols = ["Team", "P", "W", "D", "L", "Pts", c.hasNrr ? "NRR" : "Diff"];
  cols.forEach((h, i) => head.appendChild(el("th", h, i === 0 ? "team" : "")));
  t.appendChild(head);
  c.rows.forEach((r) => {
    const tr = el("tr");
    tr.appendChild(el("td", r.team, "team"));
    [r.played, r.won, r.drawn, r.lost].forEach((v) => tr.appendChild(el("td", String(v))));
    tr.appendChild(el("td", String(r.points), "pts"));
    const last = c.hasNrr
      ? (r.nrr === null ? "-" : (r.nrr > 0 ? "+" : "") + r.nrr.toFixed(3))
      : (r.diff > 0 ? "+" : "") + r.diff;
    tr.appendChild(el("td", last));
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
  $("tabs").hidden = !sport;
  if (!sport) {
    document.title = "Sports Live";
    return;
  }
  document.title = sport.name + " – Sports Live";
  if ($("sportName").textContent !== sport.name) {
    $("sportName").textContent = sport.name;
    $("sportArt").replaceChildren(icon(sport.slug));
  }

  // the chosen tab has aria-current (look and screen reader always agree)
  document.querySelectorAll("#tabs a").forEach((a) => {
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
      const live = loaded ? H.liveTotal(home.matches) : null;
      nodes.push(keep("allhead", String(live), () => {
        const d = el("div", undefined, "secthead");
        d.appendChild(el("h2", "All Sports"));
        if (live !== null) d.appendChild(el("span", live > 0 ? live + " live now" : "Nothing live now", live > 0 ? "livenow" : ""));
        return d;
      }));
      list.forEach((s) => {
        const c = counts ? counts[s.slug] : null;
        nodes.push(keep("sport:" + s.slug, c ? c.live + "/" + c.today : "", () => sportTile(s, c)));
      });
      return;
    }

    // ----- sport view -----
    if (!loaded && failed) {
      message("Cannot load the scores. Trying again...");
      return;
    }
    if (!loaded) {               // first answer on its way: 3 grey card shapes; screen readers hear "Loading..."
      nodes.push(keep("loading", "", () => el("p", "Loading...", "sr-only")));
      for (let i = 0; i < 3; i++) nodes.push(keep("skeleton:" + i, "", skeletonCard));
      return;
    }
    const list = visible();

    if (route.tab === "live") {
      const live = list.filter((m) => m.status === "live");
      const soon = list.filter((m) => m.status === "soon");   // time has come, scorer not begun yet
      const coming = list.filter((m) => m.status === "upcoming").slice(0, 5);
      heading("Live Now · " + live.length, "dot");
      if (live.length === 0) message("No match is live right now.");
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
      const ahead = list.filter((m) => m.status === "upcoming" || m.status === "soon");
      if (ahead.length === 0) message("No upcoming matches.");
      // newest date first (the server sends oldest first); matches with no time yet stay at the bottom
      const dated = ahead.filter((m) => m.startTime).reverse();
      const noTime = ahead.filter((m) => !m.startTime);
      let lastDay = null;
      dated.concat(noTime).forEach((m) => {
        const day = fmtDay(m.startTime);
        if (day !== lastDay) { heading(day); lastDay = day; }
        matchCard(m);
      });
    } else if (route.tab === "results") {
      const done = list.filter((m) => m.status === "finished").reverse();
      if (done.length === 0) message("No results yet.");
      done.forEach(matchCard);
    } else {
      if (!standingsLoaded) {    // not arrived yet: say "loading", not "no matches" (that would be wrong)
        message(failed ? "Cannot load the points table. Trying again..." : "Loading the points table...");
        return;
      }
      // a points table belongs to this sport when its competition name is one of this sport's matches
      const mine = new Set(list.map((m) => m.competition));
      const tables = standings.competitions.filter((x) => mine.has(x.name));
      if (tables.length === 0) message("No finished group-stage matches yet.");
      tables.forEach((x) => nodes.push(keep("table:" + x.name, JSON.stringify(x), () => renderTable(x, standings.points))));
      if (tables.length && standings.points) {
        const text = "Win " + standings.points.win + ", draw / tie / no result " + standings.points.draw +
          ", loss " + standings.points.loss + ". Only group-stage matches count. P played, W won, D drawn, L lost, " +
          "Pts points, NRR net run rate, Diff score difference.";
        nodes.push(keep("points-note", text, () => el("p", text, "small")));
      }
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
    lastOk = Date.now();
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
  showUpdated();
  schedule();
}

// "Updated 20 s ago": how old the scores on screen are. Redrawn every 5 s.
// It is NOT a live region (a screen reader would hear it every 5 s); the problem bar is.
let lastOk = null;               // time of the last good answer (null = none yet)
function showUpdated() {
  $("updated").textContent = lastOk === null ? "" : H.agoText(Date.now() - lastOk);
}
setInterval(() => { if (document.visibilityState !== "hidden") showUpdated(); }, 5000);

// A tab, sport card or back link changes the address; so do Back and Forward. Either way: "hashchange".
window.addEventListener("hashchange", () => {
  const r = H.parseRoute(location.hash);
  const viewChanged = r.sport !== route.sport;
  if (r.sport === route.sport && r.tab === route.tab) return;
  route = r;
  render();
  if (viewChanged) window.scrollTo(0, 0);        // a new page for the eye: start at its top
  if (r.tab === "points" && r.sport) refresh();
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
