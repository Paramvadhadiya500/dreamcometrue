// Scenario 3: on a small phone (360 x 740) the student pages never scroll sideways.
// isMobile: Chrome behaves like a phone browser. Without <meta name="viewport"> a phone lays the page out
// 980 px wide and shrinks it (tiny text, but NO sideways scroll), so we also check the layout width is 360.
const { test, expect } = require("@playwright/test");
const { BASE_URL, openDb, addMatch, waitUntilOnHome, scorerSocket, sendPoint } = require("./helpers");

test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });

let pool, scorer, m;
test.beforeAll(async () => {
  pool = openDb();
  scorer = await scorerSocket(BASE_URL);
  m = await addMatch(pool);
  await sendPoint(scorer, m.id, "A");                          // a live match: the Live tab has a card
  await waitUntilOnHome(BASE_URL, m.id);
});
test.afterAll(async () => { scorer.close(); await pool.end(); });

// how many pixels the page is wider than the screen (0 = no sideways scroll)
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
// the width the page is laid out for (360 = made for the phone; 980 = desktop page shrunk)
const layoutWidth = (page) => page.evaluate(() => document.documentElement.clientWidth);

test("home page fits a 360 px phone: all sports, and a sport page on every tab", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("a.sport .scount").first()).toContainText("Total");   // numbers arrived
  expect(await layoutWidth(page), "home page laid out for a 360 px phone").toBe(360);
  expect(await overflow(page), "sideways scroll on the all-sports page").toBe(0);
  // 3 circles per row on a phone
  const tops = await page.locator("a.sport").evaluateAll((els) => els.slice(0, 4).map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(tops[1], "2nd circle on the 1st row").toBe(tops[0]);
  expect(tops[2], "3rd circle on the 1st row").toBe(tops[0]);
  expect(tops[3], "4th circle on the 2nd row").toBeGreaterThan(tops[0]);
  // every circle at least 44 px wide (easy to tap)
  for (const w of await page.locator("a.sport").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))) {
    expect(w).toBeGreaterThanOrEqual(44);
  }

  // the count ("0 Live · 2 Total") sits UNDER its circle and never reaches the next row of circles
  const gaps = await page.locator("a.sport").evaluateAll((els) => els.slice(0, 4).map((e) => {
    const c = e.getBoundingClientRect(), n = e.querySelector(".scount").getBoundingClientRect();
    return { under: n.top - c.bottom, clear: els[3].getBoundingClientRect().top - n.bottom };
  }));
  for (const g of gaps.slice(0, 3)) {
    expect(g.under, "count under its circle").toBeGreaterThan(0);
    expect(g.clear, "space between the count and the next row").toBeGreaterThan(6);
  }

  await page.goto("/#other");                                     // test matches are "Other sport"
  await expect(page.locator("#list")).toContainText(m.teamA);   // real content, not "Loading..."
  expect(await layoutWidth(page), "sport page laid out for a 360 px phone").toBe(360);
  for (const tab of ["Live", "Schedule", "Results", "Points"]) {
    await page.getByRole("link", { exact: true, name: tab }).click();
    await expect(page.locator("#list")).not.toContainText("Loading");
    expect(await overflow(page), "sideways scroll on the " + tab + " tab").toBe(0);
  }
});

test("match page fits a 360 px phone", async ({ page }) => {
  await page.goto("/match.html?id=" + m.id);
  await expect(page.locator("#sA")).toHaveText("1");
  expect(await layoutWidth(page), "match page laid out for a 360 px phone").toBe(360);
  expect(await overflow(page), "sideways scroll on the match page").toBe(0);
});
