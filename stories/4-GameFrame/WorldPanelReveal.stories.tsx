/**
 * Clock reveal set piece — design comp for #579 part 2 (plan: #579 comment
 * 7239461355), before any app code.
 *
 * #1195 gave GameFrame `revealedClockIds`: the clocks that became
 * player-visible this turn. Nothing renders it yet. This comp shows the
 * reveal as an in-panel set piece inside the World panel — not a modal, and
 * with no "revealed" chip or other mechanic chrome. The beat order is:
 *
 *   1. the row slides into the panel (GlyphKit `slideRightVariants`),
 *   2. the clock's name appears,
 *   3. its doom line fades in (`.animate-pixel-fade-in`),
 *   4. its segments fill one at a time (PixelSegmentBar),
 *   5. it settles into a normal row. A clock at its last stage then takes the
 *      existing critical treatment (`--error` pixel border, pulsing name).
 *
 * The row wears a `.border-pixel` border in `--warning` for steps 1–4.
 *
 * With reduced motion, or when the frame is shown without its live beat
 * (history paging, a reload, instant narration), the row renders settled at
 * once. A reload carries `revealedClockIds: []` anyway (frames.ts), so the
 * replay guard is only for history paging.
 *
 * The prototype panel and row live in this file, so no app code changes. Text
 * here is sized at the `--typo-label` floor (11px, #998); only the `◆` glyph,
 * which is `aria-hidden`, is decorative. Colours are theme tokens only.
 *
 * Open for review: the doom line is read during the reveal and then leaves
 * the settled row (a normal WorldPanel row carries the doom only as its
 * tooltip). Keeping it visible would make every row taller.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { motion } from "framer-motion";
import { expect, waitFor, within } from "storybook/test";
import { Frame } from "@mythxengine/glyphkit";
import {
  PixelSegmentBar,
  slideRightVariants,
  useReducedMotion,
} from "@mythxengine/glyphkit/motion";
import type { ClockSnapshot, GameFrame } from "@mythxengine/types";
import { EXPLORATION_FRAME } from "./fixtures";

// ---------------------------------------------------------------------------
// Timing — one place, so review can tune the beat.
// ---------------------------------------------------------------------------

/** How long each reveal step holds before the next begins (ms). */
const REVEAL_TIMING = {
  /** The slide-in (slideRightVariants' own transition is ~300ms). */
  slide: 400,
  /** The name holds alone before the doom line. */
  name: 500,
  /** The doom line is read before the first segment fills. */
  doom: 700,
  /** Between two segments filling. */
  segment: 280,
  /** After the last segment, before the row settles. */
  settle: 700,
} as const;

/** Total time a reveal of `filled` segments takes, plus slack for the play tests. */
function revealDuration(filled: number): number {
  return (
    REVEAL_TIMING.slide +
    REVEAL_TIMING.name +
    REVEAL_TIMING.doom +
    REVEAL_TIMING.segment * filled +
    REVEAL_TIMING.settle
  );
}

type RevealPhase = "slide" | "name" | "doom" | "fill" | "settled";

/**
 * Drive one row through its reveal. `animate: false` starts (and stays)
 * settled with every segment filled.
 */
