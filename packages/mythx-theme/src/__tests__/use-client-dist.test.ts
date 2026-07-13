/**
 * Guards the RSC client-boundary invariant on the built output (#616):
 *
 * - EVERY emitted `dist/**\/*.js` file — the three entries AND every
 *   code-split chunk — must lead with the `"use client"` directive.
 *   esbuild strips the directive from module tops during bundling, so
 *   tsup re-emits it via `banner.js` (prepended to all output files,
 *   chunks included). Without it, Next.js consumers cannot import any
 *   glyphkit component from a server component: the webpack build fails
 *   because the dist JS is treated as server code.
 * - The directive is inert outside RSC bundlers (a bare string
 *   expression), so it is safe on the generator/icons code paths that
 *   pure-node consumers import.
 *
 * Requires `dist/` to exist — turbo runs this package's `build` before
 * `test` (see the `@mythxengine/glyphkit#test` task in turbo.json).
 */

import { describe, it, expect, beforeAll } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const distDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../dist");

/** Recursively collect every `.js` file under a directory (sourcemaps end
 * in `.js.map`, so `endsWith(".js")` naturally excludes them). */
function collectJsFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectJsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".js")) {
      files.push(full);
    }
  }
  return files;
}

/** The directive must be the very first statement of the file. */
const LEADING_DIRECTIVE = /^(?:"use client"|'use client');/;

describe('"use client" directive (dist output)', () => {
  beforeAll(() => {
    if (!existsSync(resolve(distDir, "index.js"))) {
      throw new Error(
        `dist/index.js not found — run \`pnpm --filter @mythxengine/glyphkit build\` first ` +
          `(turbo orders build before test automatically)`
      );
    }
  });

  it("every emitted .js file — entries and code-split chunks — leads with the directive", () => {
    const files = collectJsFiles(distDir);
    const missing = files
      .filter((file) => !LEADING_DIRECTIVE.test(readFileSync(file, "utf8")))
      .map((file) => relative(distDir, file));
    expect(missing).toEqual([]);
  });

  it("walker sanity: the walk sees all three package entries", () => {
    const rel = collectJsFiles(distDir).map((file) => relative(distDir, file));
    expect(rel).toContain("index.js");
    expect(rel).toContain(join("motion", "index.js"));
    expect(rel).toContain(join("icons", "index.js"));
  });
});
