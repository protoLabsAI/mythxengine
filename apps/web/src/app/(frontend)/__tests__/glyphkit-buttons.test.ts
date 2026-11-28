import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** #998: these page clients use GlyphKit `Button`, never the retired PixelButton. */
const frontendDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATED = [
  "lobby/[sessionId]/LobbyClient.tsx",
  "new-game/NewSoloClient.tsx",
  "multiplayer/new/MultiplayerWizardClient.tsx",
  "world/[worldId]/WorldClient.tsx",
];

describe("page-client buttons (#998)", () => {
  it.each(MIGRATED)("%s uses GlyphKit Button, not PixelButton", (file) => {
    const source = readFileSync(resolve(frontendDir, file), "utf8");
    expect(source).not.toMatch(/import\s[^;]*\bPixelButton\b[^;]*from\s/);
    expect(source).toMatch(/import \{[^}]*\bButton\b[^}]*\} from "@mythxengine\/glyphkit";/);
  });
});
