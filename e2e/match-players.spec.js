// "Teams" section on the match page (students), through the REAL server, database and page:
//  - hidden while no team has players; appears LIVE (no reload) when the scorer saves;
//  - shirt column only for a team with shirt numbers; "Not added yet" for an empty team;
//  - a typed "name" that is HTML stays text; long names wrap; fits a 360 px phone; side by side from 480 px;
//  - a save made while the phone was offline shows after it reconnects; none for badminton.
const { test, expect } = require("@playwright/test");
const { BASE_URL, RUN, SCORER, PASSWORD, openDb } = require("./helpers");

test.use({ viewport: { width: 360, height: 740 } });

async function scorerToken() {
  const r = await fetch(BASE_URL + "/login", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: SCORER, password: PASSWORD }),
  });
  return (await r.json()).token;
}
async function savePlayers(token, id, A, B) {
  const cur = await (await fetch(BASE_URL + "/api/match/" + id + "/players", { headers: { Authorization: "Bearer " + token } })).json();
  const r = await fetch(BASE_URL + "/api/match/" + id + "/players", {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ A, B, version: cur.version }),
  });
  expect(r.status).toBe(200);
}
const rows = (page, side) => page.locator("#teams" + side + " li");

test("match page Teams: hidden until saved, live update, shirts, HTML stays text, side by side at 360 px and 640 px, after reconnect", async ({ page }) => {
  const pool = openDb();
  const id = "e2e-" + RUN + "-mpl";
  const bd = "e2e-" + RUN + "-mplbd";
  const long = "Venkata Subrahmanya Lakshminarayana Iyer";   // 40 letters, no break chance in the surname part
  try {
    await pool.query("INSERT INTO matches (id, name, sport, team_a, team_b) VALUES ($1, $2, 'simple', 'CSE', 'IT')", [id, "E2E teams " + RUN]);
    await pool.query("INSERT INTO matches (id, name, sport, team_a, team_b) VALUES ($1, $2, 'badminton', 'Asha', 'Riya')", [bd, "E2E teams bd " + RUN]);
    for (const m of [id, bd]) await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ($1, $2)", [SCORER, m]);
    const token = await scorerToken();

    await page.goto("/match.html?id=" + id);
    await expect(page.locator("#status")).toHaveText("NOT STARTED YET");
    await expect(page.locator("#teams")).toBeHidden();                       // nobody typed players yet

    // the scorer saves: the section appears without a reload
    await savePlayers(token, id, "7 Rahul Sharma\nAmit Patel\n10 <img src=x onerror=\"window.hacked=1\">\n" + long, "");
    await expect(page.locator("#teams")).toBeVisible();
    await expect(page.locator("#teamsTitle")).toHaveText("Teams");
    await expect(page.locator("#teamsNameA")).toHaveText("CSE");
    await expect(page.locator("#teamsNameB")).toHaveText("IT");
    await expect(rows(page, "A")).toHaveText(["#7Rahul Sharma", "Amit Patel", "#10<img src=x onerror=\"window.hacked=1\">", long]);
    await expect(rows(page, "B")).toHaveText(["Not added yet"]);
    expect(await page.locator("#teams img").count()).toBe(0);               // the "name" stayed text
    expect(await page.evaluate(() => window.hacked)).toBeUndefined();
    // a shirt column for CSE (empty for Amit), so names line up
    await expect(rows(page, "A").nth(1).locator(".shirt")).toHaveText("");
    // fits the phone: no sideways scroll, the long name wraps inside the card
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    const card = await page.locator("#teams").boundingBox();
    const longRow = await rows(page, "A").nth(3).boundingBox();
    expect(longRow.x + longRow.width).toBeLessThanOrEqual(card.x + card.width);
    // on a phone too the two teams are side by side, and nothing goes off the right edge
    const a360 = await page.locator("#teamsNameA").boundingBox(), b360 = await page.locator("#teamsNameB").boundingBox();
    expect(Math.abs(a360.y - b360.y)).toBeLessThan(2);
    expect(b360.x).toBeGreaterThan(a360.x);
    expect(b360.x + b360.width).toBeLessThanOrEqual(360);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

    // the score still works, and the section stays below the score card
    const board = await page.locator("#board").boundingBox();
    expect((await page.locator("#teams").boundingBox()).y).toBeGreaterThan(board.y + board.height - 1);

    // a change: IT gets players, CSE shrinks
    await savePlayers(token, id, "Rahul Sharma", "1 Dev\n2 Om");
    await expect(rows(page, "A")).toHaveText(["Rahul Sharma"]);
    await expect(rows(page, "A").locator(".shirt")).toHaveCount(0);         // no shirts in CSE now: no empty column
    await expect(rows(page, "B")).toHaveText(["#1Dev", "#2Om"]);

    // the phone loses its connection, the scorer saves meanwhile, the phone is back: it shows the new list
    await page.evaluate(() => socket.disconnect());
    await savePlayers(token, id, "Rahul Sharma\nKaran", "1 Dev\n2 Om");
    await page.waitForTimeout(500);
    await expect(rows(page, "A")).toHaveCount(1);                           // offline: nothing arrived
    await page.evaluate(() => socket.connect());
    await expect(rows(page, "A")).toHaveText(["Rahul Sharma", "Karan"]);

    // all names removed: the section hides again
    await savePlayers(token, id, "", "");
    await expect(page.locator("#teams")).toBeHidden();
    await savePlayers(token, id, "Rahul Sharma", "1 Dev");

    // 640 px (tablet / laptop): the two teams side by side
    await page.setViewportSize({ width: 640, height: 800 });
    await page.reload();
    await expect(rows(page, "B")).toHaveText(["#1Dev"]);
    const a = await page.locator("#teamsNameA").boundingBox(), b = await page.locator("#teamsNameB").boundingBox();
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);
    expect(b.x).toBeGreaterThan(a.x);

    // badminton: no section (the server never sends players for it)
    await page.goto("/match.html?id=" + bd);
    await expect(page.locator("#status")).toHaveText("NOT STARTED YET");
    await expect(page.locator("#teams")).toBeHidden();
  } finally {
    for (const m of [id, bd]) {
      await pool.query("DELETE FROM events WHERE match_id = $1", [m]);
      await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [m]);
      await pool.query("DELETE FROM matches WHERE id = $1", [m]);
    }
    await pool.end();
  }
});
