// @vitest-environment jsdom
/**
 * BeatReel (#863 Phase 1): a turn's beats stack in commit order, a past
 * beat is shown by dimming the others (no "VIEWING TURN" banner), a
 * resolved decision collapses to one line, and only committed beats reach
 * the live region.
 */
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { FrameAwaiting, GameFrame } from "@mythxengine/types";
import { BeatReel } from "../BeatReel";

const PUSH: FrameAwaiting = {
  kind: "push",
  decisionId: "dec-push-1",
  actorId: "pc-1",
  bonusDice: 1,
  stressCost: 2,
  bestReachableTier: "success",
  bestReachOdds: 0.5,
  traumaCertain: false,
};

const base: GameFrame = {
  id: "frame-base",
  sessionId: "s1",
  turn: 4,
  sceneType: "exploration",
  location: "Undercroft",
  image: { url: null, status: "none" },
  narration: "",
  party: [],
  clocks: [],
  revealedClockIds: [],
  actions: [],
  allowFreeText: true,
  hints: [],
};

const stakes: GameFrame = {
  ...base,
  id: "b1",
  beatKind: "stakes",
  awaiting: {
    kind: "stakes_confirm",
    decisionId: "dec-stakes-1",
    actorId: "pc-1",
    attempt: "Pry the grate",
    stakes: { position: "risky", effect: "standard" },
    traumaCertain: false,
  },
};

const outcomeA: GameFrame = {
  ...base,
  id: "b2",
  beatKind: "outcome",
  resolution: {
    tier: "success",
    summary: "The lantern holds.",
    roll: { natural: 14, total: 16 },
    gmMoves: [],
    clocksTicked: [],
    pushAvailable: false,
  },
};

const RES_B: NonNullable<GameFrame["resolution"]> = {
  tier: "partial",
  summary: "The lock holds.",
  roll: { natural: 9, total: 12 },
  gmMoves: [],
  clocksTicked: [],
  pushAvailable: true,
};

const outcomeB: GameFrame = {
  ...base,
  id: "b3",
  beatKind: "outcome",
  resolution: RES_B,
  awaiting: PUSH,
};

const prose: GameFrame = {
  ...base,
  id: "b4",
  beatKind: "narration",
  narration: "Iron screams, then gives.",
};

const TURN = [stakes, outcomeA, outcomeB, prose];

afterEach(cleanup);

function beatItems(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>("li[data-beat-kind]"));
}

describe("BeatReel", () => {
  it("stacks every beat in commit order", () => {
    const { container } = render(
      <BeatReel beats={TURN} choices={{ [PUSH.decisionId]: "commit" }} />
    );
    expect(beatItems(container).map((li) => li.dataset.beatKind)).toEqual([
      "stakes",
      "outcome",
      "outcome",
      "narration",
    ]);
    const text = container.textContent ?? "";
    const order = [
      "Pry the grate",
      "The lantern holds.",
      "The lock holds.",
      "Pushed · +1d6 · 2 stress",
      "Iron screams, then gives.",
    ].map((s) => text.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("dims every beat but the focused one, without a banner", () => {
    const { container } = render(<BeatReel beats={TURN} focusedIndex={1} />);
    const items = beatItems(container);
    items.forEach((li, i) => {
      if (i === 1) {
        expect(li).not.toHaveClass("opacity-40");
        expect(li).toHaveAttribute("aria-current", "true");
      } else {
        expect(li).toHaveClass("opacity-40");
      }
    });
    expect(screen.queryByText(/VIEWING TURN/i)).not.toBeInTheDocument();
  });

  it("dims nothing when not paging", () => {
    const { container } = render(<BeatReel beats={TURN} />);
    for (const li of beatItems(container)) expect(li).not.toHaveClass("opacity-40");
  });

  it("collapses a push to one line only once the turn has moved past it", () => {
    const { rerender } = render(<BeatReel beats={[stakes, outcomeA, outcomeB]} />);
    expect(screen.queryByText(/Pushed/)).not.toBeInTheDocument();

    rerender(<BeatReel beats={[stakes, outcomeA, outcomeB]} streamingText="Iron" />);
    expect(screen.getByText("Accepted the roll")).toBeInTheDocument();

    const pushedResult: GameFrame = {
      ...base,
      id: "b3b",
      beatKind: "outcome",
      resolution: { ...RES_B, tier: "success", pushed: { bonus: 4, stressCost: 2 } },
    };
    rerender(<BeatReel beats={[stakes, outcomeA, outcomeB, pushedResult]} />);
    expect(screen.getByText("Pushed · +1d6 · 2 stress")).toBeInTheDocument();
  });

  it("streams prose with the cursor and keeps it out of the live region", () => {
    render(<BeatReel beats={[stakes, outcomeA]} streamingText="Iron scre" />);
    expect(screen.getByText("Iron scre")).toBeInTheDocument();
    expect(screen.getByText("▌")).toBeInTheDocument();
    const live = screen.getByRole("status");
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toHaveTextContent("Success. The lantern holds.");
    expect(live).not.toHaveTextContent("Iron scre");
  });
});
