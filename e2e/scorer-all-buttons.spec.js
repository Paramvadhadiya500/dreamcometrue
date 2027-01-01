// Every sport's scorer page, on a phone (360 px) and a laptop (1366 px), through the REAL server and database:
// taps every visible button many times in a "random" order (a new order each run: more buttons get tried over
// time; a failure prints the exact taps), answers the pop-ups
// (mostly OK, sometimes Cancel), and at the end finishes the match. It must never show:
//  - a JavaScript error, or an error in the browser console;
//  - an entry the server refused ("NOT counted" box) or one that cannot be sent;
//  - sideways scrolling.
// At the end every entry must be sent ("All entries sent").
const { test, expect } = require("@playwright/test");
const { RUN, SCORER, PASSWORD, openDb } = require("./helpers");

const SPORTS = [
  ["table_tennis", {}],
  ["badminton", {}],
  ["badminton_doubles", { doubles: true }],
  ["badminton_team", { bestOf: 3, gamePoints: 5, winBy: 2, cap: 21, openEnd: true, tie: ["S", "D", "S"] }],     // sets to 5: all matches are reached
  ["pickleball", {}],
  ["volleyball", {}],
  ["basketball", {}],
  ["kabaddi", {}],
  ["football", {}],
  ["football_knockout", { knockout: true }],
  ["handball", {}],
  ["handball_knockout", { knockout: true }],
  ["frisbee", {}],
  ["tug_of_war", {}],
  ["cricket", { overs: 2, players: 4 }],
  ["simple", {}],
  ["valorant", {}],
];
const SIZES = [["phone", 360, 740], ["laptop", 1366, 768]];
const STEPS = 70;

// a small random generator, started from the match id (which changes every run)
function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

for (const [key, config] of SPORTS) for (const [size, width, height] of SIZES) {
  test("all buttons: " + key + " on a " + size, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height });
    // SLOW_NET=400: every network answer comes 400 ms late (weak mobile signal, or a slow GitHub machine), so taps
    // happen while entries still wait on the phone. Laptop (PowerShell): $env:SLOW_NET=400; npx playwright test e2e/scorer-all-buttons.spec.js
    if (process.env.SLOW_NET) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions",
        { offline: false, latency: Number(process.env.SLOW_NET), downloadThroughput: -1, uploadThroughput: -1 });
    }
    const sport = key.replace(/_(doubles|team|knockout)$/, "");
    const pool = openDb();
    const id = ("e2e-all-" + key.replace(/_/g, "") + "-" + size + "-" + RUN).slice(0, 40);   // ids: a-z 0-9 - only
    const problems = [];
    // a 32-bit hash of the id (a plain "a * 31 + c" lost its precision on long ids: every run got the same taps)
    const rand = rng([...id].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) | 0, 7));
    page.on("pageerror", (e) => problems.push("JS error: " + e.message));
    page.on("console", (m) => { if (m.type() === "error") problems.push("console error: " + m.text()); });
    page.on("dialog", (d) => (rand() < 0.2 ? d.dismiss() : d.accept()));
    try {
      await pool.query(
        `INSERT INTO matches (id, name, sport, config, team_a, team_b, category, stage)
         VALUES ($1, 'Computer Engg vs Mechanical Engg', $2, $3, 'Computer Engineering', 'Mechanical Engineering', 'boys', $4)`,
        [id, sport, JSON.stringify(config), config.knockout ? "final" : "group"]
      );
      await pool.query("INSERT INTO match_scorers (username, match_id) VALUES ($1, $2)", [SCORER, id]);

      await page.goto("/scorer.html");
      await page.locator("#u").fill(SCORER);
      await page.locator("#p").fill(PASSWORD);
      await page.getByRole("button", { name: "Log in" }).click();
      await expect(page.locator("#conn")).toHaveText("Connected");
      await page.locator("#match").selectOption(id);
      await expect(page.locator("#status")).not.toBeEmpty();

      const tapped = [];
      for (let step = 0; step <= STEPS; step++) {
        const last = step === STEPS;
        // the buttons a scorer can tap now (not Log out; Finish / Abandon only in the last step)
        const buttons = await page.locator("#app button:visible:enabled").evaluateAll((els, lastStep) => els
          .map((e, i) => ({ i, text: e.textContent.trim(), id: e.id }))
          .filter((b) => b.text !== "Log out" && (lastStep ? /finish|abandon/i.test(b.text) : !/finish|abandon|skip this|discard/i.test(b.text))),
        last);
        if (buttons.length === 0) { if (last) break; continue; }
        const b = buttons[Math.floor(rand() * buttons.length)];
        // some forms need text first (football / handball shirt number, kabaddi "Other break")
        for (const input of await page.locator("#app input:visible").all()) {
          if ((await input.inputValue()) === "") {          // (empty text is refused by the page itself, on purpose)
            const ph = (await input.getAttribute("placeholder")) || "";
            await input.fill(/shirt|number|no\./i.test(ph) || (await input.getAttribute("inputmode")) === "numeric" ? String(1 + Math.floor(rand() * 20)) : "Water break");
          }
        }
        tapped.push(b.id || b.text);
        await page.locator("#app button:visible:enabled").nth(b.i).click();
        await page.waitForTimeout(120);
        if (await page.locator("#rejBox").isVisible()) {
          problems.push("NOT counted after tapping '" + (b.id || b.text) + "': " + (await page.locator("#rejText").textContent()));
          await page.getByRole("button", { name: "OK, I saw it" }).click();
        }
        if (await page.locator("#stuckBox").isVisible()) problems.push("stuck entry after '" + (b.id || b.text) + "'");
        const err = (await page.locator("#err").textContent()).trim();
        if (err) problems.push("error line after '" + (b.id || b.text) + "': " + err);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (wide > 0) problems.push("sideways scroll " + wide + " px after '" + (b.id || b.text) + "'");
      }

      await expect(page.locator("#pending")).toHaveText("All entries sent", { timeout: 15000 });
      expect(problems, "taps: " + tapped.join(", ")).toEqual([]);
    } finally {
      await pool.query("DELETE FROM events WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM match_scorers WHERE match_id = $1", [id]);
      await pool.query("DELETE FROM matches WHERE id = $1", [id]);
      await pool.end();
    }
  });
}
