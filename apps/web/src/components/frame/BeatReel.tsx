"use client";

/**
 * BeatReel — one turn's beats stacked in the narration frame (#863 Phase 1).
 *
 * KJ's call (2026-11-12, #863 comment 7206544838): every beat of a turn stays
 * on screen, one under another, in commit order: the stakes line, the
 * collapsed line of a resolved decision, then the prose. No auto-advance, no
 * tap-to-page.
 *
 * - **Stakes** beats are one attempt line plus GlyphKit's StakesChips.
 * - **Outcome** beats draw no roll here: the roll docks in FrameSurface's
 *   RollStrip above the action bar (KJ playtest 2026-11-28). What the roll
 *   cost stays in the reel as consequence lines (#1259): the push line (with
 *   any trauma), then one line per clock it ticked. They keep their
 *   live-region announcement and any collapsed decision line.
 * - **Narration** beats (and the other prose-shaped kinds: consequence,
 *   activity, reveal) are prose. `streamingText` is the narration beat still
 *   arriving; it renders last with the ▌ cursor, as FrameSurface's streaming
 *   branch does.
 * - **A resolved decision** — a beat whose `awaiting` was followed by more
 *   beats — collapses to one line under it ("Pushed · +1d6 · 2 stress"). An
 *   open decision (the last beat's `awaiting`) adds nothing here: the
 *   DecisionPanel docks in the action-bar slot. A stakes confirm needs no
 *   line of its own; the stakes line already is its collapsed form.
 *
 * History paging: with `focusedIndex` set, every other beat dims one opacity
 * step. No banner, no new colour, no per-mechanic chip or label.
 *
 * Accessibility: one polite live region announces each committed beat (the
 * last one). Streaming text is not in it, so it is not read token by token.
 *
 * Presentational only: the page owns beats, paging and the decision panel.
 */

import React from "react";
import { StakesChips, useReducedMotion } from "@mythxengine/glyphkit";
import type {
  FrameAwaiting,
  FrameClockTick,
  FrameResolution,
  GameFrame,
  OutcomeTier,
} from "@mythxengine/types";

/** How the player answered a decision: the panel's commit or decline button. */
export type BeatDecisionChoice = "commit" | "decline";

export interface BeatReelProps {
  /** The turn's committed beats, in commit order. */
  beats: GameFrame[];
  /** History paging: the beat being looked at. The others dim. */
  focusedIndex?: number;
  /** Prose of the narration beat still streaming in. */
  streamingText?: string;
  /**
   * The player's answer per `decisionId`, for collapsing resolved decisions.
   * A push needs none: a later outcome carrying `resolution.pushed` says it
   * was taken.
   */
  choices?: Record<string, BeatDecisionChoice>;
  /** Force reduced motion (stories); defaults to the OS preference. */
  reducedMotion?: boolean;
  className?: string;
}

const TIER_LABEL: Record<OutcomeTier, string> = {
  critical_success: "Critical success",
  success: "Success",
  partial: "Partial",
  failure: "Failure",
  critical_failure: "Critical failure",
};

const PROSE =
  "break-words whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--foreground)] [overflow-wrap:anywhere]";

/** One beat's dim state: the opacity step, and nothing else. */
const DIMMED = "opacity-40";

function stressLabel(n: number): string {
  return `${n} stress`;
}

// ------------------------------------------------- consequence lines (#1259)

/** The decision line's voice: pixel face at the type floor, tracked caps. */
const REEL_LINE =
  "font-pixel text-[length:var(--typo-label)] uppercase tracking-widest leading-relaxed";

/** A consequence line's tone. */
export type ConsequenceTone = "warning" | "error" | "muted";

/**
 * Each tone's colour: the text-grade tokens (#1274), which hold AA on
 * `--surface`. The bare `--warning` / `--error` / `--foreground-muted` don't.
 */
export const CONSEQUENCE_TONE_TEXT: Record<ConsequenceTone, string> = {
  warning: "text-[var(--warning-text)]",
  error: "text-[var(--error-text)]",
  muted: "text-[var(--foreground-muted-text)]",
};

/** The CSS variable each tone reads (what a contrast check measures). */
export const CONSEQUENCE_TONE_VAR: Record<ConsequenceTone, string> = {
  warning: "--warning-text",
  error: "--error-text",
  muted: "--foreground-muted-text",
};

type FramePushed = NonNullable<FrameResolution["pushed"]>;

