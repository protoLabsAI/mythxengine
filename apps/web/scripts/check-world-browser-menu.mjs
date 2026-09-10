// Local UI smoke: synthetic API responses prevent settings writes or provider usage.
/* global document -- page.evaluate callbacks run in the browser */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const origin = new URL(process.env.MENU_TEST_URL ?? "http://127.0.0.1:3001").origin;
assert.equal(new URL(origin).hostname, "127.0.0.1");
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});
try {
  for (const [width, height] of [
    [960, 720],
    [1280, 800],
    [390, 844],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      serviceWorkers: "block",
    });
    const llm = {
      connections: [
        {
          id: "fixture",
          name: "Fixture",
          kind: "openai",
          baseUrl: "http://127.0.0.1:9",
          apiKey: "fixture",
          models: [],
        },
      ],
      assignment: { tiers: {}, roles: {} },
    };
    await context.addInitScript((llm) => {
      localStorage.setItem(
        "rpg-mcp-settings",
        JSON.stringify({ llm, display: { viewport: "retro", effectsEnabled: false } })
      );
    }, llm);
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith("/api/")) {
        const world = { id: "fixture", name: "Builder Test World", exists: true };
        let json = {};
        if (url.pathname === "/api/config/llm") json = { version: 1, ...llm };
        if (url.pathname === "/api/worlds") json = { worlds: [world] };
        if (url.pathname.endsWith("/sessions")) json = { sessions: [], world };
        if (url.pathname.endsWith("/entities")) json = { entities: {} };
        return route.fulfill({ json });
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(30000);
    await page.goto(origin);
    const menu = page.locator('[role="menu"]:visible');
    const worldBrowser = menu.getByRole("button", { name: "WORLD BROWSER" });
    await worldBrowser.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const bounds = await menu.boundingBox();
    assert.ok(
      bounds &&
        bounds.x >= 0 &&
        bounds.y >= 0 &&
        bounds.x + bounds.width <= width &&
        bounds.y + bounds.height <= height,
      "Menu must fit the viewport"
    );
    if (process.env.MENU_SCREENSHOT_DIR)
      await page.screenshot({ path: `${process.env.MENU_SCREENSHOT_DIR}/world-menu-${width}.png` });
    await worldBrowser.click();
    await page.waitForURL(`${origin}/worlds`);
    console.log(`${width}: library opened`);
    await page.getByRole("button", { name: "New Empty", exact: true }).click();
    await page.locator('[role="dialog"]:visible').waitFor();
    await page
      .locator('[role="dialog"]:visible')
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    console.log(`${width}: creation dialog opened and dismissed`);
    // #694: Escape dismisses the dialog too, and must not also open
    // Settings, whose overlay would take the next click (the world link).
    await page.getByRole("button", { name: "New Empty", exact: true }).click();
    const createTitle = page.getByRole("heading", { name: "New World", exact: true });
    await createTitle.waitFor();
    await page.keyboard.press("Escape");
    await createTitle.waitFor({ state: "detached" });
    assert.equal(
      await page.getByRole("heading", { name: "Settings", exact: true }).count(),
      0,
      "Escape from the creation dialog must not open Settings"
    );
    console.log(`${width}: creation dialog dismissed with Escape`);
    await page.locator('a[href="/world/fixture"]:visible').click();
    await page.waitForURL(`${origin}/world/fixture`);
    console.log(`${width}: world opened`);
    await page
      .locator("main:visible")
      .getByTitle("Read-only mode. Click to enable editing.", { exact: true })
      .click();
    await page
      .locator("main:visible")
      .getByTitle("Edit mode. Click to lock.", { exact: true })
      .waitFor();
    await page.goto(origin);
    await menu.getByRole("button", { name: "FORGE", exact: true }).click();
    await page.waitForURL(`${origin}/generate`);
    await page.getByRole("heading", { name: "Create a New World" }).waitFor();
    console.log(
      `${width}×${height}: menu, library, creation dialog, editing mode, and Forge passed`
    );
    await context.close();
  }
} finally {
  await browser.close();
}
