// @vitest-environment jsdom
/**
 * BeatReel (#863 Phase 1): a turn's beats stack in commit order, a past
 * beat is shown by dimming the others (no viewing banner), a
 * resolved decision collapses to one line, and only committed beats reach
 * the live region.
 */
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { FrameAwaiting, FrameStressCosts, GameFrame } from "@mythxengine/types";
import { BeatReel, decisionLine, type BeatDecisionChoice } from "../BeatReel";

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

/** The default rules' stress costs, as projection stamps them. */
const DEFAULT_COSTS: FrameStressCosts = {
  push: 2,
  pushBonus: { expression: "1d6", dice: { count: 1, sides: 6, modifier: 0 } },
  flashback: 2,
  resist: { min: 1, max: 3 },
  newTracker: { current: 0, max: 9 },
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
  stressCosts: DEFAULT_COSTS,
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
    expect(screen.queryByText(/VIEWING/i)).not.toBeInTheDocument();
  });

  it("dims nothing when no beat is focused", () => {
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

  it("an outcome beat draws no OutcomeCard — FrameSurface closes the turn with the roll card — but is still announced", () => {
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

describe("BeatReel decision line: push", () => {
  function pushLineIn(offer: GameFrame): string | null {
    const { container } = render(
      <BeatReel beats={[stakes, offer, prose]} choices={{ [PUSH.decisionId]: "commit" }} />
    );
    return container.querySelector("[data-decision-line]")?.textContent ?? null;
  }

  it("shows the world's push-bonus expression, not a hardcoded d6", () => {
    const costs: FrameStressCosts = { ...DEFAULT_COSTS, pushBonus: { expression: "2d4+1" } };
    expect(pushLineIn({ ...outcomeB, stressCosts: costs })).toBe("Pushed · +2d4+1 · 2 stress");
  });

  it("shows a 1d4 world's push as +1d4", () => {
    const costs: FrameStressCosts = {
      ...DEFAULT_COSTS,
      pushBonus: { expression: "1d4", dice: { count: 1, sides: 4, modifier: 0 } },
    };
    expect(pushLineIn({ ...outcomeB, stressCosts: costs })).toBe("Pushed · +1d4 · 2 stress");
  });

  it("without stress costs, counts the offer's dice and names no die size", () => {
    const bare: GameFrame = { ...outcomeB, stressCosts: undefined };
    const line = pushLineIn(bare);
    expect(line).toBe("Pushed · +1 die · 2 stress");
    expect(line).not.toMatch(/d6/);
  });
});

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
    [
      "commit, two clock ticks",
      bargain({ stress: 1, clockId: "clk-tide", clockTicks: 2 }),
      "commit",
      "Took the bargain · 1 stress · 2 ticks",
    ],
    ["commit, stress cost only", bargain({ stress: 1 }), "commit", "Took the bargain · 1 stress"],
    ["commit, no stated cost", bargain({}), "commit", "Took the bargain"],
    ["decline", bargain({ stress: 2 }), "decline", "Refused the bargain"],
    ["no choice", bargain({ stress: 2 }), undefined, "Bargain"],
  ])("%s", (_name, awaiting, choice, expected) => {
    expect(decisionLineOf(awaiting, choice)).toBe(expected);
  });
});

// ------------------------------------------------ consequence lines (#1259)

const LEAK: NonNullable<GameFrame["resolution"]>["clocksTicked"][number] = {
  clockId: "clock-leak",
  name: "The Leak Spreads",
  hidden: false,
  previousStage: 1,
  currentStage: 2,
  totalStages: 6,
  reachedDoom: false,
  narrative: "Black water finds the second step.",
};

const CHOIR: NonNullable<GameFrame["resolution"]>["clocksTicked"][number] = {
  clockId: "clock-choir",
  name: "The Drowned Choir Wakes",
  hidden: true,
  previousStage: 2,
  currentStage: 3,
  totalStages: 8,
  reachedDoom: false,
  narrative: "A third voice joins the bell.",
};

function outcomeWith(resolution: Partial<NonNullable<GameFrame["resolution"]>>): GameFrame {
  return {
    ...outcomeA,
    id: "b-cons",
    resolution: { ...RES_B, pushAvailable: false, ...resolution },
  };
}

