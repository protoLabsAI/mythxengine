import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The raw genre colour scales once declared in globals.css's `@theme` block
 * silently replaced Tailwind's default `purple-*`, `cyan-*`, `stone-*`
 * palettes, and the Paranoia `.clearance-*` classes had no callers (#998).
 * Colour comes from the theme tokens (--primary, --accent, --error, ...).
 */
const srcDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const globals = readFileSync(resolve(srcDir, "app/globals.css"), "utf8");

const RAW_SCALE =
  /--color-(gold|purple|cyan|magenta|crimson|stone|torchlight|infrared|ultraviolet)\b/;
const PALETTE_CLASS =
  /(bg|text|border|ring|from|to)-(gold|purple|cyan|magenta|crimson|stone|torchlight)-[0-9]|clearance-/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

describe("globals.css carries no raw colour palettes", () => {
  it("declares no raw genre colour scale in @theme", () => {
    expect(globals).not.toMatch(RAW_SCALE);
  });

  it("defines no .clearance-* classes", () => {
    expect(globals).not.toMatch(/\.clearance-/);
  });

  it("keeps the font theme entries", () => {
    expect(globals).toMatch(/--font-pixel:/);
    expect(globals).toMatch(/--font-terminal:/);
    expect(globals).toMatch(/--font-body:/);
  });

  it("no web source uses the deleted palette or clearance classes", () => {
    const self = fileURLToPath(import.meta.url);
    const offenders = sourceFiles(srcDir)
      .filter((file) => file !== self)
      .filter((file) => PALETTE_CLASS.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});
