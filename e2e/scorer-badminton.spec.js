// Badminton (singles, best of 3 games to 15, win by 2, cap 21) through the REAL server, database and pages:
//  - the ADMIN creates a Girls match in the admin form: Player labels, the rule text, Singles/Doubles, Mix refused for singles;
//  - the SCORER on a 360 px phone: "Who serves first?" before any point (the server refuses a point before it),
//    then +1 buttons, "Serving: ..." follows the rally winner, UNDO, game 1 ends at 15-13, 2 games end the match;
//  - a STUDENT (second 360 px phone) sees games big, "Game 2" + points, "Game 1: 15-13", the result; the home card.
const { test, expect } = require("@playwright/test");
const { BASE_URL, RUN, SCORER, PASSWORD, ADMIN, openDb, scorerSocket } = require("./helpers");

test.use({ viewport: { width: 360, height: 740 } });

const A = "Priya Shah (CSPIT-CE)";
const B = "Neha Patel (DEPSTAR-IT)";

test("badminton: admin creates it, scorer picks the server and scores on a 360 px phone, student sees it live", async ({ page, browser }) => {
  const pool = openDb();
  let id = null;
  try {
    // ---- admin: create the match in the form ----
    const admin = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    await admin.goto("/admin.html");
    await admin.locator("#u").fill(ADMIN);
    await admin.locator("#p").fill(PASSWORD);
    await admin.getByRole("button", { name: "Log in" }).click();
    await expect(admin.locator("#who")).toHaveText(ADMIN);
    await admin.getByRole("button", { name: "+ New match" }).click();
    await admin.locator("#fSport").selectOption("badminton");
    await expect(admin.locator("#bdGroup")).toContainText("Every match is best of 3 sets");
    await expect(admin.locator("#fDoubles")).toHaveValue("team");                   // a new match is a team match (2027-01-01)
    await expect(admin.locator("#lblTeamA")).toHaveText("Team A");
    await admin.locator("#fDoubles").selectOption("false");
    await expect(admin.locator("#lblTeamA")).toHaveText("Player A (name + institute)");
    await expect(admin.locator("#lblTeamB")).toHaveText("Player B (name + institute)");
    // doubles: team names (the 2 players go in the scorer's Team players box); back to singles
    await admin.locator("#fDoubles").selectOption("true");
    await expect(admin.locator("#lblTeamA")).toHaveText("Team A");
    await admin.locator("#fDoubles").selectOption("false");
    await expect(admin.locator("#lblTeamA")).toHaveText("Player A (name + institute)");
    await admin.locator("#fComp").fill("E2E Badminton " + RUN);
    await admin.locator("#fTeamA").fill(A);
    await admin.locator("#fTeamB").fill(B);
    await admin.locator('#fScorers input[value="' + SCORER + '"]').check();

    // Mix is only for badminton DOUBLES: a warning in the form and the server refuses Mix singles
    await admin.locator("#fCat").selectOption("mix");
    await expect(admin.locator("#bdHint")).toHaveText("Badminton Mix is only for doubles: choose One doubles match, or another category");
    await admin.getByRole("button", { name: "Save" }).click();
    await expect(admin.locator("#fErr")).toContainText("badminton Mix is only for doubles");
    await admin.locator("#fDoubles").selectOption("true");
    await expect(admin.locator("#bdHint")).toHaveText("");                         // Mix doubles is fine
    await admin.locator("#fDoubles").selectOption("false");

    await admin.locator("#fCat").selectOption("female_faculty");
    await expect(admin.locator("#bdHint")).toHaveText("College rule (faculty): best of 3 sets to 11. From 10-10 play goes on until the scorer ends the set.");
    await admin.locator("#fCat").selectOption("girls");
    await expect(admin.locator("#bdHint")).toHaveText("");
    const saved = admin.waitForResponse((r) => r.url().endsWith("/api/admin/matches") && r.request().method() === "POST");
    await admin.getByRole("button", { name: "Save" }).click();
    const body = await (await saved).json();
    expect(body.ok, JSON.stringify(body)).toBe(true);
    id = body.id;
    expect(id).toMatch(/^bd-[0-9a-f]{6}$/);
    // switching to another sport puts the Team labels back
    await admin.getByRole("button", { name: "+ New match" }).click();
    await admin.locator("#fSport").selectOption("volleyball");
    await expect(admin.locator("#lblTeamA")).toHaveText("Team A");
    await admin.close();

    const m = await pool.query("SELECT config, category FROM matches WHERE id = $1", [id]);
    expect(m.rows[0]).toEqual({ config: { bestOf: 3, gamePoints: 15, winBy: 2, cap: 21 }, category: "girls" });

    // ---- the server refuses a point before the first server is picked ----
    const other = await scorerSocket(BASE_URL);
    try {
      const res = await new Promise((r) => other.emit("score:action",
        { id: "e2e-bd-early-" + RUN, matchId: id, type: "point", team: "A", value: 1 }, r));
      expect(res).toMatchObject({ ok: false, error: "pick who serves first" });
    } finally {
      other.disconnect();
    }

    // ---- scorer ----
    const dialogs = [];
    page.on("dialog", (d) => { dialogs.push(d.message()); d.accept(); });
    await page.goto("/scorer.html");
    await page.locator("#u").fill(SCORER);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.locator("#match").selectOption(id);
    await expect(page.locator("#bdServe")).toBeVisible();
    await expect(page.locator("#ttA")).toBeHidden();
    await expect(page.locator("#bdServeA")).toHaveText(A);
    await expect(page.locator("#bdServeB")).toHaveText(B);
    for (const b of ["bdServeA", "bdServeB"]) {
      const el = page.locator("#" + b);
      expect(await el.evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight), b + " text is not cut off").toBe(true);
      const box = await el.boundingBox();
      expect(box.x + box.width, b + " fits on the screen").toBeLessThanOrEqual(360);
    }

    // ---- student opens the match page before the first point ----
    const student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await student.goto("/match.html?id=" + id);
    await expect(student.locator("#nameA")).toHaveText(A);
    await expect(student.locator("#unit")).toHaveText("");
    await expect(student.locator("#gameNow")).toHaveText("Game 1: waiting for the first serve");

    // B serves first
    await page.locator("#bdServeB").click();
    expect(dialogs.at(-1)).toContain(B + " serves first. Correct?");
    await expect(page.locator("#bdServe")).toBeHidden();
    await expect(page.locator("#bdServing")).toHaveText("Serving: " + B);
    await expect(student.locator("#gameNow")).toHaveText("Game 1 of 3");  // student page: no "to 15 (max 21)", no "serves"

    for (const b of ["ttA", "ttB", "vbFinA", "vbFinB", "undo"]) {
      const el = page.locator("#" + b);
      await expect(el, b).toBeVisible();
      expect(await el.evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight), b + " text is not cut off").toBe(true);
      const box = await el.boundingBox();
      expect(box.height, b + " is tall enough to tap").toBeGreaterThanOrEqual(44);
      expect(box.x + box.width, b + " fits on the screen").toBeLessThanOrEqual(360);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);

    // one rally to A: A serves; UNDO: B serves again
    await page.locator("#ttA").click();
    await expect(page.locator("#pA")).toHaveText("1");
    await expect(page.locator("#bdServing")).toHaveText("Serving: " + A);
    await page.locator("#undo").click();
    await expect(page.locator("#pA")).toHaveText("0");
    await expect(page.locator("#bdServing")).toHaveText("Serving: " + B);

    // game 1: 13-13, then A wins 15-13
    for (let i = 0; i < 13; i++) {
      await page.locator("#ttA").click();
      await page.locator("#ttB").click();
    }
    await expect(page.locator("#pB")).toHaveText("13");
    await page.locator("#ttA").click();
    await expect(page.locator("#pA")).toHaveText("14");
    await page.locator("#ttA").click();
    await expect(page.locator("#gA")).toHaveText("1");
    await expect(page.locator("#vbInfo")).toHaveText("Game 2, to 15 (win by 2, max 21) · Games: 15-13");
    await expect(page.locator("#bdServing")).toHaveText("Serving: " + A);
    await expect(student.locator("#sA")).toHaveText("0");                 // live: the points of game 2 big (2026-12-05)
    await expect(student.locator("#gameLead")).toHaveText(A + " leads 1-0");
    await expect(student.locator("#history")).toHaveText("Game 1: 15-13");
    await expect(student.locator("#gameNow")).toHaveText("Game 2 of 3");

    // game 2: A wins 15-0 and the match
    for (let i = 0; i < 14; i++) await page.locator("#ttA").click();
    await expect(page.locator("#pA")).toHaveText("14");
    await page.locator("#ttA").click();
    await expect(page.locator("#status")).toHaveText("FINISHED. " + A + " won 2-0");
    await expect(page.locator("#vbFinish")).toBeHidden();
    await expect(page.locator("#bdServing")).toBeHidden();
    await expect(student.locator("#result")).toHaveText(A + " won 2-0");
    await expect(student.locator("#current")).toBeHidden();
    await expect(student.locator("#gameNow")).toBeHidden();
    await expect(student.locator("#gameLead")).toBeHidden();
    await expect(student.locator("#sA")).toHaveText("2");                 // finished: games won big, one row per game
    await expect(student.locator("#unit")).toHaveText("games");
    await expect(student.locator("#history")).toHaveText("Game 1: 15-13 Game 2: 15-0");   // toHaveText makes the line break a space
    expect(await student.evaluate(() => document.documentElement.scrollWidth), "match page: no sideways scrolling").toBeLessThanOrEqual(360);

    // home page: the finished match is in the Results tab (the home list is cached for 3 s: allow time)
    await student.goto("/#badminton/results");
    const card = student.locator("#list a", { hasText: "E2E Badminton " + RUN });
    // one row per team with its games (cardScore.js), the finished games under them
    await expect(card.locator(".tscore")).toHaveText(["2", "0"], { timeout: 20000 });
    await expect(card.locator(".tname")).toHaveText([A, B]);
    await expect(card.locator(".detail")).toHaveText("15-13, 15-0");
    await expect(card.locator(".trow").nth(1)).toHaveClass(/lost/);
    expect(await student.evaluate(() => document.documentElement.scrollWidth), "home page: no sideways scrolling").toBeLessThanOrEqual(360);
    await student.close();

    const ev = await pool.query("SELECT type, team, data FROM events WHERE match_id = $1 ORDER BY seq", [id]);
    expect(ev.rows[0]).toMatchObject({ type: "toss", team: null, data: { server: "B" } });
    expect(ev.rows.filter((r) => r.type === "point").length).toBe(1 + 26 + 2 + 15);
  } finally {
    if (id) {
      await pool.query("DELETE FROM events WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM matches WHERE id = $1", [id]);
    }
    await pool.end();
  }
});

