// Home page sport cards (user decisions 2026-12-06): a big colorful icon and the sport's name, CENTERED, and
// NO other text ("2 live now", "today", "Next ..." all removed). A live sport: a SMALL LIVE badge on the corner
// (the eye sees the name first). No "Live now" strip, nothing next to "All Sports". Every card the same size.
// /api/home is answered by the test (page.route).
const { test, expect } = require("@playwright/test");

const M = (id, sport, status) => ({ id, name: "Match " + id, sport, competition: sport + " (Boys)", stage: "group",
  venue: "", startTime: new Date().toISOString(), hasTeams: true, teamA: "Red " + id, teamB: "Blue " + id, status,
  headline: "", scoreA: "1", scoreB: "0", detail: "", winner: null, resultText: "" });
const DATA = { home: { matches: [M("c1", "football", "live"), M("c2", "football", "live"), M("k1", "cricket", "live"), M("b1", "badminton", "soon"),
  M("v1", "volleyball", "upcoming"), M("t1", "table_tennis", "finished")] } };

async function open(page) {
  await page.route("**/api/home", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(DATA.home) }));
  await page.goto("/");
  await expect(page.locator("#list")).not.toContainText("Loading");   // the answer has arrived
}
const sport = (page, slug) => page.locator('a.sport[href="#' + slug + '"]');

test("a sport card has only its icon and name; a live one also a LIVE badge", async ({ page }) => {
  await open(page);
  await expect(sport(page, "football")).toHaveText("FootballLIVE");      // name + badge, nothing else
  await expect(sport(page, "football").locator(".badge.live")).toHaveText("LIVE");
  for (const slug of ["badminton", "volleyball", "table-tennis", "cricket"]) {
    await expect(sport(page, slug).locator(".badge")).toHaveCount(0);  // starting soon / coming / finished: not live; cricket: only a link
  }
  await expect(sport(page, "volleyball")).toHaveText("Volleyball");
  await expect(page.locator("#list")).not.toContainText(/live now|today|next|results|no matches/i);
  await expect(page.locator(".secthead")).toHaveText("All Sports");
  await expect(page.locator(".strip, .lcard")).toHaveCount(0);
  // a colorful icon on every card, in its own color (the first two, football and kabaddi, differ)
  const colors = await page.locator("a.sport svg.spi").evaluateAll((els) => els.map((e) => getComputedStyle(e).color));
  expect(colors.length).toBeGreaterThanOrEqual(14);
  expect(colors[0], "football and kabaddi have different colors").not.toBe(colors[1]);
});

// same size, centered, big icon, small badge; no sideways scroll; on small phones, normal phones and a laptop
for (const width of [320, 390, 1280]) {
  test("cards at " + width + " px: same size, icon and name centered and big, LIVE small", async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const cards = await page.locator("a.sport").evaluateAll((els) => els.map((e) => {
      const r = e.getBoundingClientRect(), i = e.querySelector(".sbox").getBoundingClientRect(), n = e.querySelector(".sname").getBoundingClientRect();
      return { h: Math.round(r.height), w: Math.round(r.width), mid: r.left + r.width / 2, icon: i.width,
        iconMid: i.left + i.width / 2, nameMid: n.left + n.width / 2, nameInside: n.left >= r.left && n.right <= r.right };
    }));
    for (const c of cards) {
      expect(c.h, "every card the same height").toBe(cards[0].h);
      expect(c.w, "every card the same width").toBe(cards[0].w);
      expect(Math.abs(c.iconMid - c.mid), "icon centered").toBeLessThan(2);
      expect(Math.abs(c.nameMid - c.mid), "name centered").toBeLessThan(2);
      expect(c.nameInside, "name inside its card").toBe(true);
      expect(c.icon, "big icon square").toBeGreaterThanOrEqual(64);
    }
    const badge = await sport(page, "football").locator(".badge.live").evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    const name = await sport(page, "football").locator(".sname").evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(badge, "LIVE text much smaller than the name").toBeLessThanOrEqual(name / 1.5);
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sideways).toBe(0);
  });
}
