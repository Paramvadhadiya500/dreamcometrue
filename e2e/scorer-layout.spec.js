// Scorer page layout on a phone (360 x 740) and a laptop (1366 x 768), through the REAL server and database:
//  - the game line ("Basketball (Boys) · Final") above the match name and at the start of the match list;
//  - Log out is behind the menu button (not next to the match list);
//  - the top bar stays on screen and shows the last entry ("Counted: +3 for ...");
//  - phone: one column, no sideways scroll; scrolled down, a small score shows in the top bar;
//  - laptop: score on the left, buttons on the right; no small score bar;
//  - every visible button is tall enough to tap.
const { test, expect } = require("@playwright/test");
const { RUN, SCORER, PASSWORD, openDb } = require("./helpers");

const SIZES = [
  { name: "phone", width: 360, height: 740 },
  { name: "laptop", width: 1366, height: 768 },
];

for (const size of SIZES) {
  test("scorer layout on a " + size.name + " (" + size.width + " px): game line, menu, last entry, columns", async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    const pool = openDb();
    const id = "e2e-lay-" + size.name + "-" + RUN;
    try {
      await pool.query(
        `INSERT INTO matches (id, name, sport, config, team_a, team_b, category, stage)
         VALUES ($1, 'CSE vs ECE', 'basketball', $2, 'CSE', 'ECE', 'boys', 'final')`,
        [id, JSON.stringify({ quarterMinutes: 7, overtimeMinutes: 5 })]
      );
      await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ($1, $2)", [SCORER, id]);

      page.on("dialog", (d) => d.accept());
      await page.goto("/scorer.html");
      await page.locator("#u").fill(SCORER);
      await page.locator("#p").fill(PASSWORD);
      await page.getByRole("button", { name: "Log in" }).click();
      await page.locator("#match").selectOption(id);
      await expect(page.locator("#bbControls")).toBeVisible();

      // which game this is
      await expect(page.locator("#game")).toHaveText("Basketball (Boys) · Final");
      await expect(page.locator("#match option[value='" + id + "']")).toHaveText("Basketball (Boys) · Final: CSE vs ECE");

      // Log out is hidden behind the menu button
      const logout = page.getByRole("button", { name: "Log out" });
      await expect(logout).toBeHidden();
      await page.getByRole("button", { name: "Menu" }).click();
      await expect(logout).toBeVisible();
      await expect(page.locator("#who")).toHaveText(SCORER + " (scorer)");
      await page.getByRole("button", { name: "Menu" }).click();
      await expect(logout).toBeHidden();

      // the last entry in the top bar
      await expect(page.locator("#lastEntry")).toBeHidden();
      await page.locator("#bbA3").click();
      await expect(page.locator("#bbA")).toHaveText("3");
      await expect(page.locator("#lastEntry")).toHaveText("✓ Counted: +3 for CSE");

      // never wider than the screen
      expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(size.width);

      // every visible button is tall enough to tap
      const short = await page.locator("button:visible").evaluateAll((els) =>
        els.filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.id || e.textContent));
      expect(short, "buttons shorter than 44 px").toEqual([]);

      const box = await page.locator("#cols > .box").boundingBox();
      const controls = await page.locator("#controlsCol").boundingBox();
      if (size.name === "laptop") {
        expect(controls.x, "laptop: buttons to the right of the score").toBeGreaterThanOrEqual(box.x + box.width);
      } else {
        expect(controls.y, "phone: buttons under the score").toBeGreaterThanOrEqual(box.y + box.height - 1);
      }

      // scroll to the bottom: the top bar stays at the top; the small score shows on the phone only
      await page.locator("#undo").scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect.poll(async () => (await page.locator("#topBar").boundingBox()).y).toBe(0);
      await expect(page.locator("#lastEntry")).toBeInViewport();
      if (size.name === "phone") {
        await expect(page.locator("#mini")).toBeVisible();
        await expect(page.locator("#mini")).toHaveText("CSE 3 : 0 ECE");
      } else {
        await expect(page.locator("#mini")).toBeHidden();
        await expect(page.locator("#scA")).toBeInViewport();     // the score card on the left stays in view
      }
    } finally {
      await pool.query("DELETE FROM events WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM matches WHERE id = $1", [id]);
      await pool.end();
    }
  });
}
