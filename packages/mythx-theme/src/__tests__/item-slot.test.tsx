// @vitest-environment jsdom
/**
 * ItemSlot (#998): rarity colour is a theme token, empty and locked slots
 * have accessible names, and the ref reaches the <button> (the app's
 * NavigableGrid focuses slots by ref).
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { createRef } from "react";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  DEFAULT_ITEM_ICON,
  ItemSlot,
  ITEM_SLOT_RARITIES,
  ITEM_SLOT_RARITY_TOKENS,
  itemSlotAccessibleName,
  type ItemSlotRarity,
} from "../components/index.js";
import { generateFullStylesheet } from "../generator/css-generator.js";
import { themeRegistry } from "../registry/theme-registry.js";

afterEach(cleanup);

const TOKEN: Record<ItemSlotRarity, string> = {
  common: "--foreground-muted",
  uncommon: "--success",
  rare: "--info",
  epic: "--primary",
  legendary: "--accent",
};

const sword = { name: "Iron sword", icon: "🗡️" };

describe("ItemSlot rarity colour", () => {
  it("exports the rarity → token mapping", () => {
    expect(ITEM_SLOT_RARITY_TOKENS).toEqual(TOKEN);
  });

  it.each(ITEM_SLOT_RARITIES)("%s maps to its token", (rarity) => {
    render(<ItemSlot item={{ ...sword, rarity }} />);
    const btn = screen.getByRole("button", { name: "Iron sword" });
    expect(btn.dataset.rarity).toBe(rarity);
    expect(btn.className).toContain(`border-[var(${TOKEN[rarity]})]`);
    for (const other of ITEM_SLOT_RARITIES.filter((r) => r !== rarity)) {
      expect(btn.className).not.toContain(`border-[var(${TOKEN[other]})]`);
    }
  });

  it("defaults to common", () => {
    render(<ItemSlot item={sword} />);
    expect(screen.getByRole("button").dataset.rarity).toBe("common");
  });

  it("glows on CSS hover only; selected shows the glow without hover", () => {
    const { rerender } = render(<ItemSlot item={{ ...sword, rarity: "rare" }} />);
    const btn = screen.getByRole("button");
    expect(btn.className).toContain("hover:[box-shadow:var(--shadow-inset),2px_2px_0_var(--info)]");
    expect(btn.getAttribute("aria-pressed")).toBe("false");

    rerender(<ItemSlot item={{ ...sword, rarity: "rare" }} selected />);
    expect(btn.className).toContain("[box-shadow:var(--shadow-inset),2px_2px_0_var(--info)]");
    expect(btn.className).toContain("ring-[var(--accent)]");
    expect(btn.getAttribute("aria-pressed")).toBe("true");
  });

  it("surface uses --border-thick and --shadow-inset", () => {
    render(<ItemSlot item={null} />);
    const btn = screen.getByRole("button");
    expect(btn.className).toContain("border-[length:var(--border-thick)]");
    expect(btn.className).toContain("[box-shadow:var(--shadow-inset)]");
  });

  it("focus ring uses a defined theme token", () => {
    render(<ItemSlot item={sword} />);
    expect(screen.getByRole("button").className).toContain(
      "focus-visible:ring-[var(--accent)]"
    );
  });

  it("every CSS variable it references is emitted by the theme stylesheet", () => {
    const source = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), "../components/ItemSlot.tsx"),
      "utf8"
    );
    const used = new Set([...source.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]));
    expect(used.size).toBeGreaterThan(0);
    const css = generateFullStylesheet(themeRegistry["cassette-retro"], "dark");
    // The --typo-* type scale is the host app's token set (#998 type floor),
    // not part of the generated theme stylesheet.
    const undefinedVars = [...used].filter(
      (v) => !v.startsWith("--typo-") && !css.includes(`${v}:`)
    );
    expect(undefinedVars).toEqual([]);
  });

  it("source uses no hex, rgb, Tailwind palette colour or @mythxengine/types", () => {
    const source = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), "../components/ItemSlot.tsx"),
      "utf8"
    )
      // comments cite issue numbers (#998), which look like hex
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(source).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(source).not.toMatch(/\brgba?\(/);
    expect(source).not.toContain("@mythxengine/types");
    expect(source).not.toContain("isHovered");
    expect(source).not.toMatch(
      /\b(?:bg|text|border)-(?:red|green|blue|yellow|amber|orange|purple|indigo|pink|cyan|sky|violet|gray|slate|stone)-\d/
    );
  });
});

describe("ItemSlot states and accessible names", () => {
  it("empty slot is named 'Empty slot' and is dashed", () => {
    render(<ItemSlot item={null} />);
    const btn = screen.getByRole("button", { name: "Empty slot" });
    expect(btn.dataset.state).toBe("empty");
    expect(btn.className).toContain("border-dashed");
    expect(btn.hasAttribute("disabled")).toBe(false);
  });

  it("locked slot is named 'Locked slot', disabled and distinct from empty", () => {
    render(<ItemSlot item={null} locked />);
    const btn = screen.getByRole("button", { name: "Locked slot" });
    expect(btn.dataset.state).toBe("locked");
    expect(btn.hasAttribute("disabled")).toBe(true);
    expect(btn.className).not.toContain("border-dashed");
    expect(btn.className).toContain("bg-[var(--background-tertiary)]");
    expect(btn.querySelector("[data-slot-lock]")).not.toBeNull();
  });

  it("an item with no icon renders the default glyph and keeps its name", () => {
    render(<ItemSlot item={{ name: "Mystery bundle" }} />);
    const slot = screen.getByRole("button", { name: /Mystery bundle/ });
    expect(slot.textContent).toContain(DEFAULT_ITEM_ICON);
  });

  it("a locked item keeps its name", () => {
    render(<ItemSlot item={sword} locked />);
    expect(screen.getByRole("button", { name: "Iron sword, locked" })).toBeTruthy();
  });

  it("item name includes the quantity; the badge caps at 99+", () => {
    const { rerender } = render(<ItemSlot item={{ name: "Arrow", icon: "➶", quantity: 3 }} />);
    let btn = screen.getByRole("button", { name: "Arrow, 3" });
    expect(btn.querySelector("[data-slot-quantity]")?.textContent).toBe("3");

    rerender(<ItemSlot item={{ name: "Arrow", icon: "➶", quantity: 150 }} />);
    btn = screen.getByRole("button", { name: "Arrow, 150" });
    expect(btn.querySelector("[data-slot-quantity]")?.textContent).toBe("99+");
    expect(btn.querySelector("[data-slot-quantity]")?.className).toContain(
      "text-[length:var(--typo-label)]"
    );
  });

  it("quantity of 1 and showQuantity=false show no badge", () => {
    const { rerender } = render(<ItemSlot item={{ ...sword, quantity: 1 }} />);
    expect(screen.getByRole("button", { name: "Iron sword" })).toBeTruthy();
    expect(document.querySelector("[data-slot-quantity]")).toBeNull();

    rerender(<ItemSlot item={{ ...sword, quantity: 4 }} showQuantity={false} />);
    expect(screen.getByRole("button", { name: "Iron sword" })).toBeTruthy();
    expect(document.querySelector("[data-slot-quantity]")).toBeNull();
  });

  it("an explicit aria-label wins", () => {
    render(<ItemSlot item={null} aria-label="Belt slot 2" />);
    expect(screen.getByRole("button", { name: "Belt slot 2" })).toBeTruthy();
  });

  it("itemSlotAccessibleName covers each case", () => {
    expect(itemSlotAccessibleName(null)).toBe("Empty slot");
    expect(itemSlotAccessibleName(null, { locked: true })).toBe("Locked slot");
    expect(itemSlotAccessibleName({ ...sword, quantity: 2 })).toBe("Iron sword, 2");
  });

  it.each(["sm", "md", "lg"] as const)("size %s sets its dimensions", (size) => {
    render(<ItemSlot item={sword} size={size} />);
    const px = { sm: "w-12", md: "w-16", lg: "w-20" }[size];
    expect(screen.getByRole("button").className).toContain(px);
  });
});

describe("ItemSlot button behaviour", () => {
  it("forwards its ref to the button", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<ItemSlot ref={ref} item={sword} />);
    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
    ref.current!.focus();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Iron sword" }));
  });

  it("passes button props through and defaults type=button", () => {
    const onClick = vi.fn();
    const onFocus = vi.fn();
    render(<ItemSlot item={sword} onClick={onClick} onFocus={onFocus} tabIndex={-1} />);
    const btn = screen.getByRole("button");
    expect(btn.getAttribute("type")).toBe("button");
    expect(btn.getAttribute("tabindex")).toBe("-1");
    fireEvent.click(btn);
    fireEvent.focus(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  it("a locked slot does not fire onClick", () => {
    const onClick = vi.fn();
    render(<ItemSlot item={null} locked onClick={onClick} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
  });
});
