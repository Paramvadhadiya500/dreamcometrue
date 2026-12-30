// Handball (IHF + college rules 1-9) through the REAL server, database and pages:
//  - the ADMIN creates a Girls final in the admin form: the rule text, Mix is refused, config from the stage;
//  - the SCORER on a 360 px phone: THROW-OFF, GOAL +1, a CARD form; a 2nd warning for the same player is counted as
//    2 MIN (the form says so first); "Fix a mistake" removes a goal; END 1st HALF asks; a second END (another scorer)
//    is refused; level in a final -> extra time, then the shootout (3 shots each, then one each);
//  - a STUDENT (second 360 px phone) sees it live: the 2-minute countdown and "... plays short", the pop-up,
//    the countdown stopped at half time, the cards list, the result.
const { test, expect } = require("@playwright/test");
const { BASE_URL, RUN, SCORER, PASSWORD, ADMIN, openDb, scorerSocket } = require("./helpers");

test.use({ viewport: { width: 360, height: 740 } });

const A = "Computer Science Engineering";
const B = "Mechanical Engineering Department";

test("handball: admin creates it; scorer on a 360 px phone: goals, warning limit = 2 min, countdown, half time, extra time, shootout", async ({ page, browser }) => {
  test.setTimeout(60000);          // about 30 s since extra time and the shootout were added: the usual 30 s limit is too short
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
    await admin.locator("#fSport").selectOption("handball");
    await expect(admin.locator("#hbGroup")).toContainText("2 halves of 15 minutes, 7 on court");
    await admin.locator("#fComp").fill("E2E Handball " + RUN);
    await admin.locator("#fTeamA").fill(A);
    await admin.locator("#fTeamB").fill(B);
    await admin.locator("#fStage").selectOption("final");
    await admin.locator('#fScorers input[value="' + SCORER + '"]').check();
    // Mix is not a handball category: a warning in the form and the server refuses it
    await admin.locator("#fCat").selectOption("mix");
    await expect(admin.locator("#hbHint")).toHaveText("Handball is only for Student Boys and Student Girls");
    await admin.getByRole("button", { name: "Save" }).click();
    await expect(admin.locator("#fErr")).toContainText("handball is only for Boys and Girls");
    await admin.locator("#fCat").selectOption("girls");
    await expect(admin.locator("#hbHint")).toHaveText("College rule: 2 halves of 15 minutes");
    const saved = admin.waitForResponse((r) => r.url().endsWith("/api/admin/matches") && r.request().method() === "POST");
    await admin.getByRole("button", { name: "Save" }).click();
    const body = await (await saved).json();
    expect(body.ok, JSON.stringify(body)).toBe(true);
    id = body.id;
    expect(id).toMatch(/^hb-[0-9a-f]{6}$/);
    await admin.close();
    const m = await pool.query("SELECT config, category, stage FROM matches WHERE id = $1", [id]);
    expect(m.rows[0]).toEqual({ config: { halfMinutes: 15, players: 7, knockout: true }, category: "girls", stage: "final" });

    // ---- scorer ----
    const dialogs = [];
    page.on("dialog", (d) => { dialogs.push(d.message()); d.accept(); });
    await page.goto("/scorer.html");
    await page.locator("#u").fill(SCORER);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.locator("#match").selectOption(id);
    await expect(page.locator("#hbControls")).toBeVisible();
    await expect(page.locator("#hbNameA")).toHaveText(A);
    await expect(page.locator("#hbPeriod")).toHaveText("1st half (2 x 15 min): no throw-off yet");
    await expect(page.locator("#hbGoalA")).toBeHidden();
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
    await fits(["hbThrowoff", "hbCardA", "hbCardB", "hbFinA", "hbFinB"]);

    // the student opens the match page before the throw-off
    const student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await student.goto("/match.html?id=" + id);
    await expect(student.locator("#handball")).toBeVisible();
    await expect(student.locator("#hbBanner")).toHaveText("Throw-off soon");

    await page.locator("#hbThrowoff").click();
    await expect(page.locator("#hbEnd")).toHaveText("END 1ST HALF");
    await expect(student.locator("#hbBanner")).toBeHidden();
    await expect(student.locator("#hbPeriod")).toHaveText("1st half (2 x 15 min)");
    await fits(["hbGoalA", "hbCardA", "hbGoalB", "hbCardB", "hbEnd", "hbFixBtn"]);

    // goals: +1 at once
    await page.locator("#hbGoalA").click();
    await expect(page.locator("#hbA")).toHaveText("1");
    await page.locator("#hbGoalB").click();
    await expect(page.locator("#hbB")).toHaveText("1");
    await page.locator("#hbGoalA").click();
    await expect(page.locator("#hbA")).toHaveText("2");
    await expect(student.locator("#sA")).toHaveText("2");

    // a warning for B #5
    await page.locator("#hbCardB").click();
    await expect(page.locator("#hbFormTitle")).toHaveText("CARD for a " + B + " player");
    await fits(["hbColor_yellow", "hbColor_two_min", "hbColor_red", "hbShirt", "hbPlayerName", "hbSave", "hbFormCancel"]);
    await expect(page.locator("#hbSave")).toBeDisabled();
    await page.locator("#hbColor_yellow").click();
    await page.locator("#hbShirt").fill("5");
    await page.locator("#hbPlayerName").fill("Riya");
    await expect(page.locator("#hbSummary")).toHaveText("Will send: Warning " + B + " #5 Riya");
    await page.locator("#hbSave").click();
    await expect(page.locator("#hbWarn")).toHaveText("Warnings: " + A + " 0 of 3 · " + B + " 1 of 3");
    await expect(student.locator("#hbEvents li")).toHaveText(["Warning" + B + " #5 Riya"]);
    await expect(student.locator("#hbEvents .ev-half")).toHaveText(["1st half"]);

    // a 2nd warning for the same player: the form says it counts as 2 MIN, the students see the countdown
    await page.locator("#hbCardB").click();
    await page.locator("#hbColor_yellow").click();
    await page.locator("#hbShirt").fill("5");
    await expect(page.locator("#hbSummary")).toHaveText("Will send: Warning " + B + " #5: counts as 2 MIN (warning limit: 1 per player, 3 per team)");
    await page.locator("#hbSave").click();
    await expect(page.locator("#hbCourt")).toHaveText("On court: " + A + " 7 · " + B + " 6");
    await expect(page.locator("#hbSusp")).toHaveText(new RegExp("^" + B + " #5: 2 MIN 1:[0-5]\\d$"));
    await expect(student.locator("#kbPop")).toHaveText("2 MINUTES! " + B + " #5 (warning limit) · " + B + " plays short");
    await expect(student.locator("#hbShort p")).toHaveText([B + " plays short: 6 on court"]);
    await expect(student.locator("#hbSusp li")).toHaveText([new RegExp("^" + B + " #5 · 2 MIN · 1:[0-5]\\d$")]);
    // it really counts down on the page (no new entry needed)
    const before = await student.locator("#hbSusp li").textContent();
    await expect(student.locator("#hbSusp li")).not.toHaveText(before, { timeout: 3000 });
    await expect(student.locator("#hbEvents li .fb-card.two_min")).toHaveCount(1);

    // Fix a mistake: remove A's 2nd goal (the list comes from the server)
    await page.locator("#hbFixBtn").click();
    const removeGoal = page.locator("#hbFixList button", { hasText: "GOAL " + A + " (1st half, 2-1)" });
    await expect(removeGoal).toBeVisible();
    await removeGoal.click();
    expect(dialogs.at(-1)).toBe("REMOVE: GOAL " + A + " (1st half, 2-1)? Use this only for a wrong entry. You can still press UNDO afterwards.");
    await expect(page.locator("#hbA")).toHaveText("1");
    await expect(student.locator("#sA")).toHaveText("1");

    const stored = await pool.query("SELECT type, data FROM events WHERE match_id = $1 ORDER BY seq", [id]);
    expect(stored.rows.map((r) => r.type)).toEqual(["period_start", "goal", "goal", "goal", "card", "card", "remove"]);
    expect(stored.rows[4].data).toEqual({ team: "B", color: "yellow", shirt: 5, name: "Riya" });

    // END 1st HALF: asks first; the countdown stops; a second END 1st half (another scorer) is refused
    await page.locator("#hbEnd").click();
    expect(dialogs.at(-1)).toBe("End the 1st half? Half time starts (2-minute suspensions stop and go on in the 2nd half). You can still press UNDO afterwards.");
    await expect(page.locator("#hbBreakNow")).toHaveText("HALF TIME");
    await expect(page.locator("#hbThrowoff")).toHaveText("THROW-OFF 2nd half");
    await expect(student.locator("#hbBanner")).toHaveText("HALF TIME");
    await expect(student.locator("#history")).toHaveText("Half time: 1-1");
    await expect(student.locator("#hbSusp li")).toHaveText([new RegExp("^" + B + " #5 · 2 MIN · 1:[0-5]\\d \\(stopped\\)$")]);
    const stopped = await student.locator("#hbSusp li").textContent();
    await student.waitForTimeout(1500);
    await expect(student.locator("#hbSusp li"), "half time: the countdown does not run").toHaveText(stopped);
    const socket = await scorerSocket(BASE_URL);
    try {
      const ack = await socket.timeout(10000).emitWithAck("score:action",
        { id: "e2e-hb-" + RUN + "-late", matchId: id, type: "end_period", data: { period: 1 } });
      expect(ack).toEqual({ ok: false, error: "1st half has already ended" });
    } finally {
      socket.close();
    }

    // 2nd half: no goals, full time level in a final -> extra time
    await page.locator("#hbThrowoff").click();
    await expect(page.locator("#hbEnd")).toHaveText("END 2ND HALF");
    await page.locator("#hbEnd").click();
    expect(dialogs.at(-1)).toBe("End the 2nd half? The score is level: next comes EXTRA TIME. You can still press UNDO afterwards.");
    await expect(page.locator("#hbBreakNow")).toHaveText("FULL TIME: LEVEL. Next: EXTRA TIME");
    await expect(student.locator("#hbBanner")).toHaveText("FULL TIME · level: extra time next");
    await expect(page.locator("#hbThrowoff")).toHaveText("THROW-OFF Extra time");
    await fits(["hbThrowoff"]);
    await page.locator("#hbThrowoff").click();
    await expect(student.locator("#hbPeriod")).toHaveText("Extra time");
    await fits(["hbEnd"]);
    await expect(page.locator("#hbEnd")).toHaveText("END EXTRA TIME");
    await page.locator("#hbEnd").click();
    // one line per break, in full words
    await expect.poll(() => student.locator("#history").innerText()).toBe("Half time: 1-1\nFull time: 1-1\nAfter extra time: 1-1");
    // still level: the shootout, 3 shots each, then one each
    await expect(page.locator("#hbDecide")).toBeVisible();
    await fits(["hbFirstA", "hbFirstB", "hbShootBtn"]);
    await page.locator("#hbFirstB").click();
    await page.locator("#hbShootBtn").click();
    await expect(page.locator("#hbShoot")).toBeVisible();
    await fits(["hbKick_scored", "hbKick_saved", "hbKick_missed"]);
    await expect(student.locator("#hbShootout")).toBeVisible();
    // B and A score all 3, then B scores and A misses: B wins 4-3
    for (const [i, outcome] of ["scored", "scored", "scored", "scored", "scored", "scored", "scored", "missed"].entries()) {
      await expect(page.locator("#hbNext")).toHaveText("Next shot: " + (i % 2 ? A : B) + " (shot " + (Math.floor(i / 2) + 1) + ")");
      await expect(page.locator("#hbKick_" + outcome)).toBeEnabled({ timeout: 5000 });
      await page.locator("#hbKick_" + outcome).click();
      if (i === 5) await expect(student.locator("#hbShootNote")).toHaveText("SUDDEN DEATH · Next: " + B);
    }
    await expect(page.locator("#status")).toHaveText("FINISHED. " + B + " won 4-3 on penalties (1-1)");
    await expect(page.locator("#hbControls")).toBeHidden();
    await expect(student.locator("#result")).toHaveText(B + " won 4-3 on penalties (1-1)");
    await expect(student.locator("#hbShootRows .fb-shoot-goals")).toHaveText(["3", "4"]);
    await expect(student.locator("#hbSusp li")).toHaveCount(0);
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

// A level GROUP match (user 2026-12-29): the scorer chooses DRAW or EXTRA TIME; nothing ends by itself.
test("handball group match level at full time: DRAW or extra time on a 360 px phone", async ({ page }) => {
  const pool = openDb();
  const id = "e2e-hbg-" + RUN;
  try {
    await pool.query("INSERT INTO matches (id, name, sport, config, team_a, team_b, category, stage) VALUES ($1, 'Handball group', 'handball', $2, $3, $4, 'boys', 'group')",
      [id, JSON.stringify({ halfMinutes: 15, players: 7, knockout: false }), A, B]);
    await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ($1, $2)", [SCORER, id]);
    const socket = await scorerSocket(BASE_URL);
    try {
      for (const [i, [type, period]] of [["period_start", 1], ["end_period", 1], ["period_start", 2], ["end_period", 2]].entries()) {
        const ack = await socket.timeout(10000).emitWithAck("score:action", { id: "e2e-hbg-" + RUN + "-" + i, matchId: id, type, data: { period } });
        expect(ack.ok, JSON.stringify(ack)).toBe(true);
      }
    } finally {
      socket.close();
    }
    page.on("dialog", (d) => d.accept());
    await page.goto("/scorer.html");
    await page.locator("#u").fill(SCORER);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.locator("#match").selectOption(id);
    await expect(page.locator("#hbBreakNow")).toHaveText("FULL TIME: LEVEL. Next: DRAW or EXTRA TIME");
    for (const b of ["hbDrawBtn", "hbThrowoff"]) {
      await expect(page.locator("#" + b)).toBeVisible();
      const box = await page.locator("#" + b).boundingBox();
      expect(box.height, b).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width, b).toBeLessThanOrEqual(360);
    }
    await page.locator("#hbDrawBtn").click();
    await expect(page.locator("#status")).toContainText("Draw 0-0");
    await expect(page.locator("#hbControls")).toBeHidden();
  } finally {
    await pool.query("DELETE FROM events WHERE match_id = $1", [id]);
    await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [id]);
    await pool.query("DELETE FROM matches WHERE id = $1", [id]);
    await pool.end();
  }
});
