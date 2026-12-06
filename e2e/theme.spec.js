// Light / dark mode button (user decisions 2026-12-06): light is the default (even on a phone set to dark),
// one pill at the top ("☾ Dark" / "☀ Light") switches, the choice is remembered on the phone and used on
// every student page (home, sport page, match page). Fits phones and laptops.
const { test, expect } = require("@playwright/test");
const { openDb, addMatch } = require("./helpers");

let pool, m;
test.beforeAll(async () => { pool = openDb(); m = await addMatch(pool); });
test.afterAll(async () => { await pool.end(); });

const LIGHT_BG = "rgb(245, 247, 252)";   // --bg light #f5f7fc
const DARK_BG = "rgb(15, 20, 25)";       // --bg dark  #0f1419
const visibleBtn = (page) => page.locator("[data-theme-toggle]:visible");

test("light is the default, also on a phone set to dark; the button says Dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.locator("body")).toHaveCSS("background-color", LIGHT_BG);
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /./);
  const btn = visibleBtn(page);
  await expect(btn).toHaveCount(1);
  await expect(btn).toHaveText("Dark");
  await expect(btn).toHaveAccessibleName("Switch to dark mode");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#1e3a8a");
});

test("tap: dark at once, remembered after reload and on the sport and match pages; tap again: light", async ({ page }) => {
  await page.goto("/");
  await visibleBtn(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", DARK_BG);
  await expect(visibleBtn(page)).toHaveText("Light");
  await expect(visibleBtn(page)).toHaveAccessibleName("Switch to light mode");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#132a47");

  await page.reload();
  await expect(page.locator("body")).toHaveCSS("background-color", DARK_BG);

  await page.goto("/#cricket");                       // sport page (QR code link)
  await expect(page.locator("#sportHead")).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("background-color", DARK_BG);
  await expect(visibleBtn(page)).toHaveText("Light");

  await page.goto("/match.html?id=" + m.id);          // match page
  await expect(page.locator("body")).toHaveCSS("background-color", DARK_BG);
  await visibleBtn(page).click();                     // back to light, from the match page
  await expect(page.locator("body")).toHaveCSS("background-color", LIGHT_BG);
  await expect(visibleBtn(page)).toHaveText("Dark");

  await page.goto("/");
  await expect(page.locator("body")).toHaveCSS("background-color", LIGHT_BG);
});

// Dark mode must be set in <head>, before the page is drawn: otherwise a student who chose dark sees a white flash.
test("theme.js runs in <head> on both student pages", async ({ page }) => {
  for (const url of ["/", "/match.html?id=" + m.id]) {
    await page.goto(url);
    await expect(page.locator('head script[src="/js/theme.js"]')).toHaveCount(1);
  }
});

// Easy to tap and inside the screen on phones and laptops, never on top of the logo or the "‹ Back" pill.
for (const size of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 1366, height: 768 }]) {
  test("button fits at " + size.width + " px on home, sport and match page", async ({ page }) => {
    await page.setViewportSize(size);
    for (const [url, other] of [["/", ".brand"], ["/#cricket", "#sportHead .back"], ["/match.html?id=" + m.id, "#back"]]) {
      await page.goto(url);
      const btn = visibleBtn(page);
      await expect(btn).toHaveCount(1);
      const b = await btn.boundingBox();
      const o = await page.locator(other).boundingBox();
      expect(b.height, url + ": tall enough to tap").toBeGreaterThanOrEqual(44);
      expect(b.x + b.width, url + ": inside the screen").toBeLessThanOrEqual(size.width);
      expect(b.y, url + ": at the top").toBeLessThan(100);
      expect(o.x + o.width <= b.x, url + ": not on top of " + other).toBe(true);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sideways, url + ": no sideways scroll").toBe(0);
    }
  });
}
