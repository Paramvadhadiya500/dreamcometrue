// The search box on the table tennis and badminton pages (user 2026-12-31): made-up matches, no database needed.
const { test, expect } = require("@playwright/test");

test.use({ viewport: { width: 360, height: 740 } });

const M = (i, status, o) => ({ id: "s" + i, name: "Match " + i, sport: "table_tennis", competition: "Table Tennis (" + (i % 2 ? "Boys" : "Girls") + ")",
  stage: "group", stageLabel: "", startTime: "2026-12-31T05:00:00.000Z", hasTeams: true, teamA: "Player" + i + " (IIIM)", teamB: "Other" + i + " (ARIP)",
  status, headline: "", scoreA: "", scoreB: "", detail: "", winner: null, resultText: "", ...o });

test("table tennis: search a player or department on Schedule and Results", async ({ page }) => {
  const matches = Array.from({ length: 20 }, (_, i) => M(i, "upcoming"));
  matches.push(M(30, "upcoming", { teamA: "Rahul Shah (CSPIT-CE)" }), M(31, "finished", { teamB: "Rahul Shah (CSPIT-CE)", scoreA: "1", scoreB: "2", winner: "B", resultText: "Rahul won 2-1" }),
    M(32, "finished", { scoreA: "2", scoreB: "0", winner: "A" }), { ...M(33, "live"), sport: "badminton" });
  let polls = 0;
  await page.route("**/api/home", (r) => { polls++; return r.fulfill({ json: { matches, competitions: [], links: {} } }); });
  await page.goto("/#table-tennis");
  const cards = page.locator("#list a.card"), box = page.getByRole("searchbox", { name: "Search player or department" });
  await expect(cards).toHaveCount(21);
  await box.pressSequentially("rahul");                         // letter by letter: the box keeps the focus while the list changes
  await expect(box).toHaveValue("rahul");
  await expect(box).toBeFocused();
  await expect(cards).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/tt-search.png" });

  const before = polls;                                         // new data from the server must not clear or close the box
  await page.evaluate(() => refresh());
  await expect.poll(() => polls).toBeGreaterThan(before);
  await expect(box).toBeFocused();
  await expect(cards).toHaveCount(1);

  await page.locator("#tabs a", { hasText: "Results" }).click();   // the words stay on the other tab
  await expect(box).toHaveValue("rahul");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Rahul won 2-1");
  await box.fill("cspit ce");
  await expect(cards).toHaveCount(1);
  await box.fill("nobody");
  await expect(page.locator("#list")).toContainText('No match found for "nobody".');
  await box.fill("");
  await expect(cards).toHaveCount(2);

  await box.fill("player7");                                    // plays later: the Results tab says so
  await expect(page.locator("#list")).toContainText('No result yet for "player7".');
});

test("badminton: search a team on Live, Schedule and Results; not on Points; other sports have no box", async ({ page }) => {
  const B = (i, status, a, b, o) => M(i, status, { sport: "badminton", competition: "Badminton (Boys)", teamA: a, teamB: b, ...o });
  const matches = [B(1, "live", "IIIM", "ARIP", { scoreA: "3", scoreB: "2" }), B(2, "live", "CSPIT-CE", "MTIN", { scoreA: "1", scoreB: "0" }),
    B(3, "upcoming", "Rahul (IIIM)", "Amit (MTIN)"), B(4, "upcoming", "CMPICA", "ARIP"), B(5, "finished", "IIIM", "CMPICA", { winner: "A", scoreA: "2", scoreB: "0" }),
    M(6, "live", { sport: "football" }), M(7, "upcoming")];
  await page.route("**/api/home", (r) => r.fulfill({ json: { matches, competitions: [], links: {} } }));
  await page.goto("/#badminton");
  const cards = page.locator("#list a.card"), box = page.getByRole("searchbox", { name: "Search team or player" });
  await expect(cards).toHaveCount(4);                           // 2 live + 2 coming up
  await box.pressSequentially("iiim");
  await expect(box).toBeFocused();
  await expect(cards).toHaveCount(2);
  await expect(page.locator("#list h2").first()).toHaveText("Live Now · 1");
  await expect(page.locator("#tabs a:visible")).toHaveCount(4);
  await expect(cards.first()).toHaveAttribute("href", "/match.html?id=s1");
  expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scrolling").toBeLessThanOrEqual(360);
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/bd-search.png" });
  await page.locator("#tabs a", { hasText: "Schedule" }).click();
  await expect(cards).toHaveCount(1);
  await page.locator("#tabs a", { hasText: "Results" }).click();
  await expect(cards).toHaveCount(1);
  await box.fill("mtin");
  await expect(page.locator("#list")).toContainText('No result yet for "mtin".');
  await page.locator("#tabs a", { hasText: "Points" }).click();
  await expect(box).toHaveCount(0);
  await page.goto("/#table-tennis");                            // another sport starts with an empty box
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await page.goto("/#football");
  await expect(cards).toHaveCount(1);
  await expect(page.getByRole("searchbox")).toHaveCount(0);
});
