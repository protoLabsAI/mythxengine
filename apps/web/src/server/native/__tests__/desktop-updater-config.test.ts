// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = "../desktop/src-tauri/";
const text = (path: string) => readFileSync(root + path, "utf8");
const read = (path: string) => JSON.parse(text(path)) as unknown;

// Public half of ~/.tauri/mythx_updater.key (minisign). Every update the
// app installs must be signed by the matching private key.
const UPDATER_PUBKEY =
  "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEVEQ0M0QzI4RjBDNTNCMjcKUldRbk84WHdLRXpNN1Y4NXRxeXVjNmhRaW1vcDI0TkRvUTdOZ3kzbTJwckdRTlV4MHVjcCtDWEgK";

describe("desktop Tauri updater wiring (#1347)", () => {
  it("builds signed updater artifacts and checks the dl.mythxengine.com feed", () => {
    expect(read("tauri.conf.json")).toMatchObject({
      bundle: { createUpdaterArtifacts: true },
      plugins: {
        updater: {
          endpoints: ["https://dl.mythxengine.com/latest.json"],
          pubkey: UPDATER_PUBKEY,
        },
      },
    });
  });

  it("depends on and registers the updater plugin", () => {
    expect(text("Cargo.toml")).toMatch(/^tauri-plugin-updater = "2"$/m);
    expect(text("Cargo.lock")).toContain('name = "tauri-plugin-updater"');
    expect(text("src/main.rs")).toContain(".plugin(tauri_plugin_updater::Builder::new().build())");
  });

  it("grants updater commands only to the local app capability, never the server origin", () => {
    expect(read("capabilities/default.json")).toHaveProperty(
      "permissions",
      expect.arrayContaining(["updater:default"])
    );
    for (const remote of ["capabilities/native-control.json", "capabilities/license-server.json"])
      expect(read(remote)).toHaveProperty(
        "permissions",
        expect.not.arrayContaining(["updater:default"])
      );
  });
});

// The local unsigned build paths must not sign updater archives: with
// createUpdaterArtifacts on, `tauri build` fails without
// TAURI_SIGNING_PRIVATE_KEY. CI keeps the tauri.conf.json value (above).
const configOverride = (command: string): unknown => {
  const match = /\btauri build\b.*--config '([^']+)'/.exec(command);
  expect(match, `no --config override in: ${command}`).not.toBeNull();
  return JSON.parse(match![1]) as unknown;
};

describe("local desktop builds skip updater artifacts (#1356 follow-up)", () => {
  it("scripts/build-desktop-local.sh overrides createUpdaterArtifacts to false", () => {
    const script = readFileSync("../../scripts/build-desktop-local.sh", "utf8");
    const builds = script.split("\n").filter((line) => /^\s*npx tauri build\b/.test(line));
    expect(builds).toHaveLength(1);
    expect(configOverride(builds[0])).toEqual({ bundle: { createUpdaterArtifacts: false } });
  });

  it("apps/desktop build:desktop overrides createUpdaterArtifacts to false", () => {
    const pkg = JSON.parse(readFileSync("../desktop/package.json", "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(configOverride(pkg.scripts["build:desktop"])).toEqual({
      bundle: { createUpdaterArtifacts: false },
    });
  });
});
