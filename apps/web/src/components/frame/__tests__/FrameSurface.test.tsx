// @vitest-environment jsdom
/**
 * FrameSurface — the scene band over the turn log (#1291 M1.3).
 *
 * - Layout: SceneHud on the scene band, TurnLog below, the action bar at
 *   the bottom; no Party/World column, no docked roll strip, no turn paging.
 * - The band always holds its space: pending, failed and absent art (no
 *   image provider at all) show the quiet placeholder, never an error and
 *   never a collapsed plate row.
 * - The log is `toLogBlocks(frames, { pendingPlayerLine })`, with effects
 *   only on blocks that land while the surface is mounted.
 * - Kept from the old surface: whitespace-only streams stay out, the
 *   thinking pips, the standing Flashback chip, decisions docking in the
 *   action bar, read-only frames.
 * - The open decision answers in the log through `onDecide` (#1291 M2.1b).
 */
import React from "react";
import { render, screen, cleanup, act, fireEvent, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  FrameAwaiting,
  FrameResolution,
  FrameStressCosts,
  GameFrame,
} from "@mythxengine/types";
import { FrameSurface, STREAM_IDLE_MS } from "../FrameSurface";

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
      portraitUrl: null,
      stress: { current: 0, max: 9 },
    },
  ],
});

const resolution: FrameResolution = {
  tier: "failure",
  summary: "Marlowe failed at WIT (hard, controlled)",
  testLabel: "WIT · DC 14",
  roll: { natural: 4, total: 8, margin: -6 },
  position: "controlled",
  effect: "great",
  gmMoves: [{ id: "offer_hard_bargain", label: "OFFER HARD BARGAIN" }],
  clocksTicked: [],
  pushAvailable: true,
};

/** A turn's outcome beat — the log draws its roll as the outcome card. */
const outcomeBeat = (turn = 2, id = `outcome-${turn}`): GameFrame => ({
  ...baseFrame,
  id,
  turn,
  beatKind: "outcome",
  narration: "",
  resolution,
});

const withArt: GameFrame = {
  ...baseFrame,
  image: { url: "/api/media/world/pack/stair.png", status: "ready", caption: "A flooded stair" },
  time: { day: 3, hour: 22, minute: 30, formatted: "Day 3, 22:30" },
};

function stubReducedMotion(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? matches : false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }))
  );
}

