const $ = (id) => document.getElementById(id);
// The chosen tab lives in the address (#live, #schedule, #results, #points): Back/Forward and shared links work.
const TABS = ["live", "schedule", "results", "points"];
const tabFromAddress = () => { const t = location.hash.slice(1); return TABS.includes(t) ? t : "live"; };
let tab = tabFromAddress();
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

const timeFmt = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };
const dayFmt = { weekday: "long", day: "numeric", month: "long" };
// One formatter each, made once (making one is the slow part); toLocaleString made a new one per card.
const timeFormat = new Intl.DateTimeFormat([], timeFmt);
const dayFormat = new Intl.DateTimeFormat([], dayFmt);
const fmtTime = (iso) => (iso ? timeFormat.format(new Date(iso)) : "");
const fmtDay = (iso) => (iso ? dayFormat.format(new Date(iso)) : "Time to be announced");

function card(m) {
  const a = el("a", undefined, "card " + m.status);
  a.href = "/match.html?id=" + encodeURIComponent(m.id);

  const top = el("div", undefined, "small");
  top.appendChild(document.createTextNode(m.competition + (m.stageLabel ? " \u00b7 " + m.stageLabel : "") + " \u00b7 "));
  if (m.status === "live") top.appendChild(el("span", "LIVE", "liveTag"));
  else if (m.status === "soon") {              // its time has come, the scorer has not begun yet (never shown as LIVE)
    top.appendChild(el("span", "STARTING SOON", "soonTag"));
    if (m.startTime) top.appendChild(document.createTextNode(" · " + fmtTime(m.startTime)));
  } else top.appendChild(document.createTextNode(m.status === "finished" ? "Finished" : (fmtTime(m.startTime) || "Time to be announced")));
  a.appendChild(top);

  a.appendChild(el("div", m.hasTeams ? m.teamA + " vs " + m.teamB : m.name, "teams"));

  if (m.status === "upcoming" || m.status === "soon") {
    if (m.venue) a.appendChild(el("div", m.venue, "small"));
  } else {
    if (m.headline) a.appendChild(el("div", m.headline, "headline"));
    if (m.status === "finished" && m.resultText) a.appendChild(el("div", m.resultText, "result"));
    else if (m.venue) a.appendChild(el("div", m.venue, "small"));
  }
  return a;
}

