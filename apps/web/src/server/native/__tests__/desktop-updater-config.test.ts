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
