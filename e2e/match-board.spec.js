// Match page scoreboard (Phase 5): one h1 (the match name), a LIVE / FINISHED pill, team names beside the big
// numbers, every sport readable on a 360 px phone. States come from the real engines (e2e/match-states.js).
const { test, expect } = require("@playwright/test");
const { states, stateFor, point, showState, openFixturePage } = require("./match-states");

async function show(page, state) {
  await openFixturePage(page, state.matchId);
  await showState(page, state);
}
const visibleHeadings = (page) => page.evaluate(() =>
  [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter((h) => h.checkVisibility()).map((h) => h.tagName + ": " + h.textContent.trim()));

test("every sport: exactly one heading, the match name (scores are not headings)", async ({ page }) => {
  for (const [name, make] of Object.entries(states)) {
    await show(page, make());
    expect(await visibleHeadings(page), name).toEqual(["H1: Final"]);
  }
});

test("simple sport: names beside the score, LIVE pill; finished: FINISHED pill and the result", async ({ page }) => {
  await show(page, states.simpleLive());
  await expect(page.locator("#nameA")).toHaveText("CSE");
  await expect(page.locator("#sA")).toHaveText("3");
  await expect(page.locator("#sB")).toHaveText("1");
  await expect(page.locator("#nameB")).toHaveText("ECE");
  await expect(page.locator("#status")).toHaveText("LIVE");
  await expect(page.locator("#result")).toBeHidden();

  await show(page, states.simpleFinished());
  await expect(page.locator("#status")).toHaveText("FINISHED");
  await expect(page.locator("#result")).toHaveText("CSE won");
});

test("table tennis: the final result; volleyball: the points of the set now big, who leads and the finished ones below", async ({ page }) => {
  await show(page, states.tableTennis());
  await expect(page.locator("#gameNow")).toBeHidden();
  await expect(page.locator("#sA")).toHaveText("2");
  await expect(page.locator("#sB")).toHaveText("1");
  await expect(page.locator("#unit")).toHaveText("games");
  await expect(page.locator("#current")).toBeHidden();
  await expect(page.locator("#gameLead")).toBeHidden();
  await expect(page.locator("#history")).toHaveText("Game 1: 11-7\nGame 2: 9-11\nGame 3: 11-5");

  await show(page, states.volleyball());
  await expect(page.locator("#gameNow")).toHaveText("Set 2 of 3");
  await expect(page.locator("#sA")).toHaveText("12");
  await expect(page.locator("#sB")).toHaveText("10");
  await expect(page.locator("#gameLead")).toHaveText("CSE leads 1-0");
  await expect(page.locator("#history")).toHaveText("Set 1: 25-20");
});

test("basketball: total score big, the quarter now below, finished quarters listed; overtime result", async ({ page }) => {
  await show(page, states.basketball());
  await expect(page.locator("#sA")).toHaveText("5");
  await expect(page.locator("#sB")).toHaveText("3");
  await expect(page.locator("#unit")).toHaveText("");
  await expect(page.locator("#current")).toContainText("Quarter 2 (7 min)");
  await expect(page.locator("#current")).toContainText("2 - 1");
  await expect(page.locator("#history")).toHaveText("Q1 3-2");
  await expect(page.locator("#status")).toHaveText("LIVE");

  await show(page, states.basketballFinished());
  await expect(page.locator("#status")).toHaveText("FINISHED");
  await expect(page.locator("#current")).toBeHidden();
  await expect(page.locator("#history")).toHaveText("Q1 2-2, Q2 0-0, Q3 0-0, Q4 0-0, OT1 0-3");
  await expect(page.locator("#result")).toHaveText("Team B won 5-2 (after overtime)");
});

test("cricket: batting score big, overs, chase, free hit; no names-beside-score row", async ({ page }) => {
  await show(page, states.cricketChase());
  await expect(page.locator("#crBig")).toHaveText("ECE 3/1");
  await expect(page.locator("#crChase")).toContainText("Need 20 from 10 balls");
  await expect(page.locator("#crFree")).toBeVisible();
  await expect(page.locator("#duel")).toBeHidden();
  // redesign 2026-12-03: "This over" as circles (a screen reader hears the over once), the chase in a banner UNDER the card
  await expect(page.locator("#crOverTitle")).toBeVisible();
  await expect(page.locator("#crOver .ball")).toHaveText(["1", "W", "Nb+1"]);
  await expect(page.locator("#crOver .ball.wicket")).toHaveCount(1);
  await expect(page.locator("#crOver .ball.extra")).toHaveCount(1);
  await expect(page.locator("#crOver")).toHaveAccessibleName("This over: 1, W, Nb+1");
  await expect(page.locator("#crAfter")).toBeVisible();
  const below = await page.evaluate(() => document.getElementById("crChase").getBoundingClientRect().top -
    document.getElementById("board").getBoundingClientRect().bottom);
  expect(below, "the chase banner is under the score card").toBeGreaterThan(0);
});

test("cricket toss: 'Waiting for the toss' first, then who won it; the right team bats", async ({ page }) => {
  await show(page, states.cricketBeforeToss());
  await expect(page.locator("#crToss")).toHaveText("Waiting for the toss");
  await expect(page.locator("#crBig")).toHaveText("CSE vs ECE");
  await expect(page.locator("#crOvers")).toHaveText("12 overs per innings");
  await show(page, states.cricketAfterToss());
  await expect(page.locator("#crToss")).toHaveText("ECE won the toss and chose to bowl");
  await expect(page.locator("#crBig")).toHaveText("CSE 4/0");
  await expect(page.locator("#crOvers")).toContainText("0.1 / 12 overs");
  await expect(page.locator("#crSuper")).toBeHidden();
});

test("cricket Super Over (tied knockout): red banner, the Super Over innings and chase, earlier ones listed", async ({ page }) => {
  await show(page, states.cricketSuperOver());
  await expect(page.locator("#crSuper")).toHaveText("MATCH TIED · SUPER OVER 2");
  await expect(page.locator("#crSuper")).toBeVisible();
  await expect(page.locator("#crBig")).toHaveText("ECE 1/0");
  await expect(page.locator("#crOvers")).toHaveText("0.0 / 1 over · 2 wickets end it");
  await expect(page.locator("#crChase")).toHaveText("Target 5. Need 4 from 6 balls");
  await expect(page.locator("#crFirst")).toHaveText("Match tied: CSE 6/0, ECE 6/0 · Super Over 1: ECE 4/0, CSE 4/0 · CSE batted: 4/0 (0.1 overs)");
  await expect(page.locator("#crFree")).toBeVisible();
  await expect(page.locator("#status")).toHaveText("LIVE");
  // the banner is white on navy (no red except LIVE, 2026-12-05), also on a phone set to dark (light is the default)
  await page.emulateMedia({ colorScheme: "dark" });
  const colors = await page.locator("#crSuper").evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
  expect(colors).toEqual(["rgb(255, 255, 255)", "rgb(30, 58, 138)"]);
});

test("360 px phone: long team names and big scores never scroll sideways", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const long = stateFor("simple", [point("A", 10), point("B", 10), point("B", 2)],
    { teamA: "Computer Science and Engineering", teamB: "Electronics and Communication" });
  for (const s of [long, ...Object.values(states).map((f) => f())]) {
    await show(page, s);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, s.sport + ": sideways scroll").toBe(0);
  }
});

