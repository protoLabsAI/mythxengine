// Read-only browser layout regression: all API traffic is synthetic and no
// generation/configuration request can reach the development server. The
// intercepted /api/generate/start body is checked too — the pressed controls
// once disagreed with what was actually submitted (#699).
/* global document, getComputedStyle -- only used inside page.evaluate callbacks, which run in the browser */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const origin = new URL(process.env.FORGE_TEST_URL ?? "http://127.0.0.1:3001").origin;
assert.equal(new URL(origin).hostname, "127.0.0.1", "Use an isolated loopback dev server");
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});
const failures = [];
try {
  for (const [width, height, viewport] of [
    [960, 720, "retro"],
    [1024, 768, "retro"],
    [1280, 800, "retro"],
    [1440, 900, "retro"],
    [1280, 720, "compact"],
    [960, 720, "standard"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      serviceWorkers: "block",
    });
    const llm = {
      connections: [
        {
          id: "layout-fixture",
          name: "Layout fixture",
          kind: "openai-compatible",
          baseUrl: "http://127.0.0.1:9",
          apiKey: "fixture",
          availableModels: ["fixture-model"],
          modelCapabilities: {},
          enabled: true,
        },
      ],
      // Every tier assigned: the New game / World Forge gate (#1351)
      // stays up until each tier names a model on an enabled connection.
      assignment: {
        tiers: {
          fast: { connectionId: "layout-fixture", modelId: "fixture-model" },
          smart: { connectionId: "layout-fixture", modelId: "fixture-model" },
          creative: { connectionId: "layout-fixture", modelId: "fixture-model" },
        },
        roles: {},
      },
    };
    await context.addInitScript(
      ({ llm, viewport }) => {
        localStorage.setItem(
          "rpg-mcp-settings",
          JSON.stringify({ llm, display: { viewport, effectsEnabled: false } })
        );
      },
      { llm, viewport }
    );
    let startBody;
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/api/generate/start") {
        startBody = route.request().postDataJSON();
        return route.fulfill({
          status: 503,
          json: { error: "Fixture generation unavailable. Please try again." },
        });
      }
      if (url.pathname.startsWith("/api/")) {
        return route.fulfill({
          json: url.pathname === "/api/config/llm" ? { version: 1, ...llm } : {},
        });
      }
      return route.continue();
    });
    const page = await context.newPage();
    await page.goto(`${origin}/generate`);
    await page.getByRole("heading", { name: "Create a New World" }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400); // Finish the existing stepped suggestion animation.
    const measure = () =>
      page.locator("main:visible").evaluate((main) => {
        const bounds = main.getBoundingClientRect();
        const controls = [...main.querySelectorAll("button, textarea, select")].filter(
          (node) => node.getBoundingClientRect().width > 0
        );
        return {
          frameHeight: bounds.height,
          overflowing: [main, ...main.querySelectorAll("*")].filter((node) => {
            const style = getComputedStyle(node);
            return (
              /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1
            );
          }).length,
          outside: controls
            .filter((node) => {
              const rect = node.getBoundingClientRect();
              return (
                rect.top < bounds.top - 1 ||
                rect.bottom > bounds.bottom + 1 ||
                rect.left < bounds.left - 1 ||
                rect.right > bounds.right + 1
              );
            })
            .map((node) => node.textContent?.trim() || node.tagName),
        };
      });
    const result = await measure();
    console.log(JSON.stringify({ width, height, viewport, ...result }));
    if (process.env.FORGE_SCREENSHOT && viewport === "retro" && width === 960) {
      await page.screenshot({ path: process.env.FORGE_SCREENSHOT });
    }
    if (result.overflowing || result.outside.length)
      failures.push(`${width}×${height} ${viewport}`);
    // Exercise controls without spending usage or writing server settings/data.
    await page.getByRole("button", { name: "large", exact: true }).click();
    await page
      .getByRole("group", { name: "Technology", exact: true })
      .getByRole("button", { name: "futuristic", exact: true })
      .click();
    await page.getByRole("textbox").fill("A city among the clouds");
    await page.getByRole("button", { name: "Generate World", exact: true }).click();
    await page.locator("main:visible").getByRole("alert").waitFor();
    assert.deepEqual(
      startBody,
      {
        campaignSeed: "A city among the clouds",
        tier: "large",
        settings: { technologyLevel: "futuristic" },
      },
      `${width}×${height} ${viewport}: /api/generate/start must carry the selected size and style`
    );
    const errorResult = await measure();
    if (errorResult.overflowing || errorResult.outside.length)
      failures.push(`${width}×${height} ${viewport} error state`);
    await page.getByRole("button", { name: "Try Again", exact: true }).click();
    await page.getByRole("button", { name: "Space Station", exact: true }).waitFor();
    await context.close();
  }
  assert.deepEqual(failures, [], "Forge controls must fit the frame without scrolling");
} finally {
  await browser.close();
}