// Team match (user 2027-01-01): the admin makes ONE match for two teams; the small matches are inside it.
const shot = (p, name) => (process.env.SHOTS ? p.screenshot({ path: process.env.SHOTS + "/" + name + ".png", fullPage: true }) : null);
const noSideways = async (p, what) => expect(await p.evaluate(() => document.documentElement.scrollWidth), what + ": no sideways scrolling").toBeLessThanOrEqual(360);

async function loginScorer(page) {
  await page.goto("/scorer.html");
  await page.locator("#u").fill(SCORER);
  await page.locator("#p").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator("#conn")).toHaveText("Connected");
}
// many points quickly, over a second connection of the same scorer
async function play(id, list) {
  const s = await scorerSocket(BASE_URL);
  try {
    let n = 0;
    for (const a of list) {
      const r = await new Promise((done) => s.emit("score:action", { id: "e2e-" + id + "-" + Date.now() + "-" + n++, matchId: id, ...a }, done));
      expect(r.ok, JSON.stringify(a) + ": " + r.error).toBe(true);
    }
  } finally { s.disconnect(); }
}
const pt = (team, n) => Array(n).fill({ type: "point", team, value: 1 });
async function remove(pool, id) {
  for (const t of ["events", "match_scorers"]) await pool.query("DELETE FROM " + t + " WHERE match_id = $1", [id]);
  await pool.query("DELETE FROM matches WHERE id = $1", [id]);
}

