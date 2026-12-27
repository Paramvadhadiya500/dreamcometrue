// Badminton / table tennis DOUBLES (user 2026-12-05), through the REAL server, database and pages:
//  - a badminton doubles match (Mix allowed): the scorer gets the Team players box and saves the 2 names;
//  - the student match page says "· Doubles ·" in the title line and shows the 2 names under Teams;
//  - the home card says "Doubles"; the score is the same as singles (best of 3 to 15).
const { test, expect } = require("@playwright/test");
const { BASE_URL, RUN, SCORER, PASSWORD, openDb, waitUntilOnHome } = require("./helpers");

test.use({ viewport: { width: 360, height: 740 } });

test("badminton doubles: scorer types the 2 players, student sees Doubles and the names", async ({ page, browser }) => {
  const pool = openDb();
  const id = "e2e-" + RUN + "-dbl";
  const comp = "E2E Doubles " + RUN;
  try {
    await pool.query(
      `INSERT INTO matches (id, name, sport, config, team_a, team_b, competition, category, stage)
       VALUES ($1, $2, 'badminton', $3, 'CSE', 'ECE', $4, 'mix', 'semi_final')`,
      [id, "E2E doubles " + RUN, JSON.stringify({ bestOf: 3, gamePoints: 15, winBy: 2, cap: 21, doubles: true }), comp]);
    await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ($1, $2)", [SCORER, id]);

    // ---- scorer: the Team players box is there for doubles ----
    await page.goto("/scorer.html");
    await page.locator("#u").fill(SCORER);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.locator("#conn")).toHaveText("Connected");
    await page.locator("#match").selectOption(id);
    await expect(page.locator("#status")).toHaveText("NOT STARTED YET");
    await page.locator("#plToggle").click();                                // folded until opened (user 2026-12-06)
    await expect(page.locator("#plForm")).toBeVisible();
    await expect(page.locator("#plLabelA")).toHaveText("CSE players");
    await page.locator("#plA").fill("Rahul Shah\nAmit Patel");
    await page.locator("#plB").fill("Ravi Mehta\nKiran Desai");
    await page.getByRole("button", { name: "SAVE PLAYERS" }).click();
    await expect(page.locator("#plMsg")).toHaveText(/^Saved ✓/);

    // ---- student: "Doubles" in the title line, the names under Teams ----
    const student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await student.goto("/match.html?id=" + id);
    await expect(student.locator("#meta")).toContainText(comp + " (Mix) · Doubles · Semi Final");
    await expect(student.locator("#teams")).toBeVisible();
    await expect(student.locator("#teamsA li")).toHaveText(["Rahul Shah", "Amit Patel"]);
    await expect(student.locator("#teamsB li")).toHaveText(["Ravi Mehta", "Kiran Desai"]);
    expect(await student.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);

    // ---- home card: "Doubles" next to the competition (the home list is cached for 3 s: allow time) ----
    await waitUntilOnHome(BASE_URL, id);     // or the page can open with the 3 s old list and ask again only after 60 s (nothing live)
    await student.goto("/#badminton/live");
    const card = student.locator("#list a", { hasText: "CSE" }).filter({ hasText: comp });
    await expect(card.locator(".meta")).toHaveText(comp + " (Mix) · Doubles · Semi Final", { timeout: 20000 });
    await student.close();
  } finally {
    await pool.query("DELETE FROM events WHERE match_id = $1", [id]);
    await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [id]);
    await pool.query("DELETE FROM matches WHERE id = $1", [id]);
    await pool.end();
  }
});
