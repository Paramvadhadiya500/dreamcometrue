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
  await expect(page.locator("a.sport .scount").nth(1)).toContainText("today");   // numbers arrived
  expect(await layoutWidth(page), "home page laid out for a 360 px phone").toBe(360);
  expect(await overflow(page), "sideways scroll on the all-sports page").toBe(0);
  // 2 sport cards per row on a phone (redesign 2026-12-03)
  const boxes = await page.locator("a.sport").evaluateAll((els) => els.map((e) => {
    const r = e.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: r.bottom, width: r.width };
  }));
  expect(boxes[1].top, "2nd card on the 1st row").toBe(boxes[0].top);
  expect(boxes[2].top, "3rd card on the 2nd row").toBeGreaterThan(boxes[0].top);
  expect(boxes[2].top - boxes[0].bottom, "space between the rows").toBeGreaterThan(6);
  for (const b of boxes) expect(b.width, "every card wide enough to tap").toBeGreaterThanOrEqual(120);
  // the texts stay inside their card (a long name such as "Table Tennis" wraps, it never spills out)
  const spill = await page.locator("a.sport").evaluateAll((els) => els.filter((e) => {
    const c = e.getBoundingClientRect();
    return [...e.querySelectorAll(".sname, .scount")].some((t) => { const r = t.getBoundingClientRect(); return r.right > c.right || r.bottom > c.bottom; });
  }).length);
  expect(spill, "sport cards with text outside").toBe(0);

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
