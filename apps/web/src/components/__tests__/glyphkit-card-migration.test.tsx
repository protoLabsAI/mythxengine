/**
 * PixelCard → GlyphKit Card migration (#998).
 *
 * AIPartyMemberCard, OutcomeDisplay (expanded), CombatActionForm and
 * ItemCard render through GlyphKit `Card`, so the surface (border-pixel,
 * variant border/background) comes from the Card variant, not hand-rolled
 * classes. Each case renders both without a motion runtime (static div) and
 * under `GlyphMotionProvider` (the app's real wiring), and checks that the
 * caller's behavior — click, selection, rarity border, ref — survives.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi } from "vitest";
import { createRef, type ReactElement } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { GlyphMotionProvider } from "@mythxengine/glyphkit/motion";
import type { Item } from "@mythxengine/types";
import { AIPartyMemberCard, type AIPartyMember } from "../game/AIPartyMemberCard";
import { OutcomeDisplay } from "../game/OutcomeDisplay";
import { CombatActionForm } from "../interrupts/forms/CombatActionForm";
import { ItemCard } from "../inventory/ItemCard";
import type { InterruptRequest } from "../interrupts/types";

const member: AIPartyMember = {
  id: "ai-1",
  name: "Brannoc",
  hp: 8,
  maxHp: 10,
  conditions: [],
  isPlayer: false,
  portraitUrl: null,
};

const item: Item = {
  id: "item-1",
  name: "Brass Key",
  description: "Opens the lighthouse door",
  type: "key",
  rarity: "rare",
  quantity: 1,
  stackable: false,
  maxStack: 99,
  value: 5,
  weight: 0,
  usable: false,
};

const interrupt: InterruptRequest = {
  id: "int-1",
  type: "CHOOSE_COMBAT_ACTION",
  prompt: "Choose an action",
  timestamp: 0,
};

// Classes the callers used to hand-roll; the Card variant now owns the surface.
const HAND_ROLLED = ["border-2", "border-[var(--foreground-muted)]/30"];

function expectCardSurface(el: HTMLElement, variant: "default" | "selectable") {
  expect(el).toHaveClass("border-pixel", "rounded-none");
  if (variant === "selectable") {
    expect(el).toHaveClass("cursor-pointer", "border-[var(--foreground-muted)]");
  }
  const classes = el.className.split(/\s+/);
  for (const cls of HAND_ROLLED) {
    expect(classes).not.toContain(cls);
  }
  // Background comes from the variant exactly once — no duplicate hand-rolled bg.
  expect(classes.filter((c) => c === "bg-[var(--surface)]")).toHaveLength(1);
}

const runtimes: Array<[string, (ui: ReactElement) => ReactElement]> = [
  ["static (no motion runtime)", (ui) => ui],
  ["GlyphMotionProvider", (ui) => <GlyphMotionProvider>{ui}</GlyphMotionProvider>],
];

describe.each(runtimes)("GlyphKit Card call sites — %s", (_label, wrap) => {
  it("AIPartyMemberCard uses the selectable variant when clickable and fires onClick", () => {
    const onClick = vi.fn();
    render(wrap(<AIPartyMemberCard character={member} onClick={onClick} />));
    const card = screen.getByText("Brannoc").closest(".border-pixel") as HTMLElement;
    expect(card).not.toBeNull();
    expectCardSurface(card, "selectable");
    fireEvent.click(card);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("AIPartyMemberCard uses the default variant when not clickable, keeping turn ring", () => {
    render(wrap(<AIPartyMemberCard character={member} isCurrentTurn />));
    const card = screen.getByText("Brannoc").closest(".border-pixel") as HTMLElement;
    expectCardSurface(card, "default");
    expect(card).not.toHaveClass("cursor-pointer");
    expect(card).toHaveClass("ring-2");
  });

  it("OutcomeDisplay expanded renders inside a Card with CardContent padding", () => {
    render(
      wrap(
        <OutcomeDisplay
          variant="expanded"
          className="extra-class"
          outcome={{ outcome: "success", skill: "Athletics" }}
        />
      )
    );
    const card = document.querySelector(".border-pixel") as HTMLElement;
    expect(card).not.toBeNull();
    expectCardSurface(card, "default");
    expect(card).toHaveClass("extra-class");
    expect(card.firstElementChild).toHaveClass("p-4");
  });

  it("CombatActionForm action cards are selectable Cards that track selection", () => {
    render(wrap(<CombatActionForm interrupt={interrupt} onSubmit={vi.fn()} onCancel={vi.fn()} />));
    const attack = screen.getByText("Attack").closest(".border-pixel") as HTMLElement;
    expectCardSurface(attack, "selectable");
    expect(attack).not.toHaveClass("ring-[var(--accent)]");
    fireEvent.click(attack);
    expect(attack).toHaveClass("ring-2", "ring-[var(--accent)]");
  });

  it.each(["compact", "detailed"] as const)(
    "ItemCard %s is a selectable Card that keeps rarity border, click and ref",
    (variant) => {
      const onClick = vi.fn();
      const ref = createRef<HTMLDivElement>();
      render(wrap(<ItemCard ref={ref} item={item} variant={variant} onClick={onClick} />));
      const card = screen.getByText("Brass Key").closest(".border-pixel") as HTMLElement;
      expectCardSurface(card, "selectable");
      expect(ref.current).toBe(card);
      expect(card.style.borderColor).not.toBe("");
      fireEvent.click(card);
      expect(onClick).toHaveBeenCalledTimes(1);
    }
  );

  it.each(["compact", "detailed"] as const)(
    "ItemCard %s without onClick is a default Card with no pointer cursor",
    (variant) => {
      render(wrap(<ItemCard item={item} variant={variant} />));
      const card = screen.getByText("Brass Key").closest(".border-pixel") as HTMLElement;
      expectCardSurface(card, "default");
      expect(card).not.toHaveClass("cursor-pointer");
    }
  );
});