/**
 * A clock tick under the outcome beat. A visible tick names the clock and
 * its stage (DOOM when it fills), then its stage narrative as prose. A hidden
 * tick says only that something advanced: never its name, stages or
 * narrative.
 */
export function ClockTickLine({
  tick,
  showNarrative = true,
}: {
  tick: FrameClockTick;
  showNarrative?: boolean;
}) {
  if (tick.hidden) {
    return (
      <p data-reel-line="clock-hidden" className={`${REEL_LINE} ${CONSEQUENCE_TONE_TEXT.muted}`}>
        <span className="sr-only">A hidden clock advances</span>
        <span aria-hidden="true">⏵ ▓▓▓▓▓ ADVANCES…</span>
      </p>
    );
  }
  const tone: ConsequenceTone = tick.reachedDoom ? "error" : "warning";
  const stages =
    tick.currentStage !== undefined && tick.totalStages !== undefined
      ? ` ${tick.currentStage}/${tick.totalStages}`
      : "";
  return (
    <>
      <p
        data-reel-line={tick.reachedDoom ? "clock-doom" : "clock-tick"}
        className={`${REEL_LINE} ${CONSEQUENCE_TONE_TEXT[tone]}`}
      >
        {/* The marker is decorative: the words carry the meaning. */}
        <span aria-hidden="true">⏵ </span>
        {`${tick.name}${stages}`}
      </p>
      {showNarrative && tick.narrative && <p className={PROSE}>{tick.narrative}</p>}
    </>
  );
}

/**
 * The push line, with the trauma the push cost appended. `bonusDice` is the
 * push offer's dice count; without it the line shows the bonus rolled
 * (`pushed.bonus` is the rolled amount, not a dice count).
 */
export function pushTraumaText(pushed: FramePushed, bonusDice?: number): string {
  const bonus = bonusDice !== undefined ? `+${bonusDice}d6` : `+${pushed.bonus}`;
  const base = `Pushed · ${bonus} · ${stressLabel(pushed.stressCost)}`;
  return pushed.traumaGained ? `${base} · Trauma — ${pushed.traumaGained}` : base;
}

export function PushTraumaLine({ pushed, bonusDice }: { pushed: FramePushed; bonusDice?: number }) {
  return (
    <p data-reel-line="push-trauma" className={`${REEL_LINE} ${CONSEQUENCE_TONE_TEXT.error}`}>
      {pushTraumaText(pushed, bonusDice)}
    </p>
  );
}

/** Every line an outcome beat's resolution adds to the reel, in reel order. */
export function ConsequenceLines({
  resolution,
  pushBonusDice,
}: {
  resolution: FrameResolution;
  /** The push offer's dice count, for the push line's `+Nd6`. */
  pushBonusDice?: number;
}) {
  return (
    <>
      {resolution.pushed && <PushTraumaLine pushed={resolution.pushed} bonusDice={pushBonusDice} />}
      {resolution.clocksTicked.map((tick) => (
        <ClockTickLine key={tick.clockId} tick={tick} />
      ))}
    </>
  );
}

/** The dice count of the push offer at or before `index` — the one a push answered. */
function pushOfferDice(beats: GameFrame[], index: number): number | undefined {
  for (let i = index; i >= 0; i--) {
    const awaiting = beats[i]?.awaiting;
    if (awaiting?.kind === "push") return awaiting.bonusDice;
  }
  return undefined;
}

