// Sport page tabs are links (#other/live, #other/schedule, ...) (Phase 4, addresses changed in the Dec 2026
// redesign): the Back button goes to the previous tab, a shared link opens the right tab, and screen readers hear
// which tab is chosen (aria-current). The test matches (sport "simple", competition "E2E Test") are in "Other".
const { test, expect } = require("@playwright/test");

const tab = (page, name) => page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name });

async function expectChosen(page, name, hash) {
  await expect(tab(page, name)).toHaveAttribute("aria-current", "page");
  await expect(page.locator('.tabs [aria-current="page"]'), "exactly one chosen tab").toHaveCount(1);
  expect(new URL(page.url()).hash).toBe(hash);
}

test("clicking tabs changes the address; Back and Forward go through the tabs", async ({ page }) => {
  await page.goto("/#other");
  await expect(tab(page, "Live")).toHaveAttribute("aria-current", "page");
  await tab(page, "Schedule").click();
  await expectChosen(page, "Schedule", "#other/schedule");
  await tab(page, "Results").click();
  await expectChosen(page, "Results", "#other/results");
  await page.goBack();
  await expectChosen(page, "Schedule", "#other/schedule");
  await page.goForward();
  await expectChosen(page, "Results", "#other/results");
});

test("a shared link opens its tab: /#other/points shows the points table tab", async ({ page }) => {
  await page.goto("/#other/points");
  await expectChosen(page, "Points", "#other/points");
  await expect(page.locator("#list")).not.toContainText("Loading");
  await expect(page.locator("#list")).not.toContainText("Cannot load");
});

test("an unknown tab falls back to Live; an unknown sport (or an old link like /#points) opens all sports", async ({ page }) => {
  await page.goto("/#other/nonsense");
  await expect(tab(page, "Live")).toHaveAttribute("aria-current", "page");
  await expect(page.locator('.tabs [aria-current="page"]')).toHaveCount(1);
  for (const old of ["/#nonsense", "/#points"]) {
    await page.goto(old);
    await expect(page.getByRole("heading", { name: "All Sports" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Sections" })).toBeHidden();
  }
});

test("a sport card opens its page; the '‹ Sports' pill goes back to all sports", async ({ page }) => {
  await page.goto("/");
  await page.locator('a.sport[href="#cricket"]').click();
  await expect(page.getByRole("heading", { level: 1, name: "Cricket" })).toBeVisible();
  await expect(tab(page, "Live")).toHaveAttribute("aria-current", "page");
  expect(new URL(page.url()).hash).toBe("#cricket");
  await page.getByRole("link", { exact: true, name: "Sports" }).click();
  await expect(page.getByRole("heading", { name: "All Sports" })).toBeVisible();
  await expect(page.locator("a.sport")).not.toHaveCount(0);
});

test("keyboard: Tab to a tab, Enter opens it", async ({ page }) => {
  await page.goto("/#other");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");   // "‹ Sports", light/dark button, Live, Schedule
  await expect(tab(page, "Schedule")).toBeFocused();
  await page.keyboard.press("Enter");
  await expectChosen(page, "Schedule", "#other/schedule");
});
