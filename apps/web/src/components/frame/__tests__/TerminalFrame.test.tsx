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
import { render, screen, cleanup, act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameFrame } from "@mythxengine/types";
import { TerminalFrame } from "../TerminalFrame";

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
  time: null,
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
});