/** The collapsed one-liner for a decision the turn has moved past. */
export function decisionLine(
  awaiting: FrameAwaiting,
  later: GameFrame[],
  choice: BeatDecisionChoice | undefined
): string | null {
  switch (awaiting.kind) {
    case "stakes_confirm":
      return null;
    case "push": {
      const pushed = choice ?? (later.some((b) => b.resolution?.pushed) ? "commit" : "decline");
      return pushed === "commit"
        ? `Pushed · +${awaiting.bonusDice}d6 · ${stressLabel(awaiting.stressCost)}`
        : "Accepted the roll";
    }
    case "resist": {
      const range =
        awaiting.stressMin === awaiting.stressMax
          ? stressLabel(awaiting.stressMin)
          : `${awaiting.stressMin}–${awaiting.stressMax} stress`;
      if (choice === "commit") return `Resisted · ${awaiting.severity} · ${range}`;
      if (choice === "decline") return `Took the hit · ${awaiting.severity}`;
      return `Resist · ${awaiting.severity}`;
    }
    case "bargain": {
      const cost = [
        awaiting.cost.stress ? stressLabel(awaiting.cost.stress) : null,
        awaiting.cost.clockTicks
          ? `${awaiting.cost.clockTicks} ${awaiting.cost.clockTicks === 1 ? "tick" : "ticks"}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ");
      if (choice === "commit") return cost ? `Took the bargain · ${cost}` : "Took the bargain";
      if (choice === "decline") return "Refused the bargain";
      return "Bargain";
    }
  }
}

/** The attempt and stakes a stakes beat shows. */
function stakesOf(beat: GameFrame) {
  if (beat.awaiting?.kind === "stakes_confirm") {
    return { attempt: beat.awaiting.attempt, stakes: beat.awaiting.stakes };
  }
  return { attempt: beat.playerInput ?? beat.narration, stakes: undefined };
}

/** What the live region says when a beat commits. */
function announcementOf(beat: GameFrame): string {
  switch (beat.beatKind) {
    case "stakes":
      return stakesOf(beat).attempt;
    case "outcome":
      return beat.resolution
        ? `${TIER_LABEL[beat.resolution.tier]}. ${beat.resolution.summary}`
        : beat.narration;
    default:
      return beat.narration;
  }
}

function BeatBody({ beat, pushBonusDice }: { beat: GameFrame; pushBonusDice?: number }) {
  switch (beat.beatKind) {
    case "stakes": {
      const { attempt, stakes } = stakesOf(beat);
      return (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-pixel text-[length:var(--typo-label)] uppercase tracking-widest text-[var(--foreground)]">
            {attempt}
          </span>
          {stakes && <StakesChips variant="chips" stakes={stakes} />}
        </div>
      );
    }
    case "outcome":
      // The roll docks in FrameSurface's RollStrip above the action bar,
      // not in the reel (KJ playtest 2026-11-28); what it cost — push,
      // trauma, clock ticks — stays here (#1259). The beat still announces
      // through the live region below.
      return beat.resolution ? (
        <ConsequenceLines resolution={beat.resolution} pushBonusDice={pushBonusDice} />
      ) : null;
    default:
      return beat.narration ? <p className={PROSE}>{beat.narration}</p> : null;
  }
}

export function BeatReel({
  beats,
  focusedIndex,
  streamingText,
  choices,
  reducedMotion,
  className,
}: BeatReelProps) {
  const prefersReduced = useReducedMotion();
  const reduced = reducedMotion ?? prefersReduced;
  const paging = focusedIndex !== undefined;
  const streaming = streamingText !== undefined;
  const last = beats.at(-1);

  return (
    <div className={`flex flex-col gap-3 font-mono ${className ?? ""}`}>
      <ol className="flex flex-col gap-3">
        {beats.map((beat, i) => {
          const later = beats.slice(i + 1);
          const resolved = beat.awaiting && (later.length > 0 || streaming);
          // A taken push shows once: the outcome carrying `resolution.pushed`
          // draws the push line with its trauma, so the decision line that
          // would say "Pushed …" again stands down.
          const pushShown =
            beat.awaiting?.kind === "push" &&
            [beat, ...later].some((b) => b.beatKind === "outcome" && b.resolution?.pushed);
          const line =
            resolved && beat.awaiting && !pushShown
              ? decisionLine(beat.awaiting, later, choices?.[beat.awaiting.decisionId])
              : null;
          const dim = paging && i !== focusedIndex;
          return (
            <li
              key={beat.id}
              data-beat-kind={beat.beatKind ?? "narration"}
              aria-current={paging && i === focusedIndex ? "true" : undefined}
              className={`flex flex-col gap-2 ${dim ? DIMMED : ""} ${
                reduced ? "" : "motion-safe:transition-opacity motion-safe:duration-200"
              }`}
            >
              <BeatBody
                beat={beat}
                pushBonusDice={beat.resolution?.pushed ? pushOfferDice(beats, i) : undefined}
              />
              {line && (
                <p
                  data-decision-line
                  className="font-pixel text-[length:var(--typo-label)] uppercase tracking-widest text-[var(--foreground-muted)]"
                >
                  {line}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {streaming && (
        <p className={`${PROSE} ${paging ? DIMMED : ""}`} data-streaming>
          {streamingText}
          <span aria-hidden="true" className={reduced ? "" : "motion-safe:animate-pulse"}>
            ▌
          </span>
        </p>
      )}

      <div role="status" aria-live="polite" className="sr-only">
        {last ? announcementOf(last) : ""}
      </div>
    </div>
  );
}
