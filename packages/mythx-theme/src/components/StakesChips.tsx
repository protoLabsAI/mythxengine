/**
 * StakesChips — position / effect (+ optional test line) readout for
 * FitD-style stakes: what a player risks BEFORE committing to the roll,
 * and what a resolution was rolled at.
 *
 * Ported from `apps/web/src/components/frame/ParserInput.tsx` (inline
 * StakesChips on action buttons) and the bordered Chip row in
 * `apps/web/src/components/frame/OutcomeCard.tsx`.
 *
 * Standalone chips for now — once the shared `Chip` primitive lands
 * (GlyphKit Batch G1) the internal chip styling should compose it.
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export const STAKES_POSITIONS = ["controlled", "risky", "desperate"] as const;
/** Position (risk level). Structurally identical to `ActionStakes["position"]` in `@mythxengine/types`. */
export type StakesPosition = (typeof STAKES_POSITIONS)[number];

export const STAKES_EFFECTS = ["limited", "standard", "great"] as const;
/** Effect level. Structurally identical to `ActionStakes["effect"]` in `@mythxengine/types`. */
export type StakesEffect = (typeof STAKES_EFFECTS)[number];

/**
 * Structural stand-in for `ActionStakes` from `@mythxengine/types` — the
 * design system stays dependency-free, the shapes match. Position and
 * effect are absent in worlds that don't use them; only the test line
 * shows then.
 */
export interface StakesDisplay {
  position?: StakesPosition;
  effect?: StakesEffect;
  /** Ability tested, e.g. "WIT". */
  ability?: string;
  /** Skill applied, e.g. "stealth". */
  skill?: string;
  /** Difficulty as display text — a level name ("hard") or DC. */
  difficulty?: string;
}

/**
 * Position → text color class. Controlled reads as safe (success),
 * desperate as danger (error) — the frame-surface convention
 * (ParserInput / OutcomeCard).
 */
export const STAKES_POSITION_COLORS: Record<StakesPosition, string> = {
  controlled: "text-[var(--success)]",
  risky: "text-[var(--warning)]",
  desperate: "text-[var(--error)]",
};

/** Position → bordered-chip classes (border + text). */
export const STAKES_POSITION_CHIP_CLASSES: Record<StakesPosition, string> = {
  controlled: "border-[var(--success)] text-[var(--success)]",
  risky: "border-[var(--warning)] text-[var(--warning)]",
  desperate: "border-[var(--error)] text-[var(--error)]",
};

/** Format the test line, e.g. "WIT · hard" or "stealth · hard". */
export function formatStakesTest(stakes: StakesDisplay): string {
  return [stakes.skill ?? stakes.ability, stakes.difficulty].filter(Boolean).join(" · ");
}

/**
 * Bordered pixel chip (the OutcomeCard chip shape). Internal until the
 * shared Chip primitive lands.
 */
function Chip({ className, children }: { className?: string; children: React.ReactNode }) {
  // cn() is safe here: `border-pixel*` is registered as its own tailwind-merge
  // class group in src/lib/cn.ts (pinned by cn-border-pixel.test.tsx), so it
  // no longer gets dropped against arbitrary border-color classes.
  return (
    <span
      className={cn(
        "whitespace-nowrap border-pixel px-1.5 py-0.5 font-pixel text-[8px] uppercase",
        className
      )}
    >
      {children}
    </span>
  );
}

export interface StakesChipsProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** The stakes to display. */
  stakes: StakesDisplay;
  /**
   * `inline` — tiny colored text spans for action buttons (ParserInput form).
   * `chips` — bordered pixel chips for resolution cards (OutcomeCard form).
   * Default `inline`.
   */
  variant?: "inline" | "chips";
  /** Show the test line ("WIT · hard") when present. Default true. */
  showTest?: boolean;
}

/**
 * StakesChips — color-coded position, effect, and the test line.
 *
 * @example
 * <StakesChips stakes={{ position: "risky", effect: "standard", ability: "WIT", difficulty: "hard" }} />
 * <StakesChips variant="chips" stakes={{ position: "desperate", effect: "limited" }} />
 */
export function StakesChips({
  stakes,
  variant = "inline",
  showTest = true,
  className,
  ...props
}: StakesChipsProps) {
  const test = showTest ? formatStakesTest(stakes) : "";

  if (variant === "chips") {
    return (
      <span className={cn("inline-flex flex-wrap items-center gap-1", className)} {...props}>
        {test && <Chip className="border-[var(--info)] text-[var(--info)]">{test}</Chip>}
        {stakes.position && (
          <Chip className={STAKES_POSITION_CHIP_CLASSES[stakes.position]}>{stakes.position}</Chip>
        )}
        {stakes.effect && (
          <Chip className="border-[var(--foreground-muted)] text-[var(--foreground-muted)]">
            {stakes.effect}
          </Chip>
        )}
      </span>
    );
  }

  return (
    <span
      className={cn("inline-flex items-center gap-1 font-pixel text-[7px] uppercase", className)}
      {...props}
    >
      {stakes.position && (
        <span className={STAKES_POSITION_COLORS[stakes.position]}>{stakes.position}</span>
      )}
      {stakes.effect && <span className="text-[var(--foreground-muted)]">{stakes.effect}</span>}
      {test && <span className="text-[var(--info)]">{test}</span>}
    </span>
  );
}
