"use client";

/**
 * OutcomeCard — the roll result as a small inline card in the turn log, the
 * renderer of TurnLog's `outcome` blocks (#1291; it was the RollStrip docked
 * under the narration before the chat-log screen). KJ playtest 2026-11-29:
 * the card must never push the prose down, and must carry only what the
 * player needs.
 *
 * Left to right: the d20 face (the natural roll), the tier's short label in
 * the tier colour, the trait ("STEALTH" from "STEALTH · DC 12"), and what
 * the roll needed ("needs 12"; "needs ≤45" in roll-under worlds). Attacks carry no margin, so
 * they show their test label as is and no "needs". No position/effect, no
 * summary sentence, no resist cost — no mechanic chrome (#863).
 *
 * The visible card is decorative for assistive tech: the root is a
 * `role="status"` region whose accessible text is "<TIER>. <summary>",
 * the diegetic summary the card does not show.
 */

import { DieFace, OUTCOME_TIERS, type DieFaceTone } from "@mythxengine/glyphkit";
import type { FrameResolution } from "@mythxengine/types";

/** Tier label colour — the `--outcome-*` tokens with status-colour fallbacks. */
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

/**
 * The trait the roll tested: the part of a test's label before " · "
 * ("WIT · DC 14" → "WIT"). Attacks (no margin) keep their label as is
 * ("Iron Knife vs Enforcer").
 */
export function rollTrait(resolution: FrameResolution): string | undefined {
  const { testLabel, roll } = resolution;
  if (!testLabel) return undefined;
  if (roll.margin === undefined) return testLabel;
  return testLabel.split(" · ")[0]?.trim() || testLabel;
}

/**
 * What the roll needed, or undefined for attacks (no margin). Roll-high:
 * margin = total − DC, so the DC is total − margin. Roll-under: margin =
 * target − total, so the target is total + margin.
 */
export function rollNeeded(roll: FrameResolution["roll"]): number | undefined {
  if (roll.margin === undefined) return undefined;
  return roll.rollUnder ? roll.total + roll.margin : roll.total - roll.margin;
}

export function OutcomeCard({
  resolution,
  animateRoll = false,
}: {
  resolution: FrameResolution;
  /**
   * Tumble the die face — only on the live beat. Replayed turns show the
   * settled face. Reduced motion is handled by DieFace.
   */
  animateRoll?: boolean;
}) {
  const { tier, summary, roll } = resolution;
  const tierLabel = OUTCOME_TIERS[tier].shortLabel;
  const spoken = `${tierLabel}. ${summary}`;
  const trait = rollTrait(resolution);
  const needed = rollNeeded(roll);

  return (
    <div
      role="status"
      aria-label={spoken}
      data-tier={tier}
      data-testid="roll-card"
      className="flex shrink-0 items-center gap-2 self-start overflow-hidden whitespace-nowrap border-pixel border-[var(--foreground-muted)] bg-[var(--surface)] px-2 py-1 font-pixel text-[length:var(--typo-label)] uppercase"
    >
      <span className="sr-only">{spoken}</span>
      <span aria-hidden="true" className="flex min-w-0 items-center gap-2">
        <DieFace
          size="sm"
          sides={20}
          value={roll.natural}
          tone={dieTone(tier)}
          tumble={animateRoll}
        />
        {trait && (
          <span data-testid="roll-strip-test" className="min-w-0 truncate text-[var(--info)]">
            {trait}
          </span>
        )}
        {needed !== undefined && (
          <span
            data-testid="roll-strip-needed"
            className="shrink-0 normal-case text-[var(--foreground-muted)]"
          >
            needs {roll.rollUnder ? `≤${needed}` : needed}
          </span>
        )}
        <span className={`shrink-0 tracking-widest ${TIER_TEXT[tier]}`}>{tierLabel}</span>
      </span>
    </div>
  );
}
