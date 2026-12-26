// Valorant / BGMI match (live stream link only): the admin creates one in the form. Since 2026-12-26 the Valorant page
// shows only the link of the Links tab (e2e/sport-links.spec.js), but the match page still works by its address
// and the match page shows only the YouTube button. The match is deleted at the end (by the admin, as on event day),
// and again in afterAll, because a match WITH a start time would sit first on the Schedule tab of other tests.
const { test, expect } = require("@playwright/test");
const { RUN, ADMIN, PASSWORD, openDb } = require("./helpers");

let pool;
const name = "E2E Valorant " + RUN;
const link = "https://www.youtube.com/live/e2eTest" + RUN;
test.beforeAll(() => { pool = openDb(); });
test.afterAll(async () => {
  await pool.query("DELETE FROM match_scorers WHERE match_id IN (SELECT id FROM matches WHERE name = $1)", [name]);
  await pool.query("DELETE FROM matches WHERE name = $1", [name]);
  await pool.end();
});

// "2026-12-05T18:30" for the datetime-local box: a minute ago, in the browser's own time zone
const pad = (n) => String(n).padStart(2, "0");
const localInput = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());

test("Valorant: admin form, no card, match page with only the YouTube button, delete", async ({ page, context }) => {
  // ---- admin creates it ----
  await page.goto("/admin.html");
  await page.locator("#u").fill(ADMIN);
  await page.locator("#p").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator("#who")).toHaveText(ADMIN);
  await page.getByRole("button", { name: "+ New match" }).click();
  await page.locator("#fSport").selectOption("valorant");
  await expect(page.locator("#fStream")).toBeVisible();
  await expect(page.locator("#fScorers")).toBeHidden();                 // no scorer for a live stream
  await page.locator("#fCat").selectOption("girls");
  await expect(page.locator("#streamHint")).toHaveText("Valorant and BGMI are only for Student Boys");
  await page.locator("#fName").fill(name);
  await page.locator("#fTime").fill(localInput(new Date(Date.now() - 60000)));
  await page.locator("#fStream").fill(link);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#fErr")).toHaveText("Valorant and BGMI are only for Boys");   // the server refuses it too
  await page.locator("#fCat").selectOption("boys");
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/admin/matches") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Save" }).click();
  const id = (await (await saved).json()).id;
  await expect(page.locator("#formBox")).toBeHidden();
  const row = page.locator("#matchList .row", { hasText: name });
  await expect(row).toContainText("Live stream: " + link);

  // ---- a student: LIVE in /api/home, but no card on the Valorant page (the list is rebuilt at most every 3 s) ----
  const student = await context.newPage();
  await expect.poll(async () => {
    const home = await (await student.request.get("/api/home")).json();
    const m = home.matches.find((x) => x.id === id);
    return m && m.status;
  }, { timeout: 8000 }).toBe("live");
  await student.goto("/#valorant");
  await expect(student.locator("#list")).toContainText("The link will come soon.");
  await expect(student.locator("a.card")).toHaveCount(0);

  // ---- the match page: no scoreboard, one button to YouTube ----
  await student.goto("/match.html?id=" + id);
  await expect(student.locator("#name")).toHaveText(name);
  await expect(student.locator("#stream")).toBeVisible();
  await expect(student.locator("#board")).toBeHidden();
  await expect(student.locator("#streamStatus")).toHaveText("LIVE");
  const btn = student.getByRole("link", { name: "Watch live on YouTube" });
  await expect(btn).toHaveAttribute("href", link);
  await expect(btn).toHaveAttribute("target", "_blank");
  await expect(btn).toHaveAttribute("rel", "noopener noreferrer");
  await student.waitForTimeout(1000);                                   // a score:update from the socket must not bring the board back
  await expect(student.locator("#board")).toBeHidden();

  // ---- the admin deletes it: the stream is over ----
  page.on("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "Delete" }).click();
  await expect(row).toBeHidden();
});
