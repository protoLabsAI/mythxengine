// @vitest-environment jsdom
/**
 * PushOverlay tests — the decision must run on visible arithmetic:
 * the odds line shows the best reachable tier with its chance, the
 * trauma warning is unmissable when the cost guarantees it, and the
 * two buttons route to push/accept.
 */
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { CharacterSnapshot, FrameResolution, FrameStressCosts } from "@mythxengine/types";
import { PushOverlay } from "../PushOverlay";

const resolution: FrameResolution = {
  tier: "failure",
  summary: "Marlowe failed at WIT (hard, controlled)",
  roll: { natural: 4, total: 8, margin: -2 },
  position: "controlled",
  effect: "great",
  gmMoves: [],
  clocksTicked: [],
  pushAvailable: true,
  actorId: "char-1",
};

/** The default rules' costs: 2 stress for +1d6. */
const costs: FrameStressCosts = {
  push: 2,
  pushBonus: { expression: "1d6", dice: { count: 1, sides: 6, modifier: 0 } },
  flashback: 2,
  resist: { min: 1, max: 3 },
  newTracker: { current: 0, max: 9 },
};

function actor(stress: number): CharacterSnapshot {
  return {
    id: "char-1",
    name: "Marlowe",
    hp: 7,
    maxHp: 7,
    conditions: [],
    isPlayer: true,
    stress: { current: stress, max: 9 },
  };
}

afterEach(cleanup);

