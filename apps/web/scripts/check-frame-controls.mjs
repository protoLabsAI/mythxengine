// Synthetic browser regression. Run a local frame-enabled dev server first:
// NEXT_PUBLIC_FEATURE_FRAME_LOOP=true pnpm --filter @mythxengine/web dev:next --hostname 127.0.0.1 --port 3013
// FRAME_TEST_URL=http://127.0.0.1:3013 pnpm --filter @mythxengine/web frame:regression
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { GameFrameSchema } from "@mythxengine/types";

const origin = new URL(process.env.FRAME_TEST_URL ?? "http://127.0.0.1:3013").origin;
assert.equal(new URL(origin).hostname, "127.0.0.1");
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});
const base = GameFrameSchema.parse({
  id: "frame-2",
  sessionId: "frame-controls-fixture",
  turn: 2,
  sceneType: "exploration",
  location: "Port Miriam",
  image: { status: "none", url: null },
  narration: "A door opens on the quay.",
  party: [
    {
      id: "pc",
      name: "Mara",
      hp: 10,
      maxHp: 10,
      conditions: [],
      isPlayer: true,
      stress: { current: 0, max: 9 },
    },
  ],
  clocks: [],
  actions: [{ id: "inspect", label: "Inspect", kind: "custom", disabled: false }],
  hints: [],
  allowFreeText: true,
});
async function setup(overrides = {}, options = {}) {
  const frame = GameFrameSchema.parse({ ...base, ...overrides });
  const context = await browser.newContext({
    viewport: options.viewport ?? { width: 960, height: 720 },
    serviceWorkers: "block",
  });
  const requests = [];
  let turn = 2;
  let releaseHistory;
  const historyGate = options.holdHistory
    ? new Promise((resolve) => {
        releaseHistory = resolve;
      })
    : Promise.resolve();
  await context.routeWebSocket("**/*", (ws) => ws.close());
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (/\/frame\/(turn|push)$/.test(url.pathname)) {
      requests.push({ path: url.pathname, body: route.request().postDataJSON() });
      if (options.failTurn)
        return route.fulfill({ status: 503, json: { error: "Synthetic request failed" } });
      return route.fulfill({ json: { frame: { ...base, id: `frame-${++turn}`, turn } } });
    }
    if (url.pathname.endsWith("/frame/history")) {
      await historyGate;
      return route.fulfill({ json: { frames: [{ ...base, id: "frame-1", turn: 1 }, base] } });
    }
    if (url.pathname.endsWith("/frame")) return route.fulfill({ json: { frame } });
    return route.fulfill({ json: {} });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(`${origin}/frame/${base.sessionId}`);
  await page.getByText("Port Miriam", { exact: false }).first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  return { page, requests, context, releaseHistory };
}
try {
  {
    const { page, requests, context } = await setup({ allowFreeText: false });
    await page.getByRole("button", { name: "Inspect", exact: true }).click();
    await page.getByText("TURN 3", { exact: true }).waitFor();
    assert.deepEqual(
      requests.map((r) => r.body),
      [{ text: "Inspect", expectedTurn: 2 }]
    );
    await context.close();
  }
  {
    const { page, requests, context } = await setup({
      sceneType: "shop",
      actions: [{ id: "buy", label: "Buy", kind: "custom", disabled: false }],
      shop: {
        shopName: "Supplies",
        keeperName: "Merchant",
        playerGold: 20,
        items: [{ id: "rope", name: "Rope", price: 5, rarity: "common", blurb: "" }],
      },
    });
    await page.getByRole("button", { name: /Rope/ }).click();
    await page.getByRole("button", { name: "Buy", exact: true }).click();
    await page.getByRole("textbox").press("Enter");
    await page.getByText("TURN 3", { exact: true }).waitFor();
    assert.deepEqual(
      requests.map((r) => r.body),
      [{ text: "Buy (item: Rope [rope])", expectedTurn: 2 }]
    );
    await context.close();
  }
  {
    const { page, context } = await setup({}, { failTurn: true });
    const input = page.getByRole("textbox");
    await input.fill("Keep my careful plan");
    await input.press("Enter");
    await page.getByText("Synthetic request failed").waitFor();
    assert.equal(await input.inputValue(), "Keep my careful plan");
    assert.equal(await input.isEnabled(), true);
    await context.close();
  }
  for (const viewport of [
    { width: 960, height: 720 },
    { width: 390, height: 844 },
  ]) {
    const { page, requests, context } = await setup(
      {
        resolution: {
          tier: "failure",
          summary: "Failed",
          roll: { natural: 3, total: 3, margin: -3 },
          position: "risky",
          effect: "standard",
          gmMoves: [],
          clocksTicked: [],
          pushAvailable: true,
          actorId: "pc",
        },
      },
      { viewport }
    );
    const dialog = page.getByRole("dialog", { name: "Push yourself?" });
    await dialog.waitFor();
    await page.waitForFunction(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return dialog && Number(getComputedStyle(dialog).opacity) >= 0.99;
    });
    const push = dialog.getByRole("button", { name: /PUSH \(2 STRESS\)/ });
    const accept = dialog.getByRole("button", { name: /ACCEPT THE FAILURE/ });
    assert.equal(await dialog.getAttribute("aria-modal"), "true");
    assert.equal(
      await dialog.evaluate((node) => {
        const r = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }),
      true,
      "Dialog must paint above its backdrop and the frame"
    );
    assert.equal(await push.evaluate((node) => node === document.activeElement), true);
    await page.keyboard.press("Shift+Tab");
    assert.equal(await accept.evaluate((node) => node === document.activeElement), true);
    await page.keyboard.press("Tab");
    assert.equal(await push.evaluate((node) => node === document.activeElement), true);
    await page.locator("input").evaluate((node) => node.focus());
    assert.equal(await push.evaluate((node) => node === document.activeElement), true);
    assert.equal(await page.locator("[inert]").count(), 1);
    if (process.env.FRAME_SCREENSHOT_DIR)
      await page.screenshot({
        path: `${process.env.FRAME_SCREENSHOT_DIR}/push-${viewport.width}.png`,
      });
    await push.click();
    await page.getByText("TURN 3", { exact: true }).waitFor();
    assert.deepEqual(
      requests.map((r) => r.body),
      [{ frameId: "frame-2" }]
    );
    await context.close();
  }
  {
    const { page, context, releaseHistory } = await setup({}, { holdHistory: true });
    for (const [index, text] of ["First move", "Second move"].entries()) {
      await page.getByRole("textbox").fill(text);
      await page.getByRole("textbox").press("Enter");
      await page.getByText(`TURN ${index + 3}`, { exact: true }).waitFor();
    }
    releaseHistory();
    await page.waitForResponse((response) => response.url().endsWith("/frame/history"));
    // #693 separately removes the pre-existing PWA header that covers top-row clicks.
    await page.getByRole("button", { name: "Previous turn" }).focus();
    await page.keyboard.press("Enter");
    await page.getByText("VIEWING TURN 3 — ▶ TO RETURN").waitFor();
    await context.close();
  }
  console.log(
    "Frame controls: curated actions, shop intent, failed drafts, modal focus (desktop/mobile), and delayed history passed."
  );
} finally {
  await browser.close();
}
