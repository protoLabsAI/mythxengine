/* global document, window, getComputedStyle */
// Synthetic browser regression. Run a local frame-enabled dev server first:
// pnpm --filter @mythxengine/web dev:next --hostname 127.0.0.1 --port 3013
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
    if (url.pathname.endsWith("/frame/recovery")) {
      return route.fulfill({ json: { recoveryRequired: false } });
    }
    const statusMatch = url.pathname.match(/\/frame\/turn\/([^/]+)$/);
    if (statusMatch && route.request().method() === "GET") {
      return route.fulfill({
        json: {
          requestId: decodeURIComponent(statusMatch[1]),
          status: "failed",
          outcome: "failed",
          expectedTurn: 2,
          effectsMayHaveCommitted: false,
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      });
    }
    if (/\/frame\/(turn|push)$/.test(url.pathname)) {
      requests.push({ path: url.pathname, body: route.request().postDataJSON() });
      if (options.failTurn)
        return route.fulfill({
          status: 503,
          json: { error: options.turnError ?? "Synthetic request failed" },
        });
      return route.fulfill({ json: { frame: { ...base, id: `frame-${++turn}`, turn } } });
    }
    if (url.pathname.endsWith("/frame/history")) {
      await historyGate;
      return route.fulfill({ json: { frames: [{ ...base, id: "frame-1", turn: 1 }, base] } });
    }
    if (url.pathname.endsWith("/frame"))
      return route.fulfill({ json: { frame, reviewToken: "session-revision:1" } });
    return route.fulfill({ json: {} });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(`${origin}/frame/${base.sessionId}`);
  await page
    .getByText(frame.location ?? "Unknown", { exact: false })
    .first()
    .waitFor();
  await page.evaluate(() => document.fonts.ready);
  return { page, requests, context, releaseHistory };
}