// Whether a word still has to break inside (.squeeze) depends on the phone's font (system-ui): GitHub's Linux font
// is wider than Android's Roboto. User 2026-12-05: in that rare case breaking anywhere is OK. So this test checks
// only what is true with every font: the names fit their column and both have the same size.
test("360 px phone: long names get smaller and fit their column (both names the same size)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const names = { teamA: "Computer Science and Engineering", teamB: "Electronics and Communication" };
  for (const [a, b] of [[12, 10], [100, 99]]) {
    await show(page, stateFor("simple", [point("A", a), point("B", b)], names));
    for (const id of ["#nameA", "#nameB"]) {
      await expect(page.locator(id), a + "-" + b + " " + id).toHaveClass(/fs1\d/);           // made smaller
      expect(await page.locator(id).evaluate((e) => e.scrollWidth <= e.clientWidth), a + "-" + b + " " + id + " fits").toBe(true);
    }
    const sizes = await page.evaluate(() => ["nameA", "nameB"].map((i) => getComputedStyle(document.getElementById(i)).fontSize));
    expect(sizes[0], a + "-" + b + ": same size").toBe(sizes[1]);
  }
  await show(page, stateFor("simple", [point("A", 3)], { teamA: "CSE", teamB: "ECE" }));
  await expect(page.locator("#nameA")).toHaveCSS("font-size", "17px");     // a short name keeps the normal size
});
