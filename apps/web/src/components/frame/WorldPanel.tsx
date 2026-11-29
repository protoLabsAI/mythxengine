"use client";

/**
 * World panel — bottom half of the frame surface's right column.
 * Location, game time, and active clocks (ClockSnapshot shapes from
 * the projection). Scrolls internally; parent owns its height.
 *
 * A clock revealed this turn (`GameFrame.revealedClockIds`, #579) plays an
 * in-panel set piece on the live beat: the row slides in, shows its name,
 * then its doom line, fills its segments one at a time inside a `--warning`
 * pixel border, and settles. No modal, no "revealed" chip. With reduced
 * motion, or when the frame is shown without its live beat (history paging,
 * a read-only past turn), the row renders settled at once. Narration never
 * waits on it — the reveal runs on its own timers inside this panel.
 *
 * A visible clock that ticked this beat (`tickedClockIds`, from the focused
 * beat's `resolution.clocksTicked`, #1259) plays a shorter variant of the
 * same set piece: the row pulses inside the `--warning` border, its new
 * segment fades in, and it settles into the normal or critical row. Same
 * gates as the reveal — live beat only, never replayed, settled at once with
 * reduced motion. A clock revealed this turn plays the reveal, not both.
 */

import React from "react";
import { motion } from "framer-motion";
import { Frame } from "@mythxengine/glyphkit";
import {
  PixelSegmentBar,
  type PixelSegmentRenderProps,
  slideRightVariants,
  useReducedMotion,
} from "@mythxengine/glyphkit/motion";
import type { ClockSnapshot, TimeSnapshot } from "@mythxengine/types";

// ---------------------------------------------------------------------------
// Reveal timing — one place, so the beat can be tuned (#579 design comp).
// ---------------------------------------------------------------------------