function visible() {
  const c = $("comp").value;
  return home.matches.filter((m) => !c || m.competition === c);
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
    [r.played, r.won, r.drawn, r.lost, r.points].forEach((v) => tr.appendChild(el("td", String(v))));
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

function render() {
  document.querySelectorAll(".tabs a").forEach((a) => {
    if (a.dataset.tab === tab) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  next = new Map();
  const nodes = [];
  const message = (text) => nodes.push(keep("msg:" + text, text, () => el("p", text, "empty")));
  const heading = (text) => nodes.push(keep("h:" + text, text, () => el("h2", text, "day")));
  const matchCard = (m) => nodes.push(keep("card:" + m.id, HomeLogic.cardSignature(m), () => card(m), true));

  (function fill() {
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

    if (tab === "live") {
      const live = list.filter((m) => m.status === "live");
      const soon = list.filter((m) => m.status === "soon");   // time has come, scorer not begun yet
      if (live.length === 0) message("No match is live right now.");
      else live.forEach(matchCard);
      if (soon.length) {
        heading("Starting soon");
        soon.forEach(matchCard);
      }
      if (live.length === 0) {
        const next = list.filter((m) => m.status === "upcoming").slice(0, 5);
        if (next.length) {
          heading("Coming up");
          next.forEach(matchCard);
        }
      }
    } else if (tab === "schedule") {
      if (list.length === 0) message("No matches yet.");
      let lastDay = null;
      list.forEach((m) => {
        const day = fmtDay(m.startTime);
        if (day !== lastDay) { heading(day); lastDay = day; }
        matchCard(m);
      });
    } else if (tab === "results") {
      const done = list.filter((m) => m.status === "finished").reverse();
      if (done.length === 0) message("No results yet.");
      done.forEach(matchCard);
    } else {
      if (!standingsLoaded) {    // not arrived yet: say "loading", not "no matches" (that would be wrong)
        message(failed ? "Cannot load the points table. Trying again..." : "Loading the points table...");
        return;
      }
      const c = $("comp").value;
      const tables = standings.competitions.filter((x) => !c || x.name === c);
      if (tables.length === 0) message("No finished group-stage matches yet.");
      tables.forEach((x) => nodes.push(keep("table:" + x.name, JSON.stringify(x), () => renderTable(x, standings.points))));
      if (tables.length && standings.points) {
        const text = "Win " + standings.points.win + ", draw / tie / no result " + standings.points.draw +
          ", loss " + standings.points.loss + ". Only group-stage matches count. P played, W won, D drawn, L lost, " +
          "NRR net run rate, Diff score difference.";
        nodes.push(keep("points-note", text, () => el("p", text, "small")));
      }
    }
  })();

  setChildren($("list"), nodes);
  shown = next;
}

// Rebuild the sports dropdown only when the list of sports really changed. Rebuilding it every 10 s
// can close or reset the dropdown on a phone while the student is choosing.
let shownCompetitions = null;      // the list now in the dropdown, as text (to compare quickly)

function fillCompetitions() {
  const key = JSON.stringify(home.competitions);
  if (key === shownCompetitions) return;   // same list as on screen: leave the dropdown alone
  shownCompetitions = key;
  const sel = $("comp");
  const keep = sel.value;
  sel.innerHTML = "";
  const all = document.createElement("option");
  all.value = "";
  all.textContent = "All sports";
  sel.appendChild(all);
  for (const name of home.competitions) {
    const o = document.createElement("option");
    o.value = name;
    o.textContent = name;
    sel.appendChild(o);
  }
  if (keep && home.competitions.includes(keep)) sel.value = keep;
}

// One request at a time. On a slow network a reply can take longer than 10 s; without this,
// requests pile up and an OLD reply that arrives last would put old scores back on the screen.
let busy = false;
let failures = 0;                // errors in a row (0 = the last request worked)
let timer = null;                // the next planned refresh

// Plan the next refresh. The wait comes from HomeLogic.nextDelay (public/js/home-logic.js, tested in test.js):
// 10 s while a match is live, 60 s when nothing is, 10-20-40-60 s after errors, each +-20 % random spread.
// A hidden tab sends nothing but keeps planning (so polling never stops for good, even on a phone that
// does not send "visibilitychange" after a pause); coming back to the tab refreshes at once (below).
function schedule() {
  clearTimeout(timer);
  // a match "starting soon" also counts: it can turn LIVE any moment, so ask every 15 s, not 60 s
  const anyLive = home.matches.some((m) => m.status === "live" || m.status === "soon");
  const wait = HomeLogic.nextDelay(failures, anyLive, Math.random());
  timer = setTimeout(() => { if (document.visibilityState === "hidden") schedule(); else refresh(); }, wait);
}

async function refresh() {
  if (busy) return;              // a request is still running: it plans the next one when it ends
  busy = true;
  try {
    const r = await fetch("/api/home", { cache: "no-cache" });
    if (!r.ok) throw new Error("bad status " + r.status);
    home = await r.json();
    if (tab === "points") {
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
  fillCompetitions();
  render();
  showUpdated();
  schedule();
}

// "Updated 20 s ago" next to the dropdown: how old the scores on screen are. Redrawn every 5 s.
// It is NOT a live region (a screen reader would hear it every 5 s); the problem bar above is.
let lastOk = null;               // time of the last good answer (null = none yet)
function showUpdated() {
  $("updated").textContent = lastOk === null ? "" : HomeLogic.agoText(Date.now() - lastOk);
}
setInterval(() => { if (document.visibilityState !== "hidden") showUpdated(); }, 5000);

// A tab link changes the address; so do Back and Forward. Either way the browser says "hashchange".
window.addEventListener("hashchange", () => {
  const t = tabFromAddress();
  if (t === tab) return;
  tab = t;
  render();
  if (t === "points") refresh();
});

// choosing a sport in the dropdown (was onchange="render()" in the HTML: inline handlers break a strict CSP)
$("comp").addEventListener("change", render);

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refresh(); });
window.addEventListener("online", () => refresh());   // the phone's network is back: do not wait up to 60 s
render();
refresh();
