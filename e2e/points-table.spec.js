// Points tables (user 2026-12-26) through the real server and pages: the admin makes a match and a practice match, the
// table counts only the real one, the admin corrects a number, and a student sees all teams on a 360 px phone.
const { test, expect } = require("@playwright/test");
const { BASE_URL, RUN, SCORER, ADMIN, PASSWORD, openDb, scorerSocket } = require("./helpers");

const TABLE = "Tug of War (Male Faculty)";                  // no other browser test uses this table
const cells = (page, team) => page.locator("tr", { has: page.locator("td:first-child", { hasText: team }) }).locator("td");

test("admin: practice box, table, correction; student: all teams, no tabs for cricket", async ({ page, browser }) => {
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

    // medals: the same team twice is refused; then gold for a team that is not first
    await page.locator("#mdGold").selectOption("IIIM");
    await page.locator("#mdSilver").selectOption("IIIM");
    await page.locator("#mdSave").click();
    await expect(page.locator("#mdErr")).toHaveText("IIIM cannot get two medals in one table");
    await page.locator("#mdSilver").selectOption("CSPIT Civil + Mechanical + Workshop");
    await page.locator("#mdSave").click();
    await expect(page.locator("#mdErr")).toHaveText("Saved");
    await page.locator("#ptRefresh").click();
    await expect(page.locator("#mdGold")).toHaveValue("IIIM");
    await expect(page.locator("#mdBronze")).toHaveValue("");
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/medals-admin.png" });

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
    await expect(mine.locator("tr").nth(1).locator("td")).toHaveText(["🥈CSPIT Civil + Mechanical + Workshop", "1", "1", "0", "0", "2"]);
    await expect(mine.getByRole("img")).toHaveCount(2);
    await expect(mine.locator("tr").nth(2).getByRole("img", { name: "Gold medal" })).toBeVisible();
    await expect(mine.locator("tr").nth(2).locator("td")).toHaveText(["🥇IIIM", "1", "0", "0", "1", "1"]);
    expect(await student.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);
    if (process.env.SHOTS) await student.screenshot({ path: process.env.SHOTS + "/points-student.png" });
    await student.locator("[data-theme-toggle]:visible").click();
    if (process.env.SHOTS) await student.screenshot({ path: process.env.SHOTS + "/points-dark.png" });
    await student.goto("/#tug-of-war/results");
    await expect(student.locator("#list a", { hasText: "Practice" }).first()).toBeVisible();

    await student.goto("/#cricket/points");
    await expect(student.locator("#sportName")).toHaveText("Cricket");
    await expect(student.locator("#tabs")).toBeHidden();
    if (process.env.SHOTS) await student.screenshot({ path: process.env.SHOTS + "/points-cricket.png" });
    await student.close();

    await page.getByRole("button", { name: "Remove correction of IIIM" }).click();
    await expect(cells(page, "IIIM").nth(1)).toHaveText("0");
  } finally {
    await pool.query("DELETE FROM medals WHERE table_name = $1", [TABLE]);
    await pool.query("DELETE FROM points_corrections WHERE table_name = $1", [TABLE]);
    await pool.query("DELETE FROM events WHERE match_id IN (SELECT id FROM matches WHERE name LIKE $1::text || '%')", [name]);
    await pool.query("DELETE FROM match_scorers WHERE match_id IN (SELECT id FROM matches WHERE name LIKE $1::text || '%')", [name]);
    await pool.query("DELETE FROM matches WHERE name LIKE $1::text || '%'", [name]);
    await pool.end();
  }
});

