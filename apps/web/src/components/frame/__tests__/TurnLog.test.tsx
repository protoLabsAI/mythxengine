// @vitest-environment jsdom
/**
 * TurnLog (#1291 M1.2): blocks render in order, one group per turn, past
 * groups dimmed; a streaming delta re-renders no settled row; the outcome
 * row is the roll card (trait, roll, needed, success/fail — no
 * position/effect); bumping submitSignal jumps to the bottom. Decision
 * blocks (#1291 M2.1a): only the live one is answerable — the DecisionPanel
 * inline, Tab trapped, safe initial focus, scrolled into view on mount —
 * and every other is one settled line with no button.
 */
import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import {
  GameFrameSchema,
  type CharacterSnapshot,
  type FrameAwaiting,
  type GameFrame,
} from "@mythxengine/types";
import { TURN_LOG_PAST, TURN_LOG_RENDERERS, TurnLog, type TurnLogDecisionState } from "../TurnLog";
import { toLogBlocks, type TurnLogBlock } from "../turn-log";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function frame(input: Record<string, unknown>): GameFrame {
  return GameFrameSchema.parse({
    sessionId: "s1",
    sceneType: "exploration",
    location: "Undercroft",
    image: { url: null, status: "none" },
    narration: "",
    party: [],
    ...input,
  });
}

const FRAMES: GameFrame[] = [
  frame({ id: "f1", turn: 1, playerInput: "Follow the bell", narration: "The stair ends." }),
  frame({
    id: "f2-b0",
    turn: 2,
    playerInput: "Check the grate",
    beatKind: "outcome",
    resolution: {
      tier: "success",
      summary: "Kez spots the scratches.",
      testLabel: "WIT · DC 12",
      position: "risky",
      effect: "standard",
      roll: { natural: 14, total: 15, margin: 3 },
      clocksTicked: [{ clockId: "c1", name: "Alarm", previousStage: 0, currentStage: 1 }],
    },
  }),
  frame({
    id: "f2",
    turn: 2,
    playerInput: "Check the grate",
    narration: "Fresh scratches ring the lock.",
    leadsRevealed: [
      {
        id: "lead-tallow",
        information: "The candle-maker sells that tallow",
        targetSituationName: null,
        discoveryMethod: null,
      },
    ],
  }),
  frame({ id: "f3", turn: 3, playerInput: "Pry it open", narration: "Iron screams." }),
];

const BLOCKS: TurnLogBlock[] = toLogBlocks(FRAMES);

function groups(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>("section[data-turn]"));
}

