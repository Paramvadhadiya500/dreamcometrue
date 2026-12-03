// Wide screens (tablet, laptop): a sport page shows the match cards in 2 columns from 640 px on, and the
// all-sports page 3 sport cards per row. Under 640 px (phones) 1 column / 2 sport cards. (Phone width: phone-size.spec.js.)
const { test, expect } = require("@playwright/test");
const { BASE_URL, openDb, addMatch, waitUntilOnHome } = require("./helpers");

let pool, last;
test.beforeAll(async () => {
  pool = openDb();
  await addMatch(pool);
  last = await addMatch(pool);                                   // at least 2 cards on the Schedule tab
  await waitUntilOnHome(BASE_URL, last.id);
});
test.afterAll(async () => { await pool.end(); });

// position of the first two cards on the Schedule tab
async function firstTwoCards(page) {
  // a fresh page each time: going from "/#other/schedule" to "/#other" only changes the address part after #
  // (no reload), and the cards were measured in the middle of the update (3 px apart once)
  await page.goto("about:blank");
  await page.goto("/#other");                                     // test matches are "Other sport"
  await page.getByRole("link", { exact: true, name: "Schedule" }).click();
  await expect(page.locator("#list")).toContainText(last.teamA);
  const cards = page.locator("a.card");
  return [await cards.nth(0).boundingBox(), await cards.nth(1).boundingBox()];
}

test("640 px and wider: 2 cards side by side", async ({ page }) => {
  for (const width of [640, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const [a, b] = await firstTwoCards(page);
    expect(b.y, width + " px: second card on the same row").toBe(a.y);
    expect(b.x, width + " px: second card to the right").toBeGreaterThan(a.x + a.width);
  }
});

test("639 px: 1 column, the second card under the first", async ({ page }) => {
  await page.setViewportSize({ width: 639, height: 800 });
  const [a, b] = await firstTwoCards(page);
  expect(b.x).toBe(a.x);
  expect(b.y).toBeGreaterThan(a.y + a.height);
});

test("640 px and wider: 3 sport cards per row", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto("/");
  const tops = await page.locator("a.sport").evaluateAll((els) => els.slice(0, 4).map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(tops.slice(0, 3).every((t) => t === tops[0]), "first 3 on one row").toBe(true);
  expect(tops[3]).toBeGreaterThan(tops[0]);
});
