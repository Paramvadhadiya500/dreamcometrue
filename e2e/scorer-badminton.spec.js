// Badminton (singles, best of 3 games to 15, win by 2, cap 21) through the REAL server, database and pages:
//  - the ADMIN creates a Female Faculty match in the admin form: Player labels, the rule text, Singles/Doubles, Mix refused for singles;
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
    await expect(admin.locator("#bdGroup")).toContainText("Singles or doubles, best of 3 games");
    await expect(admin.locator("#fDoubles")).toHaveValue("false");                  // a new match is singles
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
    await expect(admin.locator("#bdHint")).toHaveText("Badminton Mix is only for doubles: choose Doubles, or another category");
    await admin.getByRole("button", { name: "Save" }).click();
    await expect(admin.locator("#fErr")).toContainText("badminton Mix is only for doubles");
    await admin.locator("#fDoubles").selectOption("true");
    await expect(admin.locator("#bdHint")).toHaveText("");                         // Mix doubles is fine
    await admin.locator("#fDoubles").selectOption("false");

    await admin.locator("#fCat").selectOption("female_faculty");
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
    expect(m.rows[0]).toEqual({ config: { bestOf: 3, gamePoints: 15, winBy: 2, cap: 21 }, category: "female_faculty" });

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