/** How long each reveal step holds before the next begins (ms). */
export const REVEAL_TIMING = {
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

/** Total time a reveal of `filled` segments takes, from mount to settled (ms). */
export function revealDuration(filled: number): number {
  return (
    REVEAL_TIMING.slide +
    REVEAL_TIMING.name +
    REVEAL_TIMING.doom +
    REVEAL_TIMING.segment * Math.max(0, filled - 1) +
    REVEAL_TIMING.settle
  );
}

export type RevealPhase = "slide" | "name" | "doom" | "fill" | "settled";

const PHASE_ORDER: RevealPhase[] = ["slide", "name", "doom", "fill", "settled"];
export const reached = (phase: RevealPhase, step: RevealPhase) =>
  PHASE_ORDER.indexOf(phase) >= PHASE_ORDER.indexOf(step);

/** The critical row's marker: the clock has landed, or one stage remains. */
function criticalLabel(c: ClockSnapshot): string {
  return c.filled >= c.segments ? "doom" : "one stage left";
}

/** One stage from doom (or at it). */
function isCritical(c: ClockSnapshot): boolean {
  return !c.paused && c.segments > 0 && c.filled >= c.segments - 1;
}

const LABEL = "font-pixel text-[length:var(--typo-label)]";

/** Total time a tick takes, from mount to settled (ms). */
export function tickDuration(): number {
  return REVEAL_TIMING.segment + REVEAL_TIMING.settle;
}

export type RevealMode = "reveal" | "tick";

/**
 * Drive one row through its reveal. `live` is decided once, at mount: a row
 * that mounts settled never replays. If `animate` turns false mid-reveal
 * (the player pages history), the row settles at once and stays settled.
 *
 * `mode: "tick"` is the short variant for a clock that advanced this beat:
 * it opens on the fill phase showing the previous count (`filled - 1`), adds
 * the new segment after one segment step, then holds and settles.
 *
 * Shared with SceneHud's clocks plate (#1291), so the panel and the HUD stage
 * the same set piece on the same timings.
 */
export function useRevealPhase(filled: number, live: boolean, mode: RevealMode = "reveal") {
  const startShown = mode === "tick" ? Math.max(0, filled - 1) : 0;
  const startPhase: RevealPhase = mode === "tick" ? "fill" : "slide";
  const [running, setRunning] = React.useState(live);
  const [phase, setPhase] = React.useState<RevealPhase>(live ? startPhase : "settled");
  const [shown, setShown] = React.useState(live ? startShown : filled);
  // The fill count the reveal counts up to is the one it mounted with.
  const filledAtMount = React.useRef(filled);
  const modeAtMount = React.useRef(mode);

  React.useEffect(() => {
    if (!live) setRunning(false);
  }, [live]);

  React.useEffect(() => {
    if (!running) return;
    const target = filledAtMount.current;
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (modeAtMount.current === "tick") {
      setPhase("fill");
      setShown(Math.max(0, target - 1));
      timers.push(setTimeout(() => setShown(target), REVEAL_TIMING.segment));
      timers.push(setTimeout(() => setRunning(false), tickDuration()));
      return () => timers.forEach(clearTimeout);
    }
    setPhase("slide");
    setShown(0);
    let at = REVEAL_TIMING.slide;
    timers.push(setTimeout(() => setPhase("name"), at));
    at += REVEAL_TIMING.name;
    timers.push(setTimeout(() => setPhase("doom"), at));
    at += REVEAL_TIMING.doom;
    timers.push(setTimeout(() => setPhase("fill"), at));
    for (let i = 1; i <= target; i++) {
      // The first segment fills as the fill phase opens, then one per step.
      const when = at + REVEAL_TIMING.segment * (i - 1);
      timers.push(setTimeout(() => setShown(i), when));
    }
    at += REVEAL_TIMING.segment * Math.max(0, target - 1) + REVEAL_TIMING.settle;
    timers.push(setTimeout(() => setRunning(false), at));
    return () => timers.forEach(clearTimeout);
  }, [running]);

  // Once settled the row tracks the live snapshot (a later tick shows).
  return running
    ? { phase, shown, live: true }
    : { phase: "settled" as const, shown: filled, live: false };
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

/** A clock that was already showing — unchanged by the reveal work. */
function ClockRow({ clock: c }: { clock: ClockSnapshot }) {
  // One stage from doom. The feel-report's §(b)5 point is that a
  // clock about to land should be legible at a glance, not only
  // in the tick line of the beat that advanced it — the player
  // needs to feel it standing there between turns.
  const critical = isCritical(c);
  return (
    <div
      data-testid={`clock-row-${c.id}`}
      data-phase="settled"
      data-critical={critical ? "true" : "false"}
      className={`flex flex-col gap-1 ${critical ? "border-pixel border-[var(--error)] p-1.5" : ""}`}
      title={c.doom}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span
          className={`min-w-0 truncate font-pixel text-[length:var(--typo-label)] uppercase ${
            critical ? "animate-pulse text-[var(--error)]" : "text-[var(--foreground-muted)]"
          }`}
        >
          {c.name}
          {c.paused ? " ⏸" : ""}
        </span>
        <span
          className={`flex-shrink-0 font-pixel text-[length:var(--typo-label)] ${
            critical ? "text-[var(--error)]" : "text-[var(--foreground-muted)]"
          }`}
        >
          {c.filled}/{c.segments}
        </span>
      </div>
      <PixelSegmentBar
        value={c.filled}
        max={c.segments}
        gap={2}
        className="text-[var(--error)] [&>div]:!h-2.5 [&>div]:!w-2.5"
      />
      {critical && (
        <span className="font-pixel text-[length:var(--typo-label)] uppercase tracking-widest text-[var(--error)]">
          ◆ {criticalLabel(c)}
        </span>
      )}
    </div>
  );
}

/** A clock revealed this turn: the set piece, then a settled row. */
function RevealClockRow({
  clock,
  animate,
  played,
}: {
  clock: ClockSnapshot;
  /** Stage the reveal (live beat, motion allowed). */
  animate: boolean;
  /** Clock ids whose reveal already played in this panel — never replay. */
  played: Set<string>;
}) {
  const [liveAtMount] = React.useState(() => animate && !played.has(clock.id));
  React.useEffect(() => {
    if (liveAtMount) played.add(clock.id);
  }, [liveAtMount, played, clock.id]);

  const { phase, shown, live } = useRevealPhase(clock.filled, liveAtMount && animate);
  const settled = phase === "settled";
  const critical = settled && isCritical(clock);
  // Fade classes only on a live reveal — a static row has nothing to fade.
  const fade = live ? "animate-pixel-fade-in" : "";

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
      initial={liveAtMount ? "hidden" : false}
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
          {criticalLabel(clock)}
        </span>
      ) : null}
    </motion.div>
  );
}

