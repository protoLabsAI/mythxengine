"use client";

/**
 * SceneHud — the minimal HUD drawn over the scene image (#1291 M1.1), the
 * HUD the PlayScreenChat comp proves. It carries what PartyPanel and
 * WorldPanel show, cut to what the player needs at a glance:
 *
 *   - top-left: a plate with the location name and the game time,
 *   - top-right: a plate of running clocks (GlyphKit SegmentClock), drawn
 *     only while at least one is running,
 *   - bottom edge: a slim party strip — avatar, name, HP and stress meters.
 *     Up to four members; past that the player character leads, three more
 *     follow, and "+N" folds the rest.
 *
 * Nothing else goes on the art: no section labels, eyebrows or turn
 * counters (#863 play-surface rule; KJ: "Need to keep the HUD minimal and
 * clean"). Plates sit on --surface-overlay with --foreground-primary /
 * --foreground-secondary text at --typo-label or larger.
 *
 * A clock revealed this turn (`revealedClockIds`) plays WorldPanel's set
 * piece compacted into the plate — slide in, name, doom line, fill one
 * segment at a time inside a --warning border, settle. A clock that ticked
 * this beat (`tickedClockIds`) pulses while its new segment fills. Both run
 * on the live beat only (`animateReveal`), never replay, and with reduced
 * motion render their end state at once. Narration never waits on them.
 *
 * The overlay is absolutely positioned: render it inside the scene band's
 * `relative` container. With no art configured there is no band to draw on,
 * so `variant="row"` lays the same plates out as one ~40px row instead
 * (location + time inline, the party strip taking the middle, clocks last).
 */

import React from "react";
import { motion } from "framer-motion";
import { SegmentClock } from "@mythxengine/glyphkit";
import {
  PixelHealthBar,
  PixelSegmentBar,
  slideRightVariants,
  useReducedMotion,
} from "@mythxengine/glyphkit/motion";
import type { CharacterSnapshot, ClockSnapshot, GameFrame } from "@mythxengine/types";
import { InitialsAvatar } from "./InitialsAvatar";
import { reached, useRevealPhase, type RevealMode } from "./WorldPanel";

/** Past this many members the strip folds the rest into "+N". */
export const MAX_STRIP_MEMBERS = 4;

/** Every HUD plate: the overlay surface, readable text tokens, the 11px floor. */
const PLATE =
  "pointer-events-auto border-pixel border-[var(--foreground-secondary)] bg-[var(--surface-overlay)] " +
  "font-pixel text-[length:var(--typo-label)] text-[var(--foreground-primary)]";

/**
 * Clocks the plate shows: running ones (not paused, not yet full), plus any
 * clock staging a reveal or tick this beat so its set piece has somewhere to
 * play. `clocks` is already player-visible (the projection filters).
 */
export function hudClocks(
  clocks: ClockSnapshot[],
  staged: ReadonlySet<string> = new Set()
): ClockSnapshot[] {
  return clocks.filter((c) => staged.has(c.id) || (!c.paused && c.filled < c.segments));
}

/**
 * The members the strip draws, and how many it folds into "+N". Up to
 * MAX_STRIP_MEMBERS draw in party order; past that the player character
 * leads, the next members fill the remaining slots, and the rest fold.
 */
export function stripMembers(party: CharacterSnapshot[]): {
  shown: CharacterSnapshot[];
  hidden: number;
} {
  if (party.length <= MAX_STRIP_MEMBERS) return { shown: party, hidden: 0 };
  const pc = party.find((m) => m.isPlayer) ?? party[0];
  const rest = party.filter((m) => m !== pc).slice(0, MAX_STRIP_MEMBERS - 1);
  return { shown: [pc, ...rest], hidden: party.length - MAX_STRIP_MEMBERS };
}

// ---------------------------------------------------------------- plates

function LocationPlate({
  location,
  time,
  inline = false,
}: {
  location: GameFrame["location"];
  time: GameFrame["time"];
  /** One line (the plate row) instead of two stacked (on the art). */
  inline?: boolean;
}) {
  if (!location && !time) return null;
  return (
    <div
      data-hud="location"
      className={`${PLATE} flex min-w-0 ${
        inline ? "max-w-[40%] items-center gap-2 px-2" : "max-w-[55%] flex-col gap-1 px-2 py-1"
      }`}
    >
      {location ? <span className="truncate uppercase">{location}</span> : null}
      {time ? (
        <span className={`${inline ? "shrink-0" : "truncate"} text-[var(--foreground-secondary)]`}>
          {time.formatted}
        </span>
      ) : null}
    </div>
  );
}

