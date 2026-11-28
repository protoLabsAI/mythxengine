import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** #998: the last PixelButton users moved to GlyphKit `Button`; none may import PixelButton again. */
const componentsDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATED = [
  "license/LicenseActivationModal.tsx",
  "world-library/CreateWorldDialog.tsx",
  "world-browser/EntityEditor.tsx",
];

describe("PixelButton retired from components (#998)", () => {
  it.each(MIGRATED)("%s uses GlyphKit Button, not PixelButton", (file) => {
    const source = readFileSync(resolve(componentsDir, file), "utf8");
    expect(source).not.toMatch(/import\s[^;]*\bPixelButton\b[^;]*from\s/);
    expect(source).not.toMatch(/<PixelButton\b/);
    expect(source).toMatch(/import \{[^}]*\bButton\b[^}]*\} from "@mythxengine\/glyphkit";/);
  });
});
