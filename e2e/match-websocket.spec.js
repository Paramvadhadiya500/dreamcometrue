// The match page opens its live connection with WebSocket directly. On a network that blocks WebSocket
// it must still show the score (the next try starts with normal web requests, "polling").
const { test, expect } = require("@playwright/test");
const { openDb, addMatch, scorerSocket, sendPoint, BASE_URL } = require("./helpers");

let pool;
test.beforeAll(() => { pool = openDb(); });
test.afterAll(() => pool.end());

async function openAndScore(page) {
  const m = await addMatch(pool);
  await page.goto("/match.html?id=" + m.id);
  // the page shows "0" also before it is connected, so wait for the connection itself
  await expect.poll(() => page.evaluate(() => socket.connected), { timeout: 10000 }).toBe(true);
  const scorer = await scorerSocket(BASE_URL);
  try {
    await sendPoint(scorer, m.id, "A");
    await expect(page.locator("#sA")).toHaveText("1", { timeout: 3000 });
  } finally { scorer.close(); }
}

test("normal network: WebSocket directly, no polling request at all", async ({ page }) => {
  const polling = [];
  page.on("request", (r) => { if (r.url().includes("transport=polling")) polling.push(r.url()); });
  await openAndScore(page);
  expect(await page.evaluate(() => socket.io.engine.transport.name)).toBe("websocket");
  expect(polling).toEqual([]);
});

for (const silent of [false, true]) {
  test("network blocks WebSocket " + (silent ? "without an answer" : "with an error") + ": the score still arrives", async ({ page }) => {
    await page.addInitScript((silent) => {
      window.WebSocket = class {
        constructor() { if (!silent) setTimeout(() => { this.onerror?.(new Event("error")); this.onclose?.({}); }, 20); }
        send() {}
        close() {}
      };
      // do not wait the real 20 seconds in the test
      if (silent) document.addEventListener("DOMContentLoaded", () => { socket.disconnect(); socket.io.timeout(1500); socket.connect(); });
    }, silent);
    await openAndScore(page);
    expect(await page.evaluate(() => socket.io.engine.transport.name)).toBe("polling");
    await expect(page.locator("#conn")).toBeHidden();
  });
}
