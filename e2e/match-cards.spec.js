// Kabaddi big moments and football match events as cards (2026-12-27): easy words, and they fit every phone.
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

// Every size and both themes: no sideways scrolling, no text outside its card, no two parts on top of each other.
async function checkFits(page, name, state) {
  await page.emulateMedia({ reducedMotion: "reduce" });          // no flash animation: nothing to wait for
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { if (t === "dark") document.documentElement.dataset.theme = "dark"; else delete document.documentElement.dataset.theme; }, theme);
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await showState(page, state);
      const where = name + " " + theme + " " + width + " px";
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "sideways scroll: " + where).toBe(0);
      const bad = await page.locator(".ev").evaluateAll((cards) => cards.filter((c) => {
        const box = c.getBoundingClientRect();
        const parts = [...c.children].map((x) => x.getBoundingClientRect());
        return parts.some((r) => r.left < box.left || r.right > box.right + 0.5 || r.bottom > box.bottom + 0.5)
          || parts.some((r, i) => i > 0 && r.left < parts[i - 1].right - 0.5)
          || [...c.querySelectorAll("p")].some((p) => p.scrollWidth > p.clientWidth + 1);
      }).length);
      expect(bad, "cards with text outside: " + where).toBe(0);
      if (process.env.SHOTS) {
        await page.locator("#kbPop").evaluate((e) => { e.hidden = true; });
        await page.screenshot({ path: process.env.SHOTS + "/" + name + "-" + theme + "-" + width + ".png", fullPage: true });
      }
    }
  }
}

test("kabaddi: each big moment is a card a new viewer understands", async ({ page }) => {
  await openFixturePage(page, "fx-cards");
  await showState(page, kabaddi({ teamA: "CSE", teamB: "ECE" }));
  await expect(page.locator("#kbMoments .ev-half")).toHaveText(["2nd half", "1st half"]);
  const last = page.locator("#kbMoments .ev").last();
  await expect(last.locator(".ev-title")).toHaveText("SUPER RAID");
  await expect(last.locator(".ev-team")).toHaveText("ECE");
  await expect(last.locator(".ev-text")).toHaveText("5 players out + 1 bonus point");
  await expect(last.locator(".ev-points")).toHaveText("+6");
  await expect(last.locator(".ev-score")).toHaveText("1 - 6");
  await expect(last.locator(".ev-score .got"), "the number of the team that scored is bold").toHaveText("6");
  await expect(page.locator("#kbCourtNameA")).toHaveText("CSE");
  await expect(page.locator("#kbDotsA .kb-dot")).toHaveCount(7);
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

test("football: each goal, penalty and card is a card a new viewer understands", async ({ page }) => {
  await openFixturePage(page, "fx-cards");
  await showState(page, football({ teamA: "CSE", teamB: "ECE" }));
  await expect(page.locator("#fbEvents .ev-half")).toHaveText(["2nd half", "1st half"]);
  await expect(page.locator("#fbEvents .ev-title")).toHaveText(["RED CARD", "OWN GOAL", "Yellow card", "Penalty saved", "GOAL"]);
  await expect(page.locator("#fbEvents .ev-text")).toHaveText(["#999 Amit · sent off", "#4 of CSE put it in their own goal",
    "#14 Venkatanarasimharaju · warning", "#3 Archit · the goalkeeper stopped it", "#9 Param"]);
  await expect(page.locator("#fbEvents .ev-score"), "a score only on goals").toHaveText(["1 - 1", "1 - 0"]);
  await expect(page.locator("#fbEvents .ev-icon .fb-card")).toHaveCount(2);
});

test("football: long names fit 320 to 430 px phones, light and dark", async ({ page }) => {
  test.setTimeout(60000);
  await openFixturePage(page, "fx-cards");
  await checkFits(page, "football", football(LONG));
});
