import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Every scrolling element gets GlyphKit ScrollArea's pixel scrollbar
 * (KJ playtest 2026-11-29). The rules must use theme tokens only, so every
 * preset (kingdom-quest, neon-terminal, ...) recolours them.
 */
const srcDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const globals = readFileSync(resolve(srcDir, "app/globals.css"), "utf8");

/** Body of the first rule whose selector matches exactly. */
function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = globals.match(new RegExp(`(?:^|[\\s}])${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) throw new Error(`no rule for ${selector} in globals.css`);
  return match[1];
}

const RAW_COLOUR = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i;

function declarations(body: string): Record<string, string> {
  return Object.fromEntries(
    body
      .split(";")
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const i = d.indexOf(":");
        return [
          d.slice(0, i).trim(),
          d
            .slice(i + 1)
            .replace(/\s+/g, " ")
            .trim(),
        ];
      })
  );
}

describe("globals.css pixel scrollbars", () => {
  it("sizes the webkit scrollbar to 8px both ways", () => {
    const decl = declarations(ruleBody("*::-webkit-scrollbar"));
    expect(decl.width).toBe("8px");
    expect(decl.height).toBe("8px");
  });

  it.each([
    "*::-webkit-scrollbar-track",
    "*::-webkit-scrollbar-thumb",
    "*::-webkit-scrollbar-thumb:hover",
    "*::-webkit-scrollbar-corner",
  ])("%s colours come from var(--…) tokens with no raw colour literals", (selector) => {
    const body = ruleBody(selector);
    expect(body).toMatch(/background:[^;]*var\(--/);
    expect(body).not.toMatch(RAW_COLOUR);
  });

  it("draws a square thumb tinted by --primary with a 2px border", () => {
    const decl = declarations(ruleBody("*::-webkit-scrollbar-thumb"));
    expect(decl["border-radius"]).toBe("0");
    expect(decl.border).toMatch(/^2px solid .*var\(--primary\)/);
    expect(decl.background).toContain("var(--primary)");
  });

  it("strengthens the primary tint on hover", () => {
    const pct = (s: string) => Number(s.match(/var\(--primary\) (\d+)%/)?.[1]);
    const base = declarations(ruleBody("*::-webkit-scrollbar-thumb")).background;
    const hover = declarations(ruleBody("*::-webkit-scrollbar-thumb:hover")).background;
    expect(pct(hover)).toBeGreaterThan(pct(base));
  });

  it("gives Firefox a thin themed scrollbar via scrollbar-color", () => {
    const decl = declarations(ruleBody("*"));
    expect(decl["scrollbar-width"]).toBe("thin");
    expect(decl["scrollbar-color"]).toMatch(/var\(--primary\).*var\(--surface/);
    expect(decl["scrollbar-color"]).not.toMatch(RAW_COLOUR);
  });
});