function useRevealPhase(filled: number, animate: boolean) {
  const [phase, setPhase] = React.useState<RevealPhase>(animate ? "slide" : "settled");
  const [shown, setShown] = React.useState(animate ? 0 : filled);

  React.useEffect(() => {
    if (!animate) {
      setPhase("settled");
      setShown(filled);
      return;
    }
    setPhase("slide");
    setShown(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    let at = REVEAL_TIMING.slide;
    timers.push(setTimeout(() => setPhase("name"), at));
    at += REVEAL_TIMING.name;
    timers.push(setTimeout(() => setPhase("doom"), at));
    at += REVEAL_TIMING.doom;
    timers.push(setTimeout(() => setPhase("fill"), at));
    for (let i = 1; i <= filled; i++) {
      // The first segment fills as the fill phase opens, then one per step.
      const when = at + REVEAL_TIMING.segment * (i - 1);
      timers.push(setTimeout(() => setShown(i), when));
    }
    at += REVEAL_TIMING.segment * Math.max(0, filled - 1) + REVEAL_TIMING.settle;
    timers.push(setTimeout(() => setPhase("settled"), at));
    return () => timers.forEach(clearTimeout);
  }, [animate, filled]);

  return { phase, shown };
}

const PHASE_ORDER: RevealPhase[] = ["slide", "name", "doom", "fill", "settled"];
const reached = (phase: RevealPhase, step: RevealPhase) =>
  PHASE_ORDER.indexOf(phase) >= PHASE_ORDER.indexOf(step);

/** One stage from doom — the same rule WorldPanel uses. */
function isCritical(c: ClockSnapshot): boolean {
  return !c.paused && c.segments > 0 && c.filled >= c.segments - 1;
}

const LABEL = "font-pixel text-[length:var(--typo-label)]";

// ---------------------------------------------------------------------------
// Prototype row
// ---------------------------------------------------------------------------

function RevealClockRow({ clock, animate }: { clock: ClockSnapshot; animate: boolean }) {
  const { phase, shown } = useRevealPhase(clock.filled, animate);
  const settled = phase === "settled";
  const critical = settled && isCritical(clock);
  // Fade classes only on a live reveal — a static row has nothing to fade.
  const fade = animate ? "animate-pixel-fade-in" : "";

  const border = !settled
    ? "border-pixel border-[var(--warning)] p-1.5"
    : critical
      ? "border-pixel border-[var(--error)] p-1.5"
      : "";

  return (
    <motion.div
      data-testid={`clock-row-${clock.id}`}
      data-phase={phase}
      data-filled={shown}
      data-critical={critical ? "true" : "false"}
      variants={slideRightVariants}
      initial={animate ? "hidden" : false}
      animate="visible"
      className={`flex flex-col gap-1 ${border}`}
      title={clock.doom}
    >
      <div className="flex min-h-[1lh] items-baseline justify-between gap-2">
        {reached(phase, "name") ? (
          <span
            className={`min-w-0 truncate uppercase ${LABEL} ${settled ? "" : fade} ${
              critical
                ? "animate-pulse text-[var(--error)]"
                : settled
                  ? "text-[var(--foreground-muted)]"
                  : "text-[var(--warning)]"
            }`}
          >
            {clock.name}
            {clock.paused ? " ⏸" : ""}
          </span>
        ) : (
          <span />
        )}
        {reached(phase, "fill") ? (
          <span
            className={`flex-shrink-0 ${LABEL} ${
              critical ? "text-[var(--error)]" : "text-[var(--foreground-muted)]"
            }`}
          >
            {shown}/{clock.segments}
          </span>
        ) : null}
      </div>
      {!settled && reached(phase, "doom") && clock.doom ? (
        <span
          data-testid="clock-doom"
          className={`text-[length:var(--typo-label)] italic leading-snug text-[var(--foreground)] ${fade}`}
        >
          {clock.doom}
        </span>
      ) : null}
      {reached(phase, "fill") ? (
        <PixelSegmentBar
          value={shown}
          max={clock.segments}
          gap={2}
          className="text-[var(--error)] [&>div]:!h-2.5 [&>div]:!w-2.5"
        />
      ) : null}
      {critical ? (
        <span className={`uppercase tracking-widest text-[var(--error)] ${LABEL}`}>
          <span aria-hidden="true">◆ </span>
          {clock.filled >= clock.segments ? "doom" : "one stage left"}
        </span>
      ) : null}
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Prototype panel — WorldPanel's layout, with the reveal row
// ---------------------------------------------------------------------------

function RevealWorldPanel({
  frame,
  replay,
  reducedMotion,
}: {
  frame: GameFrame;
  /** Stage the reveal (the live beat). False = history paging / instant narration. */
  replay: boolean;
  /** Force reduced motion (Storybook can't flip the media query). */
  reducedMotion?: boolean;
}) {
  const prefersReduced = useReducedMotion();
  const reduce = reducedMotion ?? prefersReduced;
  const revealed = new Set(frame.revealedClockIds);

  return (
    <Frame variant="default" title="World" fillContent className="h-full">
      {/* overflow-x-hidden: the slide starts off the panel's right edge. */}
      <div className="flex h-full flex-col gap-2 overflow-y-auto overflow-x-hidden">
        <div className="break-words text-[length:var(--typo-label)] leading-snug text-[var(--foreground-muted)] [overflow-wrap:anywhere]">
          <span className={`uppercase text-[var(--foreground)] ${LABEL}`}>Where </span>
          {frame.location ?? "Unknown"}
          {frame.time && (
            <div className={`mt-0.5 text-[var(--foreground-muted)] ${LABEL}`}>
              {frame.time.formatted}
            </div>
          )}
        </div>
        {frame.clocks.map((c) => (
          <RevealClockRow key={c.id} clock={c} animate={replay && !reduce && revealed.has(c.id)} />
        ))}
      </div>
    </Frame>
  );
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const [RITUAL, OIL] = EXPLORATION_FRAME.clocks;

/** Cult Ritual (3/6, with a doom line) revealed this turn. */
const REVEAL_FRAME: GameFrame = {
  ...EXPLORATION_FRAME,
  clocks: [OIL, RITUAL],
  revealedClockIds: [RITUAL.id],
};

/** The same reveal with the clock one stage from doom. */
const CRITICAL_RITUAL: ClockSnapshot = { ...RITUAL, filled: RITUAL.segments - 1 };
const REVEAL_CRITICAL_FRAME: GameFrame = {
  ...REVEAL_FRAME,
  clocks: [OIL, CRITICAL_RITUAL],
};

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

function Harness({
  frame,
  replay = true,
  reducedMotion,
}: {
  frame: GameFrame;
  replay?: boolean;
  reducedMotion?: boolean;
}) {
  const [run, setRun] = React.useState(0);
  return (
    <div className="flex flex-col items-start gap-3">
      {/* Right-column width at the 960×720 floor (FrameSurface's world column). */}
      <div style={{ width: 280, height: 360 }}>
        <RevealWorldPanel key={run} frame={frame} replay={replay} reducedMotion={reducedMotion} />
      </div>
      {replay && !reducedMotion ? (
        <button
          type="button"
          onClick={() => setRun((n) => n + 1)}
          className={`border-pixel border-[var(--foreground-muted)] px-2 py-1 text-[var(--foreground)] ${LABEL}`}
        >
          Replay
        </button>
      ) : null}
    </div>
  );
}

const meta: Meta<typeof Harness> = {
  title: "4 Game Frame/World Panel Reveal",
  component: Harness,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "Clock reveal set piece (#579 part 2): a clock revealed this turn (`GameFrame.revealedClockIds`) slides into the World panel, shows its name, then its doom line, then fills its segments one at a time inside a `--warning` pixel border, and settles into a normal row (critical if one stage from doom). In-panel, no modal, no chip.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof Harness>;

// ---------------------------------------------------------------------------
// Shared play assertions
// ---------------------------------------------------------------------------

type RowState = { phase: string; filled: number };

function rowState(row: HTMLElement): RowState {
  return { phase: row.dataset.phase ?? "", filled: Number(row.dataset.filled ?? "0") };
}

/** No mechanic chrome: nothing in the panel says "revealed". */
async function expectNoRevealChrome(canvasElement: HTMLElement) {
  await expect(within(canvasElement).queryByText(/revealed/i)).not.toBeInTheDocument();
}

/** Every visible text node inside `root` renders at or above the 11px floor. */
async function expectTypeFloor(root: HTMLElement) {
  const floor = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue("--typo-label")
  );
  await expect(floor).toBeGreaterThanOrEqual(11);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!el || !node.textContent?.trim() || el.closest('[aria-hidden="true"]')) continue;
    await expect(parseFloat(getComputedStyle(el).fontSize)).toBeGreaterThanOrEqual(floor);
  }
}

/** A settled row with nothing animating: no fade classes, no warning border. */
async function expectStaticSettled(row: HTMLElement) {
  await expect(row.dataset.phase).toBe("settled");
  await expect(row.querySelector(".animate-pixel-fade-in")).toBeNull();
  await expect(row.className).not.toContain("--warning");
  // Not mid-slide: fully opaque from the first paint.
  await expect(getComputedStyle(row).opacity).toBe("1");
}

// ---------------------------------------------------------------------------
// Stories
// ---------------------------------------------------------------------------

export const Revealing: Story = {
  name: "Revealing (live beat)",
  args: { frame: REVEAL_FRAME },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await canvas.findByTestId(`clock-row-${RITUAL.id}`);

    // Record every state the row passes through.
    const seen: RowState[] = [rowState(row)];
    const observer = new MutationObserver(() => {
      const next = rowState(row);
      const last = seen[seen.length - 1];
      if (next.phase !== last.phase || next.filled !== last.filled) seen.push(next);
    });
    observer.observe(row, { attributes: true, attributeFilter: ["data-phase", "data-filled"] });

    // During the reveal: warning border, and the name before the doom line.
    await expect(row.className).toContain("border-[var(--warning)]");
    await waitFor(() => expect(row.dataset.phase).toBe("name"), { timeout: 2000 });
    await expect(canvas.getByText(RITUAL.name)).toBeInTheDocument();
    await expect(canvas.queryByTestId("clock-doom")).not.toBeInTheDocument();
    await waitFor(
      () => expect(canvas.getByTestId("clock-doom")).toHaveTextContent(RITUAL.doom ?? ""),
      {
        timeout: 2000,
      }
    );
    await expect(canvas.getByTestId("clock-doom").className).toContain("animate-pixel-fade-in");
    await expectTypeFloor(row);

    await waitFor(() => expect(row.dataset.phase).toBe("settled"), {
      timeout: revealDuration(RITUAL.filled) + 2000,
    });
    observer.disconnect();

    // Order: slide → name → doom → fill (one segment at a time) → settled.
    const phases = seen.map((s) => s.phase).filter((p, i, a) => i === 0 || a[i - 1] !== p);
    await expect(phases).toEqual(["slide", "name", "doom", "fill", "settled"]);
    const fills = seen.filter((s) => s.phase === "fill").map((s) => s.filled);
    await expect(fills).toEqual(Array.from({ length: RITUAL.filled }, (_, i) => i + 1));

    // Settled into a normal row: no warning border, no doom line, not critical.
    await expect(row.className).not.toContain("--warning");
    await expect(canvas.queryByTestId("clock-doom")).not.toBeInTheDocument();
    await expect(row.dataset.critical).toBe("false");
    await expect(row).toHaveTextContent(`${RITUAL.filled}/${RITUAL.segments}`);
    // The clock that was already showing never animated.
    await expectStaticSettled(canvas.getByTestId(`clock-row-${OIL.id}`));
    await expectNoRevealChrome(canvasElement);
  },
};

/** History paging: the frame still names the clock, but the live beat is past. */
export const Settled: Story = {
  name: "Settled (after the reveal / history paging)",
  args: { frame: REVEAL_FRAME, replay: false },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByTestId(`clock-row-${RITUAL.id}`);
    await expectStaticSettled(row);
    await expect(row.dataset.critical).toBe("false");
    await expect(row).toHaveTextContent(`${RITUAL.filled}/${RITUAL.segments}`);
    await expectTypeFloor(row);
    await expectNoRevealChrome(canvasElement);
  },
};

