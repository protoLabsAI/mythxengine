// Run against local dev. All API traffic is mocked: no config writes or inference.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const origin = new URL(process.env.PICKER_TEST_URL ?? "http://127.0.0.1:3001").origin;
assert.equal(new URL(origin).hostname, "127.0.0.1");
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});
const worlds = [
  { id: "b", name: "Birch Forest", genre: "fantasy" },
  { id: "a", name: "Amber Coast", genre: "fantasy" },
];
try {
  for (const [width, height] of [
    [960, 720],
    [1280, 800],
    [390, 844],
  ]) {
    for (const populated of [false, true]) {
      const context = await browser.newContext({
        viewport: { width, height },
        serviceWorkers: "block",
      });
      const llm = {
        connections: [
          {
            id: "picker-fixture",
            name: "Picker fixture",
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
            fast: { connectionId: "picker-fixture", modelId: "fixture-model" },
            smart: { connectionId: "picker-fixture", modelId: "fixture-model" },
            creative: { connectionId: "picker-fixture", modelId: "fixture-model" },
          },
          roles: {},
        },
      };
      await context.addInitScript((llm) => {
        localStorage.setItem(
          "rpg-mcp-settings",
          JSON.stringify({
            llm,
            display: { viewport: "retro", effectsEnabled: false },
          })
        );
      }, llm);
      await context.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === "/api/worlds") {
          return route.fulfill({ json: { worlds: populated ? worlds : [] } });
        }
        if (url.pathname.startsWith("/api/")) {
          return route.fulfill({
            json: url.pathname === "/api/config/llm" ? { version: 1, ...llm } : {},
          });
        }
        return route.continue();
      });
      const page = await context.newPage();
      await page.goto(`${origin}/new-game`);
      const main = page.locator("main:visible");
      const link = main.getByRole("link", { name: "Create a world in the Forge" });
      await link.waitFor();
      assert.equal(await link.getAttribute("href"), "/generate");
      if (populated) {
        assert.deepEqual(
          await link.evaluate((node) =>
            [...node.parentElement.children].map(
              (child) => child.querySelector("h3")?.textContent ?? child.getAttribute("aria-label")
            )
          ),
          ["Amber Coast", "Birch Forest", "Create a world in the Forge"]
        );
        await main.getByRole("textbox", { name: "Search worlds" }).fill("missing");
        await main.getByText("No worlds match your filters").waitFor();
        await link.waitFor();
        await main.getByRole("button", { name: "Clear filters", exact: true }).click();
        await main.getByRole("button", { name: "Amber Coast" }).waitFor();
      } else {
        await main.getByRole("heading", { name: "No worlds yet" }).waitFor();
        assert.equal(await main.getByRole("textbox", { name: "Search worlds" }).count(), 0);
      }
      await link.scrollIntoViewIfNeeded();
      await link.focus();
      assert.equal(await link.evaluate((node) => node === node.ownerDocument.activeElement), true);
      if (process.env.PICKER_SCREENSHOT_DIR) {
        await page.screenshot({
          path: `${process.env.PICKER_SCREENSHOT_DIR}/picker-${width}-${populated ? "worlds" : "empty"}.png`,
        });
      }
      await page.keyboard.press("Enter");
      await page.waitForURL(`${origin}/generate`);
      await page.getByRole("heading", { name: "Create a New World" }).waitFor();
      console.log(
        `${width}×${height} ${populated ? "populated + filtered" : "empty"}: Forge navigation passed`
      );
      await context.close();
    }
  }
} finally {
  await browser.close();
}
