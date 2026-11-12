/**
 * The world-builder plugin launches this server's current minor (#792)
 *
 * The plugin starts the server with `npx -y @mythxengine/mcp-server@^X.Y.0`.
 * A caret on 0.x admits patches only, so a pin left at ^0.3.0 after 0.4.0
 * ships keeps every plugin user on the old server. This fails the release
 * that bumps the minor until the pin moves with it, in every place the
 * plugin names it.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, "../../../..");
const PLUGIN_DIR =
  [join(REPO_ROOT, "plugins/world-builder"), join(REPO_ROOT, "world-builder")].find((dir) =>
    existsSync(dir)
  ) ?? join(REPO_ROOT, "plugins/world-builder");

const { version } = JSON.parse(readFileSync(join(HERE, "../../package.json"), "utf8")) as {
  version: string;
};
const [major, minor] = version.split(".");
const expected = `@mythxengine/mcp-server@^${major}.${minor}.0`;

describe("world-builder plugin server pin", () => {
  it.each([".claude-plugin/plugin.json", "hooks/handle-mcp-failure.sh", "README.md"])(
    "%s launches the current minor",
    (file) => {
      const pins = readFileSync(join(PLUGIN_DIR, file), "utf8").match(
        /@mythxengine\/mcp-server@[^\s"`'\\]+/g
      );
      expect(pins).not.toBeNull();
      expect(new Set(pins)).toEqual(new Set([expected]));
    }
  );
});
