// @vitest-environment jsdom
/**
 * Regression tests for the frame-loop blank-turn bug (post-#555):
 *
 * 1. Zero-delta fallback — even when NO narration deltas arrive over the
 *    WS preview channel, the frame returned by POST /frame/turn must
 *    render via the typewriter (the live stream is best-effort only).
 * 2. Whitespace-only streamed text must NOT swap the panel into the
 *    streaming branch (which rendered as a bare blinking cursor).
 * 3. The player's submitted action echoes as a dim "> {text}" line
 *    while the turn resolves.
 */
import React from "react";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameFrame } from "@mythxengine/types";
import { TerminalFrame, type FrameTurnNav } from "../TerminalFrame";

const baseFrame: GameFrame = {
  id: "frame-2-test",
  sessionId: "session-test",
  turn: 2,
  sceneType: "exploration",
  location: "Port Miriam",
  image: { url: null, status: "none" },
  narration: "The fog rolls in off the harbor as the enforcers close ranks.",
  party: [],
  clocks: [],
  actions: [],
  allowFreeText: true,
  hints: [],
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("TerminalFrame", () => {
  it("renders the POST-returned narration with zero streamed deltas", () => {
    vi.useFakeTimers();
    render(<TerminalFrame frame={baseFrame} />);

    // Let the typewriter run to completion (24ms per tick, 4 chars/tick).
    act(() => {
      vi.advanceTimersByTime(24 * Math.ceil(baseFrame.narration.length / 4) + 100);
    });

    expect(screen.getByText(/The fog rolls in off the harbor/, { exact: false })).toBeDefined();
  });

  it("does not enter the streaming branch for whitespace-only streamed text", () => {
    vi.useFakeTimers();
    render(<TerminalFrame frame={baseFrame} busy streamingText={"\n\n"} instantNarration />);

    // instantNarration => the frame narration shows immediately; the
    // whitespace-only stream must not have replaced it with a bare cursor.
    expect(screen.getByText(/The fog rolls in off the harbor/, { exact: false })).toBeDefined();
    expect(screen.queryByText(`TURN ${baseFrame.turn + 1} ▸`, { exact: false })).toBeNull();
  });

  it("enters the streaming branch once visible prose arrives", () => {
    render(<TerminalFrame frame={baseFrame} busy streamingText={"You press the attack and"} />);
    expect(screen.getByText(/You press the attack and/, { exact: false })).toBeDefined();
  });

  it("echoes the pending player line as a dim '>' prompt", () => {
    render(
      <TerminalFrame frame={baseFrame} busy instantNarration pendingPlayerLine="press the attack" />
    );
    expect(screen.getByText(/> press the attack/, { exact: false })).toBeDefined();
  });

  it("readOnly hides the parser input and shows the viewing banner", () => {
    render(<TerminalFrame frame={baseFrame} readOnly instantNarration />);

    // No free-text input, no submit affordance — past is read-only.
    expect(screen.queryByPlaceholderText(/what do you do/)).toBeNull();
    // The pixel banner replaces the input area.
    expect(
      screen.getByText(`VIEWING TURN ${baseFrame.turn} — ▶ TO RETURN`, { exact: false })
    ).toBeDefined();
    // Narration of the past frame still renders.
    expect(screen.getByText(/The fog rolls in off the harbor/, { exact: false })).toBeDefined();
  });

  it("renders the turn nav when viewing the past and pages with ◀ / ▶", () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    const turnNav: FrameTurnNav = {
      current: 2,
      total: 5,
      canPrev: true,
      canNext: true,
      onPrev,
      onNext,
    };
    render(<TerminalFrame frame={baseFrame} readOnly instantNarration turnNav={turnNav} />);

    expect(screen.getByText("TURN 2 / 5", { exact: false })).toBeDefined();
    fireEvent.click(screen.getByLabelText("Previous turn"));
    expect(onPrev).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText("Next turn"));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("binds ArrowLeft/ArrowRight only when the text input is not focused", () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    const turnNav: FrameTurnNav = {
      current: 3,
      total: 3,
      canPrev: true,
      canNext: false,
      onPrev,
      onNext,
    };
    render(<TerminalFrame frame={baseFrame} instantNarration turnNav={turnNav} />);

    // Input not focused → ArrowLeft pages back; ArrowRight is a no-op at live.
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(onPrev).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onNext).not.toHaveBeenCalled();

    // Focus the free-text input → arrow keys belong to the input.
    const input = screen.getByPlaceholderText(/what do you do/);
    input.focus();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(onPrev).toHaveBeenCalledTimes(1);
  });
});

describe("TerminalFrame — outcome card", () => {
  const resolvedFrame: GameFrame = {
    ...baseFrame,
    resolution: {
      tier: "failure",
      summary: "Marlowe failed at WIT (hard, controlled)",
      testLabel: "WIT · DC 14",
      roll: { natural: 4, total: 8, margin: -6 },
      position: "controlled",
      effect: "great",
      gmMoves: [{ id: "offer_hard_bargain", label: "OFFER HARD BARGAIN" }],
      clocksTicked: [
        {
          clockId: "clock:leak",
          name: "The Leak Spreads",
          hidden: false,
          previousStage: 1,
          currentStage: 2,
          totalStages: 3,
          reachedDoom: false,
          narrative: "Trust is gone.",
        },
      ],
      pushAvailable: true,
    },
  };

  it("stages the resolution beat: tier banner, stakes chips, GM move, clock tick", () => {
    render(<TerminalFrame frame={resolvedFrame} instantNarration />);

    expect(screen.getByText("FAILURE", { exact: true })).toBeDefined();
    expect(screen.getByText("WIT · DC 14")).toBeDefined();
    expect(screen.getByText("controlled")).toBeDefined();
    expect(screen.getByText("OFFER HARD BARGAIN")).toBeDefined();
    expect(screen.getByText(/The Leak Spreads 2\/3/)).toBeDefined();
    expect(screen.getByText(/Trust is gone/)).toBeDefined();
    // Narration still renders beneath the card.
    expect(screen.getByText(/The fog rolls in off the harbor/, { exact: false })).toBeDefined();
  });

  it("hides the card while streaming and omits it for dice-less frames", () => {
    const { unmount } = render(
      <TerminalFrame frame={resolvedFrame} busy streamingText="The GM is typing" />
    );
    expect(screen.queryByText("FAILURE", { exact: true })).toBeNull();
    unmount();

    render(<TerminalFrame frame={baseFrame} instantNarration />);
    expect(screen.queryByText("FAILURE", { exact: true })).toBeNull();
  });
});

describe("TerminalFrame — hidden clock redaction", () => {
  it("renders a redacted advance line for hidden-clock ticks", () => {
    const frame: GameFrame = {
      ...baseFrame,
      resolution: {
        tier: "failure",
        summary: "Marlowe failed at WIT",
        roll: { natural: 4, total: 8, margin: -6 },
        position: "risky",
        effect: "standard",
        gmMoves: [],
        clocksTicked: [
          { clockId: "clock:secret", name: "▓▓▓▓▓", hidden: true, reachedDoom: false },
        ],
        pushAvailable: false,
      },
    };
    render(<TerminalFrame frame={frame} instantNarration />);

    expect(screen.getByText(/▓▓▓▓▓ ADVANCES…/)).toBeDefined();
    expect(screen.queryByText(/⏵ DOOM/)).toBeNull();
  });
});
