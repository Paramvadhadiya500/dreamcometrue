// Pure logic of the match page (public/match.html). No page, no socket: test.js tests it in Node,
// the page loads it with <script src="/js/match-logic.js">.
(function (root) {
  "use strict";

  function teamName(s, t) { return (t === "A" ? s.teamA : s.teamB) || "Team " + t; }

  // One short sentence a screen reader reads out when the score changes.
  // The pill at the top of the match page: FINISHED, LIVE, or NOT STARTED YET (no entry counts yet: the scorer has
  // not pressed START MATCH / the toss / KICK-OFF or scored). A state without "started" (older server) shows LIVE.
  function statusPill(s) {
    if (s.status === "finished") return { text: "FINISHED", cls: "pill finished" };
    if (s.resultOnly) return { text: "RESULT AFTER THE MATCH", cls: "pill notstarted" };     // table tennis: never live
    if (s.started === false) return { text: "NOT STARTED YET", cls: "pill notstarted" };
    return { text: "LIVE", cls: "pill live" };
  }

  // Valorant / BGMI (live stream only): LIVE from the start time on, until the admin deletes the match.
  // startTime: ISO text or null; now: ms. Same rule as engines/stream.js streamStatus on the server.
  function streamPill(startTime, now) {
    var live = !!startTime && new Date(startTime).getTime() <= now;
    return live ? { live: true, text: "LIVE", cls: "pill live" } : { live: false, text: "UPCOMING", cls: "pill notstarted" };
  }

  // The link is checked by the server already; checked again here so the page never opens anything but
  // a YouTube https link. Returns the link, or "" (then no button is shown).
  var YOUTUBE_HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"];
  function safeStreamUrl(url) {
    if (typeof url !== "string" || !url) return "";
    var u;
    try { u = new URL(url); } catch (e) { return ""; }
    if (u.protocol !== "https:" || u.username || u.password || u.port) return "";
    return YOUTUBE_HOSTS.indexOf(u.hostname.toLowerCase()) >= 0 ? u.href : "";
  }

  // pickleball: the line under the score, "" when finished
  function serveLine(s) {
    if (s.sport !== "pickleball" || s.status === "finished") return "";
    return s.server ? "Serving: " + teamName(s, s.server) : "Waiting for the first serve";
  }

  function scoreSentence(s) {
    var A = teamName(s, "A"), B = teamName(s, "B");
    var text;
    if (s.sport === "cricket" && s.needsToss) {
      text = A + " against " + B + ". Waiting for the toss.";
    } else if (s.sport === "cricket" && s.superOver) {
      // "Match tied. Super Over: ECE 8 for 1 after 0.4 overs. Need 3 from 2 balls."
      var sup = s.superOver, si = sup.innings[sup.inning - 1];
      text = "Match tied. Super Over" + (sup.number > 1 ? " " + sup.number : "") + ": " + teamName(s, si.battingTeam) + " " +
        si.runs + " for " + si.wickets + " after " + si.overs + " overs.";
      if (sup.inning === 2 && s.status !== "finished") text += " Need " + sup.need + " from " + sup.ballsLeft + " balls.";
      if (s.freeHit) text += " Free hit.";
    } else if (s.sport === "cricket") {
      var ci = s.innings[s.inning - 1];
      text = teamName(s, ci.battingTeam) + " " + ci.runs + " for " + ci.wickets + " after " + ci.overs + " overs.";
      if (s.toss && s.inning === 1 && ci.recent.length === 0) text = tossLine(s) + ". " + text;   // before the first ball
      if (s.inning === 2 && s.status !== "finished") text += " Need " + s.need + " from " + s.ballsLeft + " balls.";
      if (s.freeHit) text += " Free hit.";
    } else if (s.sport === "table_tennis") {
      text = s.status !== "finished" ? A + " against " + B + ". The result comes after the match."
        : s.ended === "walkover" ? "" : "Games: " + A + " " + s.gamesA + ", " + B + " " + s.gamesB + ".";
    } else if (s.sport === "volleyball") {
      text = "Sets: " + A + " " + s.setsA + ", " + B + " " + s.setsB + ". " +
        (s.isDeciding ? "Deciding set" : "Set " + s.currentSet) + ": " + s.pointsA + " to " + s.pointsB + ".";
    } else if (s.sport === "badminton") {
      var bl = gameLines(s);
      if (s.tie) text = (s.status === "finished" ? "" : "Match " + s.tie.current + " of " + s.tie.matches.length + ", set " + s.currentGame + ": " +
        A + " " + s.pointsA + ", " + B + " " + s.pointsB + ". ") + "Matches won: " + A + " " + s.tie.winsA + ", " + B + " " + s.tie.winsB + ".";
      else text = "Games: " + A + " " + s.gamesA + ", " + B + " " + s.gamesB + "." +
        (s.status === "finished" ? "" : " " + bl.label + ": " + s.pointsA + " to " + s.pointsB + ".");
    } else if (s.sport === "pickleball") {
      var serve = serveLine(s);
      text = A + " " + s.scoreA + ", " + B + " " + s.scoreB + "." + (serve ? " " + serve + "." : "");
    } else if (s.sport === "basketball") {
      text = A + " " + s.scoreA + ", " + B + " " + s.scoreB + "." + (s.status === "finished" ? "" : " " + s.periodName + ".");
    } else if (s.sport === "kabaddi") {
      var banner = kabaddiBanner(s);
      var r = s.raidingNow;
      var raiding = r ? teamName(s, r.team) + " raiding now" + (r.doOrDie ? ", do-or-die raid" : "") : "";
      text = A + " " + s.scoreA + ", " + B + " " + s.scoreB + "." + (s.status === "finished" ? "" : " " + (raiding || banner || s.halfName) + ".");
    } else if (s.sport === "tug_of_war") {
      text = "Pulls: " + A + " " + s.pullsA + ", " + B + " " + s.pullsB + "." +
        (s.status === "finished" ? "" : " " + tugOfWarLines(s).now + ".");
    } else if (s.sport === "football") {
      var pen = s.penaltyNow ? "Penalty to " + teamName(s, s.penaltyNow.team) : "";
      var so = s.shootout ? "Penalty shootout: " + A + " " + s.shootout.scoreA + ", " + B + " " + s.shootout.scoreB : "";
      text = A + " " + s.scoreA + ", " + B + " " + s.scoreB + "." +
        (s.status === "finished" ? "" : " " + (so || pen || footballBanner(s) || FB_PERIODS[s.period - 1]) + ".");
    } else if (s.sport === "handball") {
      var hso = s.shootout ? "Penalty shootout: " + A + " " + s.shootout.scoreA + ", " + B + " " + s.shootout.scoreB : "";
      text = A + " " + s.scoreA + ", " + B + " " + s.scoreB + "." +
        (s.status === "finished" ? "" : " " + (hso || handballBanner(s) || HB_PERIODS[s.period - 1]) + ".");
    } else if (s.sport === "frisbee") {
      text = A + " " + s.scoreA + ", " + B + " " + s.scoreB + "." +
        (s.status === "finished" ? "" : " " + (frisbeeBanner(s) || HB_PERIODS[s.period - 1] + ", game to " + s.target) + ".");
    } else {
      text = A + " " + s.scoreA + ", " + B + " " + s.scoreB + ".";
    }
    if (s.status === "finished") {
      var result = s.resultText || (s.winner === "draw" ? "Draw" : teamName(s, s.winner) + " won");
      text = "Match finished. " + result + "." + (text ? " " + text : "");
    }
    return text;
  }

  // Throttle for the screen-reader announcements: at most ONE sentence per minGapMs, and the NEWEST wins.
  //   - the first sentence (or one after a quiet time) is said at once;
  //   - sentences that come sooner wait; when the gap is over, only the last of them is said ("trailing");
  //   - a sentence equal to the one said last is not said again.
  // Clock and timer are passed in, so test.js can drive them.
  function createAnnouncer(opts) {
    var minGap = opts.minGapMs, now = opts.now, setTimer = opts.setTimer, say = opts.say;
    var lastAt = -Infinity, lastText = null, pending = null, timer = null;

    function sayNow(text) {
      if (text === lastText) return;                              // same as said last: say nothing, start no new gap
      lastAt = now();
      lastText = text;
      say(text);
    }
    function flush() {
      timer = null;
      var text = pending;
      pending = null;
      if (text !== null) sayNow(text);
    }
    return function announce(text) {
      if (timer === null && text === lastText) return;            // nothing new to say
      if (timer === null && now() - lastAt >= minGap) { sayNow(text); return; }
      pending = text;                                             // wait; the newest text wins
      if (timer === null) timer = setTimer(flush, Math.max(0, lastAt + minGap - now()));
    };
  }

  // Text of the connection bar at the top ("" = no bar).
  //   offline:   the phone says it has no network (window "offline" event)
  //   problem:   the live connection is down or could not be made (socket "disconnect" / "connect_error")
  //   lastScore: time of the last score shown, e.g. "14:05:12" (null = no score yet)
  function connectionText(offline, problem, lastScore) {
    var age = lastScore ? " The score below is from " + lastScore + "." : "";
    if (offline) return "No internet connection." + age;
    if (!problem) return "";
    if (!lastScore) return "Cannot reach the server. Trying again...";
    return "Reconnecting..." + age;
  }

  // Cricket toss line: "Waiting for the toss", "ECE won the toss and chose to bowl", or "" (old match without a toss).
  function tossLine(s) {
    if (s.needsToss) return "Waiting for the toss";
    if (!s.toss) return "";
    return teamName(s, s.toss.winner) + " won the toss and chose to " + s.toss.choice;
  }

  // Cricket board lines. A tied knockout match shows its Super Over (the innings being played) instead of the match:
  // { banner: "MATCH TIED · SUPER OVER 2" | "", big: "ECE 8/1", overs, chase, first (match tie + earlier Super Overs +
  //   who batted), recent: "1  4  W", balls: ["1", "4", "W"] (one circle each), extras }.
  function cricketLines(s) {
    var so = s.superOver;
    var ci = so ? so.innings[so.inning - 1] : s.innings[s.inning - 1];
    var line = function (inn) { return teamName(s, inn.battingTeam) + " " + inn.runs + "/" + inn.wickets; };
    var batted = function (inn) { return teamName(s, inn.battingTeam) + " batted: " + inn.runs + "/" + inn.wickets + " (" + inn.overs + " overs)"; };
    var out = { banner: "", big: line(ci), overs: "", chase: "", first: "", recent: ci.recent.join("  "), balls: ci.recent.slice(),
      extras: "Extras: " + ci.extras.total + " (wides " + ci.extras.wides + ", no balls " + ci.extras.noBalls +
        ", byes " + ci.extras.byes + ", leg byes " + ci.extras.legByes + ")" };
    var live = s.status !== "finished";
    if (so) {
      out.banner = "MATCH TIED · SUPER OVER" + (so.number > 1 ? " " + so.number : "");
      out.overs = ci.overs + " / 1 over · " + so.maxWickets + (so.maxWickets === 1 ? " wicket ends it" : " wickets end it");
      if (so.inning === 2 && live) out.chase = "Target " + so.target + ". Need " + so.need + " from " + so.ballsLeft + " balls";
      var lines = ["Match tied: " + line(s.innings[0]) + ", " + line(s.innings[1])];
      var all = s.superOvers || [];
      for (var i = 0; i < all.length - 1; i++) {
        lines.push("Super Over " + all[i].number + ": " + line(all[i].innings[0]) + ", " + line(all[i].innings[1]));
      }
      if (so.inning === 2) lines.push(batted(so.innings[0]));
      out.first = lines.join(" · ");
    } else {
      out.overs = ci.overs + " / " + s.maxOvers + " overs · Run rate " + ci.runRate.toFixed(2);
      if (s.inning === 2 && live) {
        out.chase = "Target " + s.target + ". Need " + s.need + " from " + s.ballsLeft + " balls";
        if (s.requiredRate !== null) out.chase += " (required rate " + s.requiredRate.toFixed(2) + ")";
      }
      if (s.inning === 2) out.first = batted(s.innings[0]);
    }
    return out;
  }

  // Kind of one ball of "this over", for its circle on the match page: "W" / "2+W" wicket (red), "6" six (dark blue),
  // "4" four (light blue), "Wd" "Nb+1" "B2" "Lb1" extra (outlined), anything else ("0" "1" "2" "3") a run (grey).
  function ballKind(symbol) {
    var t = String(symbol);
    if (t === "W" || /\+W$/.test(t)) return "wicket";
    if (t === "6") return "six";
    if (t === "4") return "four";
    if (/^(Wd|Nb|B|Lb)/.test(t)) return "extra";
    return "run";
  }

  // Basketball board lines: the quarter being played now ("Quarter 2 (7 min)", null when finished)
  // and the points scored in each finished quarter / overtime ("Q1 12-10, Q2 8-9, OT1 4-2").
  function basketballLines(s) {
    var parts = (s.periods || []).map(function (p, i) { return (i < 4 ? "Q" + (i + 1) : "OT" + (i - 3)) + " " + p[0] + "-" + p[1]; });
    return {
      current: s.status === "finished" ? null : s.periodName + " (" + s.periodMinutes + " min)",
      history: parts.join(", "),
    };
  }

  // Kabaddi: the banner over the score ("HALF TIME", "TIMEOUT: CSE", "BREAK: Rain delay", the tie-break; "" = none)
  function kabaddiBanner(s) {
    var b = s.breakNow;
    if (s.needsTiebreak) return "Level after 2 halves: tie-break";
    if (!b) return "";
    if (b.kind === "half_time") return "HALF TIME";
    if (b.kind === "timeout") return "TIMEOUT: " + teamName(s, b.team);
    if (b.kind === "other") return "BREAK: " + b.text;
    return "";
  }

  var KB_MOMENTS = { super_raid: "SUPER RAID", super_tackle: "SUPER TACKLE", all_out: "ALL OUT", technical: "Technical point",
    do_or_die: "DO-OR-DIE SUCCESS", do_or_die_out: "DO-OR-DIE OUT" };
  function dots(n, max) {
    var t = "";
    for (var i = 0; i < max; i++) t += i < n ? "●" : "○";
    return t;
  }

  // "CSE +3 (2 out + bonus)"; an old saved state without points: just "CSE"
  function momentWho(s, h) {
    var t = teamName(s, h.team);
    if (typeof h.points !== "number") return t;
    t += " +" + h.points;
    if (h.kind === "super_raid" && typeof h.out === "number") {
      var how = [];
      if (h.out > 0) how.push(h.out + " out");
      if (h.bonus) how.push("bonus");
      t += " (" + how.join(" + ") + ")";
    }
    return t;
  }

  // "ECE: 3 on court - SUPER TACKLE on!": a tackle by a team with 3 or fewer is worth 2; 1 left = close to ALL OUT
  function dangerLines(s) {
    if (s.status === "finished" || s.needsTiebreak) return [];
    var out = [];
    ["A", "B"].forEach(function (t) {
      var n = t === "A" ? s.onCourtA : s.onCourtB;
      if (n === 1) out.push(teamName(s, t) + ": last player on court - ALL OUT danger, SUPER TACKLE on!");
      else if (n >= 2 && n <= 3) out.push(teamName(s, t) + ": " + n + " on court - SUPER TACKLE on!");
    });
    return out;
  }

  // points by type: [label, A, B] rows; "Corrections" only when there is one; none before the first point
  function pointsTable(s) {
    var b = s.pointsBy;
    if (!b || !b.A || !b.B || s.scoreA + s.scoreB === 0) return [];
    var rows = [["Raid", b.A.raid, b.B.raid], ["Tackle", b.A.tackle, b.B.tackle], ["All out", b.A.allOut, b.B.allOut]];
    if (b.A.doOrDie || b.B.doOrDie) rows.push(["Do-or-die out", b.A.doOrDie, b.B.doOrDie]);
    rows.push(["Technical", b.A.technical, b.B.technical]);
    if (b.A.correction || b.B.correction) rows.push(["Corrections", b.A.correction, b.B.correction]);
    return rows;
  }

  // RAID STARTED: { title: "CSE RAIDING NOW", badges: ["DO-OR-DIE RAID", "SUPER TACKLE CHANCE (ECE 3 on court)"] } or null
  function raidingBox(s) {
    var r = s.raidingNow;
    if (!r || s.status === "finished") return null;
    var badges = [];
    if (r.doOrDie) badges.push("DO-OR-DIE RAID");
    if (r.superTackleChance) badges.push("SUPER TACKLE CHANCE (" + teamName(s, r.team === "A" ? "B" : "A") + " " + r.defenders + " on court)");
    return { title: teamName(s, r.team) + " RAIDING NOW", badges: badges };
  }

  // One big moment as a plain row: { title: "Super raid", points: "+6", team: "CSE", text: "5 out + bonus", side: "B",
  // scoreA: 1, scoreB: 7 }. side = the team that got the points (its number is bold on the page).
  var KB_ROWS = { super_raid: "Super raid", super_tackle: "Super tackle", all_out: "All out", technical: "Technical point",
    do_or_die: "Do-or-die success", do_or_die_out: "Do-or-die out" };
  function kabaddiRow(s, h) {
    var how = [];
    if (h.kind === "super_raid" && h.out > 0) how.push(h.out + " out");
    if (h.kind === "super_raid" && h.bonus) how.push("bonus");
    return { title: KB_ROWS[h.kind] || h.kind, points: typeof h.points === "number" ? "+" + h.points : "", team: teamName(s, h.team),
      text: how.join(" + "), side: h.team, scoreA: h.scoreA, scoreB: h.scoreB };
  }

  // the rows under a heading per half: [{ title: "2nd half", rows }, { title: "1st half", rows }], newest first
  function kabaddiGroups(s, list) {
    var groups = [];
    list.forEach(function (h) {
      var title = h.half === 1 ? "1st half" : "2nd half";
      var last = groups[groups.length - 1];
      if (!last || last.title !== title) { last = { title: title, rows: [] }; groups.push(last); }
      last.rows.push(kabaddiRow(s, h));
    });
    return groups;
  }

  // Kabaddi board: the half now ("Half 1 (15 min)", null when finished or at the tie-break), finished halves
  // ("1st half 12-9"), the banner, players on court (number + dots), the danger line, points by type,
  // the big moments (newest first, at most 6): momentGroups = the rows on the page; moments = the same as short lines
  // (a phone that still has the older match.js for 10 minutes after a deploy uses them).
  function kabaddiLines(s) {
    var max = s.players || 7;
    var moments = (s.highlights || []).slice(0, 6).map(function (h) {
      return (KB_MOMENTS[h.kind] || h.kind) + " · " + momentWho(s, h) + " · H" + h.half + " · " + h.scoreA + "-" + h.scoreB;
    });
    return {
      current: s.status === "finished" || s.needsTiebreak ? null : s.halfName + " (" + s.halfMinutes + " min)",
      history: (s.halves || []).map(function (h, i) { return (i ? "2nd" : "1st") + " half " + h[0] + "-" + h[1]; }).join(", "),
      banner: kabaddiBanner(s),
      courtA: s.onCourtA, courtB: s.onCourtB,
      dotsA: dots(s.onCourtA, max), dotsB: dots(s.onCourtB, max),
      danger: dangerLines(s),
      raiding: raidingBox(s),
      table: pointsTable(s),
      moments: moments,
      momentGroups: kabaddiGroups(s, (s.highlights || []).slice(0, 6)),
    };
  }

  // The big pop-up over the score: the moments that are NEW in "next" compared with "prev", e.g.
  // "SUPER RAID + ALL OUT! CSE +7". null = nothing to show: the page just opened (prev null), the same state
  // came again (reconnect), an UNDO took a moment away, or a normal raid.
  var KB_POP = { super_raid: "SUPER RAID", super_tackle: "SUPER TACKLE", all_out: "ALL OUT", technical: "TECHNICAL POINT",
    do_or_die: "DO-OR-DIE SUCCESS", do_or_die_out: "DO-OR-DIE OUT" };
  function momentKey(h) { return [h.kind, h.team, h.half, h.scoreA, h.scoreB].join("|"); }
  function kabaddiPop(prev, next) {
    if (!prev || !next || next.sport !== "kabaddi") return null;
    var seen = {};
    (prev.highlights || []).forEach(function (h) { seen[momentKey(h)] = true; });
    var fresh = [];
    var list = next.highlights || [];
    for (var i = 0; i < list.length && !seen[momentKey(list[i])]; i++) fresh.unshift(list[i]);   // oldest first
    if (fresh.length === 0) return null;
    var points = 0;
    fresh.forEach(function (h) { points += typeof h.points === "number" ? h.points : 0; });
    var last = fresh[fresh.length - 1];
    return fresh.map(function (h) { return KB_POP[h.kind] || h.kind; }).join(" + ") + "! " + teamName(next, last.team) + (points ? " +" + points : "");
  }

  // ---------- football ----------
  var FB_PERIODS = ["1st half", "2nd half", "Extra time 1st half", "Extra time 2nd half"];
  function fbWho(d) { return d && d.shirt ? "#" + d.shirt + (d.name ? " " + d.name : "") : ""; }

  // the banner over the score ("" = none)
  function footballBanner(s) {
    if (s.status === "finished") return "";
    if (s.shootout) return "PENALTY SHOOTOUT";
    if (s.needsDecision) return s.canDraw ? "FULL TIME · level: draw or penalties next" : s.canExtraTime ? "FULL TIME · level: extra time or penalties next" : "Level after extra time: penalty shootout next";
    var b = s.breakNow;
    if (b && b.kind === "half_time") return "HALF TIME";
    if (b && b.kind === "extra_time_half_time") return "EXTRA TIME · HALF TIME";
    if (!s.kickedOff) return "Kick-off soon";
    return "";
  }

  // One goal / penalty / card as a plain row (the same shape as kabaddiRow above; card = its colour).
  // Only a goal has the score after it.
  function footballRow(s, what, d) {
    var r = { title: "Goal", points: "", team: teamName(s, d.team), text: fbWho(d), side: d.team };
    if (what === "penalty") r.title = "Penalty " + d.outcome;
    else if (what === "card") { r.title = d.color === "red" ? "Red card" : "Yellow card"; r.card = d.color; }
    else {
      if (d.kind === "own_goal") {
        r.title = "Own goal";
        r.team = "Goal for " + r.team;               // the player is from the OTHER team: say who got the goal
      } else if (d.kind === "penalty") r.title = "Penalty goal";
      else if (d.kind === "free_kick") r.title = "Free-kick goal";
      r.scoreA = d.scoreA; r.scoreB = d.scoreB;
    }
    return r;
  }

  // The penalty shootout of football and handball, one row of marks per team; null = no shootout. word = "kicks" | "shots"
  function shootoutLines(s, word) {
    var so = s.shootout;
    if (!so) return null;
    var row = function (t) {
      var list = so[t].slice();
      while (list.length < so.kicks) list.push("todo");
      return { team: teamName(s, t), marks: list, label: teamName(s, t) + ": " + so[t === "A" ? "scoreA" : "scoreB"] + " scored from " + so[t].length };
    };
    return {
      score: teamName(s, "A") + " " + so.scoreA + " - " + so.scoreB + " " + teamName(s, "B"),
      rows: [row("A"), row("B")],
      note: s.status === "finished" ? (so.suddenDeath ? "Decided in sudden death" : "")
        : (so.suddenDeath ? "SUDDEN DEATH · " : so.kicks + " " + word + " each · ") + "Next: " + teamName(s, so.next),
    };
  }

  // pop-up text of one shootout kick (football and handball)
  function kickPop(next, h) {
    var t = teamName(next, h.team);
    var line = h.outcome === "scored" ? t + " SCORES! (penalty " + h.kickNo + ")" : (h.outcome === "saved" ? "SAVED! " : "MISSED! ") + t + " (penalty " + h.kickNo + ")";
    if (next.status === "finished" && next.ended === "shootout") line += " · " + teamName(next, next.winner).toUpperCase() + " WIN ON PENALTIES!";
    return line;
  }

  // Football board: the half now ("1st half"; nothing before kick-off), the score at each break (HT 0-1 · FT 1-1 ·
  // AET 2-1), the banner, the live penalty, every goal / penalty / card under a heading per half (newest half first,
  // newest moment first), and the shootout.
  function footballLines(s) {
    var finished = s.status === "finished";
    var period = null;
    if (!finished && !s.shootout && !s.needsDecision && s.kickedOff) period = FB_PERIODS[s.period - 1];
    var labels = ["HT", "FT", "ET HT", "AET"], a = 0, b = 0;
    var history = (s.halves || []).map(function (h, i) { a += h[0]; b += h[1]; return labels[i] + " " + a + "-" + b; }).join(" · ");

    var events = [];
    var who = function (d) { return fbWho(d) ? " · " + fbWho(d) : ""; };
    (s.goals || []).forEach(function (g) {
      var head = g.kind === "own_goal" ? "OWN GOAL" : g.kind === "penalty" ? "PENALTY GOAL" : g.kind === "free_kick" ? "GOAL (free kick)" : "GOAL";
      events.push({ seq: g.seq, period: g.period, text: head + " · " + teamName(s, g.team) + who(g) + " · " + g.scoreA + "-" + g.scoreB, view: footballRow(s, "goal", g) });
    });
    (s.penalties || []).forEach(function (p) {
      events.push({ seq: p.seq, period: p.period, text: "Penalty " + p.outcome + " · " + teamName(s, p.team) + who(p), view: footballRow(s, "penalty", p) });
    });
    (s.cards || []).forEach(function (c) {
      events.push({ seq: c.seq, period: c.period, text: (c.color === "red" ? "Red card" : "Yellow card") + " · " + teamName(s, c.team) + who(c), card: c.color, view: footballRow(s, "card", c) });
    });
    events.sort(function (x, y) { return y.seq - x.seq; });
    var eventGroups = [];
    for (var p = FB_PERIODS.length; p >= 1; p--) {
      var list = events.filter(function (e) { return e.period === p; });
      if (list.length) eventGroups.push({ title: FB_PERIODS[p - 1],
        rows: list.map(function (e) { return e.view; }),                                              // the rows on the page
        events: list.map(function (e) { return { text: e.text, card: e.card || null }; }) });         // short lines, for an older match.js
    }

    return {
      period: period,
      history: history,
      banner: footballBanner(s),
      penalty: !finished && s.penaltyNow ? "PENALTY TO " + teamName(s, s.penaltyNow.team).toUpperCase() + "!" : "",
      eventGroups: eventGroups,
      shootout: shootoutLines(s, "kicks"),
    };
  }

  // The big pop-up for the NEWEST moment that is new in "next" (each moment has the seq of its entry, so a resent
  // state, an UNDO or a removed goal never pops). null when the page just opened (prev null) or nothing is new.
  function footballPop(prev, next) {
    if (!prev || !next || next.sport !== "football") return null;
    var seen = {};
    (prev.highlights || []).forEach(function (h) { seen[h.seq] = true; });
    var h = (next.highlights || [])[0];
    if (!h || seen[h.seq]) return null;
    var t = teamName(next, h.team), who = fbWho(h) ? " " + fbWho(h) : "", score = " · " + h.scoreA + "-" + h.scoreB;
    if (h.kind === "goal") {
      var head = h.goalKind === "own_goal" ? "OWN GOAL! " : h.goalKind === "penalty" ? "PENALTY GOAL! " : h.goalKind === "free_kick" ? "FREE-KICK GOAL! " : "GOAL! ";
      return head + t + who + score;
    }
    if (h.kind === "penalty_saved") return "PENALTY SAVED! " + t + " did not score";
    if (h.kind === "penalty_missed") return "PENALTY MISSED! " + t;
    if (h.kind === "red_card") return "RED CARD! " + t + who;
    if (h.kind === "yellow_card") return "Yellow card: " + t + who;
    if (h.kind === "kick") return kickPop(next, h);
    return null;
  }

  // tug of war: "Deciding pull (pull 3 of 3)" while live, and who won each pull
  function tugOfWarLines(s) {
    var pulls = s.pulls || [];
    var now = s.status === "finished" ? "" : s.isDeciding ? "Deciding pull (pull " + s.currentPull + " of " + s.bestOf + ")"
      : "Pull " + s.currentPull + " of " + s.bestOf;
    var history = pulls.map(function (t, i) { return "Pull " + (i + 1) + ": " + teamName(s, t); }).join(" · ");
    return { now: now, history: history };
  }

  // table tennis / badminton / volleyball (user 2026-12-05): while live, the points of the game (set) being
  // played now are BIG, "Game 2 of 3" above them, then who leads in games (in a box), then each finished game on its
  // own row. When finished: the games (sets) won are big and every game score is on its own row (no lead box).
  // Only game numbers and scores: no "to 15 (max 21)", no "... serves" (the scorer page still shows both).
  //   live:     { big: [14, 9], label: "Game 2 of 3", unit: "",      lead: "ECE leads 1-0", line: "Game 1: 15-12" }
  //   finished: { big: [2, 1],  label: "",            unit: "games", lead: "", line: "Game 1: 15-12\nGame 2: 10-15\nGame 3: 15-8" }
  function gameLines(s) {
    if (s.tie) return tieHead(s);
    // table tennis: no score before the result, and none after a walkover
    if (s.resultOnly && (s.status !== "finished" || s.ended === "walkover")) return { big: ["–", "–"], label: "", unit: "", lead: "",
      line: s.status === "finished" ? "" : "Table tennis has no live score. The score comes here after the match." };
    var vb = s.sport === "volleyball";
    var word = vb ? "Set" : "Game";
    var wonA = vb ? s.setsA : s.gamesA, wonB = vb ? s.setsB : s.gamesB;
    var done = (vb ? s.finishedSets : s.finishedGames) || [];
    var scores = done.map(function (g, i) { return word + " " + (i + 1) + ": " + g.join("-"); });
    if (s.status === "finished") return { big: [wonA, wonB], label: "", unit: vb ? "sets" : "games", lead: "", line: scores.join("\n") };

    var label = s.needsServer ? "Game 1: waiting for the first serve"
      : word + " " + (done.length + 1) + (s.bestOf ? " of " + s.bestOf : "");   // an old table tennis state has no bestOf
    var lead = wonA === wonB ? (done.length ? "Level at " + wonA + "-" + wonB : "")
      : teamName(s, wonA > wonB ? "A" : "B") + " leads " + Math.max(wonA, wonB) + "-" + Math.min(wonA, wonB);
    return { big: [s.pointsA, s.pointsB], label: label, unit: "", lead: lead, line: scores.join("\n") };
  }

  // badminton team match (user 2027-01-01): the top of the page = the small match and set being played, its points big,
  // and who leads in matches. Finished: matches won big. The table of all matches: tieMatches below.
  function tieHead(s) {
    var t = s.tie, n = t.matches.length;
    if (s.status === "finished") return { big: [t.winsA, t.winsB], label: "", unit: "matches", lead: "", line: "" };
    return {
      big: [s.pointsA, s.pointsB],
      label: "Match " + t.current + " of " + n + " · " + KINDS[t.kind] + "\n" + (s.needsServer ? "Starting soon" : "Set " + s.currentGame + " of " + s.bestOf),
      unit: "",
      lead: t.winsA + t.winsB === 0 ? "" : t.winsA === t.winsB ? "Matches: level at " + t.winsA + "-" + t.winsB
        : "Matches: " + teamName(s, t.winsA > t.winsB ? "A" : "B") + " leads " + Math.max(t.winsA, t.winsB) + "-" + Math.min(t.winsA, t.winsB),
      line: "",
    };
  }
  var KINDS = { S: "Singles", D: "Doubles" };

  // Every small match of a badminton team match, in playing order. players = the names typed by the scorer (players.tie), or null.
  // Returns { vs: "Rahul & Karan vs Amit & Dev" (the match being played, "" = no names), matches: [{ title, cls, badge, note, sides }] }
  //   cls "live" | "done" | "wait" | "off"; sides = [A, B]: { team, players, won, sets: [{ points, won, now }] }, always bestOf sets long
  function tieMatches(s, players) {
    var t = s.tie, rows = players && Array.isArray(players.tie) ? players.tie : [];
    var names = function (i, side) {
      var list = rows[i] && Array.isArray(rows[i][side]) ? rows[i][side] : [];
      return list.filter(function (x) { return typeof x === "string"; }).join(" & ");
    };
    var matches = t.matches.map(function (m, i) {
      var playing = m.status === "live", sets = m.games.slice();
      if (playing) sets.push([s.pointsA, s.pointsB]);
      var side = function (k) {
        var out = [];
        for (var j = 0; j < s.bestOf; j++) {
          var g = sets[j], now = playing && j === sets.length - 1;
          out.push({ points: g ? String(g[k]) : "–", won: !!g && !now && g[k] > g[1 - k], now: now });
        }
        var letter = k === 0 ? "A" : "B";
        return { team: teamName(s, letter), players: names(i, letter), won: m.winner === letter, sets: out };
      };
      return {
        title: "Match " + m.no + " · " + KINDS[m.kind],
        cls: playing ? "live" : m.status === "finished" ? "done" : m.status === "not_played" ? "off" : "wait",
        badge: playing ? "LIVE" : m.status === "finished" ? teamName(s, m.winner) + " won" : m.status === "not_played" ? "Not needed" : m.status === "next" ? "Next" : "Later",
        note: m.ended === "walkover" ? "Walkover" : m.ended === "retired" ? "Other side retired" : "",
        sides: [side(0), side(1)],
        showSets: sets.length > 0,
      };
    });
    var a = names(t.current - 1, "A"), b = names(t.current - 1, "B");
    return { vs: s.status !== "finished" && (a || b) ? (a || teamName(s, "A")) + " vs " + (b || teamName(s, "B")) : "", matches: matches };
  }

  // tug of war: a big pop-up when a NEW pull result arrives (prev = the state shown before; null = page just opened)
  function tugOfWarPop(prev, next) {
    if (!prev || prev.matchId !== next.matchId) return null;
    var before = (prev.pulls || []).length, pulls = next.pulls || [];
    if (pulls.length <= before) return null;                    // nothing new (or an UNDO)
    var t = pulls[pulls.length - 1];
    var line = teamName(next, t).toUpperCase() + " WIN PULL " + pulls.length + "! · " + next.pullsA + "-" + next.pullsB;
    if (next.status === "finished" && next.ended === "normal") line += " · " + teamName(next, next.winner).toUpperCase() + " WIN THE MATCH!";
    return line;
  }

  // ---------- handball ----------
  var HB_PERIODS = ["1st half", "2nd half", "Extra time"];
  function hbWho(d) { return "#" + d.shirt + (d.name ? " " + d.name : ""); }
  function hbClock(ms) {
    var sec = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(sec / 60) + ":" + (sec % 60 < 10 ? "0" : "") + (sec % 60);
  }

  // the banner over the score ("" = none)
  function handballBanner(s) {
    if (s.status === "finished") return "";
    if (s.shootout) return "PENALTY SHOOTOUT";
    var kind = s.breakNow && s.breakNow.kind;
    if (kind === "extra_time_over") return s.canDraw ? "Level after extra time: draw or penalty shootout next" : "Level after extra time: penalty shootout next";
    if (kind === "full_time") return s.canDraw ? "FULL TIME · level: draw or extra time next" : "FULL TIME · level: extra time next";
    if (kind === "half_time") return "HALF TIME";
    if (!s.thrownOff) return "Throw-off soon";
    return "";
  }

  // Handball board. now = the server's time in ms (the page corrects its own clock with the server's Date header).
  // The state says what was left of each suspension at its newest entry (clockAt); while a half is being played
  // (clockRunning) it keeps running down here. ticking = something is counting down (the page redraws every second).
  //   { period, banner, history: "Half time: 5-4\nFull time: 12-10", suspensions: ["ECE #4 Ravi · 2 MIN · 1:23"],
  //     short: ["ECE plays short: 6 on court"], events: [{ text, card }], shootout (shootoutLines), ticking }
  function handballLines(s, now) {
    var finished = s.status === "finished";
    var format = "2 x " + s.halfMinutes + " min";
    var period = null;
    var level = s.breakNow && (s.breakNow.kind === "full_time" || s.breakNow.kind === "extra_time_over");
    if (!finished && !level && !s.shootout) period = !s.thrownOff ? format : HB_PERIODS[s.period - 1] + (s.period > 2 ? "" : " (" + format + ")");
    // the total score at each break, in full words, one per line (user 2026-12-29: students did not know HT / FT / AET)
    var labels = ["Half time", "Full time", "After extra time"], a = 0, b = 0;
    var history = (s.halves || []).map(function (h, i) { a += h[0]; b += h[1]; return labels[i] + ": " + a + "-" + b; }).join("\n");

    var gone = s.clockRunning && typeof s.clockAt === "number" && isFinite(now) ? Math.max(0, now - s.clockAt) : 0;
    var suspensions = [], off = { A: 0, B: 0 };
    if (!finished) {
      (s.suspensions || []).forEach(function (x) {
        var ms = x.leftMs - gone;
        if (!(ms > 0)) return;
        var waits = x.startsInMs ? x.startsInMs - gone > 0 : false;          // still waiting for the earlier one of this player
        if (!waits) off[x.team] += 1;
        suspensions.push(teamName(s, x.team) + " " + hbWho(x) + " · " + (x.kind === "red" ? "RED CARD" : "2 MIN") + " · " + hbClock(ms) +
          (waits ? " (after the first 2 MIN)" : "") + (s.clockRunning ? "" : " (stopped)"));
      });
    }
    var players = s.players || 7;
    var short = ["A", "B"].filter(function (t) { return off[t] > 0; }).map(function (t) {
      return teamName(s, t) + " plays short: " + Math.max(0, players - off[t]) + " on court";
    });

    var KIND = { yellow: "Warning", two_min: "2 minutes", red: "Red card (disqualified)" };
    var events = (s.cards || []).slice().sort(function (x, y) { return y.seq - x.seq; }).slice(0, 20).map(function (c) {
      var label = c.auto === "warning_limit" ? "Warning = 2 minutes (warning limit)"
        : c.auto === "third_suspension" ? "3rd 2 minutes = Red card (disqualified)" : KIND[c.kind] || c.kind;
      return { text: label + " · " + teamName(s, c.team) + " " + hbWho(c) + " · " + HB_PERIODS[c.period - 1], card: c.kind };
    });
    // the same cards as plain rows under a heading per half (the page); events = short lines, for an older match.js
    var ROW = { yellow: "Warning", two_min: "2 minutes", red: "Red card" };
    var eventGroups = [];
    (s.cards || []).slice().sort(function (x, y) { return y.seq - x.seq; }).slice(0, 20).forEach(function (c) {
      var title = HB_PERIODS[c.period - 1], last = eventGroups[eventGroups.length - 1];
      if (!last || last.title !== title) { last = { title: title, rows: [] }; eventGroups.push(last); }
      var why = c.auto === "warning_limit" ? " (warning limit)" : c.auto === "third_suspension" ? " (3rd 2 minutes)" : "";
      last.rows.push({ title: ROW[c.kind] || c.kind, points: "", team: teamName(s, c.team), text: hbWho(c) + why, side: c.team, card: c.kind });
    });
    return {
      period: period, banner: handballBanner(s), history: history, suspensions: suspensions, short: short, events: events, eventGroups: eventGroups,
      shootout: shootoutLines(s, "shots"),
      ticking: !finished && !!s.clockRunning && suspensions.length > 0,
    };
  }

  // The big pop-up for a NEW 2-minute suspension, red card or shootout shot (goals only flash the score: there are many of them).
  // Each moment has the seq of its entry, so a resent state, an UNDO or a removed card never pops.
  function handballPop(prev, next) {
    if (!prev || !next || next.sport !== "handball") return null;
    var seen = {};
    (prev.highlights || []).forEach(function (h) { seen[h.seq] = true; });
    var h = (next.highlights || [])[0];
    if (!h || seen[h.seq]) return null;
    var t = teamName(next, h.team);
    if (h.kind === "two_min") return "2 MINUTES! " + t + " " + hbWho(h) + (h.auto === "warning_limit" ? " (warning limit)" : "") + " · " + t + " plays short";
    if (h.kind === "red_card") return "RED CARD! " + t + " " + hbWho(h) + (h.auto === "third_suspension" ? " (3rd 2 minutes)" : "") + " · disqualified";
    if (h.kind === "kick") return kickPop(next, h);
    return null;
  }

  // ---------- frisbee ----------
  // the banner over the score ("" = none)
  function frisbeeBanner(s) {
    if (s.status === "finished") return "";
    if (s.breakNow && s.breakNow.kind === "half_time") return "HALF TIME";
    if (s.timeUp) return "TIME UP · first to " + s.target + " wins";
    if (!s.begun) return "Starting soon";
    return "";
  }

  // Frisbee board. now = the server's time in ms (the page corrects its own clock with the server's Date header).
  // The state says what was left of a running timeout at its newest entry (clockAt); it keeps running down here.
  //   { period: "1st half · game to 9", banner, history: "HT 5-4 · FT 9-7", timeout: "TIMEOUT: CSE · 1:23" | "",
  //     events: ["GOAL CSE · 3-2 · 1st half", ...], ticking }
  function frisbeeLines(s, now) {
    var finished = s.status === "finished";
    var period = null;
    if (!finished && !s.breakNow && !s.timeUp) period = (s.begun ? HB_PERIODS[s.period - 1] + " · " : "") + "game to " + s.target;
    var labels = ["HT", "FT"], a = 0, b = 0;
    var history = (s.halves || []).map(function (h, i) { a += h[0]; b += h[1]; return labels[i] + " " + a + "-" + b; }).join(" · ");
    var timeout = "";
    if (!finished && s.timeout) {
      var gone = typeof s.clockAt === "number" && isFinite(now) ? Math.max(0, now - s.clockAt) : 0;
      var ms = s.timeout.leftMs - gone;
      if (ms > 0) timeout = "TIMEOUT: " + teamName(s, s.timeout.team) + " · " + hbClock(ms);
    }
    var events = (s.highlights || []).map(function (h) {
      var where = HB_PERIODS[h.period - 1] || "";
      if (h.kind === "goal") return "GOAL " + teamName(s, h.team) + " · " + h.scoreA + "-" + h.scoreB + " · " + where;
      if (h.kind === "timeout") return "Timeout " + teamName(s, h.team) + " · " + where;
      if (h.kind === "time_up") return "TIME UP at " + h.scoreA + "-" + h.scoreB;
      return "";
    }).filter(Boolean);
    return { period: period, banner: frisbeeBanner(s), history: history, timeout: timeout, events: events, ticking: timeout !== "" };
  }

  // The big pop-up for a NEW goal, timeout or TIME UP. Each moment has the seq of its entry,
  // so a resent state, an UNDO or a removed goal never pops.
  function frisbeePop(prev, next) {
    if (!prev || !next || next.sport !== "frisbee") return null;
    var seen = {};
    (prev.highlights || []).forEach(function (h) { seen[h.seq] = true; });
    var h = (next.highlights || [])[0];
    if (!h || seen[h.seq]) return null;
    var t = teamName(next, h.team);
    if (h.kind === "goal") return next.status === "finished" && next.winner === h.team ? t + " WIN " + h.scoreA + "-" + h.scoreB + "!" : "GOAL! " + t + " · " + h.scoreA + "-" + h.scoreB;
    if (h.kind === "timeout") return "TIMEOUT: " + t;
    if (h.kind === "time_up") return "TIME UP! First to " + next.target + " wins";
    return null;
  }

  // Team players (typed by the scorer, checked by players.js on the server): what the "Teams" section shows.
  // players = { A: [{ shirt: 7 | null, name }], B: [...] } (may be missing or broken: never throws).
  // show: false when no team has a player (the whole section stays hidden).
  // A team with a shirt number for anyone gets a shirt column ("" for the others), so the names line up.
  function teamsLines(players, nameA, nameB) {
    var p = players && typeof players === "object" ? players : {};
    var teams = [["A", nameA], ["B", nameB]].map(function (x) {
      var list = Array.isArray(p[x[0]]) ? p[x[0]] : [];
      var rows = list.filter(function (r) { return r && typeof r.name === "string" && r.name.trim() !== ""; })
        .map(function (r) {
          var ok = typeof r.shirt === "number" && r.shirt % 1 === 0 && r.shirt >= 1 && r.shirt <= 999;
          return { shirt: ok ? "#" + r.shirt : "", name: r.name.trim() };
        });
      return {
        name: x[1] || "Team " + x[0],
        rows: rows,
        shirts: rows.some(function (r) { return r.shirt !== ""; }),
        empty: rows.length === 0 ? "Not added yet" : "",
      };
    });
    return { show: teams[0].rows.length + teams[1].rows.length > 0, teams: teams };
  }

  var api = { ballKind: ballKind, teamsLines: teamsLines, streamPill: streamPill, safeStreamUrl: safeStreamUrl, statusPill: statusPill, scoreSentence: scoreSentence, serveLine: serveLine, createAnnouncer: createAnnouncer, connectionText: connectionText, tossLine: tossLine,
    cricketLines: cricketLines, basketballLines: basketballLines, kabaddiLines: kabaddiLines, kabaddiPop: kabaddiPop,
    footballLines: footballLines, footballPop: footballPop, tugOfWarLines: tugOfWarLines, tugOfWarPop: tugOfWarPop,
    gameLines: gameLines, tieMatches: tieMatches, handballLines: handballLines, handballPop: handballPop,
    frisbeeLines: frisbeeLines, frisbeePop: frisbeePop };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MatchLogic = api;
})(this);
