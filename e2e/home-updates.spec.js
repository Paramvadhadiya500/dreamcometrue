// Home page refresh: only what changed is touched (Phase 4). /api/home is answered by the test (page.route)
// with data the test changes; the "online" event makes the page refresh at once (no waiting 15 s).
// A JavaScript mark (__mark) on an element shows whether the page kept THAT element or built a new one.
// The test matches are "Other sport" named Football / Kabaddi: on the pages /#football and /#kabaddi.
const { test, expect } = require("@playwright/test");

// headline "Red m1 1 - 0 Blue m1" -> also scoreA "1", scoreB "0": the card shows one score per team (redesign 2026-12-03)
const match = (id, status, headline, extra = {}) => {
  const [, scoreA, scoreB] = headline.match(/ (\d+) - (\d+) /);
  return { id, name: "Match " + id, sport: "simple", competition: "Football", stage: "group", venue: "", startTime: null,
    hasTeams: true, teamA: "Red " + id, teamB: "Blue " + id, status, headline, scoreA, scoreB, detail: "", winner: null,
    resultText: "", ...extra };
};

async function open(page, data) {
  await page.route("**/api/home", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data.home) }));
  await page.goto("/#football");
  await expect(page.locator("a.card")).not.toHaveCount(0);
}
const refreshNow = (page) => page.evaluate(() => window.dispatchEvent(new Event("online")));
const card = (page, id) => page.locator('a.card[href="/match.html?id=' + id + '"]');
// the two team scores on a card, e.g. ["1", "0"]
const scores = (page, id) => card(page, id).locator(".tscore");
const mark = (page, id) => card(page, id).evaluate((el) => { el.__mark = true; });
const marked = (page, id) => card(page, id).evaluate((el) => el.__mark === true);

test("a refresh keeps unchanged cards, updates a changed card in place, and only that one flashes", async ({ page }) => {
  const data = { home: { matches: [match("m1", "live", "Red m1 1 - 0 Blue m1"), match("m2", "live", "Red m2 0 - 0 Blue m2")], competitions: ["Football"] } };
  await open(page, data);
  await expect(page.locator("a.card.changed"), "nothing flashes on the first load").toHaveCount(0);
  await mark(page, "m1");
  await mark(page, "m2");

  data.home.matches[1] = match("m2", "live", "Red m2 1 - 0 Blue m2");          // a goal in m2 only
  await refreshNow(page);
  await expect(scores(page, "m2")).toHaveText(["1", "0"]);

  expect(await marked(page, "m1"), "unchanged card m1: same element").toBe(true);
  expect(await marked(page, "m2"), "changed card m2: still the same element, new text").toBe(true);
  await expect(card(page, "m2")).toHaveClass(/changed/);
  await expect(card(page, "m1")).not.toHaveClass(/changed/);
});

test("a card that changes twice quickly flashes again from the start", async ({ page }) => {
  const data = { home: { matches: [match("m1", "live", "Red m1 0 - 0 Blue m1")], competitions: ["Football"] } };
  await open(page, data);
  data.home.matches = [match("m1", "live", "Red m1 1 - 0 Blue m1")];
  await refreshNow(page);
  await expect(scores(page, "m1")).toHaveText(["1", "0"]);
  await page.waitForTimeout(800);                                              // first flash half done
  data.home.matches = [match("m1", "live", "Red m1 2 - 0 Blue m1")];
  await refreshNow(page);
  await expect(scores(page, "m1")).toHaveText(["2", "0"]);
  await page.waitForTimeout(100);                                              // the old flash's "cancel" event arrives now
  const t = await card(page, "m1").evaluate((el) => el.getAnimations().map((a) => a.currentTime));
  expect(t.length, "a flash is running").toBe(1);
  expect(t[0], "and it started again").toBeLessThan(500);
});

test("keyboard focus stays on a card through refreshes, also when that card's score changes", async ({ page }) => {
  const data = { home: { matches: [match("m1", "live", "Red m1 0 - 0 Blue m1"), match("m2", "live", "Red m2 0 - 0 Blue m2")], competitions: ["Football"] } };
  await open(page, data);
  for (let i = 0; i < 7; i++) await page.keyboard.press("Tab");                // "‹ Sports", light/dark button, 4 tabs, first card
  await expect(card(page, "m1")).toBeFocused();

  data.home.matches[1] = match("m2", "live", "Red m2 1 - 0 Blue m2");          // another card changes
  await refreshNow(page);
  await expect(scores(page, "m2")).toHaveText(["1", "0"]);
  await expect(card(page, "m1")).toBeFocused();

  data.home.matches[0] = match("m1", "live", "Red m1 2 - 0 Blue m1");          // the focused card itself changes
  await refreshNow(page);
  await expect(scores(page, "m1")).toHaveText(["2", "0"]);
  await expect(card(page, "m1")).toBeFocused();
  await page.keyboard.press("Tab");                                            // and Tab goes on from there
  await expect(card(page, "m2")).toBeFocused();
});

