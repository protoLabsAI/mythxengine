// Render the actual bundled situations in local dev; all APIs are mocked.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { chromium } from "playwright";

const origin = new URL(process.env.SITUATION_TEST_URL ?? "http://127.0.0.1:3001").origin;
assert.equal(new URL(origin).hostname, "127.0.0.1");
const packsDir = new URL("../../../packages/mcp-server/bundled-packs/packs/", import.meta.url);
const types = [
  "archetypes",
  "items",
  "monsters",
  "encounters",
  "conditions",
  "locations",
  "npcs",
  "factions",
  "situations",
  "arcs",
];
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});
try {
  for (const file of readdirSync(packsDir).filter((file) => file.endsWith(".world.json"))) {
    const pack = JSON.parse(readFileSync(new URL(file, packsDir), "utf8"));
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      serviceWorkers: "block",
    });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith("/api/")) {
        let json = {};
        if (url.pathname.endsWith("/sessions"))
          json = { sessions: [], world: { id: pack.meta.id, name: pack.meta.name, exists: true } };
        if (url.pathname.endsWith("/manifest"))
          json = {
            manifest: Object.fromEntries(
              types.map((type) => [type, Object.keys(pack[type] ?? {})])
            ),
          };
        if (url.pathname.endsWith("/entities"))
          json = { entities: pack[url.searchParams.get("type")] ?? {} };
        return route.fulfill({ json });
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${origin}/world/${encodeURIComponent(pack.meta.id)}`);
    const main = page.locator("main:visible");
    await main.getByRole("button", { name: "Situations", exact: true }).click();
    for (const entity of Object.values(pack.situations)) {
      await main.getByRole("button", { name: entity.name, exact: true }).click();
      await main.getByRole("heading", { name: entity.name, level: 1, exact: true }).waitFor();
      for (const lead of entity.outgoingLeads) {
        await main.getByText(lead.information, { exact: true }).waitFor();
      }
      assert.equal(await main.getByText("Render error", { exact: true }).count(), 0);
      if (entity.id === "situation:the-lights-came-back") {
        const targetId = entity.outgoingLeads[0].targetSituationId;
        await main.getByRole("button", { name: targetId, exact: true }).first().click();
        await main
          .getByRole("heading", { name: pack.situations[targetId].name, level: 1, exact: true })
          .waitFor();
      }
    }
    assert.deepEqual(errors, [], "No uncaught render errors");
    console.log(`${pack.meta.name}: ${Object.keys(pack.situations).length} situations passed`);
    await context.close();
  }
} finally {
  await browser.close();
}