test("badminton team match (girls): one match in admin, names per match, students see every match and set", async ({ page, browser }) => {
  test.setTimeout(60000);
  const pool = openDb();
  let id = null;
  try {
    const admin = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    await admin.goto("/admin.html");
    await admin.locator("#u").fill(ADMIN);
    await admin.locator("#p").fill(PASSWORD);
    await admin.getByRole("button", { name: "Log in" }).click();
    await admin.getByRole("button", { name: "+ New match" }).click();
    await admin.locator("#fSport").selectOption("badminton");
    await expect(admin.locator("#tieHint")).toContainText("Choose the category");
    await admin.locator("#fCat").selectOption("girls");
    await expect(admin.locator("#tieHint")).toHaveText("Inside this one match: 3 matches: single, double, single. The first team to win 2 wins.");
    await admin.locator("#fTeamA").fill("IIIM");
    await admin.locator("#fTeamB").fill("DEPSTAR");
    await admin.locator("#fName").fill("E2E Team " + RUN);
    await admin.locator("#fPractice").check();                       // the test database keeps its points tables clean
    await admin.locator('#fScorers input[value="' + SCORER + '"]').check();
    await shot(admin, "tie-admin");
    const saved = admin.waitForResponse((r) => r.url().endsWith("/api/admin/matches") && r.request().method() === "POST");
    await admin.getByRole("button", { name: "Save" }).click();
    const body = await (await saved).json();
    expect(body.ok, JSON.stringify(body)).toBe(true);
    id = body.id;
    // open it again: still a team match
    await admin.locator("#matches .row, .row", { hasText: "E2E Team " + RUN }).first().getByRole("button", { name: "Edit" }).click();
    await expect(admin.locator("#fDoubles")).toHaveValue("team");
    await admin.close();

    const dialogs = [];
    page.on("dialog", (d) => { dialogs.push(d.message()); d.accept(); });
    await loginScorer(page);
    await page.locator("#match").selectOption(id);
    await expect(page.locator("#bdTieNow")).toHaveText("MATCH 1 of 3 · Singles");
    await expect(page.locator("#bdServeQ")).toHaveText("Match 1: who serves first?");
    const student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await student.goto("/match.html?id=" + id);
    await expect(student.locator("#gameNow")).toHaveText("Match 1 of 3 · Singles Starting soon");
    await expect(student.locator("#tie .tie-badge")).toHaveText(["Next", "Later", "Later"]);

    // names: 1 box per team for singles, 2 for doubles
    await expect(page.locator("#plToggle")).toHaveText("Player names: 0 of 3 matches filled. Tap to write");
    await page.locator("#plToggle").click();
    await expect(page.locator("#plTie input")).toHaveCount(8);
    await expect(page.locator("#tp1A1")).toHaveAttribute("placeholder", "IIIM player 2");
    for (const [box, name] of [["0A0", "Priya Shah"], ["0B0", "Neha Patel"], ["1A0", "Riya Mehta"], ["1A1", "Anjali Joshi"], ["1B0", "Kavya Desai"], ["1B1", "Isha Trivedi"]]) await page.locator("#tp" + box).fill(name);
    await shot(page, "tie-names");
    await page.locator("#plSave").click();
    await expect(page.locator("#plMsg")).toContainText("Saved");
    await noSideways(page, "scorer names");
    await page.locator("#plToggle").click();
    await expect(page.locator("#plToggle")).toHaveText("Player names: 2 of 3 matches filled. Tap to write");
    await expect(page.locator("#bdTieWho")).toHaveText("Priya Shah vs Neha Patel");
    await expect(student.locator("#tieVs")).toHaveText("Priya Shah vs Neha Patel");       // live, without a reload
    await expect(student.locator("#tie .tie-players")).toHaveText(["Priya Shah", "Neha Patel", "Riya Mehta & Anjali Joshi", "Kavya Desai & Isha Trivedi"]);

    // match 1: 15-11, 9-15, 15-12 for IIIM; the last point is tapped on the phone
    await page.locator("#bdServeA").click();
    await expect(page.locator("#ttA")).toBeVisible();
    await play(id, [...pt("B", 11), ...pt("A", 15), ...pt("A", 9), ...pt("B", 15), ...pt("B", 12), ...pt("A", 14)]);
    await expect(page.locator("#pA")).toHaveText("14");
    await expect(student.locator("#gameNow")).toHaveText("Match 1 of 3 · Singles Set 3 of 3");
    await page.locator("#ttA").click();
    await expect(page.locator("#bdTieNow")).toHaveText("MATCH 2 of 3 · Doubles");
    await expect(page.locator("#bdTieWon")).toHaveText("Matches won: IIIM 1 - 0 DEPSTAR");
    await expect(page.locator("#bdTieDone")).toHaveText("Match 1: IIIM won (15-11, 9-15, 15-12)");
    await expect(page.locator("#ttA")).toBeHidden();
    await expect(student.locator("#gameLead")).toHaveText("Matches: IIIM leads 1-0");
    await expect(student.locator("#tie .tie-badge")).toHaveText(["IIIM won", "Next", "Later"]);

    // match 2, live: 7-4 in the first set
    await page.locator("#bdServeB").click();
    expect(dialogs.at(-1)).toContain("DEPSTAR serves first");
    await play(id, [...pt("A", 7), ...pt("B", 4)]);
    await expect(student.locator("#sA")).toHaveText("7");
    await expect(student.locator("#gameNow")).toHaveText("Match 2 of 3 · Doubles Set 1 of 3");
    await expect(student.locator("#tieVs")).toHaveText("Riya Mehta & Anjali Joshi vs Kavya Desai & Isha Trivedi");
    await expect(student.locator("#tie .tie-match").nth(0).locator("td:not(.tie-who)")).toHaveText(["15", "9", "15", "11", "15", "12"]);
    await expect(student.locator("#tie .tie-match").nth(1).locator("td:not(.tie-who)")).toHaveText(["7", "–", "–", "4", "–", "–"]);
    await expect(student.locator("#teams")).toBeHidden();
    await expect(page.locator("#pA")).toHaveText("7");
    await expect(page.locator("#vbFinA")).toHaveText("Finish match 2: IIIM wins (walkover)");
    await noSideways(page, "scorer");
    await noSideways(student, "match page");
    await shot(page, "tie-scorer");
    await shot(student, "tie-live");
    await student.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
    await shot(student, "tie-live-dark");
    await student.evaluate(() => { delete document.documentElement.dataset.theme; });
    // the home card
    const home = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await home.goto("/#badminton/live");
    const card = home.locator("#list a", { hasText: "Match 2 of 3 · Set 1 · Matches 1-0" });
    await expect(card.first()).toBeVisible({ timeout: 20000 });
    await shot(home, "tie-home");

    // IIIM wins match 2: the team match is over, match 3 is not played
    await play(id, [...pt("A", 8), ...pt("A", 15)]);
    await expect(page.locator("#status")).toHaveText("FINISHED. IIIM won 2-0");
    await expect(page.locator("#scA")).toHaveText("2");
    await expect(student.locator("#result")).toHaveText("IIIM won 2-0");
    await expect(student.locator("#sA")).toHaveText("2");
    await expect(student.locator("#unit")).toHaveText("matches");
    await expect(student.locator("#tie .tie-badge")).toHaveText(["IIIM won", "IIIM won", "Not needed"]);
    await shot(student, "tie-end");
    await shot(page, "tie-scorer-end");
    // a player's name finds the match
    await home.goto("/#badminton/results");
    await home.reload();
    await home.locator("#search").fill("kavya");
    await expect(home.locator("#list a", { hasText: "IIIM" }).first()).toBeVisible({ timeout: 20000 });
    await shot(home, "tie-results");
    // UNDO: back in match 2
    await page.locator("#undo").click();
    await expect(page.locator("#bdTieNow")).toHaveText("MATCH 2 of 3 · Doubles");
    await expect(student.locator("#sA")).toHaveText("14");
    await student.close();
    await home.close();
  } finally {
    if (id) await remove(pool, id);
    await pool.end();
  }
});

