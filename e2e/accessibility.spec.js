// Basic accessibility of the student pages (Phase 3, step 3): they must survive the coming redesign.
const { test, expect } = require("@playwright/test");

test("keyboard focus shows a clear ring; a mouse click shows none", async ({ page }) => {
  await page.goto("/#other");
  await page.keyboard.press("Tab");                                   // first stop: the back arrow
  await page.keyboard.press("Tab");                                   // then the light/dark button (2026-12-06)
  const themeBtn = page.locator("#sportHead [data-theme-toggle]");
  await expect(themeBtn).toBeFocused();
  await expect(themeBtn).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");                                   // then the Live tab
  const live = page.getByRole("link", { exact: true, name: "Live" });
  await expect(live).toBeFocused();
  await expect(live).toHaveCSS("outline-style", "solid");
  await expect(live).toHaveCSS("outline-width", "3px");

  const schedule = page.getByRole("link", { exact: true, name: "Schedule" });
  await schedule.click();                                             // mouse: :focus-visible is false
  await expect(schedule).toBeFocused();
  await expect(schedule).toHaveCSS("outline-style", "none");
});

test("icon links have names for screen readers", async ({ page }) => {
  await page.goto("/#cricket");
  // the back pill "‹ Sports": the arrow is a hidden picture, the word gives the link its name
  await expect(page.getByRole("link", { exact: true, name: "Sports" })).toBeVisible();
  await page.goto("/");
  // a sport card is read as its text ("Cricket 1 live now 3 today"); the icon inside is hidden from screen readers
  await expect(page.locator("a.sport svg.spi[aria-hidden='true']")).not.toHaveCount(0);
  await expect(page.locator('a.sport[href="#cricket"]')).toHaveAccessibleName(/^Cricket/);
});

test("phone set to reduce motion: animations end at once", async ({ page }) => {
  // no animation exists yet, so the test adds one (2 s) and reads how long it really lasts
  const animationSeconds = () => page.evaluate(() => {
    const el = document.createElement("div");
    el.style.animation = "anything 2s";
    document.body.append(el);
    return parseFloat(getComputedStyle(el).animationDuration);
  });
  await page.goto("/");
  expect(await animationSeconds()).toBe(2);                           // normal setting: 2 s
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await animationSeconds()).toBeLessThan(0.001);               // reduce motion: almost 0
});
