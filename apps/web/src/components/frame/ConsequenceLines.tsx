"use client";

/**
 * Consequence lines (#1259) — what an outcome's roll cost, drawn under the
 * outcome: the push line (with any trauma), then one line per clock it
 * ticked. Shared by BeatReel and TurnLog (#1291); moved out of BeatReel
 * unchanged.
 */

import React from "react";
import type { FrameClockTick, FrameResolution } from "@mythxengine/types";

export const PROSE =
  "break-words whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--foreground)] [overflow-wrap:anywhere]";

export function stressLabel(n: number): string {
  return `${n} stress`;
}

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
 * The push line, with the trauma the push cost appended. `bonusLabel` is the
 * world's push-bonus expression (`stressCosts.pushBonus.expression`, e.g.
 * "1d4" or "2d4+1"); without it the line shows the bonus rolled
 * (`pushed.bonus` is the rolled amount, not an expression).
 */
export function pushTraumaText(pushed: FramePushed, bonusLabel?: string): string {
  const bonus = bonusLabel ? `+${bonusLabel}` : `+${pushed.bonus}`;
  const base = `Pushed · ${bonus} · ${stressLabel(pushed.stressCost)}`;
  return pushed.traumaGained ? `${base} · Trauma — ${pushed.traumaGained}` : base;
}

export function PushTraumaLine({
  pushed,
  bonusLabel,
}: {
  pushed: FramePushed;
  /** The world's push-bonus expression, for the line's `+<expression>`. */
  bonusLabel?: string;
}) {
  return (
    <p data-reel-line="push-trauma" className={`${REEL_LINE} ${CONSEQUENCE_TONE_TEXT.error}`}>
      {pushTraumaText(pushed, bonusLabel)}
    </p>
  );
}

/** Every line an outcome beat's resolution adds to the reel, in reel order. */
export function ConsequenceLines({
  resolution,
  pushBonusDice,
}: {
  /** The resolution's push and clock ticks (a full `FrameResolution` fits). */
  resolution: Pick<FrameResolution, "pushed" | "clocksTicked">;
  /** The world's push-bonus expression, for the push line's `+<expression>`. */
  pushBonusDice?: string;
}) {
  return (
    <>
      {resolution.pushed && (
        <PushTraumaLine pushed={resolution.pushed} bonusLabel={pushBonusDice} />
      )}
      {resolution.clocksTicked.map((tick, index) => (
        <ClockTickLine key={`${tick.clockId}-${index}`} tick={tick} />
      ))}
    </>
  );
}
