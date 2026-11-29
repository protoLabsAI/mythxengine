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
import type { FrameStressCosts, GameFrame } from "@mythxengine/types";
import { FrameSurface, STREAM_IDLE_MS, type FrameTurnNav } from "../FrameSurface";

/** The default rules' stress costs, as projection stamps them. */
const defaultCosts: FrameStressCosts = {
  push: 2,
  pushBonus: { expression: "1d6", dice: { count: 1, sides: 6, modifier: 0 } },
  flashback: 2,
  resist: { min: 1, max: 3 },
  newTracker: { current: 0, max: 9 },
};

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
  revealedClockIds: [],
  leadsRevealed: [],
  actions: [],
  stressCosts: defaultCosts,
  allowFreeText: true,
  hints: [],
};

/** A PC with room to spend, which is what the standing chip keys off. */
const withStress = (frame: GameFrame): GameFrame => ({
  ...frame,
  party: [
    {
      id: "pc",
      name: "Marlowe",
      hp: 7,
      maxHp: 7,
      conditions: [],
      isPlayer: true,
      stress: { current: 0, max: 9 },
    },
  ],
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("FrameSurface's standing Flashback chip", () => {
  it("is offered in a world that spends stress", () => {
    render(<FrameSurface frame={withStress(baseFrame)} instantNarration />);
    expect(screen.getByText("Flashback")).toBeTruthy();
  });

  it("is not offered where stress can't be spent", () => {
    // A penalty-stress world gives every character a tracker, and the GM
    // isn't offered `flashback` there, so the chip would promise a beat
    // that can't happen (#815)
    render(
      <FrameSurface frame={{ ...withStress(baseFrame), stressSpends: false }} instantNarration />
    );
    expect(screen.queryByText("Flashback")).toBeNull();
  });

  it("is priced at the world's flashback cost, not a fixed 2 stress (#804)", () => {
    const frame = withStress(baseFrame);
    const costs = { ...defaultCosts, flashback: 4 };
    // 5 + 4 = 9 is affordable at max 9, and the hint names the world's cost.
    frame.party[0].stress = { current: 5, max: 9 };
    render(<FrameSurface frame={{ ...frame, stressCosts: costs }} instantNarration />);
    expect(screen.getByTitle("4 stress — you prepared for this")).toBeTruthy();
    cleanup();

    // 6 + 4 overshoots, though the default cost of 2 would have fit.
    frame.party[0].stress = { current: 6, max: 9 };
    render(<FrameSurface frame={{ ...frame, stressCosts: costs }} instantNarration />);
    expect(screen.queryByText("Flashback")).toBeNull();
  });

  it("is not offered on a frame that doesn't carry the world's costs", () => {
    const unpriced: GameFrame = { ...withStress(baseFrame), stressCosts: undefined };
    render(<FrameSurface frame={unpriced} instantNarration />);
    expect(screen.queryByText("Flashback")).toBeNull();
  });
});

describe("FrameSurface", () => {
  it("renders the POST-returned narration with zero streamed deltas", () => {
    vi.useFakeTimers();
    render(<FrameSurface frame={baseFrame} />);

    // Let the typewriter run to completion (24ms per tick, 4 chars/tick).
    act(() => {
      vi.advanceTimersByTime(24 * Math.ceil(baseFrame.narration.length / 4) + 100);
    });

    expect(screen.getByText(/The fog rolls in off the harbor/, { exact: false })).toBeDefined();
  });

  it("does not enter the streaming branch for whitespace-only streamed text", () => {
    vi.useFakeTimers();
    render(<FrameSurface frame={baseFrame} busy streamingText={"\n\n"} instantNarration />);

    // instantNarration => the frame narration shows immediately; the
    // whitespace-only stream must not have replaced it with a bare cursor.
    expect(screen.getByText(/The fog rolls in off the harbor/, { exact: false })).toBeDefined();
    // The blinking cursor renders in the streaming branch, and in the
    // typewriter branch only while it is still typing. With instantNarration
    // the typewriter is already done, so a cursor here means the whitespace
    // deltas wrongly flipped the panel into streaming.
    expect(screen.queryByText("▌")).toBeNull();
  });

  it("enters the streaming branch once visible prose arrives, typing it in", () => {
    vi.useFakeTimers();
    render(<FrameSurface frame={baseFrame} busy streamingText={"You press the attack and"} />);

    // The streamed beat types in rather than landing as a block — the
    // executor only releases it once it is known to be prose, so without
    // the reveal it appeared all at once after a silent wait.
    expect(screen.queryByText(/You press the attack and/)).toBeNull();
    act(() => {
      vi.advanceTimersByTime(24 * Math.ceil("You press the attack and".length / 4) + 100);
    });
    expect(screen.getByText(/You press the attack and/, { exact: false })).toBeDefined();
    // And the old frame's narration is gone, not shown underneath.
    expect(screen.queryByText(/The fog rolls in off the harbor/)).toBeNull();
  });

  it("carries the reveal from the stream into the settled frame without retyping", () => {
    vi.useFakeTimers();
    const beat = "Steel rings against steel as the smuggler draws.";
    const { rerender } = render(<FrameSurface frame={baseFrame} busy streamingText={beat} />);

    // Part way through the streamed reveal…
    act(() => {
      vi.advanceTimersByTime(24 * 5);
    });
    const partial = screen.getByText(/Steel rings/, { exact: false }).textContent ?? "";
    expect(partial.length).toBeLessThan(beat.length);

    // …the settled frame lands with the same prose. The reveal keeps its
    // place instead of snapping the rest in or starting over.
    rerender(<FrameSurface frame={{ ...baseFrame, narration: beat }} />);
    const afterHandoff = screen.getByText(/Steel rings/, { exact: false }).textContent ?? "";
    expect(afterHandoff.replace("▌", "").length).toBeGreaterThanOrEqual(
      partial.replace("▌", "").length
    );
    expect(afterHandoff.replace("▌", "").length).toBeLessThan(beat.length);

    act(() => {
      vi.advanceTimersByTime(24 * Math.ceil(beat.length / 4) + 100);
    });
    expect(screen.getByText(beat, { exact: false })).toBeDefined();
  });

  it("does not retype when the settled narration differs from the stream only in whitespace", () => {
    // The stream keeps a step's trailing whitespace; the persisted
    // narration is trimmed. They are the same prose, so the reveal must
    // carry on rather than start over. A strict startsWith would read the
    // trimmed text as a new beat and type the whole thing a second time.
    vi.useFakeTimers();
    const prose = "The lantern gutters, and the tunnel breathes out cold air.";
    const { rerender } = render(
      <FrameSurface frame={baseFrame} busy streamingText={`${prose}  \n`} />
    );

    act(() => {
      vi.advanceTimersByTime(24 * 6);
    });
    const beforeHandoff = (screen.getByText(/The lantern/, { exact: false }).textContent ?? "")
      .replace("▌", "")
      .trimEnd();
    expect(beforeHandoff.length).toBeGreaterThan(0);
    expect(beforeHandoff.length).toBeLessThan(prose.length);

    rerender(<FrameSurface frame={{ ...baseFrame, narration: prose }} />);
    const afterHandoff = (screen.getByText(/The lantern/, { exact: false }).textContent ?? "")
      .replace("▌", "")
      .trimEnd();
    // Kept its place: not reset to the start, not snapped to the end.
    expect(afterHandoff.length).toBeGreaterThanOrEqual(beforeHandoff.length);
    expect(afterHandoff.length).toBeLessThan(prose.length);
  });

  it("echoes the pending player line as a dim '>' prompt", () => {
    render(
      <FrameSurface frame={baseFrame} busy instantNarration pendingPlayerLine="press the attack" />
    );
    expect(screen.getByText(/> press the attack/, { exact: false })).toBeDefined();
  });

  it("readOnly hides the parser input and shows the viewing banner", () => {
    render(<FrameSurface frame={baseFrame} readOnly instantNarration />);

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
    render(<FrameSurface frame={baseFrame} readOnly instantNarration turnNav={turnNav} />);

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
    render(<FrameSurface frame={baseFrame} instantNarration turnNav={turnNav} />);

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

describe("FrameSurface — thinking pips across the whole turn (#863 Phase 1)", () => {
  const pips = () => screen.queryByText("THE GM CONSIDERS YOUR MOVE");
  /** Long enough for the typewriter to finish revealing `text`. */
  const revealMs = (text: string) => 24 * Math.ceil(text.length / 4) + 100;

  it("(a) shows the pips and the player's echo the moment the turn goes busy", () => {
    vi.useFakeTimers();
    render(
      <FrameSurface frame={baseFrame} busy instantNarration pendingPlayerLine="pick the lock" />
    );
    expect(pips()).not.toBeNull();
    expect(screen.getByText(/> pick the lock/, { exact: false })).toBeDefined();
  });

  it("(b) hides the pips while prose is arriving", () => {
    vi.useFakeTimers();
    const first = "The tumblers give";
    const { rerender } = render(
      <FrameSurface frame={baseFrame} busy streamingText={first} pendingPlayerLine="pick it" />
    );
    expect(pips()).toBeNull();

    // A new chunk inside the idle window keeps them hidden.
    act(() => {
      vi.advanceTimersByTime(STREAM_IDLE_MS - 100);
    });
    const more = `${first} one by one`;
    rerender(
      <FrameSurface frame={baseFrame} busy streamingText={more} pendingPlayerLine="pick it" />
    );
    expect(pips()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(STREAM_IDLE_MS - 100);
    });
    rerender(
      <FrameSurface
        frame={baseFrame}
        busy
        streamingText={`${more}, and`}
        pendingPlayerLine="pick it"
      />
    );
    expect(pips()).toBeNull();
  });

  it("(c) brings the pips back once the stream goes quiet while the turn still runs", () => {
    vi.useFakeTimers();
    const beat = "The lock clicks open.";
    const { rerender } = render(<FrameSurface frame={baseFrame} busy streamingText={beat} />);
    expect(pips()).toBeNull();

    // The GM is in a tool step between beats: nothing new arrives.
    act(() => {
      vi.advanceTimersByTime(Math.max(STREAM_IDLE_MS, revealMs(beat)) + 50);
    });
    expect(pips()).not.toBeNull();
    // The streamed prose stays on screen beside them.
    expect(screen.getByText(/The lock clicks open\./, { exact: false })).toBeDefined();

    // The next beat's prose hides them again, at once.
    rerender(
      <FrameSurface frame={baseFrame} busy streamingText={`${beat} A guard turns the corner.`} />
    );
    expect(pips()).toBeNull();
  });

  it("(d) shows no pips once the turn is no longer busy", () => {
    vi.useFakeTimers();
    const beat = "The lock clicks open.";
    const { rerender } = render(<FrameSurface frame={baseFrame} busy streamingText={beat} />);
    rerender(<FrameSurface frame={{ ...baseFrame, narration: beat }} />);
    act(() => {
      vi.advanceTimersByTime(Math.max(STREAM_IDLE_MS, revealMs(beat)) + 50);
    });
    expect(pips()).toBeNull();

    rerender(<FrameSurface frame={baseFrame} busy={false} instantNarration />);
    expect(pips()).toBeNull();
  });
});

describe("FrameSurface — scene viewport", () => {
  it("renders the art as the viewport, with location/time/turn overlaid on it", () => {
    const withArt: GameFrame = {
      ...baseFrame,
      image: {
        url: "/api/media/world/pack/stair.png",
        status: "ready",
        caption: "A flooded stair",
      },
      time: { day: 3, hour: 22, minute: 30, formatted: "Day 3, 22:30" },
    };
    render(<FrameSurface frame={withArt} instantNarration />);

    const art = screen.getByAltText("A flooded stair") as HTMLImageElement;
    expect(art.getAttribute("src")).toBe("/api/media/world/pack/stair.png");
    // Location and turn are drawn on the art, not in panel chrome.
    expect(screen.getAllByText("Port Miriam").length).toBeGreaterThan(0);
    expect(screen.getByText(`TURN ${withArt.turn}`, { exact: false })).toBeDefined();
  });

  it("shows the pending pulse rather than waiting on art", () => {
    const pending: GameFrame = { ...baseFrame, image: { url: null, status: "pending" } };
    render(<FrameSurface frame={pending} instantNarration />);

    expect(screen.getByText(/CONJURING/)).toBeDefined();
    // Narration never waits on the image.
    expect(screen.getByText(/The fog rolls in off the harbor/, { exact: false })).toBeDefined();
  });

  it("retries a broken image once, then shows a recoverable fallback without hiding narration", () => {
    const withBrokenArt: GameFrame = {
      ...baseFrame,
      image: { url: "/missing.png", status: "ready", caption: "Missing harbor" },
    };
    render(<FrameSurface frame={withBrokenArt} instantNarration />);

    fireEvent.error(screen.getByAltText("Missing harbor"));
    expect(screen.getByAltText("Missing harbor").getAttribute("src")).toBe(
      "/missing.png?scene_retry=1"
    );

    fireEvent.error(screen.getByAltText("Missing harbor"));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("SCENE SIGNAL LOST");
    expect(screen.getByText(/The fog rolls in off the harbor/, { exact: false })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "RETRY IMAGE" }));
    expect(screen.getByAltText("Missing harbor").getAttribute("src")).toBe(
      "/missing.png?scene_retry=2"
    );
  });

  it("gives a later frame with the same scene URL a fresh bounded attempt", () => {
    const broken: GameFrame = { ...baseFrame, image: { url: "/shared.png", status: "ready" } };
    const { rerender } = render(<FrameSurface frame={broken} instantNarration />);
    fireEvent.error(screen.getByRole("img"));
    fireEvent.error(screen.getByRole("img"));
    expect(screen.queryByRole("img")).toBeNull();

    rerender(<FrameSurface frame={{ ...broken, id: "next-frame", turn: 3 }} instantNarration />);
    expect(screen.getByRole("img").getAttribute("src")).toBe("/shared.png");
  });

  it("collapses the viewport with no art but keeps location and turn visible", () => {
    // baseFrame is status:"none". The location/turn line normally lives on
    // the art — it must move into the narration panel, not vanish with it.
    render(<FrameSurface frame={baseFrame} instantNarration />);

    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText(/CONJURING/)).toBeNull();
    expect(screen.getAllByText("Port Miriam").length).toBeGreaterThan(0);
    expect(screen.getByText(`TURN ${baseFrame.turn}`, { exact: false })).toBeDefined();
  });
});

describe("FrameSurface — the roll docks above the action bar (KJ playtest 2026-11-28)", () => {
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
  const strip = () => screen.getByRole("status", { name: /^FAIL/ });
  const narration = () => screen.getByRole("region", { name: "Narration" });
  /** The action-bar container: the parser input's dock. */
  const actionBar = () =>
    screen.getByPlaceholderText("what do you do?").closest(".md\\:row-start-2") as HTMLElement;
  const withArt: GameFrame = {
    ...resolvedFrame,
    image: { url: "https://example.test/scene.png", status: "ready" },
  };

  for (const [label, frame] of [
    ["without scene art", resolvedFrame],
    ["with scene art", withArt],
  ] as const) {
    it(`renders the RollStrip in the action bar, not the narration frame — ${label}`, () => {
      render(<FrameSurface frame={frame} instantNarration />);
      const roll = strip();
      expect(roll.getAttribute("data-tier")).toBe("failure");
      expect(actionBar()).not.toBeNull();
      expect(actionBar().contains(roll)).toBe(true);
      expect(narration().contains(roll)).toBe(false);
      expect(screen.getByText("WIT · DC 14")).toBeDefined();
      expect(screen.getByText("controlled")).toBeDefined();
      // The prose's first line is the narration frame's — no card above it.
      expect(narration().querySelector("[data-tier]")).toBeNull();
      expect(narration().textContent).toContain("The fog rolls in off the harbor");
    });
  }

  it("with no art the narration frame's first child is the header, not the roll", () => {
    render(<FrameSurface frame={resolvedFrame} instantNarration />);
    const first = narration().firstElementChild as HTMLElement;
    expect(first.contains(strip())).toBe(false);
    expect(first.textContent).toContain("Port Miriam");
  });

  it("the multi-line OutcomeCard is gone from the surface", () => {
    render(<FrameSurface frame={resolvedFrame} instantNarration />);
    expect(screen.queryByText("OFFER HARD BARGAIN")).toBeNull();
    expect(screen.queryByText(/Trust is gone/)).toBeNull();
    expect(screen.queryByText(resolvedFrame.resolution!.summary, { selector: "p" })).toBeNull();
  });

  it("the ParserInput renders below the strip", () => {
    render(<FrameSurface frame={resolvedFrame} instantNarration />);
    const input = screen.getByPlaceholderText("what do you do?");
    expect(strip().compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("the read-only strip renders below the roll on a past turn", () => {
    render(<FrameSurface frame={resolvedFrame} readOnly instantNarration />);
    const viewing = screen.getByText(/VIEWING TURN 2/);
    expect(viewing.parentElement?.contains(strip())).toBe(true);
    expect(
      strip().compareDocumentPosition(viewing) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("tumbles the die only on the latest turn (#998)", () => {
    const nav = (canNext: boolean): FrameTurnNav => ({
      current: canNext ? 2 : 3,
      total: 3,
      canPrev: true,
      canNext,
      onPrev: () => {},
      onNext: () => {},
    });
    const die = () => screen.getByRole("img", { hidden: true, name: "d20 rolled 4" });

    const { unmount } = render(<FrameSurface frame={resolvedFrame} instantNarration />);
    expect(die().getAttribute("data-tumbling")).toBe("true");
    unmount();

    const live = render(
      <FrameSurface frame={resolvedFrame} instantNarration turnNav={nav(false)} />
    );
    expect(die().getAttribute("data-tumbling")).toBe("true");
    live.unmount();

    render(<FrameSurface frame={resolvedFrame} readOnly instantNarration turnNav={nav(true)} />);
    expect(die().getAttribute("data-tumbling")).toBe("false");
  });

  it("hides the strip while streaming and omits it for dice-less frames", () => {
    const { unmount } = render(
      <FrameSurface frame={resolvedFrame} busy streamingText="The GM is typing" />
    );
    expect(screen.queryByRole("status", { name: /^FAIL/ })).toBeNull();
    unmount();

    const { container } = render(<FrameSurface frame={baseFrame} instantNarration />);
    expect(container.querySelector("[data-tier]")).toBeNull();
  });

  it("prices the world's resist cost on the strip when the harm is resistable (#804, #578)", () => {
    const frame: GameFrame = {
      ...resolvedFrame,
      resolution: { ...resolvedFrame.resolution!, resistable: { severity: "2 harm — hook" } },
      stressCosts: { ...defaultCosts, resist: { min: 2, max: 2 } },
    };
    render(<FrameSurface frame={frame} instantNarration />);
    expect(screen.getByTestId("roll-strip-resist").textContent).toContain("RESIST · 2 stress");
  });

  it("prices no resist when nothing is resistable — a clean success or an unharmed failure", () => {
    const success: GameFrame = {
      ...resolvedFrame,
      resolution: {
        ...resolvedFrame.resolution!,
        tier: "success",
        summary: "Marlowe succeeded at WIT",
        roll: { natural: 17, total: 19, margin: 5 },
        gmMoves: [],
        clocksTicked: [],
        pushAvailable: false,
      },
      stressCosts: defaultCosts,
    };
    const { unmount } = render(<FrameSurface frame={success} instantNarration />);
    expect(screen.getByRole("status", { name: /^SUCCESS/ })).toBeTruthy();
    expect(screen.queryByTestId("roll-strip-resist")).toBeNull();
    unmount();

    render(
      <FrameSurface frame={{ ...resolvedFrame, stressCosts: defaultCosts }} instantNarration />
    );
    expect(strip()).toBeTruthy();
    expect(screen.queryByTestId("roll-strip-resist")).toBeNull();
  });

  it("gates the resist price on the latest outcome beat's resistable", () => {
    const outcome = (resistable: boolean): GameFrame => ({
      ...resolvedFrame,
      beatKind: "outcome",
      stressCosts: defaultCosts,
      resolution: {
        ...resolvedFrame.resolution!,
        ...(resistable ? { resistable: { severity: "2 harm — hook" } } : {}),
      },
    });
    const { unmount } = render(
      <FrameSurface frame={baseFrame} beats={[outcome(false)]} instantNarration />
    );
    expect(screen.queryByTestId("roll-strip-resist")).toBeNull();
    unmount();

    render(<FrameSurface frame={baseFrame} beats={[outcome(true)]} instantNarration />);
    expect(screen.getByTestId("roll-strip-resist")).toBeTruthy();
  });

  it("hands the WorldPanel only the visible clocks the docked roll ticked (#1259)", () => {
    const leak = {
      id: "clock:leak",
      name: "The Leak Spreads",
      segments: 3,
      filled: 2,
      type: "countdown" as const,
      paused: false,
      playerVisible: true,
    };
    const tide = { ...leak, id: "clock:tide", name: "The Tide", filled: 1 };
    const frame: GameFrame = {
      ...resolvedFrame,
      clocks: [leak, tide],
      resolution: {
        ...resolvedFrame.resolution!,
        clocksTicked: [
          ...resolvedFrame.resolution!.clocksTicked,
          // A hidden tick never animates a row, even one sharing an id.
          { clockId: "clock:tide", name: "▓▓▓▓▓", hidden: true, reachedDoom: false },
        ],
      },
    };
    render(<FrameSurface frame={frame} instantNarration />);
    const leakRow = screen.getByTestId("clock-row-clock:leak");
    expect(leakRow.dataset.phase).toBe("fill");
    expect(leakRow.dataset.filled).toBe("1");
    expect(screen.getByTestId("clock-row-clock:tide").dataset.phase).toBe("settled");
  });

  it("plays no tick on a read-only past turn", () => {
    const leak = {
      id: "clock:leak",
      name: "The Leak Spreads",
      segments: 3,
      filled: 2,
      type: "countdown" as const,
      paused: false,
      playerVisible: true,
    };
    render(<FrameSurface frame={{ ...resolvedFrame, clocks: [leak] }} instantNarration readOnly />);
    expect(screen.getByTestId("clock-row-clock:leak").dataset.phase).toBe("settled");
  });

  it("leaks nothing of a hidden clock tick", () => {
    const frame: GameFrame = {
      ...resolvedFrame,
      resolution: {
        ...resolvedFrame.resolution!,
        clocksTicked: [
          { clockId: "clock:secret", name: "▓▓▓▓▓", hidden: true, reachedDoom: false },
        ],
      },
    };
    render(<FrameSurface frame={frame} instantNarration />);
    expect(screen.queryByText(/▓▓▓▓▓/)).toBeNull();
  });
});

describe("FrameSurface — standing affordances and chrome (#579, #580)", () => {
  const withPc = (
    stress: { current: number; max: number },
    extra: Partial<GameFrame> = {},
    trauma: Array<{ id: string; name: string; description: string; acquiredAt: string }> = []
  ): GameFrame =>
    ({
      ...baseFrame,
      party: [
        {
          id: "char:pc",
          name: "Marlowe Kane",
          hp: 7,
          maxHp: 7,
          conditions: [],
          isPlayer: true,
          stress,
          ...(trauma.length > 0 ? { trauma } : {}),
        },
      ],
      ...extra,
    }) as unknown as GameFrame;

  it("offers FLASHBACK when the PC can afford it — it is never reachable from free text alone", () => {
    render(<FrameSurface frame={withPc({ current: 3, max: 9 })} instantNarration />);
    expect(screen.getByText("Flashback")).toBeDefined();
  });

  it("withholds FLASHBACK when the stress cost cannot be paid", () => {
    render(<FrameSurface frame={withPc({ current: 8, max: 9 })} instantNarration />);
    expect(screen.queryByText("Flashback")).toBeNull();
  });

  /** A party led by a companion — the chip must price the isPlayer member (#878). */
  const withCompanionFirst = (
    companionStress: { current: number; max: number },
    playerStress: { current: number; max: number }
  ): GameFrame => ({
    ...baseFrame,
    party: [
      {
        id: "char:companion",
        name: "Brakka",
        hp: 9,
        maxHp: 9,
        conditions: [],
        isPlayer: false,
        stress: companionStress,
      },
      {
        id: "char:pc",
        name: "Marlowe Kane",
        hp: 7,
        maxHp: 7,
        conditions: [],
        isPlayer: true,
        stress: playerStress,
      },
    ],
  });

  it("prices FLASHBACK against the player, not whoever leads the party (#878)", () => {
    // The companion at 8/9 can't pay the 2-stress cost; the player at 0/9 can.
    render(
      <FrameSurface
        frame={withCompanionFirst({ current: 8, max: 9 }, { current: 0, max: 9 })}
        instantNarration
      />
    );
    expect(screen.getByText("Flashback")).toBeDefined();
  });

  it("withholds FLASHBACK when the player can't pay, even if a companion could (#878)", () => {
    render(
      <FrameSurface
        frame={withCompanionFirst({ current: 0, max: 9 }, { current: 8, max: 9 })}
        instantNarration
      />
    );
    expect(screen.queryByText("Flashback")).toBeNull();
  });

  it("withholds FLASHBACK when no party member is the player (#878)", () => {
    const frame: GameFrame = {
      ...baseFrame,
      party: [
        {
          id: "char:companion",
          name: "Brakka",
          hp: 9,
          maxHp: 9,
          conditions: [],
          isPlayer: false,
          stress: { current: 0, max: 9 },
        },
      ],
    };
    render(<FrameSurface frame={frame} instantNarration />);
    expect(screen.queryByText("Flashback")).toBeNull();
  });

  it("withholds FLASHBACK outside exploration — mid-combat it reads as an escape hatch", () => {
    render(
      <FrameSurface
        frame={withPc({ current: 0, max: 9 }, { sceneType: "combat" })}
        instantNarration
      />
    );
    expect(screen.queryByText("Flashback")).toBeNull();
  });

  it("withholds FLASHBACK on a past turn — you cannot act from history", () => {
    render(<FrameSurface frame={withPc({ current: 0, max: 9 })} readOnly instantNarration />);
    expect(screen.queryByText("Flashback")).toBeNull();
  });

  it("marks a clock one stage from doom so it reads between turns", () => {
    const frame = withPc(
      { current: 0, max: 9 },
      {
        clocks: [
          {
            id: "c1",
            name: "The Leak Spreads",
            segments: 4,
            filled: 3,
            type: "countdown",
            paused: false,
            playerVisible: true,
          },
          {
            id: "c2",
            name: "Lantern Oil",
            segments: 6,
            filled: 1,
            type: "countdown",
            paused: false,
            playerVisible: true,
          },
        ] as GameFrame["clocks"],
      }
    );
    render(<FrameSurface frame={frame} instantNarration />);

    // Only the near-doom clock carries the standing danger cue.
    expect(screen.getByText(/one stage left/i)).toBeDefined();
    expect(screen.queryAllByText(/one stage left/i)).toHaveLength(1);
  });

  it("renders trauma as named scar pips rather than a bare count", () => {
    const frame = withPc({ current: 2, max: 9 }, {}, [
      { id: "t1", name: "Haunted", description: "", acquiredAt: "" },
    ]);
    render(<FrameSurface frame={frame} instantNarration />);

    expect(screen.getByRole("group", { name: "Trauma: Haunted" })).toBeDefined();
    expect(screen.getByRole("img", { name: "Trauma: Haunted" }).tabIndex).toBe(0);
    expect(screen.queryByText("1✖")).toBeNull();
  });
});

describe("FrameSurface — beats and decisions (#863 Phase 1)", () => {
  const outcomeBeat = (id: string, natural: number, summary: string): GameFrame => ({
    ...baseFrame,
    id,
    beatKind: "outcome",
    narration: "",
    resolution: {
      tier: "success",
      summary,
      testLabel: "MIGHT · DC 10",
      roll: { natural, total: natural + 2, margin: natural - 8 },
      position: "risky",
      effect: "standard",
      gmMoves: [],
      clocksTicked: [],
      pushAvailable: false,
    },
  });
  const beats: GameFrame[] = [
    outcomeBeat("beat-1", 14, "The lantern holds."),
    outcomeBeat("beat-2", 17, "The grate gives."),
    {
      ...baseFrame,
      id: "beat-3",
      beatKind: "narration",
      narration: "Iron screams, then gives way to black water.",
    },
  ];
  // The settled frame carries its own resolution: with beats the strip
  // docks the latest outcome beat's roll instead.
  const settled: GameFrame = {
    ...baseFrame,
    narration: beats[2].narration,
    resolution: {
      ...beats[0].resolution!,
      roll: { natural: 3, total: 5, margin: -5 },
      tier: "failure",
    },
  };
  const dice = () => screen.queryAllByRole("img", { hidden: true, name: /^d20 rolled/ });

  it("stacks the beats in order and docks only the latest outcome beat's roll, not frame.resolution", () => {
    const { container } = render(<FrameSurface frame={settled} beats={beats} />);
    expect(dice().map((d) => d.getAttribute("aria-label"))).toEqual(["d20 rolled 17"]);
    const narration = screen.getByRole("region", { name: "Narration" });
    expect(narration.contains(dice()[0])).toBe(false);
    const roll = screen.getByRole("status", { name: "SUCCESS. The grate gives." });
    expect(roll.closest(".md\\:row-start-2")).not.toBeNull();
    const items = Array.from(container.querySelectorAll("li[data-beat-kind]"));
    expect(items.map((li) => li.getAttribute("data-beat-kind"))).toEqual([
      "outcome",
      "outcome",
      "narration",
    ]);
    // Outcome beats draw nothing in the reel.
    expect(items[0].textContent).toBe("");
    expect(items[1].textContent).toBe("");
    expect(items[2].textContent).toContain("Iron screams, then gives way to black water.");
    // The prose renders once — the reel's, not the old paragraph's too (the
    // reel's sr-only live region is a div, so `p` scopes it out).
    expect(
      screen.getAllByText("Iron screams, then gives way to black water.", { selector: "p" })
    ).toHaveLength(1);
  });

  it("passes streaming text through to the reel, under the committed beats", () => {
    const { container } = render(
      <FrameSurface
        frame={settled}
        beats={beats.slice(0, 2)}
        busy
        streamingText="Iron screams"
        pendingPlayerLine="Pry the grate"
      />
    );
    // The strip waits out the stream.
    expect(dice()).toHaveLength(0);
    expect(container.querySelector("[data-streaming]")?.textContent).toContain("Iron screams");
    expect(screen.getByText(/> Pry the grate/)).toBeDefined();
  });

  it("an empty beats array renders as today", () => {
    render(<FrameSurface frame={settled} beats={[]} instantNarration />);
    expect(dice().map((d) => d.getAttribute("aria-label"))).toEqual(["d20 rolled 3"]);
    expect(screen.getByText(beats[2].narration)).toBeDefined();
  });

  it("docks a decision in the action bar, drops the parser and locks the status column", () => {
    const { container } = render(
      <FrameSurface
        frame={withStress(baseFrame)}
        instantNarration
        beats={beats}
        decision={<div data-testid="decision">Push yourself?</div>}
      />
    );
    expect(screen.getByTestId("decision")).toBeDefined();
    // The roll docks above the decision, in the same action-bar container.
    const roll = screen.getByRole("status", { name: "SUCCESS. The grate gives." });
    expect(roll.parentElement?.contains(screen.getByTestId("decision"))).toBe(true);
    expect(
      roll.compareDocumentPosition(screen.getByTestId("decision")) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(screen.queryByPlaceholderText("what do you do?")).toBeNull();
    expect(screen.queryByText("Flashback")).toBeNull();
    expect(
      screen.getByRole("complementary", { name: "Party and world status" }).hasAttribute("inert")
    ).toBe(true);
    // The decision itself stays interactive.
    expect(screen.getByTestId("decision").closest("[inert]")).toBeNull();
    expect(container.querySelectorAll("[inert]")).toHaveLength(1);
  });

  it("keeps the narration scrollable and focusable while a decision is open (#1100)", () => {
    render(
      <FrameSurface
        frame={baseFrame}
        instantNarration
        beats={beats}
        decision={<div data-testid="decision">Push yourself?</div>}
      />
    );
    const narration = screen.getByRole("region", { name: "Narration" });
    // Not inside any inert subtree: wheel and touch scrolling hit-test it.
    expect(narration.closest("[inert]")).toBeNull();
    expect(
      screen
        .getByText("Iron screams, then gives way to black water.", { selector: "p" })
        .closest("[inert]")
    ).toBeNull();
    expect(narration.className).toContain("overflow-y-auto");
    // Focusable, so the keyboard can scroll it.
    expect(narration.tabIndex).toBe(0);
    narration.focus();
    expect(document.activeElement).toBe(narration);
  });

  it("locks the play column's state-changing controls while a decision is open", () => {
    const onTargetEnemy = vi.fn();
    const onSelectDialogueResponse = vi.fn();
    const onSelectRestOption = vi.fn();
    const turnNav = {
      current: 2,
      total: 3,
      canPrev: true,
      canNext: true,
      onPrev: vi.fn(),
      onNext: vi.fn(),
    };
    const decision = <div data-testid="decision">Push yourself?</div>;
    const combat: GameFrame = {
      ...baseFrame,
      sceneType: "combat",
      combat: {
        round: 1,
        enemies: [
          {
            id: "enf",
            name: "Enforcer",
            hp: 5,
            maxHp: 5,
            tier: "standard",
            conditions: [],
            portraitUrl: null,
          },
        ],
        initiative: [],
      },
    };
    const { rerender } = render(
      <FrameSurface
        frame={combat}
        instantNarration
        turnNav={turnNav}
        onTargetEnemy={onTargetEnemy}
        decision={decision}
      />
    );
    // The parser input (the action bar) is replaced by the decision.
    expect(screen.queryByPlaceholderText(/what do you do|pick a target/)).toBeNull();
    // Turn paging is disabled.
    expect(screen.getByRole("button", { name: "Previous turn" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "Next turn" })).toHaveProperty("disabled", true);
    // Targeting is disabled.
    const target = screen.getByText("Enforcer").closest("button");
    expect(target).not.toBeNull();
    expect(target).toHaveProperty("disabled", true);
    fireEvent.click(target!);
    expect(onTargetEnemy).not.toHaveBeenCalled();

    rerender(
      <FrameSurface
        frame={{
          ...baseFrame,
          sceneType: "dialogue",
          dialogue: {
            npcName: "Harbormaster",
            npcPortraitUrl: null,
            text: "State your business.",
            responses: [{ id: "r1", text: "Just passing through." }],
          },
        }}
        instantNarration
        onSelectDialogueResponse={onSelectDialogueResponse}
        decision={decision}
      />
    );
    // Skip the NPC line's typewriter so the responses render.
    fireEvent.click(screen.getByText("Harbormaster"));
    const reply = screen.getByText("Just passing through.").closest("button");
    expect(reply).toHaveProperty("disabled", true);
    fireEvent.click(reply!);
    expect(onSelectDialogueResponse).not.toHaveBeenCalled();

    rerender(
      <FrameSurface
        frame={{
          ...baseFrame,
          sceneType: "rest",
          rest: {
            haven: "The Salt Cellar",
            options: [{ id: "short", label: "Short rest", cost: "", effect: "" }],
          },
        }}
        instantNarration
        onSelectRestOption={onSelectRestOption}
        decision={decision}
      />
    );
    const rest = screen.getByText("Short rest").closest("button");
    expect(rest).toHaveProperty("disabled", true);
    fireEvent.click(rest!);
    expect(onSelectRestOption).not.toHaveBeenCalled();
  });

  it("without a decision nothing is inert and the parser is back", () => {
    const { container } = render(<FrameSurface frame={baseFrame} instantNarration />);
    expect(screen.getByPlaceholderText("what do you do?")).toBeDefined();
    expect(container.querySelectorAll("[inert]")).toHaveLength(0);
  });

  it("ignores the decision on a read-only past turn", () => {
    const { container } = render(
      <FrameSurface
        frame={baseFrame}
        readOnly
        instantNarration
        decision={<div data-testid="decision">Push yourself?</div>}
      />
    );
    expect(screen.queryByTestId("decision")).toBeNull();
    expect(screen.getByText(/VIEWING TURN 2/)).toBeDefined();
    expect(container.querySelectorAll("[inert]")).toHaveLength(0);
  });

  it("arrow keys don't page turns while a decision is open", () => {
    const onPrev = vi.fn();
    render(
      <FrameSurface
        frame={baseFrame}
        instantNarration
        turnNav={{ current: 2, total: 2, canPrev: true, canNext: false, onPrev, onNext: () => {} }}
        decision={<div>Push yourself?</div>}
      />
    );
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(onPrev).not.toHaveBeenCalled();
  });
});

describe("FrameSurface's clock reveal (#579)", () => {
  const revealFrame: GameFrame = {
    ...baseFrame,
    clocks: [
      {
        id: "c1",
        name: "Cult Ritual",
        segments: 6,
        filled: 3,
        type: "countdown",
        doom: "The bell finishes its song",
        paused: false,
        playerVisible: true,
      },
    ],
    revealedClockIds: ["c1"],
  };
  const phase = () => screen.getByTestId("clock-row-c1").dataset.phase;

  it("stages the reveal on the live turn", () => {
    render(<FrameSurface frame={revealFrame} instantNarration />);
    expect(phase()).toBe("slide");
  });

  it("shows the revealed clock settled on a read-only past turn", () => {
    render(<FrameSurface frame={revealFrame} instantNarration readOnly />);
    expect(phase()).toBe("settled");
  });

  it("shows the revealed clock settled while a beat is focused for history paging", () => {
    render(<FrameSurface frame={revealFrame} instantNarration focusedBeat={0} />);
    expect(phase()).toBe("settled");
  });
});
