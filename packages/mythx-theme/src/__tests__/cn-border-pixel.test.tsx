/**
 * Regression tests for `cn()` and the custom `border-pixel*` class group.
 *
 * Bare tailwind-merge classifies anything shaped `border-<unknown>` as a
 * border-COLOR class, so `border-pixel` (a width+style utility from the
 * generator) was silently dropped whenever a border-color class followed —
 * invisible Spinner, borderless Chip/Switch/Badge/Button/Card/Input. The
 * fix registers `border-pixel*` as its own class group in
 * `src/lib/cn.ts`; these tests pin that behavior at both the unit level
 * and the rendered-component level so a tailwind-merge upgrade or a cn()
 * refactor can't silently reintroduce the drop.
 */

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { cn } from "../lib/cn.js";
import { Spinner } from "../components/Spinner.js";
import { Chip } from "../components/Chip.js";
import { Switch } from "../components/Switch.js";

describe("cn — border-pixel vs border-color merging", () => {
  it("keeps border-pixel alongside an arbitrary-value border color", () => {
    const merged = cn("border-pixel", "border-[var(--primary)]");
    expect(merged).toContain("border-pixel");
    expect(merged).toContain("border-[var(--primary)]");
  });

  it("keeps border-pixel-thin alongside border-transparent", () => {
    const merged = cn("border-pixel-thin", "border-transparent");
    expect(merged).toContain("border-pixel-thin");
    expect(merged).toContain("border-transparent");
  });

  it("keeps border-pixel alongside a color-mix border color", () => {
    const merged = cn("border-pixel", "border-[color-mix(in_srgb,var(--primary)_25%,transparent)]");
    expect(merged).toContain("border-pixel");
    expect(merged).toContain("border-[color-mix(in_srgb,var(--primary)_25%,transparent)]");
  });

  it("still merges pixel-border widths against each other (last wins)", () => {
    expect(cn("border-pixel", "border-pixel-thin")).toBe("border-pixel-thin");
    expect(cn("border-pixel-thick", "border-pixel-chunky")).toBe("border-pixel-chunky");
  });

  it("still merges plain border colors against each other", () => {
    expect(cn("border-transparent", "border-[var(--primary)]")).toBe("border-[var(--primary)]");
  });
});

/** Every class attribute emitted in the markup. */
function classAttributes(html: string): string[] {
  return [...html.matchAll(/class="([^"]*)"/g)].map((m) => m[1] ?? "");
}

/** True if any emitted class attribute contains the exact token. */
function hasClassToken(html: string, token: string): boolean {
  return classAttributes(html).some((attr) => attr.split(/\s+/).includes(token));
}

describe("components keep their pixel borders through cn()", () => {
  it("Spinner emits border-pixel next to its border-color classes", () => {
    const html = renderToStaticMarkup(<Spinner />);
    expect(hasClassToken(html, "border-pixel")).toBe(true);
  });

  it("Chip emits border-pixel next to its variant border color", () => {
    const html = renderToStaticMarkup(<Chip variant="secondary">ranger</Chip>);
    expect(hasClassToken(html, "border-pixel")).toBe(true);
  });

  it("Switch emits border-pixel next to its state border color", () => {
    const html = renderToStaticMarkup(<Switch label="Scanlines" defaultChecked />);
    expect(hasClassToken(html, "border-pixel")).toBe(true);
  });
});
