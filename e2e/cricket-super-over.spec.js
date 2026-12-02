// Cricket Super Over (tied knockout match) through the REAL server, database and pages:
//  - the ADMIN creates a Semi Final in the admin form (1 over, 3 players): the hint says a tie goes to a Super Over,
//    the server stores config.knockout = true;
//  - the SCORER on a 360 px phone: toss, a tied match, the red SUPER OVER banner, the Super Over innings, the win;
//  - a STUDENT (second 360 px phone) sees the Super Over live and the result;
//  - an abandoned KNOCKOUT match: the server refuses it without a winner; the scorer's box sends winner + reason.
const { test, expect } = require("@playwright/test");
const { BASE_URL, RUN, SCORER, PASSWORD, ADMIN, openDb, scorerSocket } = require("./helpers");

test.use({ viewport: { width: 360, height: 740 } });

const A = "Super Red " + RUN;
const B = "Super Blue " + RUN;

// the scorer page ignores a second ball tap within 0.6 s (double taps): wait a little after each one
async function tapBall(page, runs) {
  await page.locator("#r" + runs).click();
  await page.waitForTimeout(700);
}

test("cricket Super Over: admin makes a Semi Final; scorer ties it, Super Over, win; student sees it live", async ({ page, browser }) => {
  const pool = openDb();
  let id = null;
  try {
    // ---- admin: create the Semi Final in the form ----
    const admin = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    await admin.goto("/admin.html");
    await admin.locator("#u").fill(ADMIN);
    await admin.locator("#p").fill(PASSWORD);
    await admin.getByRole("button", { name: "Log in" }).click();
    await expect(admin.locator("#who")).toHaveText(ADMIN);
    await admin.getByRole("button", { name: "+ New match" }).click();
    await admin.locator("#fSport").selectOption("cricket");
    await admin.locator("#fCat").selectOption("boys");
    await admin.locator("#fStage").selectOption("semi_final");
    await expect(admin.locator("#oversHint")).toHaveText("College rule: 14 overs. A tie goes to a Super Over");
    await admin.locator("#fOvers").fill("1");
    await admin.locator("#fPlayers").fill("3");
    await admin.locator("#fComp").fill("E2E Super Over " + RUN);
    await admin.locator("#fTeamA").fill(A);
    await admin.locator("#fTeamB").fill(B);
    await admin.locator('#fScorers input[value="' + SCORER + '"]').check();
    const saved = admin.waitForResponse((r) => r.url().endsWith("/api/admin/matches") && r.request().method() === "POST");
    await admin.getByRole("button", { name: "Save" }).click();
    const body = await (await saved).json();
    expect(body.ok, JSON.stringify(body)).toBe(true);
    id = body.id;
    await admin.close();
    const m = await pool.query("SELECT config, stage FROM matches WHERE id = $1", [id]);
    expect(m.rows[0]).toEqual({ config: { overs: 1, players: 3, firstBatting: "A", freeHit: true, knockout: true }, stage: "semi_final" });

    // ---- student phone: open the match page ----
    const student = await browser.newPage({ viewport: { width: 360, height: 740 } });
    await student.goto("/match.html?id=" + id);
    await expect(student.locator("#crToss")).toHaveText("Waiting for the toss");
    await expect(student.locator("#crSuper")).toBeHidden();

    // ---- scorer: toss, then a tied match (6 runs each) ----
    page.on("dialog", (d) => d.accept());
    await page.goto("/scorer.html");
    await page.locator("#u").fill(SCORER);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.locator("#match").selectOption(id);
    await page.locator("#tossA").click();
    await page.locator("#tossBat").click();
    await page.locator("#tossStart").click();
    await expect(page.locator("#crControls")).toBeVisible();
    for (let i = 0; i < 12; i++) await tapBall(page, 1);
    // the Super Over starts by itself: the team that batted second (B) bats first
    await expect(page.locator("#crSuper")).toHaveText("MATCH TIED · SUPER OVER");
    await expect(page.locator("#crBig")).toHaveText(B + " 0/0");
    await expect(page.locator("#crFirst")).toHaveText("Match tied: " + A + " 6/0, " + B + " 6/0");
    await expect(page.locator("#crControls")).toBeVisible();
    await expect(page.locator("#status")).toHaveText("LIVE");

    // the student sees it live
    await expect(student.locator("#crSuper")).toHaveText("MATCH TIED · SUPER OVER");
    await expect(student.locator("#crSuper")).toBeVisible();
    await expect(student.locator("#crBig")).toHaveText(B + " 0/0");
    await expect(student.locator("#crOvers")).toHaveText("0.0 / 1 over · 2 wickets end it");

    // Super Over: B scores 4 and the scorer ends the innings; A needs 5 and hits a six
    await tapBall(page, 4);
    await page.getByRole("button", { name: "End innings" }).click();
    await expect(page.locator("#crChase")).toHaveText("Target 5. Need 5 from 6 balls");
    await expect(student.locator("#crChase")).toHaveText("Target 5. Need 5 from 6 balls");
    await expect(student.locator("#crFirst")).toHaveText("Match tied: " + A + " 6/0, " + B + " 6/0 · " + B + " batted: 4/0 (0.1 overs)");
    await tapBall(page, 6);
    const result = A + " won the Super Over (match tied 6-6)";
    await expect(page.locator("#status")).toHaveText("FINISHED. " + result);
    await expect(page.locator("#crControls")).toBeHidden();
    await expect(student.locator("#result")).toHaveText(result);
    await expect(student.locator("#crChase")).toHaveText("");

    // the events are plain balls: no new event type
    const ev = await pool.query("SELECT type, count(*)::int AS n FROM events WHERE match_id = $1 GROUP BY type ORDER BY type", [id]);
    expect(ev.rows).toEqual([{ type: "ball", n: 14 }, { type: "end_innings", n: 1 }, { type: "toss", n: 1 }]);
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

test("cricket knockout abandoned: no winner refused; the scorer's box sends winner + reason", async ({ page }) => {
  const pool = openDb();
  const id = "e2e-ko-" + RUN;
  try {
    await pool.query(
      `INSERT INTO matches (id, name, sport, config, team_a, team_b, category, stage)
       VALUES ($1, 'E2E knockout abandon', 'cricket', $2, $3, $4, 'boys', 'final')`,
      [id, JSON.stringify({ overs: 2, players: 4, firstBatting: "A", freeHit: true, knockout: true }), A, B]
    );
    await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ($1, $2)", [SCORER, id]);

    // the server: an abandon without a winner is refused in a knockout match
    const socket = await scorerSocket(BASE_URL);
    try {
      const ack = await socket.timeout(10000).emitWithAck("score:action", { id: "e2e-ko-fin-" + RUN, matchId: id, type: "finish" });
      expect(ack).toEqual({ ok: false, error: "knockout match: choose the winner and the reason (toss or college decision)" });
    } finally {
      socket.close();
    }

    // the scorer page: Abandon -> box -> winner + reason -> confirm
    const dialogs = [];
    page.on("dialog", (d) => { dialogs.push(d.message()); d.accept(); });
    await page.goto("/scorer.html");
    await page.locator("#u").fill(SCORER);
    await page.locator("#p").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.locator("#match").selectOption(id);
    await expect(page.locator("#crToss")).toBeVisible();
    await page.locator("#crToss").getByRole("button", { name: "Abandon match" }).click();     // rain before the toss
    await expect(page.locator("#crAbandon")).toBeVisible();
    await expect(page.locator("#abGo")).toBeDisabled();
    await page.locator("#abB").click();
    await page.locator("#abCollege").click();
    await expect(page.locator("#abSummary")).toHaveText("Match abandoned. " + B + " goes through (college decision).");
    await page.locator("#abGo").click();
    await expect(page.locator("#status")).toHaveText("FINISHED. Match abandoned. " + B + " won (college decision)");
    await expect(page.locator("#crAbandon")).toBeHidden();
    expect(dialogs.at(-1)).toContain("This ENDS THE MATCH");

    const rows = await pool.query("SELECT type, data FROM events WHERE match_id = $1 ORDER BY seq", [id]);
    expect(rows.rows).toEqual([{ type: "finish", data: { winner: "B", reason: "college" } }]);
  } finally {
    await pool.query("DELETE FROM events WHERE match_id = $1", [id]);
    await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [id]);
    await pool.query("DELETE FROM matches WHERE id = $1", [id]);
    await pool.end();
  }
});
