// Kabaddi big moments, football match events and handball cards as plain rows (2026-12-27): they fit every phone.
// Uses real engine states with long names on the narrowest phones, in light and dark mode.
// SHOTS=<folder> also saves a picture of each size (to look at by hand).
const { test, expect } = require("@playwright/test");
const { stateFor, showState, openFixturePage, point } = require("./match-states");

test.use({ isMobile: true, hasTouch: true, viewport: { width: 360, height: 740 } });

const LONG = { teamA: "Mechanical Engineering CSPIT", teamB: "Information-Technology DEPSTAR" };
const raid = (team, out, bonus = false, caught = false) => ({ type: "raid", data: { team, out, bonus, caught } });
const kabaddi = (names) => stateFor("kabaddi", [
  raid("A", 1), raid("B", 5, true), raid("A", 0, false, true), { type: "end_period", data: { period: 1 } },
  point("A", 1), raid("A", 0), raid("B", 1), raid("A", 0), raid("B", 1), raid("A", 0), raid("B", 1),      // CSE: do-or-die, raider out
], { config: { halfMinutes: 15, knockout: false }, id: "fx-cards", ...names });

// Every size and both themes: no sideways scrolling, no text outside its row, no two parts on top of each other.
async function checkFits(page, name, state) {
  // light with normal motion, dark with "reduce motion" (a phone setting that once broke the size of the names)
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ reducedMotion: theme === "dark" ? "reduce" : "no-preference" });
    await page.evaluate((t) => { if (t === "dark") document.documentElement.dataset.theme = "dark"; else delete document.documentElement.dataset.theme; }, theme);
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));   // the resize is drawn
      await showState(page, state);
      const where = name + " " + theme + " " + width + " px";
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "sideways scroll: " + where).toBe(0);
      // the team names at the top never touch the big score or leave the card (also after the screen size changed)
      const gaps = await page.evaluate(() => {
        const box = (sel) => { const x = document.createRange(); x.selectNodeContents(document.querySelector(sel)); return x.getBoundingClientRect(); };
        const a = box("#nameA"), s = box("#duel .big"), b = box("#nameB"), card = document.querySelector("#board").getBoundingClientRect();
        return [s.left - a.right, b.left - s.right, a.left - card.left, card.right - b.right];
      });
      expect(Math.min(...gaps), "team names clear of the score: " + where + " " + gaps.map(Math.round)).toBeGreaterThan(3);
      const bad = await page.locator(".ev").evaluateAll((cards) => cards.filter((c) => {
        const box = c.getBoundingClientRect();
        const parts = [...c.children].map((x) => x.getBoundingClientRect());
        return parts.some((r) => r.left < box.left || r.right > box.right + 0.5 || r.bottom > box.bottom + 0.5)
          || parts.some((r, i) => i > 0 && r.left < parts[i - 1].right - 0.5)
          || [...c.querySelectorAll("p")].some((p) => p.scrollWidth > p.clientWidth + 1);
      }).length);
      expect(bad, "rows with text outside: " + where).toBe(0);
      if (process.env.SHOTS) {
        await page.locator("#kbPop").evaluate((e) => { e.hidden = true; });
        await page.screenshot({ path: process.env.SHOTS + "/" + name + "-" + theme + "-" + width + ".png", fullPage: true });
      }
    }
  }
}

test("kabaddi: one plain row per big moment, a heading per half", async ({ page }) => {
  await openFixturePage(page, "fx-cards");
  await showState(page, kabaddi({ teamA: "CSE", teamB: "ECE" }));
  await expect(page.locator("#kbMoments .ev-half")).toHaveText(["2nd half", "1st half"]);
  const last = page.locator("#kbMoments .ev").last();
  await expect(last).toHaveText("Super raid +6ECE 5 out + bonus1 - 6");
  await expect(last.locator(".got"), "the number of the team that scored is bold").toHaveText("6");
  await expect(page.locator("#kbCourtA")).toHaveText("4");
  // points by type comes first, then the big moments (user 2026-12-27)
  const top = async (sel) => (await page.locator(sel).boundingBox()).y;
  expect(await top("#kbTable")).toBeLessThan(await top("#kbMomentsTitle"));
});