/** A visible clock that ticked this beat: pulse, fill the new segment, settle. */
function TickClockRow({
  clock,
  animate,
  played,
}: {
  clock: ClockSnapshot;
  /** Stage the tick (live beat, motion allowed). */
  animate: boolean;
  /** Keys of set pieces that already played in this panel — never replay. */
  played: Set<string>;
}) {
  // Keyed by the stage it ticked to, so a later tick of the same clock plays.
  const key = `tick:${clock.id}:${clock.filled}`;
  const [liveAtMount] = React.useState(() => animate && !played.has(key));
  React.useEffect(() => {
    if (liveAtMount) played.add(key);
  }, [liveAtMount, played, key]);

  const { phase, shown, live } = useRevealPhase(clock.filled, liveAtMount && animate, "tick");
  const settled = phase === "settled";
  const critical = settled && isCritical(clock);
  // The segment that just filled — the only one that fades in.
  const newIndex = live && shown >= clock.filled ? clock.filled - 1 : -1;

  const border = !settled
    ? "border-pixel border-[var(--warning)] p-1.5"
    : critical
      ? "border-pixel border-[var(--error)] p-1.5"
      : "";

  const renderSegment = ({ filled, index }: PixelSegmentRenderProps) => (
    <div
      key={index}
      data-testid={index === newIndex ? "clock-tick-segment" : undefined}
      className={index === newIndex ? "animate-pixel-fade-in" : undefined}
      style={{
        width: "16px",
        height: "16px",
        backgroundColor: filled ? "currentColor" : "transparent",
        border: "2px solid currentColor",
      }}
    />
  );

  return (
    <div
      data-testid={`clock-row-${clock.id}`}
      data-phase={phase}
      data-filled={shown}
      data-critical={critical ? "true" : "false"}
      className={`flex flex-col gap-1 ${border}`}
      title={clock.doom}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span
          className={`min-w-0 truncate uppercase ${LABEL} ${
            critical
              ? "animate-pulse text-[var(--error)]"
              : settled
                ? "text-[var(--foreground-muted)]"
                : "animate-pulse text-[var(--warning)]"
          }`}
        >
          {clock.name}
          {clock.paused ? " ⏸" : ""}
        </span>
        <span
          className={`flex-shrink-0 ${LABEL} ${
            critical ? "text-[var(--error)]" : "text-[var(--foreground-muted)]"
          }`}
        >
          {shown}/{clock.segments}
        </span>
      </div>
      <PixelSegmentBar
        value={shown}
        max={clock.segments}
        gap={2}
        renderSegment={live ? renderSegment : undefined}
        className="text-[var(--error)] [&>div]:!h-2.5 [&>div]:!w-2.5"
      />
      {critical ? (
        <span className={`uppercase tracking-widest text-[var(--error)] ${LABEL}`}>
          <span aria-hidden="true">◆ </span>
          {criticalLabel(clock)}
        </span>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

export function WorldPanel({
  clocks,
  location,
  time,
  title = "World",
  revealedClockIds = [],
  tickedClockIds = [],
  animateReveal = false,
  className,
}: {
  clocks: ClockSnapshot[];
  location: string | null;
  time?: TimeSnapshot;
  title?: string;
  /** Clocks that became player-visible this turn (`GameFrame.revealedClockIds`). */
  revealedClockIds?: string[];
  /**
   * Visible clocks that ticked this beat (the focused beat's
   * `resolution.clocksTicked`, hidden ticks excluded). Each row pulses and
   * fills its new segment on the live beat; a revealed clock plays the
   * reveal instead.
   */
  tickedClockIds?: string[];
  /**
   * Stage the reveal set piece — true only on the live beat. History paging
   * and read-only past turns pass false and the revealed rows show settled.
   */
  animateReveal?: boolean;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const animate = animateReveal && !reduceMotion;
  const revealed = new Set(revealedClockIds);
  const ticked = new Set(tickedClockIds);
  // Survives frame changes within this panel, so paging back to the live
  // frame does not replay a reveal the player already watched.
  const played = React.useRef(new Set<string>()).current;

  return (
    <Frame variant="default" title={title} fillContent className={className}>
      {/* overflow-x-hidden: a reveal slides in from past the panel's right edge. */}
      <div className="flex h-full flex-col gap-2 overflow-y-auto overflow-x-hidden">
        <div className="break-words text-[length:var(--typo-label)] leading-snug text-[var(--foreground-muted)] [overflow-wrap:anywhere]">
          <span className="font-pixel text-[length:var(--typo-label)] uppercase text-[var(--foreground)]">
            Where{" "}
          </span>
          {location ?? "Unknown"}
          {time && (
            <div className="mt-0.5 font-pixel text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
              {time.formatted}
            </div>
          )}
        </div>
        {clocks.length === 0 ? (
          <span className="text-[length:var(--typo-label)] italic text-[var(--foreground-muted)]">
            No clocks running.
          </span>
        ) : (
          clocks.map((c) =>
            revealed.has(c.id) ? (
              <RevealClockRow key={c.id} clock={c} animate={animate} played={played} />
            ) : ticked.has(c.id) ? (
              <TickClockRow
                // Keyed by stage: a clock that ticks again on the next live beat
                // remounts, so its played-set check runs for the new stage.
                key={`tick:${c.id}:${c.filled}`}
                clock={c}
                animate={animate}
                played={played}
              />
            ) : (
              <ClockRow key={c.id} clock={c} />
            )
          )
        )}
      </div>
    </Frame>
  );
}