test("a new match gets a card without flashing; a removed match loses its card", async ({ page }) => {
  const data = { home: { matches: [match("m1", "live", "Red m1 0 - 0 Blue m1")], competitions: ["Football"] } };
  await open(page, data);
  data.home.matches = [match("m2", "live", "Red m2 0 - 0 Blue m2")];
  await refreshNow(page);
  await expect(card(page, "m2")).toBeVisible();
  await expect(card(page, "m1")).toHaveCount(0);
  await expect(card(page, "m2")).not.toHaveClass(/changed/);
});

test("switching tabs or sport reuses cards and does not flash", async ({ page }) => {
  // m1 upcoming: shown on Live ("Coming Up") AND on Schedule (a live match is not on Schedule)
  const data = { home: { matches: [match("m1", "upcoming", "Red m1 0 - 0 Blue m1"),
    match("m3", "finished", "Red m3 2 - 1 Blue m3", { competition: "Kabaddi", resultText: "Red m3 won" })], competitions: ["Football", "Kabaddi"] } };
  await open(page, data);
  await mark(page, "m1");
  await page.getByRole("link", { exact: true, name: "Schedule" }).click();
  await page.getByRole("link", { exact: true, name: "Live" }).click();
  expect(await marked(page, "m1"), "back on Live: the same element").toBe(true);
  await page.getByRole("link", { exact: true, name: "Sports" }).click();       // back to all sports
  await page.locator('a.sport[href="#kabaddi"]').click();
  await page.getByRole("link", { exact: true, name: "Results" }).click();
  await expect(card(page, "m3")).toBeVisible();
  await expect(page.locator("a.card.changed")).toHaveCount(0);
});

test("Schedule shows only matches still to come; Results only finished ones", async ({ page }) => {
  const data = { home: { matches: [match("m1", "upcoming", "Red m1 0 - 0 Blue m1"), match("m2", "soon", "Red m2 0 - 0 Blue m2"),
    match("m3", "live", "Red m3 1 - 0 Blue m3"), match("m4", "finished", "Red m4 2 - 1 Blue m4", { resultText: "Red m4 won" })],
    competitions: ["Football"] } };
  await open(page, data);
  await page.getByRole("link", { exact: true, name: "Schedule" }).click();
  await expect(card(page, "m1")).toBeVisible();
  await expect(card(page, "m2")).toBeVisible();
  await expect(card(page, "m3"), "live: only on the Live tab").toHaveCount(0);
  await expect(card(page, "m4"), "finished: only on the Results tab").toHaveCount(0);

  await page.getByRole("link", { exact: true, name: "Results" }).click();
  await expect(card(page, "m4")).toBeVisible();
  await expect(page.locator("a.card")).toHaveCount(1);

  data.home.matches = [match("m4", "finished", "Red m4 2 - 1 Blue m4")];          // nothing left to play
  await page.getByRole("link", { exact: true, name: "Schedule" }).click();
  await refreshNow(page);
  await expect(page.locator("#list")).toContainText("No upcoming matches.");
});

test("Schedule: today on top (soonest first), matches with no time at the bottom", async ({ page }) => {
  const data = { home: { matches: [                                   // the server sends soonest first, no time last
    match("m1", "soon", "Red m1 0 - 0 Blue m1", { startTime: "2027-01-03T04:30:00.000Z" }),
    match("m2", "upcoming", "Red m2 0 - 0 Blue m2", { startTime: "2027-01-04T04:30:00.000Z" }),
    match("m3", "upcoming", "Red m3 0 - 0 Blue m3", { startTime: "2027-01-04T06:30:00.000Z" }),
    match("m4", "upcoming", "Red m4 0 - 0 Blue m4")], competitions: ["Football"] } };
  await page.route("**/api/home", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data.home) }));
  await page.goto("/#football/schedule");
  const cards = page.locator("a.card");
  await expect(cards).toHaveCount(4);
  const ids = await cards.evaluateAll((els) => els.map((e) => e.getAttribute("href").split("=")[1]));
  expect(ids).toEqual(["m1", "m2", "m3", "m4"]);
});