test("kabaddi: long names fit 320 to 430 px phones, light and dark", async ({ page }) => {
  test.setTimeout(60000);
  await openFixturePage(page, "fx-cards");
  await checkFits(page, "kabaddi", kabaddi(LONG));
});

const fb = (type, data) => ({ type, data });
const football = (names) => stateFor("football", [
  fb("period_start", { period: 1 }), fb("goal", { team: "A", kind: "normal", shirt: 9, name: "Param" }),
  fb("penalty", { team: "A", outcome: "saved", shirt: 3, name: "Archit" }), fb("card", { team: "B", color: "yellow", shirt: 14, name: "Venkatanarasimharaju" }),
  fb("end_period", { period: 1 }), fb("period_start", { period: 2 }), fb("goal", { team: "B", kind: "own_goal", shirt: 4 }),
  fb("card", { team: "B", color: "red", shirt: 999, name: "Amit" }), fb("end_period", { period: 2 }),
  fb("shootout_start", { kicks: 5, first: "B" }), fb("kick", { team: "B", outcome: "scored" }), fb("kick", { team: "A", outcome: "saved" }),
], { config: { halfMinutes: 15, players: 6, knockout: true }, id: "fx-cards", ...names });

test("football: one plain row per goal, penalty and card", async ({ page }) => {
  await openFixturePage(page, "fx-cards");
  await showState(page, football({ teamA: "CSE", teamB: "ECE" }));
  await expect(page.locator("#fbEvents .ev-half")).toHaveText(["2nd half", "1st half"]);
  await expect(page.locator("#fbEvents .ev")).toHaveText(["Red card #999 AmitECE", "Own goal #4Goal for ECE1 - 1",
    "Yellow card #14 VenkatanarasimharajuECE", "Penalty saved #3 ArchitCSE", "Goal #9 ParamCSE1 - 0"]);
  await expect(page.locator("#fbEvents .ev .fb-card")).toHaveCount(2);
  // each shirt number is drawn inside a shirt and stays inside it (also 999)
  await expect(page.locator("#fbEvents .jersey-no")).toHaveText(["999", "4", "14", "3", "9"]);
  expect(await page.locator("#fbEvents .jersey").evaluateAll((all) => all.every((j) => j.querySelector(".jersey-no").getBoundingClientRect().width < j.getBoundingClientRect().width * 0.52))).toBe(true);
  await expect(page.locator("#fbBanner"), "PENALTY SHOOTOUT is not written twice").toBeHidden();
  await expect(page.locator(".fb-shoot-row"), "shootout: a tick or cross per kick, then the goals; no empty circles").toHaveText(["CSE✗0", "ECE✓1"]);
});

test("football: long names fit 320 to 430 px phones, light and dark", async ({ page }) => {
  test.setTimeout(60000);
  await openFixturePage(page, "fx-cards");
  await checkFits(page, "football", football(LONG));
});

const handball = (names) => stateFor("handball", [
  fb("period_start", { period: 1 }), fb("goal", { team: "A" }), fb("card", { team: "A", color: "yellow", shirt: 5, name: "Riya" }),
  fb("end_period", { period: 1 }), fb("period_start", { period: 2 }), fb("card", { team: "B", color: "two_min", shirt: 7, name: "Venkatanarasimharaju" }),
  fb("card", { team: "B", color: "red", shirt: 12 }),
], { config: { halfMinutes: 15 }, id: "fx-cards", ...names });

test("handball: one plain row per card, a heading per half", async ({ page }) => {
  await openFixturePage(page, "fx-cards");
  await showState(page, handball({ teamA: "CSE", teamB: "ECE" }));
  await expect(page.locator("#hbEvents .ev-half")).toHaveText(["2nd half", "1st half"]);
  await expect(page.locator("#hbEvents .ev")).toHaveText(["Red cardECE #12", "2 minutesECE #7 Venkatanarasimharaju", "WarningCSE #5 Riya"]);
  await expect(page.locator("#hbEvents .ev .fb-card")).toHaveCount(3);
});

test("handball: long names fit 320 to 430 px phones, light and dark", async ({ page }) => {
  await openFixturePage(page, "fx-cards");
  await checkFits(page, "handball", handball(LONG));
});
