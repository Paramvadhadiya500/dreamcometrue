// Pickleball (singles, one game to 11, win by 2, only the server scores) through the REAL server, database and pages:
//  - the ADMIN creates a Girls match: Team labels, "Knockout round" instead of Group, Mix refused;
//  - the SCORER on a 360 px phone: picks who serves, then POINT +1 or SERVE CHANGES after each rally, UNDO, 11-1 ends the match;
//    before the match the scorer types the player names (Team players box, like cricket);
//  - a STUDENT sees the names, the score, "Serving: ..." also when only the serve changes, the result, and the home card.
const { test, expect } = require("@playwright/test");
const { BASE_URL, RUN, SCORER, PASSWORD, ADMIN, openDb, scorerSocket } = require("./helpers");

test.use({ viewport: { width: 360, height: 740 } });

const A = "Priya Shah (CSPIT-CE)";
const B = "Neha Patel (DEPSTAR-IT)";

test("pickleball: admin creates it, scorer taps point or serve changes, student sees score and serve live", async ({ page, browser }) => {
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
    const stages = () => admin.locator("#fStage option").evaluateAll((o) => o.map((x) => x.value + (x.disabled ? "(off)" : "")));
    expect(await stages()).toEqual(["group", "quarter_final", "semi_final", "final"]);
    await admin.locator("#fSport").selectOption("pickleball");
    expect(await stages()).toEqual(["group(off)", "knockout", "quarter_final", "semi_final", "final"]);
    await expect(admin.locator("#fStage")).toHaveValue("knockout");
    await admin.locator("#fSport").selectOption("volleyball");                 // the other sports keep their own list
    expect(await stages()).toEqual(["group", "quarter_final", "semi_final", "final"]);
    await expect(admin.locator("#fStage")).toHaveValue("group");
    await admin.locator("#fSport").selectOption("pickleball");
    await expect(admin.locator("#lblTeamA")).toHaveText("Team A (team or player name)");
    await admin.locator("#fComp").fill("E2E Pickleball " + RUN);
    await admin.locator("#fTeamA").fill(A);
    await admin.locator("#fTeamB").fill(B);
    await admin.locator('#fScorers input[value="' + SCORER + '"]').check();
    await admin.locator("#fCat").selectOption("mix");
    await expect(admin.locator("#pkHint")).toHaveText("Pickleball is only for Student Boys and Student Girls");
    await admin.getByRole("button", { name: "Save" }).click();
    await expect(admin.locator("#fErr")).toContainText("pickleball is only for Boys and Girls");
    await admin.locator("#fCat").selectOption("girls");
    const saved = admin.waitForResponse((r) => r.url().endsWith("/api/admin/matches") && r.request().method() === "POST");
    await admin.getByRole("button", { name: "Save" }).click();
    const body = await (await saved).json();
    expect(body.ok, JSON.stringify(body)).toBe(true);
    id = body.id;
    expect(id).toMatch(/^pk-[0-9a-f]{6}$/);
    const m = await pool.query("SELECT config, category, stage FROM matches WHERE id = $1", [id]);
    expect(m.rows[0]).toEqual({ config: { gamePoints: 11, winBy: 2 }, category: "girls", stage: "knockout" });
    await admin.close();

    // the server refuses a rally before the first server is picked
    const other = await scorerSocket(BASE_URL);
    try {
      const res = await new Promise((r) => other.emit("score:action",
        { id: "e2e-pk-early-" + RUN, matchId: id, type: "point", team: "A", value: 1 }, r));
      expect(res).toMatchObject({ ok: false, error: "pick who serves first" });
    } finally {
      other.disconnect();
    }

    page.on("dialog", (d) => d.accept());
    await page.goto("/scorer.html");
    await page.locator("#u").fill(SCORER);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.locator("#match").selectOption(id);
    await expect(page.locator("#pkAsk")).toBeVisible();
    await expect(page.locator("#pkPlay")).toBeHidden();

    const student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await student.goto("/match.html?id=" + id);
    await expect(student.locator("#pkServe")).toHaveText("Waiting for the first serve");

    // the player names: scorer types them, the student sees them at once
    await page.locator("#plToggle").click();
    await page.locator("#plA").fill("Priya Shah");
    await page.locator("#plB").fill("Neha Patel");
    await page.getByRole("button", { name: "SAVE PLAYERS" }).click();
    await expect(page.locator("#plMsg")).toHaveText(/^Saved ✓/);
    await expect(student.locator("#teamsA li")).toHaveText(["Priya Shah"]);
    await expect(student.locator("#teamsB li")).toHaveText(["Neha Patel"]);

    await page.locator("#pkFirstB").click();
    await expect(page.locator("#pkNow")).toHaveText("SERVING NOW" + B + "Serves from the RIGHT side");
    await expect(student.locator("#pkServe")).toHaveText("Serving: " + B);
    for (const b of ["pkPoint", "pkChange", "pkFinA", "pkFinB", "undo"]) {
      const el = page.locator("#" + b);
      await expect(el, b).toBeVisible();
      expect(await el.evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight), b + " text is not cut off").toBe(true);
      const box = await el.boundingBox();
      expect(box.height, b + " is tall enough to tap").toBeGreaterThanOrEqual(44);
      expect(box.x + box.width, b + " fits on the screen").toBeLessThanOrEqual(360);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);

    // B scores; A wins a rally: no point, only the serve changes; UNDO gives the serve back
    await page.locator("#pkPoint").click();
    await expect(page.locator("#scB")).toHaveText("1");
    await expect(page.locator("#pkNow")).toHaveText("SERVING NOW" + B + "Serves from the LEFT side");
    await page.locator("#pkChange").click();
    await expect(student.locator("#pkServe")).toHaveText("Serving: " + A);
    await expect(student.locator("#sA")).toHaveText("0");
    await expect(student.locator("#sB")).toHaveText("1");
    await page.locator("#undo").click();
    await expect(student.locator("#pkServe")).toHaveText("Serving: " + B);
    await page.locator("#pkChange").click();
    await expect(page.locator("#pkNow")).toHaveText("SERVING NOW" + A + "Serves from the RIGHT side");
    if (process.env.SHOTS) {
      await page.screenshot({ path: process.env.SHOTS + "/pk-scorer.png", fullPage: true });
      await student.screenshot({ path: process.env.SHOTS + "/pk-student.png", fullPage: true });
    }

    for (let i = 0; i < 10; i++) await page.locator("#pkPoint").click();
    await expect(page.locator("#scA")).toHaveText("10");
    await page.locator("#pkPoint").click();
    await expect(page.locator("#status")).toHaveText("FINISHED. " + A + " won 11-1");
    await expect(page.locator("#pkControls")).toBeHidden();
    await expect(student.locator("#result")).toHaveText(A + " won 11-1");
    await expect(student.locator("#pkServe")).toBeHidden();
    expect(await student.evaluate(() => document.documentElement.scrollWidth), "match page: no sideways scrolling").toBeLessThanOrEqual(360);

    // home page: its own circle, the result, no points table
    await student.goto("/#pickleball/results");
    const card = student.locator("#list a", { hasText: "E2E Pickleball " + RUN });
    await expect(card.locator(".tscore")).toHaveText(["11", "1"], { timeout: 20000 });
    await expect(card.locator(".trow").nth(1)).toHaveClass(/lost/);
    if (process.env.SHOTS) {
      await student.screenshot({ path: process.env.SHOTS + "/pk-results.png" });
      await student.goto("/");
      await student.waitForTimeout(500);
      await student.screenshot({ path: process.env.SHOTS + "/pk-home.png", fullPage: true });
    }
    await student.close();
  } finally {
    if (id) {
      await pool.query("DELETE FROM events WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM matches WHERE id = $1", [id]);
    }
    await pool.end();
  }
});
