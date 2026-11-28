// @vitest-environment jsdom
/**
 * ConditionBadge (#998): colour carries polarity only, through theme tokens
 * (negative --error, positive --success, neutral --foreground-muted); the
 * `icon` size has an accessible name (WCAG 4.1.2).
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  ConditionBadge,
  ConditionList,
  CONDITION_POLARITIES,
  getConditionPolarity,
  type ConditionPolarity,
} from "../components/index.js";

afterEach(cleanup);

const TOKEN: Record<ConditionPolarity, string> = {
  negative: "--error",
  positive: "--success",
  neutral: "--foreground-muted",
};

function badge(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>("[data-condition]");
  expect(el).not.toBeNull();
  return el!;
}

describe("ConditionBadge polarity colour", () => {
  it.each(CONDITION_POLARITIES)("explicit %s polarity uses its token", (polarity) => {
    const { container } = render(<ConditionBadge name="mystery" polarity={polarity} />);
    const el = badge(container);
    const token = TOKEN[polarity];
    expect(el.dataset.polarity).toBe(polarity);
    expect(el.className).toContain(`bg-[color-mix(in_srgb,var(${token})_10%,transparent)]`);
    expect(el.className).toContain(`border-[color-mix(in_srgb,var(${token})_50%,transparent)]`);
    expect(el.className).toContain("text-[var(--foreground)]");
    for (const other of CONDITION_POLARITIES.filter((p) => p !== polarity)) {
      expect(el.className).not.toContain(`var(${TOKEN[other]})_10%`);
    }
  });

  it.each([
    ["poisoned", "negative"],
    ["Bleeding", "negative"],
    ["blessed", "positive"],
    ["hasted", "positive"],
    ["concentrating", "neutral"],
    ["some-homebrew-thing", "neutral"],
  ] as const)("looks up %s as %s by name", (name, polarity) => {
    expect(getConditionPolarity(name)).toBe(polarity);
    const { container } = render(<ConditionBadge name={name} />);
    expect(badge(container).className).toContain(
      `bg-[color-mix(in_srgb,var(${TOKEN[polarity]})_10%,transparent)]`
    );
  });

  it("explicit polarity overrides the name lookup", () => {
    const { container } = render(<ConditionBadge name="poisoned" polarity="positive" />);
    expect(badge(container).dataset.polarity).toBe("positive");
  });

  it("uses no hex, rgb, Tailwind palette colour or text-white", () => {
    const source = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), "../components/ConditionBadge.tsx"),
      "utf8"
    )
      // comments cite issue numbers (#998), which look like hex
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(source).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(source).not.toMatch(/\brgba?\(/);
    expect(source).not.toContain("text-white");
    expect(source).not.toMatch(
      /\b(?:bg|text|border)-(?:red|green|blue|yellow|amber|orange|purple|indigo|pink|cyan|sky|violet|gray|slate|stone)-\d/
    );
  });
});

describe("ConditionBadge sizes and accessibility", () => {
  it("default size shows the name and duration, with the unit for assistive tech", () => {
    const { container } = render(<ConditionBadge name="poisoned" duration={3} />);
    const el = badge(container);
    expect(el.textContent).toContain("Poisoned");
    expect(el.textContent).toContain("(3)");
    expect(el.textContent).toContain("3 rounds");
    expect(el.className).toContain("text-[length:var(--typo-label)]");
  });

  it("icon size has an accessible name containing the condition name and duration", () => {
    render(<ConditionBadge name="frightened" size="icon" duration={2} durationUnit="turns" />);
    const el = screen.getByRole("img", { name: /frightened/i });
    expect(el.getAttribute("aria-label")).toBe("Frightened, 2 turns");
    // glyph only — no visible label
    expect(el.textContent).not.toContain("Frightened");
  });

  it("icon size without a duration is named by the condition alone", () => {
    render(<ConditionBadge name="blessed" size="icon" />);
    expect(screen.getByRole("img", { name: "Blessed" })).toBeTruthy();
  });

  it("clickable badge is a button; clickable icon keeps its accessible name", () => {
    const onClick = vi.fn();
    render(<ConditionBadge name="stunned" size="icon" onClick={onClick} />);
    const btn = screen.getByRole("button", { name: /stunned/i });
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("ConditionList", () => {
  it("renders nothing for an empty list", () => {
    const { container } = render(<ConditionList conditions={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("renders one badge per entry with size, polarity and click forwarded", () => {
    const onConditionClick = vi.fn();
    const { container } = render(
      <ConditionList
        size="compact"
        conditions={[
          "poisoned",
          { name: "blessed", duration: 2 },
          { name: "odd", polarity: "negative" },
        ]}
        onConditionClick={onConditionClick}
      />
    );
    const badges = Array.from(container.querySelectorAll<HTMLElement>("[data-condition]"));
    expect(badges.map((b) => b.dataset.polarity)).toEqual(["negative", "positive", "negative"]);
    expect(badges.every((b) => b.dataset.size === "compact")).toBe(true);
    fireEvent.click(badges[1]!);
    expect(onConditionClick).toHaveBeenCalledWith("blessed");
  });
});
