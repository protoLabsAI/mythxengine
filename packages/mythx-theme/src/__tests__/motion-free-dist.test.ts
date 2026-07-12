/**
 * Guards the motion-free-core invariant on the built output:
 *
 * - the module graph reachable from `dist/index.js` (the top-level
 *   `@mythxengine/glyphkit` entry) must never import framer-motion
 * - same for `dist/icons/index.js`
 * - `dist/motion/index.js` MUST import framer-motion (sanity check that
 *   the graph walker actually sees imports)
 * - the top-level `.d.ts` graph must not import framer-motion types, so
 *   consumers without the optional peer installed still typecheck
 *
 * Requires `dist/` to exist — turbo runs this package's `build` before
 * `test` (see the `@mythxengine/glyphkit#test` task in turbo.json).
 */

import { describe, it, expect, beforeAll } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const distDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../dist");

const IMPORT_PATTERNS = [
  // import/export ... from "spec"
  /(?:import|export)\s[^"']*?from\s*["']([^"']+)["']/g,
  // bare side-effect import "spec"
  /import\s*["']([^"']+)["']/g,
  // dynamic import("spec")
  /import\(\s*["']([^"']+)["']\s*\)/g,
];

function extractSpecifiers(source: string): string[] {
  const specs: string[] = [];
  for (const pattern of IMPORT_PATTERNS) {
    for (const match of source.matchAll(pattern)) {
      specs.push(match[1]);
    }
  }
  return specs;
}

/** Resolve a relative specifier against the importing file, tolerating
 * `.js` specifiers that actually point at `.d.ts` files. */
function resolveRelative(fromFile: string, spec: string): string | null {
  const base = resolve(dirname(fromFile), spec);
  for (const candidate of [base, base.replace(/\.js$/, ".d.ts"), `${base}.d.ts`, `${base}.js`]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** BFS the static module graph from an entry file. Returns the set of
 * bare (package) specifiers reachable from it. */
function collectBareImports(entryFile: string): Set<string> {
  const bare = new Set<string>();
  const visited = new Set<string>();
  const queue = [entryFile];

  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (visited.has(file)) continue;
    visited.add(file);

    const source = readFileSync(file, "utf8");
    for (const spec of extractSpecifiers(source)) {
      if (spec.startsWith(".") || spec.startsWith("/")) {
        const resolved = resolveRelative(file, spec);
        if (resolved) queue.push(resolved);
      } else {
        bare.add(spec);
      }
    }
  }

  return bare;
}

describe("motion-free core (dist module graph)", () => {
  beforeAll(() => {
    if (!existsSync(resolve(distDir, "index.js"))) {
      throw new Error(
        `dist/index.js not found — run \`pnpm --filter @mythxengine/glyphkit build\` first ` +
          `(turbo orders build before test automatically)`
      );
    }
  });

  it("top-level entry never reaches framer-motion", () => {
    const bare = collectBareImports(resolve(distDir, "index.js"));
    expect([...bare]).not.toContain("framer-motion");
    // Walker sanity: the graph is non-trivial and sees real imports.
    expect([...bare]).toContain("react");
  });

  it("icons entry never reaches framer-motion", () => {
    const bare = collectBareImports(resolve(distDir, "icons/index.js"));
    expect([...bare]).not.toContain("framer-motion");
  });

  it("motion entry DOES reach framer-motion (walker sanity check)", () => {
    const bare = collectBareImports(resolve(distDir, "motion/index.js"));
    expect([...bare]).toContain("framer-motion");
  });

  it("top-level .d.ts graph never imports framer-motion types", () => {
    const bare = collectBareImports(resolve(distDir, "index.d.ts"));
    expect([...bare]).not.toContain("framer-motion");
  });

  it("icons .d.ts graph never imports framer-motion types", () => {
    const bare = collectBareImports(resolve(distDir, "icons/index.d.ts"));
    expect([...bare]).not.toContain("framer-motion");
  });
});
