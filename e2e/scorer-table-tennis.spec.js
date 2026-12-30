// Table tennis (user 2026-12-30): player against player, no live score, only the final result. Through the REAL server,
// database and pages: the ADMIN creates the match, STUDENTS see no score and never LIVE, the SCORER types the games once,
// students see the result at once; UNDO takes it back; walkover; no Live / Points tab.
const { test, expect } = require("@playwright/test");
const { RUN, SCORER, PASSWORD, ADMIN, openDb } = require("./helpers");

test.use({ viewport: { width: 360, height: 740 } });

const A = "Rahul Shah (CSPIT-CE)";
const B = "Amit Patel (DEPSTAR-IT)";

test("table tennis: admin creates it, scorer saves the final result once, student sees it", async ({ page, browser }) => {
  test.setTimeout(60000);
  const pool = openDb();
  const comp = "E2E TT " + RUN;
  let id = null;
  try {
    const admin = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    await admin.goto("/admin.html");
    await admin.locator("#u").fill(ADMIN);
    await admin.locator("#p").fill(PASSWORD);
    await admin.getByRole("button", { name: "Log in" }).click();
    await admin.getByRole("button", { name: "+ New match" }).click();
    await admin.locator("#fSport").selectOption("table_tennis");
    await expect(admin.locator("#lblTeamA")).toHaveText("Player A (name + institute)");
    await expect(admin.locator("#dbGroup")).toBeHidden();
    await expect(admin.locator("#fBest option")).toHaveText(["3 games", "5 games"]);
    await admin.locator("#fComp").fill(comp);
    await admin.locator("#fTeamA").fill(A);
    await admin.locator("#fTeamB").fill(B);
    await admin.locator("#fTime").fill("2026-12-01T10:00");                    // its time has come: still not LIVE
    await admin.locator('#fScorers input[value="' + SCORER + '"]').check();
    await admin.locator("#fCat").selectOption("mix");
    await expect(admin.locator("#ttHint")).toHaveText("Table tennis is not for Mix");
    await admin.locator("#fCat").selectOption("boys");
    const saved = admin.waitForResponse((r) => r.url().endsWith("/api/admin/matches") && r.request().method() === "POST");
    await admin.getByRole("button", { name: "Save" }).click();
    const body = await (await saved).json();
    expect(body.ok, JSON.stringify(body)).toBe(true);
    id = body.id;
    await admin.close();

    // ---- students before the result ----
    const student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await student.goto("/match.html?id=" + id);
    await expect(student.locator("#status")).toHaveText("RESULT AFTER THE MATCH");
    await expect(student.locator("#duel")).toBeHidden();
    await expect(student.locator("#history")).toHaveText("Table tennis has no live score. The score comes here after the match.");
    const home = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await home.goto("/#table-tennis");
    const tabs = home.locator("#tabs a:visible");
    await expect(tabs).toHaveText(["Schedule", "Results"]);
    // the first thing on the page: no live score, and where to look
    const note = home.locator("#list > .nolive");
    await expect(home.locator("#list > :first-child")).toHaveClass("nolive");
    await expect(note).toContainText("Table Tennis has no live score");
    await note.getByRole("link", { name: "Results" }).click();
    await expect(home).toHaveURL(/#table-tennis\/results$/);
    await expect(note).toBeVisible();
    await note.getByRole("link", { name: "Schedule" }).click();
    await expect(home).toHaveURL(/#table-tennis\/schedule$/);
    expect(await home.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);
    const card = home.locator("#list a.card", { hasText: comp });
    await expect(card.locator(".badge")).toHaveText("RESULT SOON", { timeout: 20000 });
    await expect(card.locator(".tscore")).toHaveCount(0);
    await expect(card).toContainText(A);                                       // names and time only: not a link, no arrow
    await expect(card).not.toHaveAttribute("href");
    await expect(card.locator(".chev")).toHaveCount(0);
    await card.click();
    await expect(home).toHaveURL(/#table-tennis\/schedule$/);
    if (process.env.SHOTS) { await student.screenshot({ path: process.env.SHOTS + "/tt-before.png" }); await home.screenshot({ path: process.env.SHOTS + "/tt-schedule.png" }); }

    // ---- scorer ----
    page.on("dialog", (d) => d.accept());
    await page.goto("/scorer.html");
    await page.locator("#u").fill(SCORER);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.locator("#match").selectOption(id);
    await expect(page.locator("#status")).toHaveText("NO RESULT YET");
    for (const gone of ["startBox", "ttControls", "plBox", "trRow4"]) await expect(page.locator("#" + gone), gone).toBeHidden();
    await expect(page.locator("#trSave")).toBeDisabled();
    const fill = async (n, a, b) => { await page.locator("#trA" + n).fill(String(a)); await page.locator("#trB" + n).fill(String(b)); };
    await fill(1, 11, 10);
    await expect(page.locator("#trMsg")).toContainText("11-10 cannot be a final score");
    await fill(1, 11, 9);
    await fill(2, 3, 11);
    await expect(page.locator("#trMsg")).toContainText("Game 3 is missing");
    await fill(3, 2, 11);
    await expect(page.locator("#trMsg")).toHaveText(B + " wins 2-1");
    for (const b of ["trA1", "trB3", "trSave", "trFinA", "trFinB", "undo"]) {
      const box = await page.locator("#" + b).boundingBox();
      expect(box.height, b + " is tall enough to tap").toBeGreaterThanOrEqual(44);
      expect(box.x + box.width, b + " fits on the screen").toBeLessThanOrEqual(360);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/tt-scorer.png", fullPage: true });
    await page.locator("#trSave").click();
    await expect(page.locator("#status")).toHaveText("FINISHED. " + B + " won 2-1");
    await expect(page.locator("#trControls")).toBeHidden();
    await expect(page.locator("#scA")).toHaveText("1");
    await expect(page.locator("#scB")).toHaveText("2");

    // ---- students after it ----
    await expect(student.locator("#status")).toHaveText("FINISHED");
    await expect(student.locator("#result")).toHaveText(B + " won 2-1");
    await expect(student.locator("#duel")).toBeVisible();
    await expect(student.locator("#sA")).toHaveText("1");
    await expect(student.locator("#sB")).toHaveText("2");
    await expect(student.locator("#history")).toHaveText("Game 1: 11-9\nGame 2: 3-11\nGame 3: 2-11");
    expect(await student.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);
    await home.goto("/#table-tennis/results");
    await expect(card.locator(".tscore")).toHaveText(["1", "2"], { timeout: 25000 });
    await expect(card.locator(".detail")).toHaveText("11-9, 3-11, 2-11");
    await expect(card).toHaveAttribute("href", "/match.html?id=" + id);        // a result opens the match page
    if (process.env.SHOTS) { await student.screenshot({ path: process.env.SHOTS + "/tt-after.png" }); await home.screenshot({ path: process.env.SHOTS + "/tt-results.png" }); }

    // ---- wrong: UNDO, then a walkover ----
    await page.locator("#undo").click();
    await expect(page.locator("#trA1")).toHaveValue("11");
    await expect(student.locator("#status")).toHaveText("RESULT AFTER THE MATCH");
    await expect(student.locator("#duel")).toBeHidden();
    await page.locator("#trFinA").click();
    await expect(student.locator("#result")).toHaveText(A + " won (walkover)");
    await expect(student.locator("#history")).toHaveText("");

    await home.goto("/#table-tennis/points");                                   // an old link: the Schedule tab
    await expect(home.locator('#tabs a[aria-current="page"]')).toHaveText("Schedule");
    await home.goto("/#badminton");
    await expect(tabs).toHaveText(["Live", "Schedule", "Results", "Points"]);
    await expect(note).toHaveCount(0);                                         // only table tennis
    await student.close();
    await home.close();
  } finally {
    if (id) for (const [t, c] of [["events", "match_id"], ["match_scorers", "match_id"], ["matches", "id"]]) await pool.query(`DELETE FROM ${t} WHERE ${c} = $1`, [id]);
    await pool.end();
  }
});
