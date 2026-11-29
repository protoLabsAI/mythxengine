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
import { BeatReel, type BeatDecisionChoice } from "../BeatReel";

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
  leadsRevealed: [],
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
    // The live region is not part of the reel's visible order.
    const text = beatItems(container)
      .map((li) => li.textContent ?? "")
      .join("\n");
    const order = ["Pry the grate", "Pushed · +1d6 · 2 stress", "Iron screams, then gives."].map(
      (s) => text.indexOf(s)
    );
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("sets the attempt and decision lines at the --typo-label floor (#998)", () => {
    const { container } = render(
      <BeatReel beats={TURN} choices={{ [PUSH.decisionId]: "commit" }} />
    );
    const label = "text-[length:var(--typo-label)]";
    const attempt = screen.getByText("Pry the grate");
    expect(attempt).toHaveClass(label);
    expect(attempt.className).not.toMatch(/text-\[\d+px\]/);
    const decisions = Array.from(container.querySelectorAll<HTMLElement>("[data-decision-line]"));
    expect(decisions.length).toBeGreaterThan(0);
    for (const line of decisions) {
      expect(line).toHaveClass(label);
      expect(line.className).not.toMatch(/text-\[\d+px\]/);
    }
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

  it("an outcome beat draws no OutcomeCard — the roll docks above the action bar — but is still announced", () => {
    const { container } = render(<BeatReel beats={[stakes, outcomeA]} />);
    const [stakesItem, outcomeItem] = beatItems(container);
    expect(outcomeItem.dataset.beatKind).toBe("outcome");
    // Nothing visible: no die face, no tier banner, no summary.
    expect(outcomeItem).toBeEmptyDOMElement();
    expect(screen.queryByRole("img", { name: /^d20 rolled/ })).not.toBeInTheDocument();
    expect(screen.queryByText("SUCCESS", { exact: true })).not.toBeInTheDocument();
    // The stakes line stays in the reel.
    expect(stakesItem).toHaveTextContent("Pry the grate");
    // The announcement is unchanged.
    expect(screen.getByRole("status")).toHaveTextContent("Success. The lantern holds.");
  });

  it("keeps a resolved decision's line on an outcome beat", () => {
    const { container } = render(
      <BeatReel beats={[outcomeB, prose]} choices={{ [PUSH.decisionId]: "decline" }} />
    );
    const outcomeItem = beatItems(container)[0];
    expect(outcomeItem.querySelector("[data-decision-line]")).toHaveTextContent(
      "Accepted the roll"
    );
    expect(outcomeItem).not.toHaveTextContent("The lock holds.");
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

/** A consequence beat waiting on `awaiting`, then the prose the turn moved on to. */
function decidedTurn(awaiting: FrameAwaiting): GameFrame[] {
  return [{ ...base, id: "b-decide", beatKind: "consequence", narration: "", awaiting }, prose];
}

function decisionLineOf(
  awaiting: FrameAwaiting,
  choice: BeatDecisionChoice | undefined
): string | null {
  const { container } = render(
    <BeatReel
      beats={decidedTurn(awaiting)}
      choices={choice ? { [awaiting.decisionId]: choice } : undefined}
    />
  );
  const lines = container.querySelectorAll("[data-decision-line]");
  expect(lines).toHaveLength(1);
  return lines[0]?.textContent ?? null;
}

function resist(stressMin: number, stressMax: number): FrameAwaiting {
  return {
    kind: "resist",
    decisionId: "dec-resist-1",
    actorId: "pc-1",
    severity: "severe",
    stressMin,
    stressMax,
    traumaCertain: false,
  };
}

function bargain(cost: Extract<FrameAwaiting, { kind: "bargain" }>["cost"]): FrameAwaiting {
  return {
    kind: "bargain",
    decisionId: "dec-bargain-1",
    actorId: "pc-1",
    offer: "The ferryman takes you across, for a price.",
    cost,
  };
}

describe("BeatReel decision line: resist", () => {
  it.each<[string, FrameAwaiting, BeatDecisionChoice | undefined, string]>([
    ["single stress, commit", resist(2, 2), "commit", "Resisted · severe · 2 stress"],
    ["single stress, decline", resist(2, 2), "decline", "Took the hit · severe"],
    ["single stress, no choice", resist(2, 2), undefined, "Resist · severe"],
    ["ranged stress, commit", resist(1, 3), "commit", "Resisted · severe · 1–3 stress"],
    ["ranged stress, decline", resist(1, 3), "decline", "Took the hit · severe"],
    ["ranged stress, no choice", resist(1, 3), undefined, "Resist · severe"],
  ])("%s", (_name, awaiting, choice, expected) => {
    expect(decisionLineOf(awaiting, choice)).toBe(expected);
  });
});

describe("BeatReel decision line: bargain", () => {
  it.each<[string, FrameAwaiting, BeatDecisionChoice | undefined, string]>([
    [
      "commit, stress and clock cost",
      bargain({ stress: 2, clockId: "clk-tide", clockTicks: 1 }),
      "commit",
      "Took the bargain · 2 stress · 1 tick",
    ],
    ["commit, stress cost only", bargain({ stress: 1 }), "commit", "Took the bargain · 1 stress"],
    ["commit, no stated cost", bargain({}), "commit", "Took the bargain"],
    ["decline", bargain({ stress: 2 }), "decline", "Refused the bargain"],
    ["no choice", bargain({ stress: 2 }), undefined, "Bargain"],
  ])("%s", (_name, awaiting, choice, expected) => {
    expect(decisionLineOf(awaiting, choice)).toBe(expected);
  });
});