const log = () => screen.getByRole("log", { name: "Story so far" });
const sceneBand = (c: HTMLElement) => c.querySelector('[data-band="scene"]') as HTMLElement | null;
const plateRow = (c: HTMLElement) => c.querySelector('[data-band="plates"]') as HTMLElement | null;
const pips = () => screen.queryByText("THE GM CONSIDERS YOUR MOVE");
/** Long enough for a progressive reveal to finish `text`. */
const revealMs = (text: string) => 24 * Math.ceil(text.length / 4) + 100;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("FrameSurface — scene over chat (#1291 M1.3)", () => {
  it("renders SceneHud on the scene band and the TurnLog below it, with no side column or roll strip", () => {
    const { container } = render(<FrameSurface frame={withStress(withArt)} />);
    const band = sceneBand(container)!;
    const hud = within(band).getByTestId("scene-hud");
    expect(within(hud).getByText("Port Miriam")).toBeDefined();
    expect(within(hud).getByText("Day 3, 22:30")).toBeDefined();
    expect(within(hud).getByText("Marlowe")).toBeDefined();
    // The log follows the band; the prose is in it.
    expect(band.compareDocumentPosition(log()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(log()).getByText(/The fog rolls in off the harbor/)).toBeDefined();
    // The Party/World column and the old narration frame are gone.
    expect(screen.queryByRole("complementary", { name: "Party and world status" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Narration" })).toBeNull();
    expect(screen.queryByText("PARTY")).toBeNull();
  });

  it("puts nothing on the art but the HUD — no turn counter, no paging", () => {
    const { container } = render(<FrameSurface frame={withArt} />);
    expect(screen.queryByText(/TURN 2/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Previous turn" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Next turn" })).toBeNull();
    const band = sceneBand(container)!;
    // The art and the HUD overlay — nothing else.
    expect(
      Array.from(band.children).map(
        (c) => c.getAttribute("data-art") ?? c.getAttribute("data-testid")
      )
    ).toEqual(["ready", "scene-hud"]);
  });

  it("draws the roll as an outcome card in the log, never docked by the action bar", () => {
    render(<FrameSurface frame={baseFrame} beats={[outcomeBeat(), baseFrame]} />);
    const card = screen.getByRole("status", { name: /^FAIL/ });
    expect(log().contains(card)).toBe(true);
    const input = screen.getByPlaceholderText("what do you do?");
    expect(input.closest('[role="log"]')).toBeNull();
    expect(card.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // No docked strip outside the log.
    expect(screen.getAllByTestId("roll-card")).toHaveLength(1);
  });
});

describe("FrameSurface — the scene band", () => {
  it("cover-crops ready art from the centre", () => {
    render(<FrameSurface frame={withArt} />);
    const art = screen.getByAltText("A flooded stair") as HTMLImageElement;
    expect(art.getAttribute("src")).toBe("/api/media/world/pack/stair.png");
    expect(art.className).toContain("object-cover");
    expect(art.className).toContain("object-center");
  });

  it("holds its full height with a pulsing placeholder while art is pending", () => {
    const pending: GameFrame = { ...baseFrame, image: { url: null, status: "pending" } };
    const { container } = render(<FrameSurface frame={pending} />);
    const band = sceneBand(container)!;
    expect(band.className).toContain("h-[40%]");
    expect(band.className).toContain("max-h-[360px]");
    const placeholder = band.querySelector('[data-art="pending"]') as HTMLElement;
    expect(placeholder.dataset.pulse).toBe("true");
    expect(plateRow(container)).toBeNull();
    // Narration never waits on the image.
    expect(within(log()).getByText(/The fog rolls in off the harbor/)).toBeDefined();
  });

  it("does not pulse the pending placeholder under reduced motion", () => {
    stubReducedMotion(true);
    const pending: GameFrame = { ...baseFrame, image: { url: null, status: "pending" } };
    const { container } = render(<FrameSurface frame={pending} />);
    const placeholder = container.querySelector('[data-art="pending"]') as HTMLElement;
    expect(placeholder.dataset.pulse).toBe("false");
    expect(placeholder.className).not.toContain("animate-pulse");
  });

  it("keeps the band at full height with the still placeholder when art that was coming settles to none", () => {
    // Art is configured (an earlier frame had some); this frame's failed.
    const failed: GameFrame = { ...baseFrame, id: "frame-3", turn: 3 };
    const { container } = render(<FrameSurface frame={failed} frames={[withArt, failed]} />);
    const band = sceneBand(container)!;
    expect(band.className).toContain("h-[40%]");
    const placeholder = band.querySelector('[data-art="failed"]') as HTMLElement;
    expect(placeholder.dataset.pulse).toBe("false");
    expect(within(band).getByTestId("scene-hud")).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(plateRow(container)).toBeNull();
  });

  it("keeps the band when a pending slot is patched to none in place", () => {
    // The page settles a slot whose art won't come by rewriting it to
    // `none` wherever the frame is held — no other frame remembers it.
    const pending: GameFrame = { ...baseFrame, image: { url: null, status: "pending" } };
    const { container, rerender } = render(<FrameSurface frame={pending} />);
    rerender(<FrameSurface frame={baseFrame} />);
    expect(sceneBand(container)).not.toBeNull();
    expect(container.querySelector('[data-art="failed"]')).not.toBeNull();
    expect(plateRow(container)).toBeNull();
  });

  it("holds the full band with the still placeholder and the HUD when no art exists anywhere (no image provider)", () => {
    // KJ playtest: with no image provider configured every frame ships
    // `none` and nothing in history ever carried art — the scene section
    // must still be there, never collapsed to a plate row.
    stubReducedMotion(true);
    const noArt: GameFrame = { ...withStress(baseFrame), time: withArt.time };
    const { container } = render(<FrameSurface frame={noArt} frames={[noArt]} />);
    const band = sceneBand(container)!;
    expect(band).not.toBeNull();
    expect(band.className).toContain("h-[40%]");
    expect(band.className).toContain("max-h-[360px]");
    const placeholder = band.querySelector('[data-art="failed"]') as HTMLElement;
    expect(placeholder).not.toBeNull();
    expect(placeholder.dataset.pulse).toBe("false");
    expect(placeholder.className).not.toContain("animate-pulse");
    expect(screen.queryByText(/conjuring/)).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    // The SceneHud sits on the band as usual: location, time, party.
    const hud = within(band).getByTestId("scene-hud");
    expect(within(hud).getByText("Port Miriam")).toBeDefined();
    expect(within(hud).getByText("Day 3, 22:30")).toBeDefined();
    expect(within(hud).getByText("Marlowe")).toBeDefined();
    expect(plateRow(container)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("retries a broken image once, then settles to the quiet placeholder — never an error", () => {
    const broken: GameFrame = {
      ...baseFrame,
      image: { url: "/missing.png", status: "ready", caption: "Missing harbor" },
    };
    const { container } = render(<FrameSurface frame={broken} />);

    fireEvent.error(screen.getByAltText("Missing harbor"));
    expect(screen.getByAltText("Missing harbor").getAttribute("src")).toBe(
      "/missing.png?scene_retry=1"
    );

    fireEvent.error(screen.getByAltText("Missing harbor"));
    expect(screen.queryByRole("img")).toBeNull();
    expect(sceneBand(container)).not.toBeNull();
    expect(container.querySelector('[data-art="failed"]')).not.toBeNull();
    expect(screen.queryByText(/SIGNAL LOST/)).toBeNull();
    expect(screen.queryByRole("button", { name: /RETRY/ })).toBeNull();
    expect(within(log()).getByText(/The fog rolls in off the harbor/)).toBeDefined();
  });

  it("shows no conjuring label on art that won't come", () => {
    const pending: GameFrame = { ...baseFrame, image: { url: null, status: "pending" } };
    const { container, rerender } = render(<FrameSurface frame={pending} />);
    expect(screen.getByText("conjuring…")).toBeDefined();
    // The slot settles to none: the still placeholder, unlabelled.
    rerender(<FrameSurface frame={baseFrame} />);
    const placeholder = container.querySelector('[data-art="failed"]') as HTMLElement;
    expect(placeholder).not.toBeNull();
    expect(placeholder.textContent).toBe("");
    expect(screen.queryByText(/conjuring/)).toBeNull();
  });

  it("keeps the same SceneHud when art lands on the frame — no remount, no replayed set pieces", () => {
    const leak = {
      id: "clock:leak",
      name: "The Leak Spreads",
      segments: 3,
      filled: 1,
      type: "countdown" as const,
      paused: false,
      playerVisible: true,
    };
    const pending: GameFrame = {
      ...baseFrame,
      clocks: [leak],
      revealedClockIds: [leak.id],
      image: { url: null, status: "pending" },
    };
    // The mounted frame is settled history; the pending one lands live.
    const { container, rerender } = render(
      <FrameSurface frame={{ ...baseFrame, id: "frame-1-test", turn: 1 }} />
    );
    rerender(<FrameSurface frame={pending} />);
    const hud = screen.getByTestId("scene-hud");
    const clock = screen.getByTestId("hud-clock-clock:leak");
    expect(clock.dataset.phase).toBe("slide");

    rerender(
      <FrameSurface
        frame={{ ...pending, image: { url: "/api/media/scene.png", status: "ready" } }}
      />
    );
    expect(container.querySelector('[data-art="ready"]')).not.toBeNull();
    expect(screen.getByTestId("scene-hud")).toBe(hud);
    expect(screen.getByTestId("hud-clock-clock:leak")).toBe(clock);

    // A new frame is a new HUD.
    rerender(<FrameSurface frame={{ ...pending, id: "frame-3-test", turn: 3 }} />);
    expect(screen.getByTestId("scene-hud")).not.toBe(hud);
  });

  describe("the HUD's set pieces (#1324)", () => {
    const leak = {
      id: "clock:leak",
      name: "The Leak Spreads",
      segments: 4,
      filled: 2,
      type: "countdown" as const,
      paused: false,
      playerVisible: true,
    };
    const revealing: GameFrame = {
      ...baseFrame,
      id: "frame-3-test",
      turn: 3,
      clocks: [leak],
      revealedClockIds: [leak.id],
    };
    const ticking: GameFrame = {
      ...baseFrame,
      id: "frame-3-test",
      turn: 3,
      clocks: [leak],
      resolution: {
        ...resolution,
        clocksTicked: [{ clockId: leak.id, name: leak.name, hidden: false, reachedDoom: false }],
      },
    };
    const phase = () => screen.getByTestId("hud-clock-clock:leak").dataset.phase;

    it("mounts a settled frame with its reveal and tick shown at once", () => {
      render(<FrameSurface frame={revealing} />);
      expect(phase()).toBe("settled");
      cleanup();
      render(<FrameSurface frame={ticking} />);
      expect(phase()).toBe("settled");
    });

    it("lands a frame the page marks already read (instantNarration) settled", () => {
      const { rerender } = render(<FrameSurface frame={baseFrame} instantNarration />);
      rerender(<FrameSurface frame={revealing} instantNarration />);
      expect(phase()).toBe("settled");
      // Clearing the flag for the next turn does not restage this frame's HUD.
      rerender(<FrameSurface frame={revealing} />);
      expect(phase()).toBe("settled");
    });
  });

  it("gives a later frame with the same scene URL a fresh bounded attempt", () => {
    const broken: GameFrame = { ...baseFrame, image: { url: "/shared.png", status: "ready" } };
    const { rerender } = render(<FrameSurface frame={broken} />);
    fireEvent.error(screen.getByRole("img"));
    fireEvent.error(screen.getByRole("img"));
    expect(screen.queryByRole("img")).toBeNull();

    rerender(<FrameSurface frame={{ ...broken, id: "next-frame", turn: 3 }} />);
    expect(screen.getByRole("img").getAttribute("src")).toBe("/shared.png");
  });
});

describe("FrameSurface — the turn log", () => {
  const turn = (n: number, narration: string, extra: Partial<GameFrame> = {}): GameFrame => ({
    ...baseFrame,
    id: `frame-${n}`,
    turn: n,
    narration,
    ...extra,
  });

  it("shows every turn it is given, past turns dimmed", () => {
    const t1 = turn(1, "The tide goes out.", { playerInput: "wait" });
    const t2 = turn(2, "A bell rings twice.", { playerInput: "listen" });
    const { container } = render(<FrameSurface frame={t2} frames={[t1, t2]} />);
    const sections = container.querySelectorAll("section[data-turn]");
    expect(Array.from(sections).map((s) => s.getAttribute("data-past"))).toEqual(["true", "false"]);
    expect(within(sections[0] as HTMLElement).getByText("The tide goes out.")).toBeDefined();
    expect(within(sections[1] as HTMLElement).getByText("A bell rings twice.")).toBeDefined();
    expect(screen.getByText("wait")).toBeDefined();
  });

  it("falls back to the beats, then the frame alone, when no frames are passed", () => {
    const outcome: GameFrame = {
      ...baseFrame,
      id: "b1",
      beatKind: "outcome",
      narration: "",
      resolution,
    };
    const prose: GameFrame = {
      ...baseFrame,
      id: "b2",
      beatKind: "narration",
      narration: "Water floods in.",
    };
    render(<FrameSurface frame={prose} beats={[outcome, prose]} />);
    expect(screen.getByRole("status", { name: /^FAIL/ })).toBeDefined();
    expect(within(log()).getByText("Water floods in.")).toBeDefined();
  });

  it("falls back to the beats, then the frame, when frames is empty", () => {
    const prose: GameFrame = { ...baseFrame, id: "b2", beatKind: "narration", narration: "Gulls." };
    const { rerender } = render(<FrameSurface frame={baseFrame} frames={[]} />);
    expect(within(log()).getByText(/The fog rolls in off the harbor/)).toBeDefined();
    rerender(<FrameSurface frame={prose} frames={[]} beats={[outcomeBeat(), prose]} />);
    expect(within(log()).getByText("Gulls.")).toBeDefined();
    expect(screen.getByRole("status", { name: /^FAIL/ })).toBeDefined();
  });

  it("adds the pending player line as the newest turn, with the stream under it", () => {
    vi.useFakeTimers();
    const { container } = render(
      <FrameSurface
        frame={baseFrame}
        busy
        streamingText="You press the attack and"
        pendingPlayerLine="press the attack"
      />
    );
    const latest = container.querySelector('section[data-past="false"]') as HTMLElement;
    expect(latest.getAttribute("data-turn")).toBe("3");
    expect(within(latest).getByText("press the attack")).toBeDefined();
    act(() => {
      vi.advanceTimersByTime(revealMs("You press the attack and"));
    });
    const streamed = latest.querySelector("[data-streaming]") as HTMLElement;
    expect(streamed.textContent).toContain("You press the attack and");
    // The previous turn's prose stays in the log above it.
    expect(within(log()).getByText(/The fog rolls in off the harbor/)).toBeDefined();
  });

  it("keeps a whitespace-only stream out of the log", () => {
    const { container } = render(<FrameSurface frame={baseFrame} busy streamingText={"\n\n"} />);
    expect(container.querySelector("[data-streaming]")).toBeNull();
    expect(screen.queryByText("▌")).toBeNull();
  });

  it("renders what it mounted with settled — history does not replay", () => {
    const { container } = render(
      <FrameSurface frame={baseFrame} beats={[outcomeBeat(), baseFrame]} />
    );
    expect(container.querySelector("[data-revealing]")).toBeNull();
    expect(
      screen.getByRole("img", { hidden: true, name: "d20 rolled 4" }).getAttribute("data-tumbling")
    ).toBe("false");
  });

  it("plays effects on a turn that lands while mounted", () => {
    const t2 = turn(2, "The fog rolls in.");
    const t3 = turn(3, "The grate gives way to black water.", { playerInput: "pry" });
    const { container, rerender } = render(<FrameSurface frame={t2} frames={[t2]} />);
    rerender(
      <FrameSurface frame={t3} frames={[t2, { ...outcomeBeat(3), playerInput: "pry" }, t3]} />
    );
    expect(container.querySelector("[data-revealing]")).not.toBeNull();
    expect(
      screen.getByRole("img", { hidden: true, name: "d20 rolled 4" }).getAttribute("data-tumbling")
    ).toBe("true");
  });

  it("lands prose the stream already showed settled, without typing it out again", () => {
    const prose = "Steel rings against steel as the smuggler draws.";
    const t2 = turn(2, "The fog rolls in.");
    const t3 = turn(3, prose, { playerInput: "draw" });
    const { container, rerender } = render(
      <FrameSurface
        frame={t2}
        frames={[t2]}
        busy
        streamingText={`${prose}  \n`}
        pendingPlayerLine="draw"
      />
    );
    rerender(<FrameSurface frame={t3} frames={[t2, t3]} />);
    expect(container.querySelector("[data-revealing]")).toBeNull();
    expect(within(log()).getByText(prose)).toBeDefined();
  });

  it("lands new prose settled with instantNarration", () => {
    const t2 = turn(2, "The fog rolls in.");
    const t3 = turn(3, "A gull cries.");
    const { container, rerender } = render(
      <FrameSurface frame={t2} frames={[t2]} instantNarration />
    );
    rerender(<FrameSurface frame={t3} frames={[t2, t3]} instantNarration />);
    expect(container.querySelector("[data-revealing]")).toBeNull();
  });

  it("does not replay an older turn backfilled after mount", () => {
    const t1 = turn(1, "The tide goes out.");
    const t2 = turn(2, "The fog rolls in.");
    const { container, rerender } = render(<FrameSurface frame={t2} frames={[t2]} />);
    rerender(<FrameSurface frame={t2} frames={[t1, t2]} />);
    expect(within(log()).getByText("The tide goes out.")).toBeDefined();
    expect(container.querySelector("[data-revealing]")).toBeNull();
  });

  describe("a log that mounted empty (#1409)", () => {
    // A frame with no narration, input or roll draws no log blocks.
    const empty = turn(0, "");
    const dice = () => screen.queryAllByRole("img", { hidden: true, name: "d20 rolled 4" });
    const sectionFor = (c: HTMLElement, n: number) =>
      c.querySelector(`section[data-turn="${n}"]`) as HTMLElement;

    it("mounts with no blocks", () => {
      const { container } = render(<FrameSurface frame={empty} frames={[empty]} />);
      expect(container.querySelectorAll("section[data-turn]")).toHaveLength(0);
    });

    it("settles a multi-turn backfill except its newest turn", () => {
      const t1 = turn(1, "The tide goes out.");
      const t2 = turn(2, "The fog rolls in.");
      const t3 = turn(3, "A bell rings twice.");
      const { container, rerender } = render(<FrameSurface frame={empty} frames={[empty]} />);
      rerender(
        <FrameSurface
          frame={t3}
          frames={[outcomeBeat(1), t1, outcomeBeat(2), t2, outcomeBeat(3), t3]}
        />
      );
      for (const n of [1, 2]) {
        const section = sectionFor(container, n);
        expect(section.querySelector("[data-revealing]")).toBeNull();
        expect(section.querySelector('[data-tumbling="true"]')).toBeNull();
      }
      const newest = sectionFor(container, 3);
      expect(newest.querySelector("[data-revealing]")).not.toBeNull();
      expect(dice().map((d) => d.getAttribute("data-tumbling"))).toEqual([
        "false",
        "false",
        "true",
      ]);
    });

    it("plays the opening turn when it arrives alone", () => {
      const t1 = turn(1, "The tide goes out.");
      const { container, rerender } = render(<FrameSurface frame={empty} frames={[empty]} />);
      rerender(<FrameSurface frame={t1} frames={[outcomeBeat(1), t1]} />);
      expect(container.querySelector("[data-revealing]")).not.toBeNull();
      expect(dice().map((d) => d.getAttribute("data-tumbling"))).toEqual(["true"]);
    });

    it("settles an older turn that lands after a newer one is shown", () => {
      const t2 = turn(2, "The fog rolls in.");
      const t3 = turn(3, "A bell rings twice.");
      const { container, rerender } = render(<FrameSurface frame={empty} frames={[empty]} />);
      rerender(<FrameSurface frame={t3} frames={[outcomeBeat(3), t3]} instantNarration />);
      rerender(<FrameSurface frame={t3} frames={[outcomeBeat(2), t2, outcomeBeat(3), t3]} />);
      const older = sectionFor(container, 2);
      expect(older.querySelector("[data-revealing]")).toBeNull();
      expect(older.querySelector('[data-tumbling="true"]')).toBeNull();
      // Turn 3 went live when it landed and stays live.
      expect(sectionFor(container, 3).querySelector('[data-tumbling="true"]')).not.toBeNull();
    });
  });

  it("calls onSubmit through the parser", async () => {
    const onSubmit = vi.fn();
    render(<FrameSurface frame={baseFrame} onSubmit={onSubmit} />);
    const input = screen.getByPlaceholderText("what do you do?");
    fireEvent.change(input, { target: { value: "pick the lock" } });
    await act(async () => {
      fireEvent.keyDown(input, { key: "Enter" });
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ text: "pick the lock" });
  });

  it("re-pins the log to the bottom when the page bumps submitSignal", () => {
    const { rerender } = render(<FrameSurface frame={baseFrame} submitSignal={0} />);
    const el = log();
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
    rerender(<FrameSurface frame={baseFrame} submitSignal={0} />);
    expect(el.scrollTop).toBe(0);
    rerender(<FrameSurface frame={baseFrame} submitSignal={1} />);
    expect(el.scrollTop).toBe(height - viewport);
  });
});

describe("FrameSurface — thinking pips across the whole turn (#863 Phase 1)", () => {
  it("(a) shows the pips the moment the turn goes busy", () => {
    render(
      <FrameSurface frame={baseFrame} busy instantNarration pendingPlayerLine="pick the lock" />
    );
    expect(pips()).not.toBeNull();
    expect(screen.getByText("pick the lock")).toBeDefined();
  });

  it("renders the pips inside the log as its last row, never outside it (#b936)", () => {
    const { container } = render(
      <FrameSurface frame={baseFrame} busy busyLabel="THE GM WEIGHS IT" instantNarration />
    );
    const indicator = screen.getByText("THE GM WEIGHS IT");
    expect(log().contains(indicator)).toBe(true);
    const outside = Array.from(container.querySelectorAll('[role="status"]')).filter(
      (el) => !log().contains(el) && el.textContent?.includes("THE GM WEIGHS IT")
    );
    expect(outside).toHaveLength(0);
    const rows = log().querySelectorAll("ol > li");
    expect(rows[rows.length - 1]?.getAttribute("data-log-kind")).toBe("thinking");
  });

  it("(b) hides the pips while prose is arriving", () => {
    vi.useFakeTimers();
    const first = "The tumblers give";
    const { rerender } = render(<FrameSurface frame={baseFrame} busy streamingText={first} />);
    expect(pips()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(STREAM_IDLE_MS - 100);
    });
    rerender(<FrameSurface frame={baseFrame} busy streamingText={`${first} one by one`} />);
    expect(pips()).toBeNull();
  });

  it("(c) brings the pips back once the stream goes quiet while the turn still runs", () => {
    vi.useFakeTimers();
    const beat = "The lock clicks open.";
    const { rerender } = render(<FrameSurface frame={baseFrame} busy streamingText={beat} />);
    act(() => {
      vi.advanceTimersByTime(Math.max(STREAM_IDLE_MS, revealMs(beat)) + 50);
    });
    expect(pips()).not.toBeNull();
    rerender(
      <FrameSurface frame={baseFrame} busy streamingText={`${beat} A guard turns the corner.`} />
    );
    expect(pips()).toBeNull();
  });

  it("(d) shows no pips once the turn is no longer busy", () => {
    render(<FrameSurface frame={baseFrame} busy={false} />);
    expect(pips()).toBeNull();
  });
});

describe("FrameSurface's standing Flashback chip", () => {
  it("is offered in a world that spends stress", () => {
    render(<FrameSurface frame={withStress(baseFrame)} />);
    expect(screen.getByText("Flashback")).toBeTruthy();
  });

  it("is not offered where stress can't be spent (#815)", () => {
    render(<FrameSurface frame={{ ...withStress(baseFrame), stressSpends: false }} />);
    expect(screen.queryByText("Flashback")).toBeNull();
  });

  it("is priced at the world's flashback cost (#804)", () => {
    const frame = withStress(baseFrame);
    const costs = { ...defaultCosts, flashback: 4 };
    frame.party[0].stress = { current: 5, max: 9 };
    render(<FrameSurface frame={{ ...frame, stressCosts: costs }} />);
    expect(screen.getByTitle("4 stress — you prepared for this")).toBeTruthy();
    cleanup();

    frame.party[0].stress = { current: 6, max: 9 };
    render(<FrameSurface frame={{ ...frame, stressCosts: costs }} />);
    expect(screen.queryByText("Flashback")).toBeNull();
  });

  it("is not offered on a frame without the world's costs, or outside exploration", () => {
    render(<FrameSurface frame={{ ...withStress(baseFrame), stressCosts: undefined }} />);
    expect(screen.queryByText("Flashback")).toBeNull();
    cleanup();
    render(<FrameSurface frame={{ ...withStress(baseFrame), sceneType: "combat" }} />);
    expect(screen.queryByText("Flashback")).toBeNull();
  });
});

describe("FrameSurface — decisions and locks", () => {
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

  it("docks a decision in place of the parser and leaves the log readable", () => {
    const { container } = render(
      <FrameSurface
        frame={withStress(baseFrame)}
        decision={<div data-testid="decision">Push yourself?</div>}
      />
    );
    expect(screen.getByTestId("decision")).toBeDefined();
    expect(screen.queryByPlaceholderText("what do you do?")).toBeNull();
    expect(screen.queryByText("Flashback")).toBeNull();
    expect(log().closest("[inert]")).toBeNull();
    expect(log().tabIndex).toBe(0);
    expect(container.querySelectorAll("[inert]")).toHaveLength(0);
  });

  it("draws no settled line for the open decision it docks; an answered one keeps its line", () => {
    const push: FrameAwaiting = {
      kind: "push",
      decisionId: "d-push",
      actorId: "char-1",
      bonusDice: 1,
      stressCost: 2,
      bestReachableTier: "success",
      bestReachOdds: 0.5,
      traumaCertain: false,
    };
    const open: GameFrame = { ...baseFrame, awaiting: push };
    const { container, rerender } = render(
      <FrameSurface frame={open} decision={<div data-testid="decision">Push yourself?</div>} />
    );
    expect(screen.getByTestId("decision")).toBeDefined();
    expect(container.querySelector("[data-decision-line]")).toBeNull();
    expect(screen.queryByText("Accepted the roll")).toBeNull();

    // Undocked and unanswerable here: the log waits, it does not settle it.
    rerender(<FrameSurface frame={open} />);
    expect(container.querySelector("[data-decision-line]")).toBeNull();
    expect(screen.getByText("Waiting on your call…")).toBeDefined();
    // Answered: the log draws the line.
    rerender(<FrameSurface frame={open} decisionChoices={{ "d-push": "decline" }} />);
    expect(container.querySelector("[data-decision-line]")?.textContent).toBe("Accepted the roll");
  });

  it("settles a resist line with the recorded answer and a bargain line with its cost", () => {
    const resist: FrameAwaiting = {
      kind: "resist",
      decisionId: "d-resist",
      actorId: "pc",
      severity: "severe",
      stressMin: 1,
      stressMax: 3,
      traumaCertain: false,
    };
    const bargain: FrameAwaiting = {
      kind: "bargain",
      decisionId: "d-bargain",
      actorId: "pc",
      offer: "The gate opens if the bell rings.",
      cost: { stress: 2, clockTicks: 1 },
    };
    const t1: GameFrame = { ...baseFrame, id: "f-1", turn: 1, awaiting: resist };
    const t2: GameFrame = { ...baseFrame, id: "f-2", turn: 2, awaiting: bargain };
    const t3: GameFrame = { ...baseFrame, id: "f-3", turn: 3, narration: "The gate swings." };
    const { container } = render(
      <FrameSurface
        frame={t3}
        frames={[t1, t2, t3]}
        decisionChoices={{ "d-resist": "commit", "d-bargain": "commit" }}
      />
    );
    const lines = Array.from(container.querySelectorAll("[data-decision-line]")).map(
      (l) => l.textContent
    );
    expect(lines).toEqual([
      "Resisted · severe · 1–3 stress",
      "Took the bargain · 2 stress · 1 tick",
    ]);
  });

  it("answers the open decision in the log through onDecide, with the input held disabled", () => {
    const push: FrameAwaiting = {
      kind: "push",
      decisionId: "d-push",
      actorId: "pc",
      bonusDice: 1,
      stressCost: 2,
      bestReachableTier: "success",
      bestReachOdds: 0.5,
      traumaCertain: false,
    };
    const open: GameFrame = { ...withStress(baseFrame), awaiting: push };
    const onDecide = vi.fn();
    const { container, rerender } = render(
      <FrameSurface
        frame={open}
        controlsDisabled
        onDecide={onDecide}
        decisionState={{ error: "THE DECISION COULD NOT BE SENT — TRY AGAIN" }}
      />
    );
    const live = container.querySelector("[data-decision-live]") as HTMLElement | null;
    expect(live).not.toBeNull();
    expect(live?.closest('[role="log"]')).not.toBeNull();
    expect(container.querySelector("[data-action-bar] [data-decision]")).toBeNull();
    expect((screen.getByPlaceholderText("what do you do?") as HTMLInputElement).disabled).toBe(
      true
    );
    expect(within(live!).getByRole("alert").textContent).toContain("COULD NOT BE SENT");

    fireEvent.click(within(live!).getByRole("button", { name: /Accept/ }));
    expect(onDecide).toHaveBeenCalledWith("d-push", "decline");

    // Withheld (recovering) and unanswered: a neutral waiting line, no settled
    // "Accepted" line for a push the player has not answered (#1309).
    rerender(<FrameSurface frame={open} controlsDisabled />);
    expect(container.querySelector("[data-decision-live]")).toBeNull();
    expect(container.querySelector("[data-decision-line]")).toBeNull();
    expect(screen.queryByText("Accepted the roll")).toBeNull();
    expect(screen.getByText("Waiting on your call…")).toBeDefined();

    // Withheld (recovering): the row reads as its settled line, with the answer given.
    rerender(<FrameSurface frame={open} decisionChoices={{ "d-push": "decline" }} />);
    expect(container.querySelector("[data-decision-live]")).toBeNull();
    expect(container.querySelector("[data-decision-line]")).not.toBeNull();
  });

  const targetButton = () => screen.getByRole("button", { name: /Enforcer/ });

  it("pins combat targeting directly above the input, outside the log, and locks it during a decision", () => {
    const onTargetEnemy = vi.fn();
    const { container, rerender } = render(
      <FrameSurface
        frame={{ ...combat, hints: ["Watch the door"] }}
        onTargetEnemy={onTargetEnemy}
      />
    );
    const target = targetButton();
    expect(target.closest('[role="log"]')).toBeNull();
    const targeting = container.querySelector("[data-combat-targeting]")!;
    expect(targeting.parentElement?.hasAttribute("data-action-bar")).toBe(true);
    // Directly above the input: the next thing after the targeting row holds it.
    expect(
      targeting.nextElementSibling?.contains(screen.getByPlaceholderText(/pick a target/))
    ).toBe(true);
    // The hints dock above the action bar, never between targeting and input.
    expect(
      screen.getByText(/Watch the door/).compareDocumentPosition(targeting) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    fireEvent.click(target);
    expect(onTargetEnemy).toHaveBeenCalledWith("enf");
    onTargetEnemy.mockClear();

    rerender(
      <FrameSurface frame={combat} onTargetEnemy={onTargetEnemy} decision={<div>Push?</div>} />
    );
    const locked = targetButton();
    expect(locked).toHaveProperty("disabled", true);
    fireEvent.click(locked);
    expect(onTargetEnemy).not.toHaveBeenCalled();
  });

  it("locks rest options while a decision is open", () => {
    const onSelectRestOption = vi.fn();
    render(
      <FrameSurface
        frame={{
          ...baseFrame,
          sceneType: "rest",
          rest: {
            haven: "The Salt Cellar",
            options: [{ id: "short", label: "Short rest", cost: "", effect: "" }],
          },
        }}
        onSelectRestOption={onSelectRestOption}
        decision={<div>Push?</div>}
      />
    );
    const rest = screen.getByText("Short rest").closest("button")!;
    expect(rest).toHaveProperty("disabled", true);
    fireEvent.click(rest);
    expect(onSelectRestOption).not.toHaveBeenCalled();
  });

  it("hides combat targeting while prose streams in", () => {
    const { container } = render(
      <FrameSurface frame={combat} busy streamingText="The enforcer lunges" />
    );
    expect(container.querySelector("[data-combat-targeting]")).toBeNull();
    expect(screen.queryByRole("button", { name: /Enforcer/ })).toBeNull();
  });

  it("draws the turn's combat state as a read-only card in the log, not under the scene", () => {
    const combatWithArt: GameFrame = { ...combat, image: withArt.image };
    const { container } = render(<FrameSurface frame={combatWithArt} />);
    expect(sceneBand(container)).not.toBeNull();
    const card = within(log()).getByText("Enforcer").closest("[data-log-card='combat']")!;
    expect(card).not.toBeNull();
    expect(card.querySelector("button")).toBeNull();
    expect(
      sceneBand(container)?.querySelector("[data-combat-targets], [data-combat-initiative]")
    ).toBeNull();
  });

  it("offers targeting only while the live turn is in combat", () => {
    // Combat in an earlier turn of the log, the live frame out of it: the
    // card stays in history, the targeting row is gone.
    const earlier: GameFrame = { ...combat, id: "f-combat", turn: 1 };
    const live: GameFrame = { ...baseFrame, id: "f-after", turn: 2, narration: "Quiet again." };
    const { container, rerender } = render(<FrameSurface frame={live} frames={[earlier, live]} />);
    expect(container.querySelector("[data-combat-targeting]")).toBeNull();
    expect(screen.queryByRole("button", { name: /Enforcer/ })).toBeNull();
    expect(within(log()).getByText("Enforcer")).toBeDefined();

    // A combat payload on a frame whose scene is not combat: no targeting.
    rerender(<FrameSurface frame={{ ...combat, sceneType: "exploration" }} />);
    expect(container.querySelector("[data-combat-targeting]")).toBeNull();

    rerender(<FrameSurface frame={combat} />);
    expect(container.querySelector("[data-combat-targeting]")).not.toBeNull();
  });

  it("never draws a viewing strip: the input or the decision always holds the action bar", () => {
    render(<FrameSurface frame={baseFrame} decision={<div data-testid="decision">Push?</div>} />);
    expect(screen.getByTestId("decision")).toBeDefined();
    expect(screen.queryByText(/VIEWING/i)).toBeNull();
    expect(within(log()).getByText(/The fog rolls in off the harbor/)).toBeDefined();
  });
});

describe("FrameSurface — scene cards live in the log (#1291 M2.2)", () => {
  const scenes: Array<[string, Partial<GameFrame>, string]> = [
    [
      "dialogue",
      {
        sceneType: "dialogue",
        dialogue: {
          npcName: "Mara",
          npcPortraitUrl: null,
          text: "You're late.",
          responses: [{ id: "r1", text: "Sorry." }],
        },
      },
      "Mara",
    ],
    [
      "shop",
      {
        sceneType: "shop",
        shop: {
          shopName: "The Brass Lantern",
          keeperName: "Ollo",
          keeperPortraitUrl: null,
          playerGold: 12,
          flavor: "",
          items: [{ id: "rope", name: "Rope", price: 2, rarity: "common", blurb: "" }],
        },
      },
      "Rope",
    ],
    [
      "rest",
      {
        sceneType: "rest",
        rest: {
          haven: "The Salt Cellar",
          options: [{ id: "short", label: "Short rest", cost: "", effect: "" }],
        },
      },
      "Short rest",
    ],
  ];

  it.each(scenes)("draws the %s card inside the log, not docked under it", (kind, extra, text) => {
    const { container } = render(<FrameSurface frame={{ ...baseFrame, ...extra }} />);
    const card = container.querySelector(`[data-log-card="${kind}"]`);
    expect(card).not.toBeNull();
    expect(log().contains(card)).toBe(true);
    // Exactly one copy on the surface: the log's.
    expect(screen.getAllByText(text)).toHaveLength(1);
    expect(log().contains(screen.getByText(text))).toBe(true);
  });

  it("the newest card answers with the page's callbacks", () => {
    const onSelectShopItem = vi.fn();
    render(
      <FrameSurface
        frame={{ ...baseFrame, ...scenes[1]![1] }}
        onSelectShopItem={onSelectShopItem}
      />
    );
    fireEvent.click(within(log()).getByText("Rope").closest("button")!);
    expect(onSelectShopItem).toHaveBeenCalledWith("rope");
  });

  it("locks the card while a turn is in flight", () => {
    const onSelectRestOption = vi.fn();
    render(
      <FrameSurface
        frame={{ ...baseFrame, ...scenes[2]![1] }}
        onSelectRestOption={onSelectRestOption}
        busy
      />
    );
    const rest = within(log()).getByText("Short rest").closest("button")!;
    expect(rest).toHaveProperty("disabled", true);
  });
});

describe("FrameSurface — HUD clocks", () => {
  const leak = {
    id: "clock:leak",
    name: "The Leak Spreads",
    segments: 3,
    filled: 2,
    type: "countdown" as const,
    paused: false,
    playerVisible: true,
  };
  const ticked: FrameResolution = {
    ...resolution,
    clocksTicked: [
      {
        clockId: "clock:leak",
        name: "The Leak Spreads",
        hidden: false,
        previousStage: 1,
        currentStage: 2,
        totalStages: 3,
        reachedDoom: false,
      },
      { clockId: "clock:secret", name: "▓▓▓▓▓", hidden: true, reachedDoom: false },
    ],
  };

  const previous: GameFrame = { ...baseFrame, id: "frame-1-test", turn: 1 };

  it("stages the visible clocks the turn's roll ticked, and leaks nothing of a hidden one", () => {
    // The mounted frame is settled history; the ticking one lands live.
    const { rerender } = render(<FrameSurface frame={previous} />);
    rerender(<FrameSurface frame={{ ...baseFrame, clocks: [leak], resolution: ticked }} />);
    expect(screen.getByTestId("hud-clock-clock:leak").dataset.phase).not.toBe("settled");
    expect(screen.queryByText(/▓▓▓▓▓/)).toBeNull();
  });

  it("stages a revealed clock on the live frame", () => {
    const reveal: GameFrame = { ...baseFrame, clocks: [leak], revealedClockIds: [leak.id] };
    const { rerender } = render(<FrameSurface frame={previous} />);
    rerender(<FrameSurface frame={reveal} />);
    expect(screen.getByTestId("hud-clock-clock:leak").dataset.phase).toBe("slide");
  });
});