describe("PushOverlay", () => {
  it("contains keyboard focus until the outcome decision is made", () => {
    render(
      <>
        <button>Behind the decision</button>
        <PushOverlay
          resolution={resolution}
          actor={actor(0)}
          costs={costs}
          onPush={vi.fn()}
          onAccept={vi.fn()}
        />
      </>
    );
    const dialog = screen.getByRole("dialog", { name: "Push yourself?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const push = screen.getByRole("button", { name: /PUSH \(2 STRESS\)/ });
    const accept = screen.getByRole("button", { name: /ACCEPT THE FAILURE/ });
    expect(push).toHaveFocus();
    accept.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(push).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(accept).toHaveFocus();
  });
  it("shows the margin math with the best reachable tier and its odds", () => {
    render(
      <PushOverlay
        resolution={resolution}
        actor={actor(0)}
        costs={costs}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );

    // Margin -2: bonus 2..6 reach ≥ 0 → 5 in 6 chance of SUCCESS.
    expect(screen.getByText(/MARGIN -2/)).toBeDefined();
    expect(screen.getByText(/5 IN 6 → SUCCESS/)).toBeDefined();
    expect(screen.queryByText(/trauma is certain/i)).toBeNull();
  });

  it("shows no margin line when the roll carries no margin (attacks)", () => {
    render(
      <PushOverlay
        resolution={{ ...resolution, roll: { natural: 4, total: 8 } }}
        actor={actor(0)}
        costs={costs}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );

    expect(screen.queryByText(/MARGIN/)).toBeNull();
    // The push's cost still reads; no odds are derived from a margin it doesn't have.
    expect(screen.getByText(/PUSH ADDS \+1d6/)).toBeDefined();
    expect(screen.queryByText(/→ SUCCESS/)).toBeNull();
    expect(screen.queryByText(/BEST CASE/)).toBeNull();
  });

  it("signs a non-negative margin with a plus", () => {
    render(
      <PushOverlay
        resolution={{ ...resolution, tier: "success", roll: { natural: 14, total: 17, margin: 3 } }}
        actor={actor(0)}
        costs={costs}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );

    expect(screen.getByText(/MARGIN \+3 · PUSH ADDS \+1d6/)).toBeDefined();
  });

  it("warns plainly when the push guarantees trauma", () => {
    render(
      <PushOverlay
        resolution={resolution}
        actor={actor(8)}
        costs={costs}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );

    expect(screen.getByText(/WILL break Marlowe/i)).toBeDefined();
    expect(screen.getByText(/trauma is certain/i)).toBeDefined();
  });

  it("fills the trauma-certain push button with the failure tier and its on-tier text", () => {
    render(
      <PushOverlay
        resolution={resolution}
        actor={actor(8)}
        costs={costs}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );

    const push = screen.getByRole("button", { name: /PUSH \(2 STRESS\)/ });
    expect(push).toHaveClass("bg-[var(--outcome-failure)]");
    expect(push).toHaveClass("text-[var(--outcome-failure-foreground)]");
    expect(push.className).not.toMatch(/text-black|bg-black/);
  });

  it("is honest when no bonus can change the tier", () => {
    render(
      <PushOverlay
        resolution={{ ...resolution, roll: { natural: 3, total: 3, margin: -11 } }}
        actor={actor(0)}
        costs={costs}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );

    expect(screen.getByText(/BEST CASE: STILL FAILURE/)).toBeDefined();
  });

  it("shows no upgrade from a critical failure the dice can only lift to failure (#1036)", () => {
    render(
      <PushOverlay
        resolution={{
          ...resolution,
          tier: "critical_failure",
          roll: { natural: 1, total: 1, margin: -11 },
        }}
        actor={actor(0)}
        costs={costs}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );

    // Margin -11 + 6 at best = -5: still a failure, which reads the same.
    expect(screen.queryByText(/→/)).toBeNull();
    expect(screen.getByText(/BEST CASE: STILL FAILURE/)).toBeDefined();
  });

  it("shows the odds when a critical failure can reach partial (#1036)", () => {
    render(
      <PushOverlay
        resolution={{
          ...resolution,
          tier: "critical_failure",
          roll: { natural: 1, total: 4, margin: -8 },
        }}
        actor={actor(0)}
        costs={costs}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );

    // Margin -8 needs 4+ on 1d6 to reach -4 (partial): 3 in 6.
    expect(screen.getByText(/3 IN 6 → PARTIAL/)).toBeDefined();
    expect(screen.queryByText(/BEST CASE/)).toBeNull();
  });

  it("prices the push from the world's cost and bonus dice, not the defaults (#804)", () => {
    // A world where a push costs 3 stress for +1d4.
    const world: FrameStressCosts = {
      ...costs,
      push: 3,
      pushBonus: { expression: "1d4", dice: { count: 1, sides: 4, modifier: 0 } },
    };
    render(
      <PushOverlay
        resolution={resolution}
        actor={actor(6)}
        costs={world}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: /PUSH \(3 STRESS\)/ })).toBeDefined();
    expect(screen.getByText(/PUSH ADDS \+1d4/)).toBeDefined();
    expect(screen.queryByText(/1d6/)).toBeNull();
    // Margin -2: bonus 2..4 reach ≥ 0 → 3 in 4.
    expect(screen.getByText(/3 IN 4 → SUCCESS/)).toBeDefined();
    // 6 + 3 = 9 stays within max 9: no trauma. At the default cost of 2 it
    // would be the same, so check the boundary one higher too.
    expect(screen.queryByText(/trauma is certain/i)).toBeNull();
    cleanup();
    render(
      <PushOverlay
        resolution={resolution}
        actor={actor(7)}
        costs={world}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );
    expect(screen.getByText(/trauma is certain/i)).toBeDefined();
  });

  it("gives odds as a percentage over several bonus dice", () => {
    const world: FrameStressCosts = {
      ...costs,
      pushBonus: { expression: "2d4", dice: { count: 2, sides: 4, modifier: 0 } },
    };
    render(
      <PushOverlay
        resolution={{ ...resolution, roll: { natural: 4, total: 5, margin: -5 } }}
        actor={actor(0)}
        costs={world}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );
    // Margin -5 needs 5+ on 2d4 for SUCCESS: 10 of 16 outcomes → 63%.
    expect(screen.getByText(/63% → SUCCESS/)).toBeDefined();
  });

  it("shows a bonus that isn't plain dice without odds", () => {
    const world: FrameStressCosts = { ...costs, pushBonus: { expression: "1d6+WIT" } };
    render(
      <PushOverlay
        resolution={resolution}
        actor={actor(0)}
        costs={world}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );
    expect(screen.getByText(/PUSH ADDS \+1d6\+WIT/)).toBeDefined();
    expect(screen.queryByText(/ IN /)).toBeNull();
    expect(screen.queryByText(/BEST CASE/)).toBeNull();
  });

  it("previews against the world's fresh tracker when the actor has none yet", () => {
    const untracked: CharacterSnapshot = { ...actor(0), stress: undefined };
    render(
      <PushOverlay
        resolution={resolution}
        actor={untracked}
        costs={{ ...costs, newTracker: { current: 0, max: 4 } }}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );
    expect(screen.getByText(/ST 0\/4/)).toBeDefined();
  });

  it("routes the two buttons and disables them while busy", () => {
    const onPush = vi.fn();
    const onAccept = vi.fn();
    const { rerender } = render(
      <PushOverlay
        resolution={resolution}
        actor={actor(0)}
        costs={costs}
        onPush={onPush}
        onAccept={onAccept}
      />
    );

    fireEvent.click(screen.getByText(/PUSH \(2 STRESS\)/));
    expect(onPush).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText(/ACCEPT THE FAILURE/));
    expect(onAccept).toHaveBeenCalledTimes(1);

    rerender(
      <PushOverlay
        resolution={resolution}
        actor={actor(0)}
        costs={costs}
        onPush={onPush}
        onAccept={onAccept}
        busy
      />
    );
    fireEvent.click(screen.getByText(/PUSH \(2 STRESS\)/));
    expect(onPush).toHaveBeenCalledTimes(1);
  });
});