export const SettledCritical: Story = {
  name: "Settled — critical (last stage)",
  args: { frame: REVEAL_CRITICAL_FRAME, replay: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByTestId(`clock-row-${CRITICAL_RITUAL.id}`);
    await expectStaticSettled(row);
    await expect(row.dataset.critical).toBe("true");
    await expect(row.className).toContain("border-[var(--error)]");
    await expect(row).toHaveTextContent(/one stage left/i);
    await expectTypeFloor(row);
    await expectNoRevealChrome(canvasElement);
  },
};

export const RevealingCritical: Story = {
  name: "Revealing — lands critical",
  args: { frame: REVEAL_CRITICAL_FRAME },
  play: async ({ canvasElement }) => {
    const row = await within(canvasElement).findByTestId(`clock-row-${CRITICAL_RITUAL.id}`);
    // Critical only once settled — the reveal wears the warning border.
    await expect(row.dataset.critical).toBe("false");
    await waitFor(() => expect(row.dataset.critical).toBe("true"), {
      timeout: revealDuration(CRITICAL_RITUAL.filled) + 2000,
    });
  },
};

export const ReducedMotion: Story = {
  name: "Reduced motion (static final row)",
  args: { frame: REVEAL_FRAME, reducedMotion: true },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByTestId(`clock-row-${RITUAL.id}`);
    await expectStaticSettled(row);
    await expect(row).toHaveTextContent(`${RITUAL.filled}/${RITUAL.segments}`);
    await expectNoRevealChrome(canvasElement);
  },
};

/**
 * A reload: GET /frame projects `revealedClockIds: []`, so even with the
 * reveal armed nothing replays.
 */
export const Static: Story = {
  name: "Static (reload / instant narration)",
  args: { frame: { ...REVEAL_FRAME, revealedClockIds: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const c of REVEAL_FRAME.clocks) {
      await expectStaticSettled(canvas.getByTestId(`clock-row-${c.id}`));
    }
    await expectNoRevealChrome(canvasElement);
  },
};

export const RevealingKingdomQuest: Story = {
  ...Revealing,
  name: "Revealing — Kingdom Quest",
  globals: { theme: "kingdom-quest" },
  play: undefined,
};