test("badminton team match (faculty): sets to 11, END SET from 10-10, walkover ends only one match", async ({ page, browser }) => {
  const pool = openDb();
  const id = "e2e-" + RUN + "-bdfac";
  try {
    await pool.query(
      `INSERT INTO matches (id, name, sport, config, team_a, team_b, category, stage, practice)
       VALUES ($1, $1, 'badminton', $2, 'CHRF', 'DEPSTAR', 'male_faculty', 'group', true)`,
      [id, JSON.stringify({ bestOf: 3, gamePoints: 11, winBy: 2, cap: 21, openEnd: true, tie: ["S", "S", "S"] })]);
    await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ($1, $2)", [SCORER, id]);
    const dialogs = [];
    page.on("dialog", (d) => { dialogs.push(d.message()); d.accept(); });
    await loginScorer(page);
    await page.locator("#match").selectOption(id);
    await page.locator("#bdServeA").click();
    // the owner's example: 11-4, 2-11, 13-11
    await play(id, [...pt("B", 4), ...pt("A", 11), ...pt("A", 2), ...pt("B", 11), ...pt("A", 9), ...pt("B", 10), ...pt("A", 1)]);
    await expect(page.locator("#pA")).toHaveText("10");
    await expect(page.locator("#bdEndSet")).toBeVisible();
    await expect(page.locator("#bdEndSet")).toBeDisabled();                     // 10-10: nobody leads
    for (const t of ["A", "B", "A", "A"]) await page.locator("#tt" + t).click();
    await expect(page.locator("#bdEndSet")).toHaveText("END SET 3: CHRF wins 13-11");
    await expect(page.locator("#bdEndSet")).toBeEnabled();
    await shot(page, "tie-endset");
    await page.locator("#bdEndSet").click();
    expect(dialogs.at(-1)).toContain("End set 3? CHRF wins it 13-11.");
    await expect(page.locator("#bdTieNow")).toHaveText("MATCH 2 of 3 · Singles");
    await expect(page.locator("#bdEndSet")).toBeHidden();
    await expect(page.locator("#bdTieDone")).toHaveText("Match 1: CHRF won (11-4, 2-11, 13-11)");
    // a walkover of match 2 for the other team: match 3 decides
    await page.locator("#vbFinB").click();
    expect(dialogs.at(-1)).toContain("End MATCH 2 now and give it to DEPSTAR?");
    await expect(page.locator("#bdTieNow")).toHaveText("MATCH 3 of 3 · Singles");
    await page.locator("#vbFinA").click();
    await expect(page.locator("#status")).toHaveText("FINISHED. CHRF won 2-1");
    const student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await student.goto("/match.html?id=" + id);
    await expect(student.locator("#tie .tie-note")).toHaveText(["Walkover", "Walkover"]);
    await expect(student.locator("#tie .tie-badge")).toHaveText(["CHRF won", "DEPSTAR won", "CHRF won"]);
    await expect(page.locator("#rejBox")).toBeHidden();
    await student.close();
  } finally {
    await remove(pool, id);
    await pool.end();
  }
});
