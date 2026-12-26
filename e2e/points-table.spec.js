// Points tables (user 2026-12-26) through the real server and pages: the admin makes a match and a practice match, the
// table counts only the real one, the admin corrects a number, and a student sees all teams on a 360 px phone.
const { test, expect } = require("@playwright/test");
const { BASE_URL, RUN, SCORER, ADMIN, PASSWORD, openDb, scorerSocket } = require("./helpers");

const TABLE = "Tug of War (Male Faculty)";                  // no other browser test uses this table
const cells = (page, team) => page.locator("tr", { has: page.locator("td:first-child", { hasText: team }) }).locator("td");

test("admin: practice box, table, correction; student: all teams, no Points tab for cricket", async ({ page, browser }) => {
  const pool = openDb();
  const name = "E2E Points " + RUN;
  try {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/admin.html");
    await page.locator("#u").fill(ADMIN);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    const make = async (n, teamA, practice) => {
      await page.getByRole("button", { name: "+ New match" }).click();
      await page.locator("#fSport").selectOption("tug_of_war");
      await page.locator("#fCat").selectOption("male_faculty");
      await page.locator("#fTeamA").fill(teamA);
      await page.locator("#fTeamB").fill("CSPIT EC + E.E. + E.M.D.");
      await page.locator("#fName").fill(n);
      await page.locator("#fPractice").setChecked(practice);
      await page.locator('#fScorers input[value="' + SCORER + '"]').check();
      await page.locator("#fSave").click();
      await expect(page.locator("#formBox")).toBeHidden();
    };
    await make(name + " real", "CSPIT Civil + Mechanical + Workshop", false);
    await make(name + " test", "CSPIT Civil + Mechanical + Workshop", true);
    await make(name + " bad", "Nobody", false);
    await expect(page.locator("#matchList .row", { hasText: name + " test" })).toContainText("PRACTICE");
    await expect(page.locator("#matchList .row", { hasText: name + " bad" })).toContainText("Does not count in the points table");
    // the scorer ends both: team A wins (through the server, like a scorer phone)
    const ids = (await pool.query("SELECT id FROM matches WHERE name IN ($1::text || ' real', $1::text || ' test')", [name])).rows.map((r) => r.id);
    const socket = await scorerSocket(BASE_URL);
    try {
      for (const id of ids) {
        const a = await socket.timeout(5000).emitWithAck("score:action", { matchId: id, id: "fin-" + id, type: "finish", data: { winner: "A" } });
        expect(a.ok, JSON.stringify(a)).toBe(true);
      }
    } finally { socket.close(); }

    await page.locator("#tabPoints").click();
    await page.locator("#ptTable").selectOption(TABLE);
    await page.locator("#ptRefresh").click();
    await expect(cells(page, "CSPIT Civil + Mechanical + Workshop").nth(1)).toHaveText("1");
    await expect(cells(page, "CSPIT Civil + Mechanical + Workshop").nth(5)).toHaveText("2");
    await expect(page.locator("#ptProblems")).toContainText('"Nobody" not in the list of 16 teams');

    await page.getByRole("button", { name: "Edit IIIM" }).click();
    await page.locator("#ptDrawn").fill("1");
    await page.locator("#ptSave").click();
    await expect(page.locator("#ptFormErr")).toHaveText("Reason is required");
    await page.locator("#ptReason").fill("played on paper");
    await page.locator("#ptSave").click();
    await expect(page.locator("#ptForm")).toBeHidden();
    await expect(cells(page, "IIIM").first()).toContainText("Corrected +1 D by " + ADMIN);
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/points-admin.png", fullPage: true });

    const student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await student.goto("/#tug-of-war/points");
    // every category has its own table, also without a match; the first one is open
    const chips = student.getByRole("navigation", { name: "Category" }).getByRole("link");
    await expect(chips).toHaveText(["Boys", "Girls", "Male Faculty", "Female Faculty", "Mix"]);
    await expect(student.locator("#list h2")).toHaveText(["Tug of War (Boys)"]);
    await chips.nth(2).click();
    await expect(chips.nth(2)).toHaveAttribute("aria-current", "true");
    await expect(student).toHaveURL(/#tug-of-war\/points\/male-faculty$/);
    await expect(student.locator("#list h2")).toHaveText([TABLE]);
    await expect(student.locator(".guide > div")).toHaveText(["PPlayed", "WWon = 2 points", "LLost = 0 points", "DDraw = 1 point",
      "PtsTotal points"]);
    const mine = student.locator("#list > div", { has: student.getByRole("heading", { name: TABLE }) });
    await expect(mine.locator("tr")).toHaveCount(17);
    await expect(mine.locator("th")).toHaveText(["Team", "P", "W", "L", "D", "Pts"]);
    await expect(mine.locator("tr").nth(1).locator("td")).toHaveText(["CSPIT Civil + Mechanical + Workshop", "1", "1", "0", "0", "2"]);
    await expect(mine.locator("tr").nth(2).locator("td")).toHaveText(["IIIM", "1", "0", "0", "1", "1"]);
    expect(await student.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);
    if (process.env.SHOTS) await student.screenshot({ path: process.env.SHOTS + "/points-student.png" });
    await student.locator("[data-theme-toggle]:visible").click();
    if (process.env.SHOTS) await student.screenshot({ path: process.env.SHOTS + "/points-dark.png" });
    await student.goto("/#tug-of-war/results");
    await expect(student.locator("#list a", { hasText: "Practice" }).first()).toBeVisible();

    await student.goto("/#cricket/points");
    await expect(student.locator('#tabs a[data-tab="live"]')).toHaveAttribute("aria-current", "page");
    await expect(student.locator('#tabs a[data-tab="points"]')).toBeHidden();
    if (process.env.SHOTS) await student.screenshot({ path: process.env.SHOTS + "/points-cricket.png" });
    await student.close();

    await page.getByRole("button", { name: "Remove correction of IIIM" }).click();
    await expect(cells(page, "IIIM").nth(1)).toHaveText("0");
  } finally {
    await pool.query("DELETE FROM points_corrections WHERE table_name = $1", [TABLE]);
    await pool.query("DELETE FROM events WHERE match_id IN (SELECT id FROM matches WHERE name LIKE $1::text || '%')", [name]);
    await pool.query("DELETE FROM match_scorers WHERE match_id IN (SELECT id FROM matches WHERE name LIKE $1::text || '%')", [name]);
    await pool.query("DELETE FROM matches WHERE name LIKE $1::text || '%'", [name]);
    await pool.end();
  }
});

// Faculty volleyball (user 2026-12-26): every set to 15; Shooting Volleyball is made with one choice in the form.
// The longest team names must fit on a 360 px phone: card, match page, scorer page.
test("Shooting Volleyball: admin form, sets to 15, long faculty names fit on the phone", async ({ page, browser }) => {
  const pool = openDb();
  const A = "CSPIT Civil + Mechanical + Workshop", B = "CSPIT EC + E.E. + E.M.D.";
  const name = "E2E Shooting " + RUN;
  try {
    await page.goto("/admin.html");
    await page.locator("#u").fill(ADMIN);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.getByRole("button", { name: "+ New match" }).click();
    await page.locator("#fSport").selectOption("volleyball");
    await page.locator("#fCat").selectOption("boys");
    await expect(page.locator("#vbHint")).toContainText("sets to 25");
    await expect(page.locator("#teamList option")).toHaveCount(17);
    await page.locator("#fShoot").selectOption("true");
    await expect(page.locator("#fCat")).toHaveValue("male_faculty");
    await expect(page.locator("#fStage")).toHaveValue("knockout");
    await expect(page.locator("#vbHint")).toContainText("every set to 15");
    await expect(page.locator("#teamList option")).toHaveCount(16);
    await page.locator("#fTeamA").fill(A);
    await page.locator("#fTeamB").fill(B);
    await page.locator("#fName").fill(name);
    await page.locator('#fScorers input[value="' + SCORER + '"]').check();
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/admin/matches") && r.request().method() === "POST");
    await page.locator("#fSave").click();
    const { id } = await (await saved).json();
    const socket = await scorerSocket(BASE_URL);
    let n = 0;
    try {
      for (let i = 0; i < 16; i++) {
        const a = await socket.timeout(5000).emitWithAck("score:action", { matchId: id, id: "sh-" + id + "-" + ++n, type: "point", team: "A", value: 1 });
        expect(a.ok, JSON.stringify(a)).toBe(true);
        if (i === 14) expect([a.state.setsA, a.state.target]).toEqual([1, 15]);
      }
    } finally { socket.close(); }

    const phone = await browser.newPage({ viewport: { width: 360, height: 740 } });
    const fits = async (what) => {
      expect(await phone.evaluate(() => document.documentElement.scrollWidth), what).toBeLessThanOrEqual(360);
      if (process.env.SHOTS) await phone.screenshot({ path: process.env.SHOTS + "/sh-" + what + ".png" });
    };
    await phone.goto("/#volleyball/live");
    await expect(phone.locator("#list a", { hasText: "Shooting Volleyball (Male Faculty)" })).toContainText(A);
    await fits("card");
    await phone.goto("/match.html?id=" + id);
    await expect(phone.locator("body")).toContainText(A);
    await fits("match");
    await phone.goto("/scorer.html");
    await phone.locator("#u").fill(SCORER);
    await phone.locator("#p").fill(PASSWORD);
    await phone.getByRole("button", { name: "Log in" }).click();
    await phone.locator("#match").selectOption(id);
    await expect(phone.locator("#vbInfo")).toHaveText("Set 2, to 15 (win by 2)");
    await fits("scorer");
    await phone.goto("/#volleyball/points/male-faculty");
    await expect(phone.locator("#list h2")).toHaveText(["Shooting Volleyball (Male Faculty)", "Volleyball (Male Faculty)"]);
    await fits("points");
    await phone.close();
  } finally {
    const mine = "(SELECT id FROM matches WHERE name = $1)";
    await pool.query("DELETE FROM events WHERE match_id IN " + mine, [name]);
    await pool.query("DELETE FROM match_scorers WHERE match_id IN " + mine, [name]);
    await pool.query("DELETE FROM matches WHERE name = $1", [name]);
    await pool.end();
  }
});
