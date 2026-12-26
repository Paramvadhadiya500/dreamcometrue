// Pure logic of the student home page (public/index.html). No page, no network, no timers:
// test.js tests it in Node, the page loads it with <script src="/js/home-logic.js">.
(function (root) {
  "use strict";

  var LIVE_MS = 15000;    // a match is live: scores change, ask every 15 s (was 10 s; 15 s = one third fewer requests,
                          // the match page itself stays live through sockets)
  var QUIET_MS = 60000;   // nothing is live: the list rarely changes, ask every 60 s
  var MAX_MS = 60000;     // longest wait after errors
  var JITTER = 0.2;       // every wait is spread by +-20 %

  // How long to wait (ms) before the next /api/home request.
  //   failures: errors in a row (0 = the last request worked)
  //   anyLive:  is at least one match live right now?
  //   random:   a number from 0 to 1 (Math.random() in the page; fixed values in tests)
  // After errors: 15, 30, then 60 s at most (exponential backoff), so a server in trouble
  // is not hammered by every phone every 15 s. The +-20 % (jitter) stops thousands of phones
  // from all asking in the same second, for example right after the server comes back.
  function nextDelay(failures, anyLive, random) {
    var base;
    if (failures > 0) base = Math.min(MAX_MS, LIVE_MS * Math.pow(2, failures - 1));
    else base = anyLive ? LIVE_MS : QUIET_MS;
    return Math.round(base * (1 - JITTER + 2 * JITTER * random));
  }

  // Every field of a match that its card on the home page SHOWS (see card() in index.html).
  // test.js checks that card() reads no other field: a field missing here would mean a card that
  // never updates when that field changes.
  var CARD_FIELDS = ["status", "competition", "formatLabel", "stage", "stageLabel", "startTime", "hasTeams", "teamA", "teamB",
                     "name", "headline", "scoreA", "scoreB", "detail", "winner", "resultText"];

  // One string for "what this card shows". Same string as last time = the card on screen is still right:
  // the page keeps the same element (keyboard focus and screen-reader position stay). Different = rebuild.
  function cardSignature(m) {
    return JSON.stringify(CARD_FIELDS.map(function (f) { return m[f] === undefined ? null : m[f]; }));
  }

  // ---------- sports on the home page (one card each, 2 per row) ----------
  // The fixed list (order of the circles). `keys` = the sport values in the database that belong to it.
  // Chess and Kho-Kho have no scoring of their own: the admin makes them as "Other sport" (sport "simple")
  // and types the name in the Competition box (see sportOf). Athletics, Throwball and Table Football were
  // removed 2026-12-03 (user: not played at this event); a match with such a name lands in "Other".
  var SPORTS = [
    { slug: "cricket", name: "Cricket", keys: ["cricket"] },
    { slug: "football", name: "Football", keys: ["football"] },
    { slug: "kabaddi", name: "Kabaddi", keys: ["kabaddi"] },
    { slug: "volleyball", name: "Volleyball", keys: ["volleyball"] },
    { slug: "basketball", name: "Basketball", keys: ["basketball"] },
    { slug: "badminton", name: "Badminton", keys: ["badminton"] },
    { slug: "table-tennis", name: "Table Tennis", keys: ["table_tennis"] },
    { slug: "pickleball", name: "Pickleball", keys: ["pickleball"] },
    { slug: "chess", name: "Chess", keys: [] },
    { slug: "handball", name: "Handball", keys: ["handball"] },
    { slug: "kho-kho", name: "Kho-Kho", keys: [] },
    { slug: "tug-of-war", name: "Tug of War", keys: ["tug_of_war"] },
    { slug: "frisbee", name: "Frisbee", keys: ["frisbee"] },
    { slug: "valorant", name: "Valorant", keys: ["valorant"] },
    { slug: "bgmi", name: "BGMI", keys: ["bgmi"] },
  ];
  // Every match that fits no circle above (an "Other sport" with another name). Its circle is shown
  // only when such a match exists, so no match is ever unreachable from the home page.
  var OTHER = { slug: "other", name: "Other", keys: [] };

  // "Kho-Kho (Boys)" -> "khokhoboys": compare names without spaces, dashes and capitals.
  function squash(s) { return String(s === undefined || s === null ? "" : s).toLowerCase().replace(/[^a-z0-9]/g, ""); }

  // Shooting Volleyball (faculty) is a volleyball match with this name in the Competition box: it is on the Volleyball
  // page, but has its own points table.
  function isShooting(competition) { return squash(competition).indexOf("shootingvolley") === 0; }

  // Which circle a match belongs to (its slug).
  //   a sport with its own scoring: by the sport value ("table_tennis" -> "table-tennis")
  //   "Other sport" (simple): by the start of its competition name ("Chess (Mix)" -> "chess");
  //     if that fits no sport, by the start of the match name ("Kabaddi: E vs F" -> "kabaddi": an old match
  //     made as "Other sport" with an empty Competition box, found on the dev server 2026-12-02)
  //   anything else: "other"
  function sportOf(m) {
    var i;
    for (i = 0; i < SPORTS.length; i++) if (SPORTS[i].keys.indexOf(m.sport) !== -1) return SPORTS[i].slug;
    if (m.sport === "simple") {
      if (isShooting(m.competition)) return "volleyball";
      var texts = [squash(m.competition), squash(m.name)];
      for (var t = 0; t < texts.length; t++) {
        for (i = 0; i < SPORTS.length; i++) if (texts[t].indexOf(squash(SPORTS[i].name)) === 0) return SPORTS[i].slug;
      }
    }
    return OTHER.slug;
  }

  function findSport(slug) {
    for (var i = 0; i < SPORTS.length; i++) if (SPORTS[i].slug === slug) return SPORTS[i];
    return slug === OTHER.slug ? OTHER : null;
  }

  // Same day on the phone's own calendar (local time, not UTC: a match at 1 AM belongs to that day).
  function sameDay(iso, now) {
    if (!iso) return false;
    var a = new Date(iso), b = new Date(now);
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  // Per sport card: live matches, today's matches (on today's date, or live now), all matches:
  // { cricket: { live: 1, today: 4, total: 8 }, ... } (every sport, also 0 / 0 / 0). now: ms (the phone's clock).
  function sportCounts(matches, now) {
    var out = {};
    SPORTS.concat([OTHER]).forEach(function (s) { out[s.slug] = { live: 0, today: 0, total: 0 }; });
    matches.forEach(function (m) {
      var c = out[sportOf(m)];
      c.total++;
      if (m.status === "live") c.live++;
      // "today" = on today's date OR live right now (a live match that began yesterday or has no time is still today's)
      if (m.status === "live" || (now !== undefined && sameDay(m.startTime, now))) c.today++;
    });
    return out;
  }

  // "10 live now" on the home page: all live matches together.
  function liveTotal(matches) {
    var n = 0;
    matches.forEach(function (m) { if (m.status === "live") n++; });
    return n;
  }

  // ---------- categories (the server adds them to the competition name: "Cricket (Boys)", see standings.js) ----------
  var CATEGORIES = [
    { slug: "boys", name: "Boys" },
    { slug: "girls", name: "Girls" },
    { slug: "male-faculty", name: "Male Faculty" },
    { slug: "female-faculty", name: "Female Faculty" },
    { slug: "mix", name: "Mix" },
  ];

  // "Cricket (Boys)" -> "boys"; no category -> "".
  function categoryOf(competition) {
    var s = String(competition === undefined || competition === null ? "" : competition).toLowerCase();
    for (var i = 0; i < CATEGORIES.length; i++) {
      var tail = "(" + CATEGORIES[i].name.toLowerCase() + ")";
      if (s.length >= tail.length && s.slice(s.length - tail.length) === tail) return CATEGORIES[i].slug;
    }
    return "";
  }

  // ---------- the page address ----------
  //   #                     -> the home page (all sports)
  //   #cricket              -> Cricket, Live tab
  //   #cricket/schedule     -> Cricket, Schedule tab
  //   #football/points/girls -> Football, Points tab, only Girls
  // Anything unknown falls back: an unknown sport -> home; an unknown tab -> live; an unknown category -> all.
  // Old links (#live, #schedule, #results, #points) open the home page.
  var TABS = ["live", "schedule", "results", "points"];

  // No points table for these (user 2026-12-26): the Points tab is hidden and an old link to it opens Live.
  var NO_POINTS = ["cricket", "chess", "valorant", "bgmi"];
  function hasPoints(slug) { return NO_POINTS.indexOf(slug) === -1; }

  function parseRoute(hash) {
    var parts = String(hash || "").replace(/^#/, "").split("/");
    if (!findSport(parts[0])) return { sport: null, tab: "live", cat: "" };
    var cat = "";
    for (var i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i].slug === parts[2]) cat = parts[2];
    var tab = TABS.indexOf(parts[1]) !== -1 ? parts[1] : "live";
    if (tab === "points" && !hasPoints(parts[0])) tab = "live";
    return { sport: parts[0], tab: tab, cat: cat };
  }

  function routeHash(r) {
    if (!r.sport) return "#";
    return "#" + r.sport + "/" + r.tab + (r.cat ? "/" + r.cat : "");
  }

  var api = { nextDelay: nextDelay, cardSignature: cardSignature, CARD_FIELDS: CARD_FIELDS,
              SPORTS: SPORTS, OTHER: OTHER, sportOf: sportOf, findSport: findSport, sportCounts: sportCounts, liveTotal: liveTotal,
              CATEGORIES: CATEGORIES, categoryOf: categoryOf, TABS: TABS, hasPoints: hasPoints, isShooting: isShooting, parseRoute: parseRoute, routeHash: routeHash };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.HomeLogic = api;
})(this);
