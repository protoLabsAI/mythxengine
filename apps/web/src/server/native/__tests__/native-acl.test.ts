// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = "../desktop/src-tauri/";
const read = (path: string) => JSON.parse(readFileSync(root + path, "utf8")) as unknown;

describe("desktop native command permission wiring", () => {
  it("grants only bootstrap to exact main webview/server origin", () => {
    expect(read("capabilities/native-control.json")).toMatchObject({
      local: false,
      windows: ["main"],
      webviews: ["main"],
      remote: { urls: ["http://127.0.0.1:3571/*"] },
      permissions: ["allow-native-control-bootstrap"],
    });
    const defaultCapability = read("capabilities/default.json");
    expect(defaultCapability).not.toHaveProperty("remote");
    expect(defaultCapability).toHaveProperty(
      "permissions",
      expect.not.arrayContaining(["allow-native-control-bootstrap"])
    );
  });
  it("preserves license commands separately without remote shell grants", () => {
    expect(read("capabilities/license-server.json")).toMatchObject({
      local: false,
      windows: ["main"],
      remote: { urls: ["http://127.0.0.1:3571/*"] },
      permissions: [
        "allow-license-keychain-read",
        "allow-license-keychain-write",
        "allow-license-keychain-clear",
      ],
    });
    const build = readFileSync(root + "build.rs", "utf8");
    expect(build).toContain("AppManifest::new().commands");
    for (const command of [
      "native_control_bootstrap",
      "license_keychain_read",
      "license_keychain_write",
      "license_keychain_clear",
    ])
      expect(build).toContain(`"${command}"`);
  });
});