/** One clock on the plate: static, or staging its reveal / tick on the live beat. */
function HudClock({
  clock,
  mode,
  animate,
  played,
}: {
  clock: ClockSnapshot;
  /** `null` for a clock that was already showing and didn't move. */
  mode: RevealMode | null;
  animate: boolean;
  /** Keys of set pieces that already played in this HUD — never replay. */
  played: Set<string>;
}) {
  // A reveal plays once per clock; a tick once per stage it ticked to.
  const key = mode === "tick" ? `tick:${clock.id}:${clock.filled}` : `reveal:${clock.id}`;
  const [liveAtMount] = React.useState(() => mode !== null && animate && !played.has(key));
  React.useEffect(() => {
    if (liveAtMount) played.add(key);
  }, [liveAtMount, played, key]);

  const { phase, shown, live } = useRevealPhase(
    clock.filled,
    liveAtMount && animate,
    mode ?? "reveal"
  );
  const settled = phase === "settled";
  const ticking = live && mode === "tick";

  return (
    <motion.div
      data-testid={`hud-clock-${clock.id}`}
      data-phase={phase}
      data-filled={shown}
      variants={slideRightVariants}
      initial={liveAtMount && mode === "reveal" ? "hidden" : false}
      animate="visible"
      className={`flex flex-col items-end gap-0.5 ${
        settled ? "" : "border-pixel border-[var(--warning)]"
      } ${ticking ? "animate-pulse" : ""}`}
    >
      <SegmentClock
        variant="compact"
        label={clock.name}
        showLabel={reached(phase, "name")}
        filled={shown}
        total={clock.segments}
        mode={clock.type === "progress" ? "progress" : "countdown"}
        paused={clock.paused}
        doom={clock.doom}
        className="border-0 bg-transparent px-1 py-0 [&>span]:!text-[length:var(--typo-label)]"
      />
      {!settled && reached(phase, "doom") && clock.doom ? (
        <span
          data-testid="hud-clock-doom"
          className={`max-w-[16rem] px-1 text-right italic leading-snug text-[var(--foreground-primary)] ${
            live ? "animate-pixel-fade-in" : ""
          }`}
        >
          {clock.doom}
        </span>
      ) : null}
    </motion.div>
  );
}

function ClocksPlate({
  clocks,
  revealed,
  ticked,
  animate,
  played,
  inline = false,
}: {
  clocks: ClockSnapshot[];
  revealed: ReadonlySet<string>;
  ticked: ReadonlySet<string>;
  animate: boolean;
  played: Set<string>;
  /**
   * The plate row: clocks side by side, scrolling sideways past the row's
   * width — stacked, two would overflow its ~40px height and clip.
   */
  inline?: boolean;
}) {
  if (clocks.length === 0) return null;
  return (
    // overflow-hidden: a reveal slides in from past the plate's right edge.
    <div
      data-hud="clocks"
      className={`${PLATE} ml-auto flex gap-1 p-1 ${
        inline
          ? "min-w-0 flex-row items-center overflow-x-auto overflow-y-hidden"
          : "flex-col items-end overflow-hidden"
      }`}
    >
      {clocks.map((c) => {
        const mode: RevealMode | null = revealed.has(c.id)
          ? "reveal"
          : ticked.has(c.id)
            ? "tick"
            : null;
        return (
          <HudClock
            // Keyed by stage for a tick: a clock that ticks again on the next
            // live beat remounts, so its played check runs for the new stage.
            key={mode === "tick" ? `tick:${c.id}:${c.filled}` : c.id}
            clock={c}
            mode={mode}
            animate={animate}
            played={played}
          />
        );
      })}
    </div>
  );
}