function submittedBodies(requests) {
  return requests.map((entry) => {
    if (!entry.path.endsWith("/turn")) return entry.body;
    assert.equal(typeof entry.body.requestId, "string");
    const { requestId: _requestId, ...body } = entry.body;
    return body;
  });
}
try {
  {
    const { page, requests, context } = await setup({ allowFreeText: false });
    await page.getByRole("button", { name: "Inspect", exact: true }).click();
    await page.getByText("TURN 3", { exact: true }).waitFor();
    assert.deepEqual(submittedBodies(requests), [{ text: "Inspect", expectedTurn: 2 }]);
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
    assert.deepEqual(submittedBodies(requests), [
      { text: "Buy (item: Rope [rope])", expectedTurn: 2 },
    ]);
    await context.close();
  }
  for (const viewport of [
    { width: 960, height: 720 },
    { width: 390, height: 844 },
    { width: 640, height: 360 },
  ]) {
    const turnError =
      viewport.width < 768
        ? "SyntheticRequestFailedBecauseTheUpstreamProviderReturnedAnUnbrokenDiagnosticTokenThatMustStayInsideTheFrame"
        : "Synthetic request failed";
    const { page, context } = await setup({}, { failTurn: true, turnError, viewport });
    const input = page.getByRole("textbox");
    await input.fill("Keep my careful plan");
    await input.press("Enter");
    // A failed turn ends the chat log on one plain line — never a banner.
    const alert = page.locator('[data-log-kind="failure"]').filter({
      has: page.getByRole("button", { name: "Try again", exact: true }),
    });
    await alert.waitFor();
    assert.equal((await alert.textContent()).includes("The GM lost the thread."), true);
    assert.equal((await alert.textContent()).includes(turnError), false);
    assert.equal(await input.inputValue(), "Keep my careful plan");
    assert.equal(await input.isEnabled(), true);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      `${viewport.width}x${viewport.height} failure state must not scroll horizontally`
    );
    await input.scrollIntoViewIfNeeded();
    const [alertBox, inputBox] = await Promise.all([alert.boundingBox(), input.boundingBox()]);
    assert.ok(alertBox && inputBox);
    assert.ok(
      alertBox.y + alertBox.height <= inputBox.y || inputBox.y + inputBox.height <= alertBox.y,
      "The turn error must not cover the retained retry input"
    );
    if (process.env.FRAME_SCREENSHOT_DIR) {
      await page.screenshot({
        path: `${process.env.FRAME_SCREENSHOT_DIR}/turn-error-${viewport.width}x${viewport.height}.png`,
        fullPage: true,
      });
    }
    await context.close();
  }
  const longNarration =
    "Beyond the rain-black quay, a signal lantern answers from the lighthouse while every shutter along the harbor closes in sequence. The party must choose whether to follow the light or protect the crowded ferry before the tide turns.";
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
    assert.deepEqual(submittedBodies(requests), [{ frameId: "frame-2" }]);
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
    // No turn paging (#1291): earlier turns stay readable in the chat log,
    // dimmed as past, with the live turn last.
    const log = page.getByRole("log", { name: "Story so far" });
    // Turn 4 is the live turn and is already logged after the second
    // submit; turn 1 only arrives with the released /frame/history
    // response, so wait on it before asserting the log (#1320).
    await log.locator('section[data-turn="1"]').waitFor();
    assert.deepEqual(
      await log
        .locator("section[data-turn]")
        .evaluateAll((nodes) => nodes.map((node) => [node.dataset.turn, node.dataset.past])),
      [
        ["1", "true"],
        ["2", "true"],
        ["3", "true"],
        ["4", "false"],
      ]
    );
    await context.close();
  }

  for (const viewport of [
    { width: 960, height: 720 },
    { width: 390, height: 844 },
    { width: 640, height: 360 },
  ]) {
    const scene =
      viewport.width === 960
        ? {
            sceneType: "combat",
            combat: {
              round: 3,
              enemies: [
                {
                  id: "harbor-enforcer",
                  name: "Harbor Enforcer with an Impossibly Long Title",
                  hp: 8,
                  maxHp: 12,
                  tier: "elite",
                  conditions: ["Exposed"],
                },
              ],
              initiative: [
                { id: "pc", name: "Mara", isEnemy: false, active: true },
                { id: "harbor-enforcer", name: "Harbor Enforcer", isEnemy: true },
              ],
            },
          }
        : viewport.width === 390
          ? {
              sceneType: "shop",
              shop: {
                shopName: "The Last Lantern and Maritime Curiosity Emporium",
                keeperName: "Orla",
                playerGold: 20,
                items: [
                  {
                    id: "stormglass",
                    name: "Stormglass Compass with a Very Long Label",
                    price: 12,
                    rarity: "rare",
                    blurb: "Points toward the strongest unfinished promise.",
                  },
                ],
              },
            }
          : {
              sceneType: "rest",
              rest: {
                haven: "The crowded ferry's lantern deck",
                options: [
                  {
                    id: "mend",
                    label: "Mend gear and compare every conflicting harbor chart",
                    cost: "One watch",
                    effect: "Recover supplies",
                  },
                ],
              },
            };
    const { page, context } = await setup(
      {
        ...scene,
        location: "The Unreasonably Long Lighthouse District Beyond the Harbor Wall",
        narration: longNarration,
        party: [
          {
            ...base.party[0],
            name: "Mara of the Very Long Unbroken Watch",
            conditions: ["Exhausted", "Marked"],
          },
        ],
        clocks: [
          {
            id: "storm",
            name: "TheImpossibleUnbrokenStormNameCrossesTheEntireHarbor",
            segments: 6,
            filled: 5,
            type: "countdown",
            paused: false,
            playerVisible: true,
          },
        ],
        actions: [
          { id: "follow", label: "Follow the lighthouse signal", kind: "custom" },
          { id: "ferry", label: "Protect the crowded ferry", kind: "custom" },
        ],
      },
      { viewport }
    );

    const textbox = page.getByRole("textbox");
    const status = page.getByRole("complementary", { name: "Party and world status" });
    await page.getByText(longNarration, { exact: true }).waitFor();
    await textbox.scrollIntoViewIfNeeded();
    const [actionBox, statusBox] = await Promise.all([textbox.boundingBox(), status.boundingBox()]);
    assert.ok(actionBox && statusBox);
    assert.ok(actionBox.x >= 0 && actionBox.x + actionBox.width <= viewport.width);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      `${viewport.width}x${viewport.height} must not scroll horizontally`
    );

    if (viewport.width >= 768) {
      assert.ok(statusBox.x > actionBox.x, "Desktop status panels must stay in the side column");
    } else {
      assert.ok(
        statusBox.y >= actionBox.y + actionBox.height,
        "Narrow status panels must follow the action bar instead of squeezing play"
      );
    }

    if (process.env.FRAME_SCREENSHOT_DIR) {
      await page.screenshot({
        path: `${process.env.FRAME_SCREENSHOT_DIR}/layout-${viewport.width}x${viewport.height}.png`,
        fullPage: true,
      });
    }
    await status.scrollIntoViewIfNeeded();
    assert.equal(await page.getByText("Party", { exact: true }).isVisible(), true);
    assert.equal(await page.getByText("World", { exact: true }).isVisible(), true);
    if (process.env.FRAME_SCREENSHOT_DIR && viewport.width < 768) {
      await page.screenshot({
        path: `${process.env.FRAME_SCREENSHOT_DIR}/status-${viewport.width}x${viewport.height}.png`,
        fullPage: true,
      });
    }
    await context.close();
  }
  console.log(
    "Frame controls: actions, shop intent, failed drafts, modal focus, delayed history, and responsive layout passed."
  );
} finally {
  await browser.close();
}
