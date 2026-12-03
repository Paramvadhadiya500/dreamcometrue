// Tug of War (best of 3 pulls, every category) through the REAL server, database and pages:
//  - the ADMIN creates a Female Faculty semi final in the admin form (the rule text is shown, every category is allowed);
//  - the SCORER on a 360 px phone: the two team buttons show the whole (long) names and are big enough to tap,
//    every pull asks first, the pull number goes with it, a double tap does not record the next pull,
//    a second scorer sending the same pull is refused, UNDO takes a pull back, 2 pulls end the match;
//  - a STUDENT (second 360 px phone) sees it live: pulls big, "Pull 2 of 3", the pop-up, the result; the home card.
const { test, expect } = require("@playwright/test");
const { BASE_URL, RUN, SCORER, PASSWORD, ADMIN, openDb, scorerSocket } = require("./helpers");

test.use({ viewport: { width: 360, height: 740 } });

const A = "Computer Science Engineering";
const B = "Mechanical Engineering Department";

test("tug of war: admin creates it, scorer records pulls on a 360 px phone, student sees it live", async ({ page, browser }) => {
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
    await admin.locator("#fSport").selectOption("tug_of_war");
    await expect(admin.locator("#twGroup")).toContainText("Best of 3 pulls for every category and stage");
    await admin.locator("#fCat").selectOption("female_faculty");
    await admin.locator("#fStage").selectOption("semi_final");
    await admin.locator("#fComp").fill("E2E Tug " + RUN);
    await admin.locator("#fTeamA").fill(A);
    await admin.locator("#fTeamB").fill(B);
    await admin.locator('#fScorers input[value="' + SCORER + '"]').check();
    const saved = admin.waitForResponse((r) => r.url().endsWith("/api/admin/matches") && r.request().method() === "POST");
    await admin.getByRole("button", { name: "Save" }).click();
    const body = await (await saved).json();
    expect(body.ok, JSON.stringify(body)).toBe(true);
    id = body.id;
    expect(id).toMatch(/^tw-[0-9a-f]{6}$/);
    await admin.close();

    // ---- scorer ----
    const dialogs = [];
    page.on("dialog", (d) => { dialogs.push(d.message()); d.accept(); });
    await page.goto("/scorer.html");
    await page.locator("#u").fill(SCORER);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.locator("#match").selectOption(id);
    await expect(page.locator("#twControls")).toBeVisible();
    await expect(page.locator("#simpleControls")).toBeHidden();
    await expect(page.locator("#twWinA")).toHaveText(A);
    await expect(page.locator("#twWinB")).toHaveText(B);
    await expect(page.locator("#twQ")).toHaveText("Who won PULL 1?");
    await expect(page.locator("#twPull")).toHaveText("Pull 1 (best of 3)");

    for (const b of ["twWinA", "twWinB", "twFinA", "twFinB", "undo"]) {
      const el = page.locator("#" + b);
      await expect(el, b).toBeVisible();
      expect(await el.evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight), b + " text is not cut off").toBe(true);
      const box = await el.boundingBox();
      expect(box.height, b + " is tall enough to tap").toBeGreaterThanOrEqual(44);
      expect(box.x + box.width, b + " fits on the screen").toBeLessThanOrEqual(360);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);

    // ---- student opens the match page before pull 1 ----
    const student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await student.goto("/match.html?id=" + id);
    await expect(student.locator("#nameA")).toHaveText(A);
    await expect(student.locator("#unit")).toHaveText("pulls (best of 3)");
    await expect(student.locator("#history")).toHaveText("Pull 1 of 3");

    // pull 1 to A: a question first; a fast second tap does not record pull 2
    await page.locator("#twWinA").click();
    await page.locator("#twWinA").click({ force: true, timeout: 1000 }).catch(() => {});
    await expect(page.locator("#twA")).toHaveText("1");
    expect(dialogs.filter((d) => d.includes("won PULL")).length, "one question only").toBe(1);
    expect(dialogs[0]).toContain(A + " won PULL 1? Pulls will be " + A + " 1 - 0 " + B + ".");
    await expect(student.locator("#sA")).toHaveText("1");
    await expect(student.locator("#kbPop")).toHaveText(A.toUpperCase() + " WIN PULL 1! · 1-0");
    await expect(student.locator("#history")).toHaveText("Pull 2 of 3 · Pull 1: " + A);

    // a second scorer (another phone) also sends pull 1: refused
    const other = await scorerSocket(BASE_URL);
    try {
      const res = await new Promise((r) => other.emit("score:action",
        { id: "e2e-tw-dup-" + RUN, matchId: id, type: "point", team: "B", value: 1, data: { pull: 1 } }, r));
      expect(res).toMatchObject({ ok: false, error: "pull 1 is already recorded" });
    } finally {
      other.disconnect();
    }

    // pull 2 to B -> deciding pull; UNDO it and enter it again
    await page.waitForTimeout(1700);                                       // the button lock after a pull
    await page.locator("#twWinB").click();
    await expect(page.locator("#twQ")).toHaveText("Who won PULL 3 (DECIDING PULL)?");
    await expect(student.locator("#history")).toHaveText("Deciding pull (pull 3 of 3) · Pull 1: " + A + " · Pull 2: " + B);
    await page.locator("#undo").click();
    await expect(page.locator("#twQ")).toHaveText("Who won PULL 2?");
    await expect(student.locator("#sB")).toHaveText("0");
    await page.waitForTimeout(1700);
    await page.locator("#twWinB").click();
    await expect(page.locator("#twB")).toHaveText("1");

    // pull 3 to A ends the match
    await page.waitForTimeout(1700);
    await page.locator("#twWinA").click();
    await expect(page.locator("#status")).toHaveText("FINISHED. " + A + " won 2-1");
    expect(dialogs.at(-1)).toContain("This ENDS THE MATCH: " + A + " wins 2-1.");
    await expect(page.locator("#twControls")).toBeHidden();
    await expect(student.locator("#result")).toHaveText(A + " won 2-1");
    await expect(student.locator("#kbPop")).toContainText(A.toUpperCase() + " WIN THE MATCH!");
    expect(await student.evaluate(() => document.documentElement.scrollWidth), "match page: no sideways scrolling").toBeLessThanOrEqual(360);

    // home page: the finished match is in the Results tab (the home list is cached for 3 s: allow time)
    await student.goto("/#tug-of-war/results");
    const card = student.locator("#list a", { hasText: "E2E Tug " + RUN });
    await expect(card.locator(".tscore")).toHaveText(["2", "1"], { timeout: 20000 });   // pulls per team (cardScore.js)
    await expect(card.locator(".tname")).toHaveText([A, B]);
    await expect(card).toContainText(A + " won 2-1");
    expect(await student.evaluate(() => document.documentElement.scrollWidth), "home page: no sideways scrolling").toBeLessThanOrEqual(360);
    await student.close();

    const ev = await pool.query("SELECT type, team, data FROM events WHERE match_id = $1 ORDER BY seq", [id]);
    expect(ev.rows.map((r) => r.type + (r.data && r.data.pull ? r.data.pull : "") + (r.team || ""))).toEqual(
      ["point1A", "point2B", "undo", "point2B", "point3A"]);
  } finally {
    if (id) {
      await pool.query("DELETE FROM events WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM matches WHERE id = $1", [id]);
    }
    await pool.end();
  }
});
