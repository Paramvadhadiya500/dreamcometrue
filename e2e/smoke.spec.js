// Smoke test: the home page opens and gets its data from the real server (database + Redis work).
const { test, expect } = require("@playwright/test");

test("home page opens and loads the match list", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sports Live" })).toBeVisible();
  // "Loading..." is replaced once /api/home has answered, by real content: cards or a message
  // (an EMPTY list must fail too: that is what a page whose script did not run looks like)
  // the sport cards are there at once (icon + name only)
  await expect(page.locator("#list")).not.toContainText("Loading");
  await expect(page.locator("#list")).not.toContainText("Cannot load");
  await expect(page.locator("#list a.sport")).not.toHaveCount(0);
});

// Both student pages take their colors from /css/base.css. If that file does not load (wrong path, typo),
// the page still works but loses its colors (the red "Reconnecting" bar has no red), and no other test sees it.
for (const url of ["/", "/match.html?id=no-such-match"]) {
  test("shared stylesheet base.css is loaded on " + url, async ({ page }) => {
    await page.goto(url);
    const brand = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--brand"));
    expect(brand.trim(), "the --brand token from base.css").not.toBe("");
  });

  // the icons must be real image files (not data: text), or Google cannot show the logo in search results
  test("tab icon and browser-bar color are set on " + url, async ({ page, request }) => {
    await page.goto(url);
    const icons = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((all) => all.map((l) => l.getAttribute("href")));
    expect(icons).toEqual(["/favicon.ico", "/icon-192.png", "/apple-touch-icon.png"]);
    for (const icon of icons) {
      const answer = await request.get(icon);
      expect(answer.status(), icon).toBe(200);
      expect(answer.headers()["content-type"], icon).toMatch(/^image\//);
    }
    await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);   // one tag; js/theme.js changes its color in dark mode
  });
}

// Light is the default (user decisions 2026-12-02 and 2026-12-06): a phone set to dark mode still gets the light page
// (dark only after the student taps the Dark button: e2e/theme.spec.js).
test("a phone set to dark mode still shows the light colors", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(245, 247, 252)");    // --bg #f5f7fc
  await expect(page.locator("a.sport").first()).toHaveCSS("background-color", "rgb(255, 255, 255)");
});