// Badminton (user 2026-12-29): team against team. Girls: first to win 2 of 3 (single, double, single) gets 2 points.
test("badminton: P / S / Db / Pts, points only when the meeting is won, correction of the team wins", async ({ page, browser }) => {
  const pool = openDb();
  const name = "E2E Bd " + RUN;
  const T = "Badminton (Girls)";
  const ids = ["s1", "d1", "s2"].map((x) => "e2e-" + RUN + "-bd" + x);
  const socket = await scorerSocket(BASE_URL);
  try {
    for (const id of ids) {
      await pool.query(
        `INSERT INTO matches (id, name, sport, config, team_a, team_b, category, stage) VALUES ($1, $2, 'badminton', $3, 'MTIN', 'BDIAS', 'girls', 'group')`,
        [id, name, JSON.stringify({ bestOf: 3, gamePoints: 15, winBy: 2, cap: 21, ...(id.endsWith("d1") && { doubles: true }) })]);
      await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ($1, $2)", [SCORER, id]);
    }
    const win = async (id, winner) => {
      const a = await socket.timeout(5000).emitWithAck("score:action", { matchId: id, id: "fin-" + id, type: "finish", data: { winner } });
      expect(a.ok, JSON.stringify(a)).toBe(true);
    };
    await win(ids[0], "A");
    await win(ids[1], "B");

    await page.goto("/admin.html");
    await page.locator("#u").fill(ADMIN);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.locator("#tabPoints").click();
    await page.locator("#ptTable").selectOption(T);
    await page.locator("#ptRefresh").click();
    const numbers = async (team, want) => { for (let i = 0; i < want.length; i++) await expect(cells(page, team).nth(i + 1)).toHaveText(want[i]); };
    await numbers("MTIN", ["2", "1", "0", "0"]);                  // 1-1: no points yet
    await numbers("BDIAS", ["2", "0", "1", "0"]);
    await win(ids[2], "A");
    await page.locator("#ptRefresh").click();
    await numbers("MTIN", ["3", "2", "0", "2"]);
    await numbers("BDIAS", ["3", "0", "1", "0"]);

    await page.getByRole("button", { name: "Edit ARIP" }).click();
    await expect(page.locator("#ptWonLabel")).toHaveText("Team wins");
    await expect(page.locator("#ptLost")).toBeHidden();
    await expect(page.locator("#ptDrawn")).toBeHidden();
    await page.locator("#ptWon").fill("1");
    await page.locator("#ptReason").fill("other team forfeited");
    await page.locator("#ptSave").click();
    await numbers("ARIP", ["0", "0", "0", "2"]);
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/bd-admin.png", fullPage: true });
    // another sport has the three boxes again
    await page.locator("#ptTable").selectOption("Badminton (Male Faculty)");
    await expect(page.locator("#ptRows th")).toHaveText(["Team", "P", "S", "Pts", "Diff", ""]);
    await page.getByRole("button", { name: "Edit CHRF" }).click();
    await expect(page.locator("#ptLost")).toBeHidden();
    await expect(page.locator("#ptHint")).toContainText("P and S always come from the matches");
    await page.locator("#ptTable").selectOption("Pickleball (Male Faculty)");
    await page.getByRole("button", { name: "Edit CHRF" }).click();
    await expect(page.locator("#ptLost")).toBeVisible();
    await expect(page.locator("#ptWonLabel")).toHaveText("Won");

    const phone = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await phone.goto("/#badminton/points/girls");
    await expect(phone.locator("#list h2")).toHaveText([T]);
    await expect(phone.locator(".guide > div")).toHaveText(["PMatches played (singles + doubles)", "SSingles won", "DbDoubles won", "PtsTotal points"]);
    await expect(phone.locator(".rule")).toHaveText("Two teams play up to 3 matches: 2 singles and 1 double. The first team to win 2 gets 2 points, the other team 0.");
    await expect(phone.locator("th")).toHaveText(["Team", "P", "S", "Db", "Pts"]);
    await expect(phone.locator("tr", { hasText: "MTIN" }).locator("td")).toHaveText(["MTIN", "3", "2", "0", "2"]);
    expect(await phone.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);
    if (process.env.SHOTS) await phone.screenshot({ path: process.env.SHOTS + "/bd-phone.png" });
    await phone.getByRole("navigation", { name: "Category" }).getByRole("link", { name: "Boys" }).click();
    await expect(phone.locator(".rule")).toContainText("up to 5 matches: 3 singles and 2 doubles. The first team to win 3 gets 2 points");
    await phone.getByRole("navigation", { name: "Category" }).getByRole("link", { name: "Male Faculty", exact: true }).click();
    await expect(phone.locator(".rule")).toHaveText("Two teams play up to 3 matches, all singles. The first team to win 2 gets 2 points, the other team 0.");
    await expect(phone.locator(".guide > div")).toHaveText(["PMatches played", "SSingles won", "PtsTotal points"]);
    await expect(phone.locator("th")).toHaveText(["Team", "P", "S", "Pts"]);
    await expect(phone.locator("tr", { hasText: "CHRF" }).locator("td")).toHaveText(["CHRF", "0", "0", "0"]);
    expect(await phone.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);
    if (process.env.SHOTS) await phone.screenshot({ path: process.env.SHOTS + "/bd-faculty.png" });
    await phone.goto("/#pickleball/points");
    await expect(phone.locator("th")).toHaveText(["Team", "P", "W", "L", "D", "Pts"]);
    await expect(phone.locator(".rule")).toHaveCount(0);
    await phone.close();
  } finally {
    socket.close();
    await pool.query("DELETE FROM points_corrections WHERE table_name = $1", [T]);
    for (const table of ["events", "match_scorers"]) await pool.query("DELETE FROM " + table + " WHERE match_id = ANY($1)", [ids]);
    await pool.query("DELETE FROM matches WHERE id = ANY($1)", [ids]);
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