describe("BeatReel consequence lines (#1259)", () => {
  it("a visible tick names the clock and stage in --warning-text, its narrative below", () => {
    const { container } = render(<BeatReel beats={[outcomeWith({ clocksTicked: [LEAK] })]} />);
    const outcomeItem = beatItems(container)[0];
    const line = outcomeItem.querySelector<HTMLElement>('[data-reel-line="clock-tick"]');
    expect(line).toHaveTextContent("⏵ The Leak Spreads 2/6");
    expect(line).toHaveClass("text-[var(--warning-text)]", "text-[length:var(--typo-label)]");
    const narrative = screen.getByText("Black water finds the second step.");
    expect(outcomeItem).toContainElement(narrative);
    expect(narrative.tagName).toBe("P");
    expect(
      line!.compareDocumentPosition(narrative) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("a tick that fills its clock reads in --error-text", () => {
    const { container } = render(
      <BeatReel
        beats={[
          outcomeWith({
            clocksTicked: [{ ...LEAK, previousStage: 5, currentStage: 6, reachedDoom: true }],
          }),
        ]}
      />
    );
    const line = container.querySelector('[data-reel-line="clock-doom"]');
    expect(line).toHaveTextContent("⏵ The Leak Spreads 6/6");
    expect(line).toHaveClass("text-[var(--error-text)]");
    expect(line).not.toHaveClass("text-[var(--warning-text)]");
  });

  it("a hidden tick says only that something advances — no name, no narrative", () => {
    const { container } = render(<BeatReel beats={[outcomeWith({ clocksTicked: [CHOIR] })]} />);
    const line = container.querySelector<HTMLElement>('[data-reel-line="clock-hidden"]');
    expect(line).toHaveClass("text-[var(--foreground-muted-text)]");
    const glyphs = line!.querySelector('[aria-hidden="true"]');
    expect(glyphs).toHaveTextContent("⏵ ▓▓▓▓▓ ADVANCES…");
    expect(line!.querySelector(".sr-only")).toHaveTextContent("A hidden clock advances");
    expect(container).not.toHaveTextContent(/Drowned Choir/);
    expect(container).not.toHaveTextContent(/third voice/);
    expect(container.innerHTML).not.toMatch(/Drowned Choir|third voice/);
  });

  it("lists the push line first, then every tick in order", () => {
    const { container } = render(
      <BeatReel
        beats={[
          outcomeWith({
            pushed: { bonus: 3, stressCost: 2 },
            clocksTicked: [LEAK, CHOIR],
          }),
        ]}
      />
    );
    const lines = Array.from(container.querySelectorAll<HTMLElement>("[data-reel-line]"));
    expect(lines.map((l) => l.dataset.reelLine)).toEqual([
      "push-trauma",
      "clock-tick",
      "clock-hidden",
    ]);
  });

  it("the push line shows the world's push-bonus expression, not a hardcoded d6", () => {
    const costs = { ...DEFAULT_COSTS, pushBonus: { expression: "2d4+1" } };
    const offer: GameFrame = { ...outcomeB, stressCosts: costs };
    const pushed: GameFrame = {
      ...base,
      id: "b3b",
      stressCosts: costs,
      beatKind: "outcome",
      resolution: { ...RES_B, tier: "success", pushed: { bonus: 6, stressCost: 2 } },
    };
    render(<BeatReel beats={[stakes, offer, pushed]} />);
    expect(screen.getByText("Pushed · +2d4+1 · 2 stress")).toBeInTheDocument();
  });

  it("a push that cost trauma shows one Pushed line, with the trauma, in --error-text", () => {
    const pushed: GameFrame = {
      ...outcomeB,
      resolution: {
        ...RES_B,
        tier: "success",
        pushAvailable: false,
        pushed: { bonus: 4, stressCost: 2, traumaGained: "Pushed Too Far" },
      },
    };
    const { container } = render(
      <BeatReel beats={[stakes, pushed, prose]} choices={{ [PUSH.decisionId]: "commit" }} />
    );
    const all = Array.from(container.querySelectorAll("li p")).filter((p) =>
      /Pushed ·/.test(p.textContent ?? "")
    );
    expect(all).toHaveLength(1);
    expect(all[0]).toHaveTextContent("Pushed · +1d6 · 2 stress · Trauma — Pushed Too Far");
    expect(all[0]).toHaveClass("text-[var(--error-text)]");
    expect(container.querySelector("[data-decision-line]")).not.toBeInTheDocument();
  });

  it("a declined push keeps its decision line", () => {
    const { container } = render(
      <BeatReel beats={[outcomeB, prose]} choices={{ [PUSH.decisionId]: "decline" }} />
    );
    expect(container.querySelector("[data-decision-line]")).toHaveTextContent("Accepted the roll");
    expect(container.querySelector('[data-reel-line="push-trauma"]')).not.toBeInTheDocument();
  });
});

describe("decisionLine: an open push (#1309)", () => {
  it("with no answer and no later beat returns null, never the accept/decline text", () => {
    const line = decisionLine(PUSH, [], undefined);
    expect(line).toBeNull();
    expect(line).not.toBe("Accepted the roll");
    expect(decisionLine(PUSH, [], undefined, "1d6")).toBeNull();
  });

  it("with an answer still names it", () => {
    expect(decisionLine(PUSH, [], "decline")).toBe("Accepted the roll");
    expect(decisionLine(PUSH, [], "commit", "1d6")).toBe("Pushed · +1d6 · 2 stress");
  });
});
