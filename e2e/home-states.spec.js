// Home page states (Phase 4): skeleton cards while loading, the connection-problem bar, the "Tap for live score" strip.
// /api/home is answered by the test (page.route); the page's clock is fake where time matters (page.clock).
// The test match is an "Other sport" named Football, so it is on the Football page (/#football).
const { test, expect } = require("@playwright/test");

const DATA = { matches: [{ id: "st-1", name: "St", sport: "simple", competition: "Football", stage: "group", venue: "",
  startTime: null, hasTeams: true, teamA: "Red st", teamB: "Blue st", status: "upcoming", headline: "", resultText: "" }],
  competitions: ["Football"] };

test("first load: grey skeleton cards (hidden from screen readers, which hear 'Loading...'), then the real cards", async ({ page }) => {
  let release;
  const answered = new Promise((r) => (release = r));
  await page.route("**/api/home", async (route) => {
    await answered;                                  // hold the answer until the test lets it go
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(DATA) });
  });
  await page.goto("/#football");
  const skeletons = page.locator("#list .skeleton");
  await expect(skeletons).toHaveCount(3);
  for (let i = 0; i < 3; i++) await expect(skeletons.nth(i)).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("#list")).toContainText("Loading...");

  release();
  await expect(page.locator("a.card", { hasText: "Red st" })).toBeVisible();
  await expect(skeletons).toHaveCount(0);
});

test("the problem bar is announced while the server cannot be reached, then goes away", async ({ page }) => {
  let failing = false;
  await page.route("**/api/home", (route) => (failing
    ? route.fulfill({ status: 500, body: "error" })
    : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(DATA) })));
  await page.clock.install();
  await page.goto("/#football");
  await expect(page.locator("#updated"), "the 'Updated ... ago' line was removed (user 2026-12-06)").toHaveCount(0);
  const note = page.getByRole("status");
  await expect(page.locator("#list")).not.toContainText("Loading");
  await expect(note).toHaveText("");
  expect((await note.boundingBox()).height, "no problem: the bar takes no space").toBe(0);

  failing = true;
  await page.clock.runFor(135000);                  // the page retries (and fails) in between
  await expect(note).toHaveText("Connection problem. Showing the last scores.");
  expect((await note.boundingBox()).height).toBeGreaterThan(20);

  failing = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(note).toHaveText("");
});

// User 2026-12-07: students did not know a card opens the match page. A live card ends with a blue "Tap for live
// score" strip, a finished card with "See full score card", Valorant / BGMI (no score) with "Tap to watch live";
// a coming match keeps only its small arrow. Each strip is inside the card's link, so a tap on it opens the match.
test("live and finished cards say 'tap for the live score / full score card'; coming ones keep the small arrow", async ({ page }) => {
  const base = { sport: "simple", competition: "Football", stage: "group", venue: "Turf 1", startTime: null, hasTeams: true, resultText: "" };
  const data = { competitions: ["Football"], matches: [
    { ...base, id: "go-1", name: "L", teamA: "Live A", teamB: "Live B", status: "live", headline: "1-0", scoreA: "1", scoreB: "0" },
    { ...base, id: "go-2", name: "S", teamA: "Stream A", teamB: "Stream B", status: "live", headline: "Watch live on YouTube" },
    { ...base, id: "go-3", name: "F", teamA: "Done A", teamB: "Done B", status: "finished", headline: "2-1", scoreA: "2", scoreB: "1", winner: "A" },
    { ...base, id: "go-4", name: "U", teamA: "Next A", teamB: "Next B", status: "upcoming", headline: "" },
  ] };
  await page.route("**/api/home", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) }));
  await page.goto("/#football");
  const live = page.locator("a.card", { hasText: "Live A" });
  await expect(live.locator(".go")).toHaveText("Tap for live score");
  await expect(live.locator(".chev")).toHaveCount(0);                 // one arrow per card, not two
  await expect(live).not.toContainText("Turf 1");                       // no ground name on cards (user 2026-12-07)
  await expect(page.locator("a.card", { hasText: "Stream A" }).locator(".go")).toHaveText("Tap to watch live");

  await live.locator(".go").click();                                   // the strip is part of the link
  await expect(page).toHaveURL(/\/match\.html\?id=go-1$/);

  await page.goto("/#football/results");
  await expect(page.locator("a.card", { hasText: "Done A" }).locator(".go")).toHaveText("See full score card");
  await page.goto("/#football/schedule");
  const next = page.locator("a.card", { hasText: "Next A" });
  await expect(next.locator(".go")).toHaveCount(0);
  await expect(next.locator(".chev")).toHaveCount(1);
});
