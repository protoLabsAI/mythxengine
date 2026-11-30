// Real Chromium + real Next setup routes, isolated SQLite and synthetic world/config.
// No provider calls: all API traffic except the session setup routes is intercepted.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const cwd = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const directory = await mkdtemp(join(tmpdir(), "mythx-setup-browser-"));
const socket = createServer();
await new Promise((resolve) => socket.listen(0, "127.0.0.1", resolve));
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const log = createWriteStream(join(directory, "next.log"));
const server = spawn(
  process.execPath,
  [require.resolve("next/dist/bin/next"), "dev", "--hostname", "127.0.0.1", "--port", String(port)],
  {
    cwd,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "development",
      NEXT_TELEMETRY_DISABLED: "1",
      RPG_MCP_DATA_DIR: directory,
      MYTHX_DB_PATH: join(directory, "setup.db"),
    },
  }
);
server.stdout.pipe(log);
server.stderr.pipe(log);
let browser;
let passed = false;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const archetypes = ["Witch", "Warden"].map((name, i) => ({
  id: `archetype:${i}`,
  name,
  tagline: "Synthetic class",
  description: "Browser fixture",
  playstyle: "tactical",
  starting: { abilities: { STR: 1, AGI: 2, WIT: 3, CON: 4 }, hp: 12, maxHp: 12 },
  startingItems: [],
  features: [],
}));
async function eventually(check) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      await check();
      return;
    } catch {
      await pause(50);
    }
  }
  await check();
}
async function wizard(fault) {
  const context = await browser.newContext({
    serviceWorkers: "block",
    viewport: { width: 1100, height: 850 },
  });
  await context.addInitScript(() =>
    localStorage.setItem(
      "rpg-mcp-settings",
      JSON.stringify({
        llm: {
          connections: [
            {
              id: "synthetic",
              name: "Synthetic",
              kind: "openai-compatible",
              baseUrl: "http://127.0.0.1:1",
              apiKey: "synthetic",
              availableModels: ["synthetic"],
              modelCapabilities: {},
              enabled: true,
            },
          ],
          // Every tier assigned: the New game / World Forge gate (#1351)
          // stays up until each tier names a model on an enabled connection.
          assignment: {
            tiers: {
              fast: { connectionId: "synthetic", modelId: "synthetic" },
              smart: { connectionId: "synthetic", modelId: "synthetic" },
              creative: { connectionId: "synthetic", modelId: "synthetic" },
            },
            roles: {},
          },
        },
      })
    )
  );
  await context.routeWebSocket("**/*", (ws) => ws.close());
  const calls = [];
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (/^\/(frame|solo)\/[0-9a-f-]{36}$/.test(url.pathname)) {
      // Keep the actual wizard mounted during the navigation handoff.
      return; // Deliberately hold navigation until the isolated context closes.
    }
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (url.pathname.startsWith("/api/sessions") && request.method() !== "GET") {
      const call = {
        path: url.pathname,
        method: request.method(),
        body: request.postData() ? request.postDataJSON() : null,
        owner: request.headers()["x-mythx-setup-owner"],
      };
      calls.push(call);
      if (await fault?.(route, call, calls)) return;
      return route.continue();
    }
    if (url.pathname === "/api/worlds")
      return route.fulfill({
        json: {
          worlds: [
            { id: "synthetic-world", name: "Synthetic World", genre: "fantasy", tier: "medium" },
          ],
        },
      });
    if (url.pathname.endsWith("/archetypes")) return route.fulfill({ json: { archetypes } });
    if (url.pathname.endsWith("/name-suggestions"))
      return route.fulfill({ json: { suggestions: ["Aria", "Brakka"] } });
    return route.fulfill({ json: {} });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  await page.goto(`${origin}/new-game`);
  await page.getByRole("button", { name: /Synthetic World/ }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: /Witch/ }).first().click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  // AppShell renders separate hidden mobile and desktop subtrees; target the
  // visible input so the hidden duplicate id cannot steal label resolution.
  await page.locator("#character-name:visible").fill("Aria");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("switch").click();
  await page
    .getByRole("button", { name: /Warden/ })
    .first()
    .click();
  await page.getByRole("textbox", { name: "Name for Warden" }).fill("Brakka");
  return { page, context, calls };
}
async function sessions() {
  const response = await fetch(`${origin}/api/sessions`);
  assert.equal(response.status, 200);
  return (await response.json()).sessions;
}
try {
  const deadline = Date.now() + 180_000;
  while (true) {
    if (server.exitCode !== null) throw new Error(`Next exited; see ${directory}/next.log`);
    try {
      if ((await fetch(`${origin}/new-game`, { signal: AbortSignal.timeout(45_000) })).ok) break;
    } catch {
      /* starting */
    }
    if (Date.now() > deadline) throw new Error(`Next startup timed out; see ${directory}/next.log`);
    await pause(250);
  }
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}
  );
  {
    let failed = false;
    const { page, context, calls } = await wizard(async (route, call) => {
      if (!failed && call.path.endsWith("/token")) {
        failed = true;
        await route.fulfill({ status: 503, json: {} });
        return true;
      }
    });
    await page.getByRole("button", { name: "Start Adventure", exact: true }).click();
    await page.getByRole("alert").getByText("Couldn't link this browser to the new game").waitFor();
    assert.equal((await sessions()).length, 0);
    const created = calls[0];
    assert.equal(created.body.name, "Aria's Adventure");
    assert.equal(created.body.worldPackId, "synthetic-world");
    assert.match(created.owner, /^[0-9a-f-]{36}$/);
    assert.deepEqual(
      created.body.setupCharacters.map(({ name, archetypeId, isPlayer }) => ({
        name,
        archetypeId,
        isPlayer,
      })),
      [
        { name: "Aria", archetypeId: "archetype:0", isPlayer: true },
        { name: "Brakka", archetypeId: "archetype:1", isPlayer: false },
      ]
    );
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await eventually(async () => assert.equal((await sessions()).length, 1));
    assert.equal(calls.filter((c) => c.path === "/api/sessions").length, 1);
    assert.equal(calls.filter((c) => c.path.endsWith("/characters")).length, 2);
    assert.equal(calls.filter((c) => c.path.endsWith("/token")).length, 2);
    assert.ok(calls.every((c) => c.owner === created.owner));
    const starting = page.getByRole("button", { name: "Starting...", exact: true });
    assert.equal(await starting.isDisabled(), true);
    const box = await starting.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { clickCount: 2 });
    assert.equal(calls.filter((c) => c.path === "/api/sessions").length, 1);
    await context.close();
    console.log(
      "PASS actual first payload, partial failure hidden from Continue, same-owner retry"
    );
  }
  {
    let pending;
    const { page, context, calls } = await wizard(async (route, call) => {
      if (call.path === "/api/sessions") {
        pending = route;
        return true;
      }
    });
    await page.getByRole("button", { name: "Start Adventure", exact: true }).click();
    await eventually(() => assert.ok(pending));
    const id = calls[0].body.sessionId;
    await page.getByRole("link", { name: "Home", exact: true }).first().click();
    await page.waitForURL(`${origin}/`);
    await eventually(() => assert.ok(calls.some((c) => c.path === `/api/sessions/${id}/setup`)));
    // Independent API request still reaches the real route after the browser
    // aborts its POST. The durable cancellation must win that ordering.
    await eventually(async () => {
      const response = await context.request.post(`${origin}/api/sessions`, {
        headers: { "x-mythx-setup-owner": calls[0].owner },
        data: calls[0].body,
      });
      assert.equal(response.status(), 404);
    });
    await pending.abort().catch(() => {});
    assert.equal(new URL(page.url()).pathname, "/");
    assert.ok(!(await sessions()).some((s) => s.id === id));
    await context.close();
    console.log("PASS actual Home navigation, cancel-before-create, no orphan or redirect");
  }
  {
    let failed = false;
    const { page, context, calls } = await wizard(async (route, call) => {
      if (!failed && call.path.endsWith("/characters") && call.body.isPlayer === false) {
        failed = true;
        await route.fulfill({ status: 503, json: {} });
        return true;
      }
    });
    await page.getByRole("button", { name: "Start Adventure", exact: true }).click();
    await page.getByRole("alert").getByText("Couldn't add Brakka to your party").waitFor();
    const original = calls[0];
    await page.getByRole("textbox", { name: "Name for Warden" }).fill("Brakka Stone");
    await page.getByRole("button", { name: "Start Adventure", exact: true }).click();
    await eventually(async () => assert.equal((await sessions()).length, 2));
    const creates = calls.filter((call) => call.path === "/api/sessions");
    assert.equal(creates.length, 2);
    assert.notEqual(creates[1].owner, original.owner);
    assert.equal(creates[1].body.setupCharacters[1].name, "Brakka Stone");
    // The old owner's setup DELETE is async; wait for it and its effect.
    await eventually(async () => {
      assert.ok(
        calls.some(
          (call) =>
            call.method === "DELETE" &&
            call.path === `/api/sessions/${original.body.sessionId}/setup` &&
            call.owner === original.owner
        )
      );
      assert.ok(!(await sessions()).some((session) => session.id === original.body.sessionId));
    });
    await context.close();
    console.log("PASS actual changed companion selection cancels old owner and publishes once");
  }
  {
    let tokenResponse;
    const { page, context, calls } = await wizard(async (route, call) => {
      if (call.path.endsWith("/token")) {
        tokenResponse = await route.fetch();
        return true; // Response delivery remains pending while the player leaves.
      }
    });
    await page.getByRole("button", { name: "Start Adventure", exact: true }).click();
    await eventually(() => assert.equal(tokenResponse?.status(), 200));
    await page.getByRole("link", { name: "Home", exact: true }).first().click();
    await page.waitForURL(`${origin}/`);
    await eventually(() => assert.ok(calls.some((call) => call.method === "DELETE")));
    const id = calls[0].body.sessionId;
    assert.ok((await sessions()).some((session) => session.id === id));
    assert.equal(new URL(page.url()).pathname, "/");
    await context.close();
    console.log(
      "PASS Home during final response delivery keeps completed game and never redirects"
    );
  }
  passed = true;
} catch (error) {
  console.error(`Browser evidence/log directory: ${directory}`);
  throw error;
} finally {
  await browser?.close();
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {
    /* already exited */
  }
  await Promise.race([new Promise((resolve) => server.once("exit", resolve)), pause(5000)]);
  if (server.exitCode === null) {
    try {
      process.kill(-server.pid, "SIGKILL");
    } catch {
      /* exited */
    }
  }
  log.end();
  if (passed) await rm(directory, { recursive: true, force: true });
}
