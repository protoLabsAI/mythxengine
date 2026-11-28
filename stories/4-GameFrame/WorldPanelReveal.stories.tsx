/**
 * Clock reveal set piece — design comp for #579 part 2 (plan: #579 comment
 * 7239461355), now rendering the app WorldPanel (#579 part 3).
 *
 * #1195 gave GameFrame `revealedClockIds`: the clocks that became
 * player-visible this turn. This comp shows the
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
 * The set piece now lives in the app WorldPanel (#579 part 3); this file
 * renders it. A revealed row's text is sized at the `--typo-label` floor
 * (11px, #998); only the `◆` glyph, which is `aria-hidden`, is decorative.
 * Colours are theme tokens only.
 *
 * Open for review: the doom line is read during the reveal and then leaves
 * the settled row (a normal WorldPanel row carries the doom only as its
 * tooltip). Keeping it visible would make every row taller.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, waitFor, within } from "storybook/test";
import type { ClockSnapshot, GameFrame } from "@mythxengine/types";
import { revealDuration, WorldPanel } from "../../apps/web/src/components/frame/WorldPanel";
import { EXPLORATION_FRAME } from "./fixtures";

const LABEL = "font-pixel text-[length:var(--typo-label)]";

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

function Harness({ frame, replay = true }: { frame: GameFrame; replay?: boolean }) {
  const [run, setRun] = React.useState(0);
  return (
    <div className="flex flex-col items-start gap-3">
      {/* Right-column width at the 960×720 floor (FrameSurface's world column). */}
      <div style={{ width: 280, height: 360 }}>
        <WorldPanel
          key={run}
          clocks={frame.clocks}
          location={frame.location}
          time={frame.time}
          revealedClockIds={frame.revealedClockIds}
          animateReveal={replay}
          className="h-full"
        />
      </div>
      {replay ? (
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

/** Force `prefers-reduced-motion: reduce` (Storybook can't flip the media query). */
function stubReducedMotion() {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => {
    const mql = original.call(window, query);
    if (!query.includes("prefers-reduced-motion")) return mql;
    return {
      matches: true,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    } as MediaQueryList;
  }) as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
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
  args: { frame: REVEAL_FRAME },
  beforeEach: stubReducedMotion,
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
