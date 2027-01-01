// Kho-Kho ("Other sport") final through the REAL server and database, scorer and student on 360 px phones:
// level 2-2 -> FINISH warns "DRAW" (Cancel) -> the scorer picks the winner -> the student sees it; UNDO; then a walkover.
const { test, expect } = require("@playwright/test");
const { RUN, SCORER, PASSWORD, openDb } = require("./helpers");

test.use({ viewport: { width: 360, height: 740 } });

const A = "Computer Science Engineering";
const B = "Mechanical Engineering Department";

test("kho-kho: the scorer picks the winner of a level final, and a walkover", async ({ page, browser }) => {
  const pool = openDb();
  const id = "e2e-kho-" + RUN;
  try {
    await pool.query(
      `INSERT INTO matches (id, name, sport, competition, team_a, team_b, category, stage)
       VALUES ($1, 'E2E Kho', 'simple', $2, $3, $4, 'boys', 'final')`, [id, "Kho-Kho", A, B]);
    await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ($1, $2)", [SCORER, id]);

    const dialogs = [];
    let accept = true;
    page.on("dialog", (d) => { dialogs.push(d.message()); return accept ? d.accept() : d.dismiss(); });
    await page.goto("/scorer.html");
    await page.locator("#u").fill(SCORER);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.locator("#match").selectOption(id);
    await expect(page.locator("#sFinB")).toHaveText("Finish: " + B + " wins");
    for (const b of ["finish", "sFinA", "sFinB"]) {
      const el = page.locator("#" + b);
      expect(await el.evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight), b + " text is not cut off").toBe(true);
      const box = await el.boundingBox();
      expect(box.height, b + " is tall enough to tap").toBeGreaterThanOrEqual(44);
      expect(box.x + box.width, b + " fits on the screen").toBeLessThanOrEqual(360);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);

    const student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await student.goto("/match.html?id=" + id);
    await page.locator("#sA2").click();
    await page.locator("#sB2").click();
    await expect(student.locator("#sB")).toHaveText("2");
    await expect(page.locator("#pending")).toHaveText("All entries sent");

    accept = false;
    await page.locator("#finish").click();
    expect(dialogs.at(-1)).toContain("ends as a DRAW");
    await expect(page.locator("#status")).toHaveText("LIVE");

    accept = true;
    await page.locator("#sFinB").click();
    await expect(page.locator("#status")).toHaveText("FINISHED. " + B + " won on tie-break (2-2)");
    await expect(page.locator("#sPick")).toBeHidden();
    await expect(student.locator("#result")).toHaveText(B + " won on tie-break (2-2)");

    // UNDO everything, then a walkover at 0-0
    for (const status of ["LIVE", "LIVE", "NOT STARTED YET"]) {
      await page.locator("#undo").click();
      await expect(page.locator("#pending")).toHaveText("All entries sent");
      await expect(page.locator("#status")).toHaveText(status);
    }
    await page.locator("#sFinA").click();
    await expect(student.locator("#result")).toHaveText(A + " won (walkover)");

    await student.goto("/#kho-kho/results");
    const card = student.locator("#list a", { hasText: A });
    await expect(card).toContainText(A + " won (walkover)", { timeout: 20000 });
    expect(await student.evaluate(() => document.documentElement.scrollWidth), "home page: no sideways scrolling").toBeLessThanOrEqual(360);
    await student.close();
  } finally {
    await pool.query("DELETE FROM events WHERE match_id = $1", [id]);
    await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [id]);
    await pool.query("DELETE FROM matches WHERE id = $1", [id]);
    await pool.end();
  }
});
