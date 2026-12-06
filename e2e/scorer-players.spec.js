// Team players box on the scorer page, through the REAL server, database and page (360 px phone):
//  - open before START, the scorer types both lists (shirt optional) and saves; the database has the cleaned list;
//  - a bad line is refused with the server's message and the typed text stays;
//  - after the match has started the box is folded; it still opens and saves (no lock);
//  - a second phone with an old list cannot overwrite (409) and gets "Load the saved list";
//  - a badminton match has no box; the score buttons still work while the box is there.
const { test, expect } = require("@playwright/test");
const { RUN, SCORER, PASSWORD, openDb } = require("./helpers");

test.use({ viewport: { width: 360, height: 740 } });

async function loginScorer(page) {
  await page.goto("/scorer.html");
  await page.locator("#u").fill(SCORER);
  await page.locator("#p").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator("#conn")).toHaveText("Connected");
}

test("team players: scorer types and saves on a 360 px phone, errors keep the text, no lock, old phone refused, none for badminton", async ({ page, browser }) => {
  const pool = openDb();
  const id = "e2e-" + RUN + "-pl";
  const bd = "e2e-" + RUN + "-plbd";
  try {
    await pool.query("INSERT INTO matches (id, name, sport, team_a, team_b) VALUES ($1, $2, 'simple', 'CSE', 'IT')", [id, "E2E players " + RUN]);
    await pool.query("INSERT INTO matches (id, name, sport, team_a, team_b) VALUES ($1, $2, 'badminton', 'Asha', 'Riya')", [bd, "E2E players bd " + RUN]);
    for (const m of [id, bd]) await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ($1, $2)", [SCORER, m]);
    const stored = async () => (await pool.query("SELECT players, players_version FROM matches WHERE id = $1", [id])).rows[0];

    await loginScorer(page);
    await page.locator("#match").selectOption(id);
    await expect(page.locator("#status")).toHaveText("NOT STARTED YET");
    await expect(page.locator("#plForm")).toBeHidden();                      // folded until opened (user 2026-12-06)
    await page.locator("#plToggle").click();
    await expect(page.locator("#plForm")).toBeVisible();
    await expect(page.locator("#plLabelA")).toHaveText("CSE players");
    await expect(page.locator("#plLabelB")).toHaveText("IT players");
    const box = await page.locator("#plA").boundingBox();
    expect(box.width).toBeLessThanOrEqual(360);                              // fits the phone, no sideways scroll
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

    // a bad line: the server's message, nothing saved, the text stays
    await page.locator("#plA").fill("7 Rahul Sharma\n  Amit   Patel \n\n#10 <b>Karan</b>");
    await page.locator("#plB").fill("0 Dev");
    await expect(page.locator("#plMsg")).toHaveText("Not saved yet. Tap SAVE PLAYERS.");
    await page.getByRole("button", { name: "SAVE PLAYERS" }).click();
    await expect(page.locator("#plMsg")).toHaveText("NOT saved: IT line 1: shirt number must be 1 to 999. Your text is kept.");
    await expect(page.locator("#plB")).toHaveValue("0 Dev");
    expect((await stored()).players_version).toBe(0);

    // fixed and saved: the cleaned list comes back into the boxes and into the database
    await page.locator("#plB").fill("Dev Shah");
    await page.getByRole("button", { name: "SAVE PLAYERS" }).click();
    await expect(page.locator("#plMsg")).toHaveText(/^Saved \u2713 \d\d:\d\d$/);
    await expect(page.locator("#plA")).toHaveValue("7 Rahul Sharma\nAmit Patel\n10 <b>Karan</b>");
    expect(await stored()).toEqual({
      players: { A: [{ shirt: 7, name: "Rahul Sharma" }, { shirt: null, name: "Amit Patel" }, { shirt: 10, name: "<b>Karan</b>" }],
                 B: [{ shirt: null, name: "Dev Shah" }] },
      players_version: 1,
    });

    // the match starts: the box folds (score buttons on top), still opens and saves (no lock)
    await page.locator("#sA1").click();
    await expect(page.locator("#sA")).toHaveText("1");
    await expect(page.locator("#plForm")).toBeHidden();
    await expect(page.locator("#plToggle")).toHaveText("Team players: CSE 3, IT 1. Tap to edit");
    await page.locator("#plToggle").click();
    await expect(page.locator("#plForm")).toBeVisible();
    await page.locator("#plB").fill("Dev Shah\n11 Om");
    await page.getByRole("button", { name: "SAVE PLAYERS" }).click();
    await expect(page.locator("#plMsg")).toHaveText(/^Saved \u2713/);
    expect((await stored()).players_version).toBe(2);

    // a second phone opened BEFORE that save: its save is refused, then it loads the new list
    const other = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await loginScorer(other);
    await other.locator("#match").selectOption(id);
    // wait for the score first: until it arrives the page thinks "not started" and shows the box OPEN; a tap then
    // CLOSED it and the typing below waited for a hidden box (CI failure on 2160eb5, seen every time in Linux)
    await expect(other.locator("#status")).toHaveText("LIVE");
    await expect(other.locator("#plToggle")).toContainText("Tap to edit");
    await other.locator("#plToggle").click();
    await expect(other.locator("#plB")).toBeVisible();
    await expect(other.locator("#plB")).toHaveValue("Dev Shah\n11 Om");
    await other.locator("#plB").fill("Someone else");                      // typing here: the live message must not wipe it
    await page.locator("#plA").fill("7 Rahul Sharma");
    await page.getByRole("button", { name: "SAVE PLAYERS" }).click();
    await expect(page.locator("#plMsg")).toHaveText(/^Saved \u2713/);
    await expect(other.locator("#plMsg")).toContainText("Someone else just saved the team players");
    await expect(other.locator("#plB")).toHaveValue("Someone else");
    await other.getByRole("button", { name: "SAVE PLAYERS" }).click();
    await expect(other.locator("#plMsg")).toContainText("NOT saved: someone else changed the players");
    other.once("dialog", (d) => d.accept());
    await other.getByRole("button", { name: "Load the saved list" }).click();
    await expect(other.locator("#plA")).toHaveValue("7 Rahul Sharma");
    await expect(other.locator("#plB")).toHaveValue("Dev Shah\n11 Om");
    expect((await stored()).players_version).toBe(3);
    await other.close();

    // badminton (singles): no box
    await page.locator("#match").selectOption(bd);
    await expect(page.locator("#status")).toHaveText("NOT STARTED YET");
    await expect(page.locator("#plBox")).toBeHidden();
  } finally {
    for (const m of [id, bd]) {
      await pool.query("DELETE FROM events WHERE match_id = $1", [m]);
      await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [m]);
      await pool.query("DELETE FROM matches WHERE id = $1", [m]);
    }
    await pool.end();
  }
});
