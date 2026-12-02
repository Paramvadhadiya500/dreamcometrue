// Ultimate Frisbee through the REAL server, database and pages:
//  - the ADMIN creates a Mix match in the admin form with point cap 3: the rule text, Male Faculty is refused;
//  - the SCORER on a 360 px phone: START 1st HALF, GOAL +1, TIMEOUT (one per team per half, countdown),
//    "Fix a mistake" removes a goal, HALF TIME asks; a second HALF TIME (another scorer) is refused;
//    START 2nd HALF, TIME UP says the new target, the winning goal asks and ends the match;
//  - a STUDENT (second 360 px phone) sees it live: "game to 3", the timeout countdown and pop-up, HALF TIME,
//    TIME UP, the result.
const { test, expect } = require("@playwright/test");
const { BASE_URL, RUN, SCORER, PASSWORD, ADMIN, openDb, scorerSocket } = require("./helpers");

test.use({ viewport: { width: 360, height: 740 } });

const A = "Computer Science Engineering";
const B = "Mechanical Engineering Department";

test("frisbee: admin creates it (cap 3); scorer on a 360 px phone: goals, timeout + countdown, half time, time up, winning goal", async ({ page, browser }) => {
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
    await admin.locator("#fSport").selectOption("frisbee");
    await expect(admin.locator("#frGroup")).toContainText("7 players per side, 40 minutes, half time at 20 minutes");
    await expect(admin.locator("#fFrCap")).toHaveValue("11");
    await admin.locator("#fComp").fill("E2E Frisbee " + RUN);
    await admin.locator("#fTeamA").fill(A);
    await admin.locator("#fTeamB").fill(B);
    await admin.locator('#fScorers input[value="' + SCORER + '"]').check();
    // Male Faculty is not a frisbee category: a warning in the form and the server refuses it
    await admin.locator("#fCat").selectOption("male_faculty");
    await expect(admin.locator("#frHint")).toHaveText("Frisbee is only for Student Boys, Student Girls and Mix");
    await admin.getByRole("button", { name: "Save" }).click();
    await expect(admin.locator("#fErr")).toContainText("frisbee is only for Boys, Girls and Mix");
    await admin.locator("#fCat").selectOption("mix");
    await expect(admin.locator("#frHint")).toHaveText("College rule: point cap 11");
    await admin.locator("#fFrCap").fill("3");
    const saved = admin.waitForResponse((r) => r.url().endsWith("/api/admin/matches") && r.request().method() === "POST");
    await admin.getByRole("button", { name: "Save" }).click();
    const body = await (await saved).json();
    expect(body.ok, JSON.stringify(body)).toBe(true);
    id = body.id;
    expect(id).toMatch(/^fr-[0-9a-f]{6}$/);
    await admin.close();
    const m = await pool.query("SELECT config, category FROM matches WHERE id = $1", [id]);
    expect(m.rows[0]).toEqual({ config: { cap: 3, players: 7 }, category: "mix" });

    // ---- scorer ----
    const dialogs = [];
    page.on("dialog", (d) => { dialogs.push(d.message()); d.accept(); });
    await page.goto("/scorer.html");
    await page.locator("#u").fill(SCORER);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.locator("#match").selectOption(id);
    await expect(page.locator("#frControls")).toBeVisible();
    await expect(page.locator("#frNameA")).toHaveText(A);
    await expect(page.locator("#frPeriod")).toHaveText("1st half (40 min, half at 20): not started yet");
    await expect(page.locator("#frTarget")).toHaveText("Game to 3");
    await expect(page.locator("#frGoalA")).toBeHidden();
    await expect(page.locator("#startBox")).toBeHidden();

    const fits = async (ids) => {
      for (const b of ids) {
        const el = page.locator("#" + b);
        await expect(el, b).toBeVisible();
        expect(await el.evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight), b + " text is not cut off").toBe(true);
        const box = await el.boundingBox();
        expect(box.height, b + " is tall enough to tap").toBeGreaterThanOrEqual(44);
        expect(box.x + box.width, b + " fits on the screen").toBeLessThanOrEqual(360);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);
    };
    await fits(["frStart", "frFinA", "frFinB"]);

    // the student opens the match page before the start
    const student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await student.goto("/match.html?id=" + id);
    await expect(student.locator("#frisbee")).toBeVisible();
    await expect(student.locator("#frBanner")).toHaveText("Starting soon");
    await expect(student.locator("#frPeriod")).toHaveText("game to 3");

    await page.locator("#frStart").click();
    await expect(page.locator("#frHalf")).toHaveText("HALF TIME");
    await expect(student.locator("#frBanner")).toBeHidden();
    await expect(student.locator("#frPeriod")).toHaveText("1st half · game to 3");
    await fits(["frGoalA", "frToutA", "frGoalB", "frToutB", "frHalf", "frFixBtn"]);

    // goals: +1 (the buttons lock 1.5 s after a tap; click waits for them)
    await page.locator("#frGoalA").click();
    await expect(page.locator("#frA")).toHaveText("1");
    await expect(student.locator("#kbPop")).toHaveText("GOAL! " + A + " · 1-0");
    await page.locator("#frGoalB").click();
    await expect(page.locator("#frB")).toHaveText("1");
    await expect(student.locator("#sB")).toHaveText("1");

    // TIMEOUT for B: asks, then used for this half; the students see the countdown
    await page.locator("#frToutB").click();
    expect(dialogs.at(-1)).toBe("TIMEOUT for " + B + "? (1 per team per half, 2 minutes.) You can still press UNDO afterwards.");
    await expect(page.locator("#frToutB")).toHaveText("TIMEOUT used");
    await expect(page.locator("#frToutB")).toBeDisabled();
    await expect(page.locator("#frTimeout")).toHaveText(new RegExp("^TIMEOUT: " + B + " 1:[0-5]\\d$"));
    await expect(student.locator("#kbPop")).toHaveText("TIMEOUT: " + B);
    await expect(student.locator("#frTimeout")).toHaveText(new RegExp("^TIMEOUT: " + B + " · 1:[0-5]\\d$"));
    const before = await student.locator("#frTimeout").textContent();
    await expect(student.locator("#frTimeout"), "it counts down on the page").not.toHaveText(before, { timeout: 3000 });

    // Fix a mistake: remove B's goal (the list comes from the server)
    await page.locator("#frFixBtn").click();
    const removeGoal = page.locator("#frFixList button", { hasText: "GOAL " + B + " (1st half, 1-1)" });
    await expect(removeGoal).toBeVisible();
    await removeGoal.click();
    expect(dialogs.at(-1)).toBe("REMOVE: GOAL " + B + " (1st half, 1-1)? Use this only for a wrong entry. You can still press UNDO afterwards.");
    await expect(page.locator("#frB")).toHaveText("0");
    await expect(student.locator("#sB")).toHaveText("0");

    const stored = await pool.query("SELECT type, data FROM events WHERE match_id = $1 ORDER BY seq", [id]);
    expect(stored.rows.map((r) => r.type)).toEqual(["period_start", "goal", "goal", "break", "remove"]);
    expect(stored.rows[3].data).toEqual({ team: "B" });

    // HALF TIME: asks first; a second HALF TIME (another scorer) is refused
    await page.locator("#frHalf").click();
    expect(dialogs.at(-1)).toBe("HALF TIME? (20 minutes played.) Then tap START 2nd HALF when play starts again. You can still press UNDO afterwards.");
    await expect(page.locator("#frBreakNow")).toHaveText("HALF TIME");
    await expect(page.locator("#frStart")).toHaveText("START 2nd half");
    await expect(student.locator("#frBanner")).toHaveText("HALF TIME");
    await expect(student.locator("#frTimeout")).toBeHidden();
    await expect(student.locator("#history")).toHaveText("HT 1-0");
    const socket = await scorerSocket(BASE_URL);
    try {
      const ack = await socket.timeout(10000).emitWithAck("score:action",
        { id: "e2e-fr-" + RUN + "-late", matchId: id, type: "end_period", data: { period: 1 } });
      expect(ack).toEqual({ ok: false, error: "it is already half time" });
    } finally {
      socket.close();
    }

    // 2nd half: a new timeout for each team; TIME UP at 1-0 -> first to 2
    await page.locator("#frStart").click();
    await expect(page.locator("#frHalf")).toHaveText("TIME UP (40 min)");
    await expect(page.locator("#frToutB")).toHaveText("TIMEOUT");
    await expect(page.locator("#frToutB")).toBeEnabled();
    await page.locator("#frHalf").click();
    expect(dialogs.at(-1)).toBe("TIME UP? (40 minutes played, the point is finished.) The score is 1-0: the first team to 2 now wins. You can still press UNDO afterwards.");
    await expect(page.locator("#frTarget")).toHaveText("TIME UP: first to 2 wins");
    await expect(page.locator("#frHalf")).toBeHidden();
    await expect(student.locator("#frBanner")).toHaveText("TIME UP · first to 2 wins");

    // the winning goal asks, then ends the match
    await page.locator("#frGoalA").click();
    expect(dialogs.at(-1)).toBe("GOAL " + A + "? This ENDS THE MATCH: " + A + " wins 2-0 (first to 2). You can still press UNDO afterwards.");
    await expect(page.locator("#status")).toHaveText("FINISHED. " + A + " won 2-0");
    await expect(page.locator("#frControls")).toBeHidden();
    await expect(student.locator("#result")).toHaveText(A + " won 2-0");
    await expect(student.locator("#history")).toHaveText("HT 1-0 · FT 2-0");
    expect(await student.evaluate(() => document.documentElement.scrollWidth), "match page: no sideways scrolling").toBeLessThanOrEqual(360);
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
