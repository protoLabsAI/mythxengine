"use client";

/**
 * RollStrip — the roll result as ONE fixed-height line, docked directly
 * above the action bar (KJ playtest 2026-11-28: the multi-line
 * OutcomeCard landed where scene art goes and shoved the prose down when
 * it mounted).
 *
 * Left to right: the d20 face, the tier's short label in the tier colour,
 * the test label (truncated, never wrapping), position/effect when the
 * world frames rolls by them, and — right-aligned — the resist cost when
 * the world has one. Always h-8, so mounting it never moves anything.
 *
 * The visible line is decorative for assistive tech: the root is a
 * `role="status"` region whose accessible text is "<TIER>. <summary>",
 * the diegetic summary the strip has no room to show.
 */

import { DieFace, OUTCOME_TIERS, StakesChips, type DieFaceTone } from "@mythxengine/glyphkit";
import type { FrameResolution, FrameStressCosts } from "@mythxengine/types";

/** Tier label colour — the `--outcome-*` tokens with OutcomeCard's status fallbacks. */
const TIER_TEXT: Record<FrameResolution["tier"], string> = {
  critical_success: "text-[var(--outcome-critical-success,var(--warning))]",
  success: "text-[var(--outcome-success,var(--success))]",
  partial: "text-[var(--outcome-partial,var(--warning))]",
  failure: "text-[var(--outcome-failure,var(--error))]",
  critical_failure: "text-[var(--outcome-critical-failure,var(--error))]",
};

/** The die face takes the crit tones; every other tier is neutral. */
export function dieTone(tier: FrameResolution["tier"]): DieFaceTone {
  if (tier === "critical_success") return "critical-success";
  if (tier === "critical_failure") return "critical-failure";
  return "neutral";
}

/** What a resist spends in this world: "1–3 stress", or "2 stress" when flat. */
export function resistCostLabel(resist: FrameStressCosts["resist"] | undefined): string {
  if (!resist) return "stress";
  return resist.min === resist.max ? `${resist.min} stress` : `${resist.min}–${resist.max} stress`;
}

export function RollStrip({
  resolution,
  resistCost,
  animateRoll = false,
}: {
  resolution: FrameResolution;
  /** The world's resist cost range (frame.stressCosts.resist). */
  resistCost?: FrameStressCosts["resist"];
  /**
   * Tumble the die face — only on the live beat. Replayed turns show the
   * settled face. Reduced motion is handled by DieFace.
   */
  animateRoll?: boolean;
}) {
  const { tier, summary, testLabel, roll, position, effect } = resolution;
  const tierLabel = OUTCOME_TIERS[tier].shortLabel;
  const spoken = `${tierLabel}. ${summary}`;

  return (
    <div
      role="status"
      aria-label={spoken}
      data-tier={tier}
      className="flex h-8 shrink-0 items-center gap-2 overflow-hidden whitespace-nowrap border-pixel border-[var(--foreground-muted)] bg-[var(--surface)] px-2 font-pixel text-[length:var(--typo-label)] uppercase"
    >
      <span className="sr-only">{spoken}</span>
      <span aria-hidden="true" className="flex min-w-0 flex-1 items-center gap-2">
        <DieFace
          size="sm"
          sides={20}
          value={roll.natural}
          tone={dieTone(tier)}
          tumble={animateRoll}
        />
        <span className={`shrink-0 tracking-widest ${TIER_TEXT[tier]}`}>{tierLabel}</span>
        {testLabel && (
          <span data-testid="roll-strip-test" className="min-w-0 truncate text-[var(--info)]">
            {testLabel}
          </span>
        )}
        {(position || effect) && (
          <StakesChips
            variant="inline"
            showTest={false}
            stakes={{ position, effect }}
            className="shrink-0 text-[length:var(--typo-label)]"
          />
        )}
      </span>
      {resistCost && (
        <span
          aria-hidden="true"
          data-testid="roll-strip-resist"
          className="ml-auto shrink-0 text-[var(--foreground-muted)]"
        >
          RESIST · {resistCostLabel(resistCost)}
        </span>
      )}
    </div>
  );
}
