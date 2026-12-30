// The back pill on the match page ("‹ Other", "‹ Cricket"; was "← Back" until the 2026-12-03 redesign): it goes back
// to the SPORT page the student came from (same tab,
// same scroll position), not to the all-sports page. Opened straight from a link / QR code, it opens that
// match's sport page. Test matches are "Other sport" (simple, competition "E2E Test"): sport page /#other.
const { test, expect } = require("@playwright/test");
const { BASE_URL, openDb, addMatch, waitUntilOnHome } = require("./helpers");

let pool, m, last;
test.beforeAll(async () => {
  pool = openDb();
  m = await addMatch(pool);
  for (let i = 0; i < 6; i++) last = await addMatch(pool);       // enough cards to scroll
  await waitUntilOnHome(BASE_URL, last.id);
});
test.afterAll(async () => { await pool.end(); });

const back = (page) => page.locator("a#back");

test("from a sport page tab: Back returns to the same tab", async ({ page }) => {
  await page.goto("/#other/schedule");
  await page.getByRole("link", { name: m.teamA + " vs " + m.teamB }).click();
  await expect(page).toHaveURL("/match.html?id=" + m.id);
  await back(page).click();
  await expect(page).toHaveURL("/#other/schedule");
  await expect(page.getByRole("link", { exact: true, name: "Schedule" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1, name: "Other" })).toBeVisible();
});

test("Back puts the scroll position back", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 400 });
  await page.goto("/#other/schedule");
  const card = page.getByRole("link", { name: last.teamA + " vs " + last.teamB });
  await card.scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => window.scrollY);
  expect(y, "the page really scrolled").toBeGreaterThan(100);
  await card.click();
  await expect(page).toHaveURL("/match.html?id=" + last.id);
  await back(page).click();
  await expect(page).toHaveURL("/#other/schedule");
  await expect(card).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(y - 30);
  expect(await page.evaluate(() => window.scrollY)).toBeLessThan(y + 30);
});

test("opened straight from a link (QR code): Back opens the match's sport page", async ({ page }) => {
  await page.goto("/match.html?id=" + m.id);
  await expect(back(page)).toHaveAttribute("href", "/#other/live");   // set when the match details arrive
  await expect(back(page)).toHaveAccessibleName("Other");             // the sport's name on the pill
  await back(page).click();
  await expect(page).toHaveURL("/#other/live");
  await expect(page.getByRole("link", { exact: true, name: "Live" })).toHaveAttribute("aria-current", "page");
});

test("a sport with its own scoring: the link goes to that sport", async ({ page }) => {
  await page.route("**/api/match/**", (route) => route.fulfill({ json: { id: "x", name: "X", sport: "table_tennis",
    competition: "Table Tennis (Boys)", stageLabel: "", venue: "", startTime: null } }));
  await page.goto("/match.html?id=bl-tt-1");
  await expect(back(page)).toHaveAttribute("href", "/#table-tennis/schedule");
  await expect(back(page)).toHaveText("Table Tennis");
});

// User 2026-12-06: the phone's Back goes match -> sport page (the tab used) -> all sports -> out of the site
test("phone Back: match -> sport page (same tab) -> all sports -> out", async ({ page }) => {
  await page.goto("/");
  await page.locator('a.sport[href="#other"]').click();
  await page.getByRole("link", { exact: true, name: "Schedule" }).click();
  await page.getByRole("link", { name: m.teamA + " vs " + m.teamB }).click();
  await expect(page).toHaveURL("/match.html?id=" + m.id);
  await page.goBack();
  await expect(page).toHaveURL("/#other/schedule");
  await expect(page.getByRole("link", { exact: true, name: "Schedule" })).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(page.getByRole("heading", { name: "All Sports" })).toBeVisible();
  await page.goBack();
  expect(page.url()).toBe("about:blank");
});

test("opened straight from a QR code: the pill, then Back goes all sports, then out (never back to the match)", async ({ page }) => {
  await page.goto("/match.html?id=" + m.id);
  await expect(back(page)).toHaveAttribute("href", "/#other/live");
  await back(page).click();
  await expect(page).toHaveURL("/#other/live");
  await page.goBack();
  await expect(page.getByRole("heading", { name: "All Sports" })).toBeVisible();
  await page.goBack();
  expect(page.url()).toBe("about:blank");
});
