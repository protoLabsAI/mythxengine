/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { GameViewport } from "../GameViewport";
import { SourcebookPage } from "../../world-browser/SourcebookPage";

// #998: colours come from theme tokens — no hard-coded hex/rgba, and no
// `--color-*-rgb` vars (nothing emits them, so they silently fell back).
const HARD_CODED = /#[0-9a-fA-F]{3,6}\b|rgba?\(|--color-[a-z]+-rgb/;

function classesOf(container: HTMLElement): string {
  return Array.from(container.querySelectorAll("[class]"))
    .map((el) => el.getAttribute("class") ?? "")
    .join(" ");
}

afterEach(cleanup);

describe("theme-token colours (#998)", () => {
  it("SourcebookPage uses the accent-tinted secondary surface and the raised shadow token", () => {
    const { container } = render(<SourcebookPage>Body</SourcebookPage>);
    const article = container.querySelector("article");
    const cls = article?.getAttribute("class") ?? "";
    expect(cls).toContain("bg-[color-mix(in_srgb,var(--accent)_8%,var(--background-secondary))]");
    expect(cls).toContain("shadow-[var(--shadow-raised)]");
    expect(cls).not.toContain("inset");
    expect(classesOf(container)).not.toMatch(HARD_CODED);
  });

  it.each([
    ["ornate", "border-[var(--primary)]/40", "var(--primary)"],
    ["terminal", "border-[var(--accent)]/50", "var(--accent)"],
  ] as const)(
    "GameViewport %s frame keeps its border and uses a hard token-tinted shadow",
    (variant, border, token) => {
      const { container } = render(
        <GameViewport frameVariant={variant}>
          <div>scene</div>
        </GameViewport>
      );
      const cls = classesOf(container);
      expect(cls).toContain(border);
      expect(cls).toMatch(
        new RegExp(
          `shadow-\\[3px_3px_0_color-mix\\(in_srgb,${token.replace(/[()]/g, "\\$&")}_\\d+%,transparent\\)\\]`
        )
      );
      expect(cls).not.toMatch(HARD_CODED);
    }
  );
});
