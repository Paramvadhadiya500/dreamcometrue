// Cricket, Box Cricket, Chess, Valorant, BGMI (user 2026-12-26): students see one sentence and one button, no tabs and no
// matches. The admin sets the links in the "Links" tab.
const { test, expect } = require("@playwright/test");
const { ADMIN, PASSWORD, openDb } = require("./helpers");

let pool;
test.beforeAll(() => { pool = openDb(); });
test.afterEach(async () => { await pool.query("DELETE FROM sport_links"); });
test.afterAll(async () => { await pool.end(); });

const LINKS = [
  ["cricket", "Cricket", "https://cricheroes.com/tournament/1/cricket", "To see scores, go to this link", "Open CricHeroes"],
  ["box-cricket", "Box Cricket", "https://cricheroes.com/tournament/2/box", "To see scores, go to this link", "Open CricHeroes"],
  ["chess", "Chess", "https://chess.example/spoural", "To see scores, go to this link", "Open chess scores"],
  ["valorant", "Valorant", "https://www.youtube.com/live/va1", "Watch the live stream here", "Watch live on YouTube"],
  ["bgmi", "BGMI", "https://youtu.be/bg1", "Watch the live stream here", "Watch live on YouTube"],
];
const shot = (page, name) => process.env.SHOTS ? page.screenshot({ path: process.env.SHOTS + "/" + name + ".png", fullPage: true }) : null;

test("admin sets the links; students see only the link, each sport its own", async ({ page, context }) => {
  test.setTimeout(60000);
  const student = await context.newPage();
  await student.setViewportSize({ width: 360, height: 740 });
  await student.goto("/#cricket/results");                              // an old address with a tab
  await expect(student.locator("#list")).toHaveText("The link will come soon.");
  await expect(student.locator("#tabs")).toBeHidden();
  await shot(student, "link-soon");

  await page.goto("/admin.html");
  await page.locator("#u").fill(ADMIN);
  await page.locator("#p").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.getByRole("button", { name: "Links", exact: true }).click();
  // a wrong site is refused, and what is typed in another box stays
  await page.getByLabel("Chess", { exact: true }).fill(LINKS[2][2]);
  await page.getByLabel("Cricket", { exact: true }).fill("https://evil.example/");
  await page.getByRole("button", { name: "Save Cricket", exact: true }).click();
  await expect(page.locator("#lkRows")).toContainText("Paste the full link, starting with https:// (CricHeroes");
  for (const [slug, name, url] of LINKS) {
    if (slug !== "chess") await page.getByLabel(name, { exact: true }).fill(url);
    await page.getByRole("button", { name: "Save " + name, exact: true }).click();
    await expect(page.locator("#lkRows .row", { has: page.locator("#lk-" + slug) })).toContainText("Saved. Set by " + ADMIN);
  }
  await shot(page, "link-admin");

  await expect.poll(async () => (await (await student.request.get("/api/home")).json()).links.bgmi, { timeout: 8000 }).toBe(LINKS[4][2]);
  for (const [slug, name, url, text, button] of LINKS) {
    await student.goto("/");
    await student.locator('a.sport[href="#' + slug + '"]').click();
    await expect(student.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
    await expect(student.locator("#list")).toHaveText(text + button);   // nothing else on the page
    await expect(student.locator("#tabs")).toBeHidden();
    const a = student.getByRole("link", { name: button });
    await expect(a).toHaveAttribute("href", url);
    await expect(a).toHaveAttribute("target", "_blank");
    await expect(a).toHaveAttribute("rel", "noopener noreferrer");
    expect(await student.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await shot(student, "link-" + slug);
    await student.goBack();
    await expect(student.getByRole("heading", { name: "All Sports" })).toBeVisible();
  }
});

test("home: Cricket, Box Cricket, Valorant, BGMI are the last cards; the match form says students see only the link", async ({ page }) => {
  await page.route("**/api/home", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"matches":[],"competitions":[]}' }));
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await expect(page.locator("#list")).not.toContainText("Loading");
  expect((await page.locator("a.sport .sname").allTextContents()).slice(-4)).toEqual(["Cricket", "Box Cricket", "Valorant", "BGMI"]);
  await shot(page, "link-home");
  await page.locator("[data-theme-toggle]:visible").click();
  await shot(page, "link-home-dark");

  await page.goto("/admin.html");
  await page.locator("#u").fill(ADMIN);
  await page.locator("#p").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.getByRole("button", { name: "+ New match" }).click();
  await page.locator("#fSport").selectOption("cricket");
  await expect(page.locator("#linkNote")).toContainText("Students see only the link");
  await page.locator("#fSport").selectOption("simple");
  await expect(page.locator("#linkNote")).toBeEmpty();
  await page.locator("#fComp").fill("Box Cricket");
  await expect(page.locator("#linkNote")).toContainText("Students see only the link");
});
