// @vitest-environment jsdom
/**
 * TurnLog (#1291 M1.2): blocks render in order, one group per turn, past
 * groups dimmed; a streaming delta re-renders no settled row; the outcome
 * row is the roll card (trait, roll, needed, success/fail — no
 * position/effect); bumping submitSignal jumps to the bottom.
 */
import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { GameFrameSchema, type GameFrame } from "@mythxengine/types";
import { TURN_LOG_PAST, TURN_LOG_RENDERERS, TurnLog } from "../TurnLog";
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
