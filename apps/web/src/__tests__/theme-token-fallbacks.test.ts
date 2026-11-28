import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * ThemeProvider always emits --destructive / --success / --warning
 * (packages/mythx-theme/src/generator/css-generator.ts, with defaults in
 * app/globals.css), so a hard-coded hex fallback on these tokens only hides a
 * missing theme and pins one genre's colour (#998 section 5).
 */
const componentsDir = resolve(dirname(fileURLToPath(import.meta.url)), "../components");

const FILES = [
  "game-log/GameMenuPanel.tsx",
  "license/LicenseActivationModal.tsx",
  "multiplayer/PresenceIndicator.tsx",
];

const HEX_FALLBACK = /var\(--(destructive|success|warning)\s*,\s*#[0-9a-fA-F]{3,8}\s*\)/;

describe("theme tokens carry no hard-coded hex fallback", () => {
  it.each(FILES)("%s", (file) => {
    const source = readFileSync(resolve(componentsDir, file), "utf8");
    expect(source).not.toMatch(HEX_FALLBACK);
  });

  it("the rule flags a hex fallback, not a hex that is no fallback", () => {
    expect("color: var(--destructive, #ff0000);").toMatch(HEX_FALLBACK);
    expect("color: var(--warning,#fa0);").toMatch(HEX_FALLBACK);
    expect("// was #ff0000 before #998").not.toMatch(HEX_FALLBACK);
    expect("color: var(--destructive);").not.toMatch(HEX_FALLBACK);
  });

  it("theme defaults define every token the components rely on", () => {
    const globals = readFileSync(resolve(componentsDir, "../app/globals.css"), "utf8");
    for (const token of ["--destructive", "--success", "--warning"]) {
      expect(globals).toMatch(new RegExp(`${token}:`));
    }
  });
});