describe("TurnLog", () => {
  it("renders blocks in order, one group per turn, past groups dimmed", () => {
    const { container } = render(<TurnLog blocks={BLOCKS} />);
    const g = groups(container);
    expect(g.map((s) => s.dataset.turn)).toEqual(["1", "2", "3"]);
    expect(g.map((s) => s.classList.contains(TURN_LOG_PAST))).toEqual([true, true, false]);

    const kinds = g.map((s) =>
      Array.from(s.querySelectorAll<HTMLElement>("[data-log-kind]")).map((r) => r.dataset.logKind)
    );
    expect(kinds).toEqual([
      ["player", "prose"],
      ["player", "outcome", "consequence", "prose", "lead"],
      ["player", "prose"],
    ]);
    const rows = Array.from(container.querySelectorAll<HTMLElement>("[data-log-key]"));
    expect(rows.map((r) => r.dataset.logKey)).toEqual(BLOCKS.map((b) => b.key));
    expect(within(g[1]).getByText("New lead: The candle-maker sells that tallow")).toBeVisible();
  });

  it("is a focusable polite log; the streaming row stays out of the live region", () => {
    const { container } = render(<TurnLog blocks={BLOCKS} streamingText="Something below" />);
    const log = screen.getByRole("log");
    expect(log).toHaveAttribute("aria-live", "polite");
    expect(log).toHaveAttribute("tabIndex", "0");
    const streaming = container.querySelector('[data-log-kind="streaming"]');
    expect(streaming).toHaveAttribute("aria-hidden", "true");
    // The stream belongs to the latest turn.
    expect(groups(container).at(-1)?.contains(streaming)).toBe(true);
  });

  it("whitespace-only streaming text draws no streaming row", () => {
    const { container } = render(<TurnLog blocks={BLOCKS} streamingText={"  \n "} />);
    expect(container.querySelector('[data-log-kind="streaming"]')).toBeNull();
  });

  it("the thinking indicator is the log's last row, after the last block", () => {
    const { container } = render(
      <TurnLog blocks={BLOCKS} thinking={{ label: "THE GM WEIGHS IT" }} />
    );
    const log = screen.getByRole("log");
    const status = within(log).getByText("THE GM WEIGHS IT").closest('[role="status"]')!;
    expect(status).not.toBeNull();
    const rows = Array.from(groups(container).at(-1)!.querySelectorAll("ol > li"));
    expect(rows.at(-1)?.getAttribute("data-log-kind")).toBe("thinking");
    expect(rows.at(-1)?.contains(status)).toBe(true);
    const lastBlock = container.querySelector(`[data-log-key="${BLOCKS.at(-1)!.key}"]`)!;
    expect(
      lastBlock.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("the thinking row opens a turn in an empty log, and goes when unset", () => {
    const { container, rerender } = render(<TurnLog blocks={[]} thinking={{}} />);
    expect(container.querySelector('[data-log-kind="thinking"]')).not.toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("THE GM CONSIDERS YOUR MOVE");
    rerender(<TurnLog blocks={[]} streamingText="The tumblers give" />);
    expect(container.querySelector('[data-log-kind="thinking"]')).toBeNull();
    expect(container.querySelector('[data-log-kind="streaming"]')).not.toBeNull();
  });

  it("a failed turn ends the log on one plain Try again line, in an empty log too", () => {
    const onRetry = vi.fn();
    const { container, rerender } = render(<TurnLog blocks={BLOCKS} failure={{ onRetry }} />);
    const rows = Array.from(groups(container).at(-1)!.querySelectorAll("ol > li"));
    expect(rows.at(-1)?.getAttribute("data-log-kind")).toBe("failure");
    expect(rows.at(-1)).toHaveTextContent("The GM lost the thread. Try again");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(<TurnLog blocks={BLOCKS} failure={{ onRetry, retrying: true }} />);
    expect(screen.getByRole("button", { name: "Try again" })).toBeDisabled();

    // The opening turn failed: no blocks yet, the line still shows.
    rerender(<TurnLog blocks={[]} failure={{ onRetry }} />);
    expect(container.querySelector('[data-log-kind="failure"]')).not.toBeNull();

    // While the GM is thinking, the indicator holds the spot.
    rerender(<TurnLog blocks={BLOCKS} thinking={{}} failure={{ onRetry }} />);
    expect(container.querySelector('[data-log-kind="failure"]')).toBeNull();
    expect(container.querySelector('[data-log-kind="thinking"]')).not.toBeNull();
  });

  it("the failure line names a specific failure, and links home when no retry can fix it", () => {
    const onRetry = vi.fn();
    const { container, rerender } = render(
      <TurnLog
        blocks={BLOCKS}
        failure={{ onRetry, message: "The game couldn't be loaded just now." }}
      />
    );
    const line = () => container.querySelector('[data-log-kind="failure"]');
    expect(line()).toHaveTextContent("The game couldn't be loaded just now. Try again");
    expect(line()).not.toHaveTextContent("The GM lost the thread.");

    rerender(
      <TurnLog
        blocks={BLOCKS}
        failure={{ onRetry, message: "This game is no longer available.", homeHref: "/" }}
      />
    );
    expect(line()).toHaveTextContent("This game is no longer available. Back to the title screen");
    expect(screen.getByRole("link", { name: "Back to the title screen" })).toHaveAttribute(
      "href",
      "/"
    );
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("a streaming delta does not re-render a settled row", () => {
    const prose = TURN_LOG_RENDERERS.prose;
    const spy = vi.spyOn(TURN_LOG_RENDERERS, "prose").mockImplementation((p) => prose(p));
    const { rerender } = render(<TurnLog blocks={BLOCKS} streamingText="Some" />);
    const settled = spy.mock.calls.length;
    expect(settled).toBe(3);
    rerender(<TurnLog blocks={BLOCKS} streamingText="Something below" />);
    rerender(<TurnLog blocks={BLOCKS} streamingText="Something below listens" />);
    expect(spy.mock.calls.length).toBe(settled);
  });

  it("the outcome row shows trait, roll, needed and success/fail — no position/effect", () => {
    const { container } = render(<TurnLog blocks={BLOCKS} />);
    const row = container.querySelector<HTMLElement>('[data-log-kind="outcome"]');
    expect(row).not.toBeNull();
    const card = within(row as HTMLElement).getByTestId("roll-card");
    expect(within(card).getByTestId("roll-strip-test")).toHaveTextContent("WIT");
    expect(within(card).getByTestId("roll-strip-needed")).toHaveTextContent("needs 12");
    expect(card).toHaveTextContent("14");
    expect(card).toHaveTextContent(/success/i);
    expect(row?.textContent ?? "").not.toMatch(/RISKY|STANDARD/i);
    // The consequence lines sit under it.
    expect(container.querySelector('[data-reel-line="clock-tick"]')).toHaveTextContent("Alarm");
  });

  it("history renders at once; only live prose reveals", () => {
    const liveKey = BLOCKS.filter((b) => b.kind === "prose").at(-1)?.key ?? "";
    const { container } = render(<TurnLog blocks={BLOCKS} liveKeys={new Set([liveKey])} />);
    const revealing = Array.from(container.querySelectorAll("[data-revealing]"));
    expect(revealing).toHaveLength(1);
    expect(container.querySelector(`[data-log-key="${liveKey}"]`)?.contains(revealing[0])).toBe(
      true
    );
    expect(screen.getByText("The stair ends.")).toBeVisible();
  });

  it("bumping submitSignal scrolls to the bottom", () => {
    const { rerender } = render(<TurnLog blocks={BLOCKS} submitSignal={0} />);
    const el = screen.getByRole("log");
    const viewport = 200;
    const height = 1200;
    let top = 0;
    Object.defineProperty(el, "scrollHeight", { configurable: true, get: () => height });
    Object.defineProperty(el, "clientHeight", { configurable: true, get: () => viewport });
    Object.defineProperty(el, "scrollTop", {
      configurable: true,
      get: () => top,
      set: (v: number) => {
        top = Math.max(0, Math.min(v, height - viewport));
      },
    });
    el.scrollTop = 0; // the player scrolled back up
    rerender(<TurnLog blocks={BLOCKS} submitSignal={0} />);
    expect(el.scrollTop).toBe(0);
    rerender(<TurnLog blocks={BLOCKS} submitSignal={1} />);
    expect(el.scrollTop).toBe(height - viewport);
  });
});

const ACTOR: CharacterSnapshot = {
  id: "char-1",
  name: "Marlowe",
  hp: 7,
  maxHp: 7,
  conditions: [],
  isPlayer: true,
  portraitUrl: null,
  stress: { current: 3, max: 9 },
};
const DECISION_STATE: TurnLogDecisionState = { party: [ACTOR] };

const STAKES: FrameAwaiting = {
  kind: "stakes_confirm",
  decisionId: "d-stakes",
  actorId: "char-1",
  attempt: "Climb the bell tower",
  stakes: { position: "risky", effect: "standard", ability: "GRIT" },
  traumaCertain: false,
};
const PUSH: FrameAwaiting = {
  kind: "push",
  decisionId: "d-push",
  actorId: "char-1",
  bonusDice: 1,
  stressCost: 2,
  bestReachableTier: "success",
  bestReachOdds: 0.5,
  traumaCertain: false,
};
const RESIST: FrameAwaiting = {
  kind: "resist",
  decisionId: "d-resist",
  actorId: "char-1",
  severity: "severe",
  stressMin: 1,
  stressMax: 3,
  traumaCertain: false,
};
const BARGAIN: FrameAwaiting = {
  kind: "bargain",
  decisionId: "d-bargain",
  actorId: "char-1",
  offer: "The door opens, but the guards hear it.",
  cost: { stress: 1 },
};

function decision(awaiting: FrameAwaiting, live: boolean, turn = 1, index = 0): TurnLogBlock {
  return { kind: "decision", turn, key: `${turn}:decision:${index}`, awaiting, live };
}

function renderLog(
  blocks: TurnLogBlock[],
  extra: Partial<React.ComponentProps<typeof TurnLog>> = {}
) {
  const onDecide = vi.fn();
  const utils = render(
    <>
      <button>Behind the log</button>
      <TurnLog blocks={blocks} onDecide={onDecide} decision={DECISION_STATE} {...extra} />
    </>
  );
  return { ...utils, onDecide };
}

describe("TurnLog decision blocks", () => {
  const scrollIntoView = vi.fn();
  beforeEach(() => {
    scrollIntoView.mockReset();
    // jsdom has no layout, so no scrollIntoView.
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      writable: true,
      value: scrollIntoView,
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("a live decision renders its buttons and traps Tab inside it", () => {
    renderLog([decision(PUSH, true)]);
    const commit = screen.getByRole("button", { name: "Push · 2 stress" });
    const decline = screen.getByRole("button", { name: "Accept" });
    // The safe choice takes initial focus.
    expect(decline).toHaveFocus();

    decline.focus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab" });
    expect(commit).toHaveFocus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab", shiftKey: true });
    expect(decline).toHaveFocus();

    // Neither the page behind nor the log's own scroll container gets Tab.
    screen.getByRole("button", { name: "Behind the log" }).focus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab" });
    expect(commit).toHaveFocus();
  });

  it.each([
    [STAKES, "Climb the bell tower", "Roll", "Rethink", "Roll"],
    [PUSH, "Push yourself?", "Push · 2 stress", "Accept", "Accept"],
    [RESIST, "Resist the hook?", "Resist", "Take the hit", "Take the hit"],
    [BARGAIN, "Take the bargain?", "Take it", "Refuse", "Refuse"],
  ] as const)(
    "a live %#th decision keeps the panel's heading, labels and initial focus",
    (awaiting, heading, commit, decline, focused) => {
      renderLog([decision(awaiting, true)]);
      expect(screen.getByRole("region", { name: heading })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: commit })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: decline })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: focused })).toHaveFocus();
    }
  );

  it("focuses Rethink when the roll is certain to break the actor", () => {
    renderLog([decision({ ...STAKES, traumaCertain: true }, true)]);
    expect(screen.getByRole("button", { name: "Rethink" })).toHaveFocus();
  });

  it("answers by decision id; Escape does nothing", () => {
    const { onDecide } = renderLog([decision(STAKES, true)]);
    fireEvent.keyDown(screen.getByRole("button", { name: "Roll" }), { key: "Escape" });
    expect(onDecide).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Roll" }));
    expect(onDecide).toHaveBeenLastCalledWith("d-stakes", "commit");
    fireEvent.click(screen.getByRole("button", { name: "Rethink" }));
    expect(onDecide).toHaveBeenLastCalledWith("d-stakes", "decline");
  });

  it("passes submitting and error through to the panel", () => {
    const { rerender } = renderLog([decision(PUSH, true)], {
      decision: { ...DECISION_STATE, submitting: true },
    });
    expect(screen.getByRole("button", { name: "Accept" })).toBeDisabled();
    rerender(
      <TurnLog
        blocks={[decision(PUSH, true)]}
        onDecide={vi.fn()}
        decision={{ ...DECISION_STATE, error: "The GM didn't answer." }}
      />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("The GM didn't answer.");
  });

  it("scrolls the live block into view on mount, nearest edge", () => {
    renderLog([decision(PUSH, true)]);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.calls[0]?.[0]).toMatchObject({ block: "nearest" });
    const target = scrollIntoView.mock.contexts[0] as HTMLElement;
    expect(target.querySelector('[data-decision="push"]')).not.toBeNull();
  });

  it("does not smooth-scroll under reduced motion", () => {
    // jsdom has no matchMedia; stub one that prefers reduced motion.
    vi.stubGlobal(
      "matchMedia",
      (query: string) =>
        ({
          matches: query.includes("prefers-reduced-motion"),
          media: query,
          onchange: null,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList
    );
    renderLog([decision(PUSH, true)]);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest", behavior: "auto" });
  });

  it("a non-live decision is one line with no button, and nothing focusable", () => {
    const { container } = renderLog([decision(RESIST, false)], {
      choices: { "d-resist": "commit" },
    });
    const row = container.querySelector<HTMLElement>('[data-log-kind="decision"]');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).queryAllByRole("button")).toHaveLength(0);
    expect(row?.querySelectorAll("[data-decision-line]")).toHaveLength(1);
    expect(row).toHaveTextContent("Resisted · severe · 1–3 stress");
    expect(row?.querySelector("[tabindex], button, a, input")).toBeNull();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("only the live block is answerable when an earlier decision sits above it", () => {
    renderLog([decision(BARGAIN, false, 1), decision(PUSH, true, 2)], {
      choices: { "d-bargain": "decline" },
    });
    expect(screen.getByText("Refused the bargain")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /push|accept/i })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /take it|refuse/i })).toBeNull();
  });

  it("a settled stakes confirm reads as its attempt line", () => {
    const { container } = renderLog([decision(STAKES, false)]);
    const row = container.querySelector<HTMLElement>('[data-log-kind="decision"]');
    expect(row).toHaveTextContent("Climb the bell tower");
    expect(within(row as HTMLElement).queryAllByRole("button")).toHaveLength(0);
  });

  it("a taken push draws no decision line — the consequence row says it", () => {
    const blocks: TurnLogBlock[] = [
      decision(PUSH, false),
      {
        kind: "consequence",
        turn: 1,
        key: "1:consequence:0",
        beatId: "b1",
        pushed: { bonus: 4, stressCost: 2 },
        pushBonusDice: "1d6",
        clocksTicked: [],
      },
    ];
    const { container } = renderLog(blocks);
    expect(container.querySelector("[data-decision-line]")).toBeNull();
  });

  it("without onDecide (or without its actor) an unanswered live block waits", () => {
    const { container, rerender } = render(
      <TurnLog blocks={[decision(RESIST, true)]} decision={DECISION_STATE} />
    );
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(container.querySelector("[data-decision-line]")).toBeNull();
    expect(container.querySelector("[data-decision-waiting]")).toHaveTextContent(
      "Waiting on your call…"
    );
    rerender(
      <TurnLog blocks={[decision(RESIST, true)]} onDecide={vi.fn()} decision={{ party: [] }} />
    );
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(container.querySelector("[data-decision-waiting]")).not.toBeNull();
  });

  it("an unanswered live stakes confirm without onDecide keeps its attempt and chips (#1337)", () => {
    const { container } = render(
      <TurnLog blocks={[decision(STAKES, true)]} decision={DECISION_STATE} />
    );
    const waiting = container.querySelector<HTMLElement>("[data-decision-waiting]");
    expect(waiting).not.toBeNull();
    const row = within(waiting as HTMLElement);
    expect(row.getByText("Climb the bell tower")).toBeInTheDocument();
    expect(row.getByText("risky")).toBeInTheDocument();
    expect(row.getByText("standard")).toBeInTheDocument();
    expect(row.getByText("Waiting on your call…")).toBeInTheDocument();
    expect(container.querySelector("[data-decision-line]")).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("an unanswered live push without onDecide waits — never 'Accepted the roll' (#1309)", () => {
    const { container } = render(
      <TurnLog blocks={[decision(PUSH, true)]} decision={DECISION_STATE} />
    );
    expect(screen.getByText("Waiting on your call…")).toBeInTheDocument();
    expect(screen.queryByText("Accepted the roll")).toBeNull();
    expect(container.querySelector("[data-decision-line]")).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("a live push answered but not answerable here reads as its settled line", () => {
    render(
      <TurnLog
        blocks={[decision(PUSH, true)]}
        decision={DECISION_STATE}
        choices={{ [PUSH.decisionId]: "decline" }}
      />
    );
    expect(screen.getByText("Accepted the roll")).toBeInTheDocument();
    expect(screen.queryByText("Waiting on your call…")).toBeNull();
  });

  it("a settled push from an earlier turn with no recorded answer still reads as accepted", () => {
    renderLog([decision(PUSH, false, 1), decision(RESIST, true, 2)]);
    expect(screen.getByText("Accepted the roll")).toBeInTheDocument();
  });
});

describe("TurnLog image blocks (#1291 M3.3)", () => {
  const image = (picture: Extract<TurnLogBlock, { kind: "image" }>["picture"]): TurnLogBlock => ({
    kind: "image",
    turn: 1,
    key: "1:image:0",
    beatId: "f1-b1",
    picture,
  });
  const SUBJECT = "The drowned bell-ringer";

  it("a pending image holds a fixed 4:3 box, at most 280px wide, with no img or text", () => {
    const { container } = render(
      <TurnLog blocks={[image({ image: { url: null, status: "pending" }, subject: SUBJECT })]} />
    );
    const box = container.querySelector<HTMLElement>('[data-log-image="pending"]');
    expect(box).not.toBeNull();
    expect(box?.className).toContain("aspect-[4/3]");
    expect(box?.className).toContain("max-w-[280px]");
    expect(box?.className).toContain("border-pixel");
    expect(box?.querySelector("img")).toBeNull();
    expect(box?.textContent).toBe("");
    // The placeholder's pulse runs only when motion is allowed.
    expect(box?.querySelector(".animate-pulse")).toBeNull();
    expect(box?.querySelector('[class*="motion-safe:animate-pulse"]')).not.toBeNull();
  });

  it("a ready image renders an img with alt = subject, in the same box, no caption", () => {
    const { container } = render(
      <TurnLog
        blocks={[
          image({
            image: { url: "/media/bell.png", status: "ready", caption: "A caption" },
            subject: SUBJECT,
          }),
        ]}
      />
    );
    const img = screen.getByRole("img", { name: SUBJECT });
    expect(img).toHaveAttribute("src", "/media/bell.png");
    expect(img.className).toContain("object-cover");
    const box = container.querySelector<HTMLElement>('[data-log-image="ready"]');
    expect(box?.className).toContain("aspect-[4/3]");
    expect(box?.className).toContain("max-w-[280px]");
    expect(container.textContent).not.toContain("A caption");
    expect(container.textContent).not.toContain(SUBJECT);
  });

  it("a failed image renders nothing", () => {
    const { container } = render(
      <TurnLog blocks={[image({ image: { url: null, status: "none" }, subject: SUBJECT })]} />
    );
    expect(container.querySelector("[data-log-image]")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('[data-log-kind="image"]')?.childElementCount ?? 0).toBe(0);
  });

  it("art that fails to load renders nothing", () => {
    const { container } = render(
      <TurnLog
        blocks={[image({ image: { url: "/media/gone.png", status: "ready" }, subject: SUBJECT })]}
      />
    );
    fireEvent.error(screen.getByRole("img", { name: SUBJECT }));
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[data-log-image]")).toBeNull();
  });
});

describe("TurnLog scene cards (#1291 M2.2)", () => {
  const DIALOGUE = {
    npcName: "Mara",
    text: "You're late.",
    responses: [{ id: "r1", text: "The tide was against me." }],
  };
  const SHOP = {
    shopName: "The Brass Lantern",
    keeperName: "Ollo",
    keeperPortraitUrl: null,
    playerGold: 12,
    flavor: "",
    items: [{ id: "rope", name: "Rope", price: 2, rarity: "common", blurb: "" }],
  };
  const REST = {
    haven: "The Salt Cellar",
    options: [{ id: "short", label: "Short rest", cost: "", effect: "" }],
  };
  const RESIST = {
    kind: "resist",
    decisionId: "dec-resist-1",
    actorId: "pc-1",
    severity: "2 harm",
    stressMin: 1,
    stressMax: 2,
    traumaCertain: false,
  };

  /** One turn per scene card, each prose → card; the newest also closes on a decision. */
  const SCENES: GameFrame[] = [
    frame({
      id: "d",
      turn: 1,
      playerInput: "Hail Mara",
      narration: "Mara looks up.",
      sceneType: "dialogue",
      dialogue: DIALOGUE,
    }),
    frame({
      id: "s",
      turn: 2,
      playerInput: "Browse",
      narration: "Lanterns sway.",
      sceneType: "shop",
      shop: SHOP,
    }),
    frame({
      id: "r",
      turn: 3,
      playerInput: "Rest",
      narration: "The cellar is quiet.",
      sceneType: "rest",
      rest: REST,
    }),
  ];

  const kinds = (container: HTMLElement, turn: number) =>
    Array.from(
      container.querySelectorAll<HTMLElement>(`section[data-turn="${turn}"] [data-log-kind]`)
    ).map((li) => li.dataset.logKind);

  it("renders each card in the log after the turn's prose, with no label over it", () => {
    const { container } = render(<TurnLog blocks={toLogBlocks(SCENES)} />);
    expect(kinds(container, 1)).toEqual(["player", "prose", "dialogue"]);
    expect(kinds(container, 2)).toEqual(["player", "prose", "shop"]);
    expect(kinds(container, 3)).toEqual(["player", "prose", "rest"]);
    expect(screen.getByText("Mara")).toBeInTheDocument();
    expect(screen.getByText("The Brass Lantern")).toBeInTheDocument();
    expect(screen.getByText("Short rest")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/DIALOGUE|SHOP ·|SCENE/);
  });

  it("only the newest turn's card answers; older cards render read-only", () => {
    const onDialogueResponse = vi.fn();
    const onShopItem = vi.fn();
    const onRestOption = vi.fn();
    render(
      <TurnLog
        blocks={toLogBlocks(SCENES)}
        cards={{ onDialogueResponse, onShopItem, onRestOption }}
      />
    );
    const response = screen.getByText("The tide was against me.").closest("button")!;
    const rope = screen.getByText("Rope").closest("button")!;
    expect(response).toBeDisabled();
    expect(rope).toBeDisabled();
    fireEvent.click(response);
    fireEvent.click(rope);
    expect(onDialogueResponse).not.toHaveBeenCalled();
    expect(onShopItem).not.toHaveBeenCalled();

    const rest = screen.getByText("Short rest").closest("button")!;
    expect(rest).toBeEnabled();
    fireEvent.click(rest);
    expect(onRestOption).toHaveBeenCalledWith("short");
  });

  it("the newest dialogue card answers with the page's callback and selection", () => {
    const onDialogueResponse = vi.fn();
    render(
      <TurnLog
        blocks={toLogBlocks(SCENES.slice(0, 1))}
        cards={{ onDialogueResponse, selectedId: "r1" }}
      />
    );
    const response = screen.getByText("The tide was against me.").closest("button")!;
    expect(response).toBeEnabled();
    fireEvent.click(response);
    expect(onDialogueResponse).toHaveBeenCalledWith("r1");
  });

  it("the newest shop card's item calls onShopItem", () => {
    const onShopItem = vi.fn();
    render(<TurnLog blocks={toLogBlocks(SCENES.slice(1, 2))} cards={{ onShopItem }} />);
    const rope = screen.getByText("Rope").closest("button")!;
    expect(rope).toBeEnabled();
    fireEvent.click(rope);
    expect(onShopItem).toHaveBeenCalledWith("rope");
  });

  it("locked, the newest card's buttons disable but the card stays", () => {
    const onRestOption = vi.fn();
    render(<TurnLog blocks={toLogBlocks(SCENES)} cards={{ onRestOption, locked: true }} />);
    const rest = screen.getByText("Short rest").closest("button")!;
    expect(rest).toBeDisabled();
    fireEvent.click(rest);
    expect(onRestOption).not.toHaveBeenCalled();
  });

  it.each([
    ["dialogue", 0, "The tide was against me."],
    ["shop", 1, "Rope"],
    ["rest", 2, "Short rest"],
  ] as const)(
    "without cards callbacks, the newest %s card is read-only (#1409)",
    (kind, index, label) => {
      const { container } = render(
        <TurnLog blocks={toLogBlocks(SCENES.slice(index, index + 1))} />
      );
      const card = container.querySelector<HTMLElement>(`[data-log-card="${kind}"]`)!;
      expect(card).toHaveAttribute("data-interactive", "false");
      const buttons = within(card).getAllByRole("button");
      expect(buttons.length).toBeGreaterThan(0);
      for (const button of buttons) expect(button).toBeDisabled();
      expect(screen.getByText(label).closest("button")).toBeDisabled();
    }
  );

  it("with cards callbacks, the newest card reports itself interactive", () => {
    const { container } = render(
      <TurnLog blocks={toLogBlocks(SCENES.slice(2, 3))} cards={{ onRestOption: vi.fn() }} />
    );
    expect(container.querySelector('[data-log-card="rest"]')).toHaveAttribute(
      "data-interactive",
      "true"
    );
  });

  it("a pending player line makes the last card history: read-only", () => {
    const onRestOption = vi.fn();
    render(
      <TurnLog
        blocks={toLogBlocks(SCENES, { pendingPlayerLine: "Sleep" })}
        cards={{ onRestOption }}
      />
    );
    expect(screen.getByText("Short rest").closest("button")).toBeDisabled();
  });

  it("the card sits between the prose and the turn's decision", () => {
    const withDecision = [{ ...SCENES[2]!, awaiting: RESIST } as GameFrame];
    const { container } = render(<TurnLog blocks={toLogBlocks(withDecision)} />);
    expect(kinds(container, 3)).toEqual(["player", "prose", "rest", "decision"]);
  });
});

describe("TurnLog combat cards (#1291 M2.3)", () => {
  const enemy = (hp: number) => ({
    id: "enf",
    name: "Enforcer",
    hp,
    maxHp: 6,
    tier: "standard",
    conditions: hp < 6 ? ["bleeding"] : [],
    portraitUrl: null,
  });
  const combatTurn = (turn: number, hp: number, activeId: string) =>
    frame({
      id: `c${turn}`,
      turn,
      playerInput: turn === 1 ? "Draw steel" : "Strike again",
      narration: `Round ${turn} rings out.`,
      sceneType: "combat",
      combat: {
        round: turn,
        enemies: [enemy(hp)],
        initiative: [
          { id: "pc-1", name: "Kez", isEnemy: false, active: activeId === "pc-1" },
          { id: "enf", name: "Enforcer", isEnemy: true, active: activeId === "enf" },
        ],
      },
      awaiting: {
        kind: "resist",
        decisionId: `dec-${turn}`,
        actorId: "pc-1",
        severity: "2 harm",
        stressMin: 1,
        stressMax: 2,
        traumaCertain: false,
      },
    });

  it("renders a combat frame as a read-only card after the prose, before the decision", () => {
    const { container } = render(<TurnLog blocks={toLogBlocks([combatTurn(1, 6, "pc-1")])} />);
    const kinds = Array.from(
      container.querySelectorAll<HTMLElement>("section[data-turn='1'] [data-log-kind]")
    ).map((li) => li.dataset.logKind);
    expect(kinds).toEqual(["player", "prose", "combat", "decision"]);

    const card = container.querySelector<HTMLElement>("[data-log-card='combat']")!;
    expect(card).not.toBeNull();
    expect(within(card).getByText("Round 1")).toBeInTheDocument();
    // Who is acting: the active initiative slot.
    expect(within(card).getByText("Kez")).toHaveAttribute("aria-current", "true");
    expect(within(card).getByText("6/6 HP")).toBeInTheDocument();
    // Read-only: no targeting, nothing to click.
    expect(card.querySelector("button")).toBeNull();
  });

  it("shows each enemy's HP change since the previous combat card", () => {
    const { container } = render(
      <TurnLog blocks={toLogBlocks([combatTurn(1, 6, "pc-1"), combatTurn(2, 2, "enf")])} />
    );
    const cards = container.querySelectorAll<HTMLElement>("[data-log-card='combat']");
    expect(cards).toHaveLength(2);
    expect(cards[0]!.querySelector("[data-hp-delta]")).toBeNull();
    const second = cards[1]!;
    expect(within(second).getByText("2/6 HP")).toBeInTheDocument();
    expect(within(second).getByText("-4")).toHaveAttribute("data-hp-delta", "-4");
    expect(within(second).getByText("bleeding")).toBeInTheDocument();
    expect(within(second).getByText("Enforcer", { selector: "[aria-current]" })).toBeDefined();
    // The newest card is as read-only as the old one.
    expect(second.querySelector("button")).toBeNull();
  });
});

describe("speaker gutter", () => {
  const HERO: CharacterSnapshot = {
    id: "pc-hero",
    name: "Marlowe Quill",
    hp: 7,
    maxHp: 7,
    conditions: [],
    isPlayer: true,
    portraitUrl: "/portraits/marlowe.png",
  };
  const ALLY: CharacterSnapshot = {
    id: "pc-ally",
    name: "Kez Varro",
    hp: 6,
    maxHp: 6,
    conditions: [],
    isPlayer: false,
    portraitUrl: "/portraits/kez.png",
  };
  const RESOLUTION = {
    tier: "partial" as const,
    summary: "Kez wedges the grate.",
    testLabel: "GRIT · DC 12",
    position: "risky" as const,
    effect: "standard" as const,
    roll: { natural: 9, total: 10, margin: -2 },
    clocksTicked: [],
  };

  function allyTurn(party: CharacterSnapshot[], resolutionActor = "pc-ally"): GameFrame[] {
    return [
      frame({
        id: "t1-b0",
        turn: 1,
        playerInput: "Hold the grate",
        playerCharacterId: "pc-hero",
        party,
        beatKind: "outcome",
        resolution: { ...RESOLUTION, actorId: resolutionActor },
      }),
      frame({
        id: "t1",
        turn: 1,
        playerInput: "Hold the grate",
        playerCharacterId: "pc-hero",
        party,
        narration: "The iron groans.",
        awaiting: { ...BARGAIN, actorId: "pc-ally" },
      }),
    ];
  }

  function row(container: HTMLElement, kind: string): HTMLElement {
    return container.querySelector<HTMLElement>(`[data-log-kind='${kind}']`)!;
  }

  it("draws the player's, and an ally's roll and decision, portrait and name", () => {
    const { container } = render(
      <TurnLog blocks={toLogBlocks(allyTurn([HERO, ALLY]))} party={[HERO, ALLY]} />
    );

    const player = row(container, "player");
    expect(player.querySelector("[data-log-speaker]")).toHaveAttribute(
      "data-log-speaker",
      "pc-hero"
    );
    expect(player.querySelector("img")).toHaveAttribute("src", "/portraits/marlowe.png");
    expect(player.querySelector("img")).toHaveAttribute("alt", "");
    expect(within(player).getByText("Marlowe Quill")).toHaveAttribute("data-log-speaker-name");

    const outcome = row(container, "outcome");
    expect(outcome.querySelector("img")).toHaveAttribute("src", "/portraits/kez.png");
    expect(within(outcome).getByText("Kez Varro")).toBeInTheDocument();

    const decided = row(container, "decision");
    expect(decided.querySelector("img")).toHaveAttribute("src", "/portraits/kez.png");
    expect(within(decided).getByText("Kez Varro")).toBeInTheDocument();
  });

  it("the portrait is decorative: the name is the accessible text, with no YOU/ALLY label", () => {
    const { container } = render(
      <TurnLog blocks={toLogBlocks(allyTurn([HERO, ALLY]))} party={[HERO, ALLY]} />
    );
    for (const portrait of container.querySelectorAll("[data-log-portrait]")) {
      expect(portrait).toHaveAttribute("aria-hidden", "true");
    }
    expect(screen.queryByText(/^(you|ally)$/i)).toBeNull();
  });

  it("draws the live decision's speaker too", () => {
    const { container } = render(
      <TurnLog
        blocks={toLogBlocks(allyTurn([HERO, ALLY]))}
        onDecide={vi.fn()}
        decision={{ party: [HERO, ALLY] }}
      />
    );
    const live = row(container, "decision");
    expect(live.querySelector("[data-decision-live]")).not.toBeNull();
    expect(live.querySelector("[data-log-speaker]")).toHaveAttribute("data-log-speaker", "pc-ally");
  });

  it("falls back to initials when the actor has no portrait", () => {
    const bare = [
      { ...HERO, portraitUrl: null },
      { ...ALLY, portraitUrl: null },
    ];
    const { container } = render(<TurnLog blocks={toLogBlocks(allyTurn(bare))} party={bare} />);
    const player = row(container, "player");
    expect(player.querySelector("img")).toBeNull();
    expect(within(player).getByText("MQ")).toBeInTheDocument();
    expect(within(player).getByText("Marlowe Quill")).toBeInTheDocument();
    expect(within(row(container, "outcome")).getByText("KV")).toBeInTheDocument();
  });

  it("draws a row with an unknown or missing actor bare: no gutter, no name", () => {
    const blocks = toLogBlocks(allyTurn([HERO], "pc-stranger"));
    const { container } = render(
      <TurnLog
        blocks={[{ kind: "player", turn: 0, key: "0:player:0", text: "Hi" }, ...blocks]}
        party={[HERO]}
      />
    );
    const outcome = row(container, "outcome");
    expect(outcome.querySelector("[data-log-speaker]")).toBeNull();
    expect(outcome.querySelector("[data-log-speaker-name]")).toBeNull();
    // The decision's actor (pc-ally) is not in this party either.
    const decided = container.querySelector<HTMLElement>(
      "section[data-turn='1'] [data-log-kind='decision']"
    )!;
    expect(decided.querySelector("[data-log-speaker]")).toBeNull();
    // A player block with no actorId.
    const first = container.querySelector<HTMLElement>(
      "section[data-turn='0'] [data-log-kind='player']"
    )!;
    expect(first.querySelector("[data-log-speaker]")).toBeNull();
    expect(within(first).getByText("Hi")).toBeInTheDocument();
  });

  it("draws no portrait on prose rows", () => {
    const { container } = render(
      <TurnLog blocks={toLogBlocks(allyTurn([HERO, ALLY]))} party={[HERO, ALLY]} />
    );
    const prose = row(container, "prose");
    expect(prose).toHaveTextContent("The iron groans.");
    expect(prose.querySelector("[data-log-portrait]")).toBeNull();
    expect(prose.querySelector("[data-log-speaker-name]")).toBeNull();
  });

  it("reads the party from the decision state when no party is passed", () => {
    const { container } = render(
      <TurnLog blocks={toLogBlocks(allyTurn([HERO, ALLY]))} decision={{ party: [HERO, ALLY] }} />
    );
    expect(row(container, "player").querySelector("img")).toHaveAttribute(
      "src",
      "/portraits/marlowe.png"
    );
  });
});