function StripMember({ m }: { m: CharacterSnapshot }) {
  return (
    // A bounded 12rem (w-48), not flex-1: a solo character would otherwise
    // stretch its plate and HP bar across the whole scene art. min-w-0 still
    // lets four members shrink to fit a narrow band.
    <div data-member={m.id} className="flex w-48 min-w-0 items-center gap-2">
      <InitialsAvatar name={m.name} size={22} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate">{m.name}</span>
        <div className="flex items-center gap-2">
          {/* PixelHealthBar wraps its bar in an unstyled div, so the meter and sizing live on this one. */}
          <div
            data-hp
            role="meter"
            aria-label={`${m.name} health`}
            aria-valuemin={0}
            aria-valuemax={m.maxHp}
            aria-valuenow={m.hp}
            aria-valuetext={`${m.hp} of ${m.maxHp}`}
            className="min-w-0 flex-1"
          >
            <PixelHealthBar
              value={m.hp}
              max={m.maxHp}
              fillColor="var(--success)"
              className="h-1.5 w-full border border-black/50"
            />
          </div>
          {m.stress ? (
            <PixelSegmentBar
              value={m.stress.current}
              max={m.stress.max}
              meter={{ label: `${m.name} stress` }}
              gap={1}
              className="text-[var(--error)] [&>div]:!h-1.5 [&>div]:!w-1.5"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function PartyStrip({ party, inline = false }: { party: CharacterSnapshot[]; inline?: boolean }) {
  if (party.length === 0) return null;
  const { shown, hidden } = stripMembers(party);
  return (
    <div
      data-hud="party"
      // Sized to its members, never stretched: in the row it sits beside the
      // location plate (the clocks plate keeps ml-auto), and over the art
      // self-start stops the column's stretch from spanning the band.
      className={`${PLATE} flex min-w-0 max-w-full items-center gap-3 px-2 py-1 ${inline ? "" : "self-start"}`}
    >
      {shown.map((m) => (
        <StripMember key={m.id} m={m} />
      ))}
      {hidden > 0 ? (
        <span data-hud-more className="shrink-0 text-[var(--foreground-secondary)]">
          <span aria-hidden="true">+{hidden}</span>
          <span className="sr-only">and {hidden} more</span>
        </span>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ HUD

export interface SceneHudProps {
  location: GameFrame["location"];
  time?: GameFrame["time"];
  /** Player-visible clocks (`GameFrame.clocks`). */
  clocks: GameFrame["clocks"];
  party: GameFrame["party"];
  /** Clocks that became player-visible this turn (`GameFrame.revealedClockIds`). */
  revealedClockIds?: GameFrame["revealedClockIds"];
  /**
   * Visible clocks that ticked this beat (the focused beat's
   * `resolution.clocksTicked`, hidden ticks excluded). A revealed clock
   * plays the reveal instead.
   */
  tickedClockIds?: string[];
  /**
   * Stage the reveal / tick set pieces — true only on the live beat.
   * Pass false to show the clocks settled at once.
   */
  animateReveal?: boolean;
  /**
   * `overlay` (default) draws over the scene art; `row` is the slim plate
   * row that stands in for the band when no art is configured.
   */
  variant?: "overlay" | "row";
  className?: string;
}

export function SceneHud({
  location,
  time,
  clocks,
  party,
  revealedClockIds = [],
  tickedClockIds = [],
  animateReveal = false,
  variant = "overlay",
  className,
}: SceneHudProps) {
  const reduceMotion = useReducedMotion();
  const animate = animateReveal && !reduceMotion;
  const revealed = new Set(revealedClockIds);
  const ticked = new Set(tickedClockIds);
  const shownClocks = hudClocks(clocks, new Set([...revealed, ...ticked]));
  // Survives frame changes within this HUD, so a re-render of the live
  // frame does not replay a set piece the player already watched.
  const played = React.useRef(new Set<string>()).current;
  const clocksPlate = (
    <ClocksPlate
      clocks={shownClocks}
      revealed={revealed}
      ticked={ticked}
      animate={animate}
      played={played}
      inline={variant === "row"}
    />
  );

  if (variant === "row") {
    return (
      <div
        data-testid="scene-hud"
        data-band="plates"
        className={`flex h-10 shrink-0 items-stretch gap-2 ${className ?? ""}`}
      >
        <LocationPlate location={location} time={time} inline />
        <PartyStrip party={party} inline />
        {clocksPlate}
      </div>
    );
  }

  return (
    <div
      data-testid="scene-hud"
      className={`pointer-events-none absolute inset-2 flex flex-col justify-between gap-2 ${className ?? ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <LocationPlate location={location} time={time} />
        {clocksPlate}
      </div>
      <PartyStrip party={party} />
    </div>
  );
}
