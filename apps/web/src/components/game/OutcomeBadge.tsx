"use client";

/**
 * Outcome badge — the five-tier outcome vocabulary now lives in GlyphKit
 * (`OutcomeBadge`, `OUTCOME_TIERS`, `isSuccessful`, `isPartialOrBetter`),
 * reading the `--outcome-*` theme tokens with the status-color fallbacks
 * this file used to hardcode. Re-exported here so existing
 * `@/components/game/OutcomeBadge` imports keep working.
 *
 * Position/Effect badges remain local: GlyphKit ships `StakesChips` for
 * the position/effect readout, but that's a different presentation
 * (lowercase text chips) than these labeled, tinted badges.
 */

import { cn } from "@/lib/utils";
import type { Position, EffectLevel } from "@mythxengine/types";

export {
  OutcomeBadge,
  isSuccessful,
  isPartialOrBetter,
  type OutcomeBadgeProps,
} from "@mythxengine/glyphkit";

/**
 * Props for PositionBadge component
 */
export interface PositionBadgeProps {
  /** The position/risk level */
  position: Position;
  /** Visual variant */
  variant?: "default" | "compact";
  /** Additional CSS classes */
  className?: string;
}

const POSITION_CONFIG: Record<Position, { label: string; color: string; bg: string }> = {
  controlled: {
    label: "Controlled",
    color: "text-[var(--info)]",
    bg: "bg-[var(--info)]/20 border-[var(--info)]/50",
  },
  risky: {
    label: "Risky",
    color: "text-[var(--warning)]",
    bg: "bg-[var(--warning)]/20 border-[var(--warning)]/50",
  },
  desperate: {
    label: "Desperate",
    color: "text-[var(--error)]",
    bg: "bg-[var(--error)]/20 border-[var(--error)]/50",
  },
};

/**
 * PositionBadge - Displays position/risk level
 */
export function PositionBadge({ position, variant = "default", className }: PositionBadgeProps) {
  const config = POSITION_CONFIG[position];
  if (!config) return null;

  return (
    <span
      className={cn(
        // rounded-none: GlyphKit pixel-perfect — no border-radius (overrides shadcn default)
        "inline-flex items-center font-medium rounded-none border",
        variant === "default"
          ? "px-2 py-1 text-[length:var(--typo-label)]"
          : "px-1.5 py-0.5 text-[10px]",
        config.color,
        config.bg,
        className
      )}
    >
      {config.label}
    </span>
  );
}

/**
 * Props for EffectBadge component
 */
export interface EffectBadgeProps {
  /** The effect/impact level */
  effect: EffectLevel;
  /** Visual variant */
  variant?: "default" | "compact";
  /** Additional CSS classes */
  className?: string;
}

const EFFECT_CONFIG: Record<EffectLevel, { label: string; color: string; bg: string }> = {
  limited: {
    label: "Limited",
    color: "text-[var(--foreground-muted)]",
    bg: "bg-[var(--foreground-muted)]/20 border-[var(--foreground-muted)]/50",
  },
  standard: {
    label: "Standard",
    color: "text-[var(--info)]",
    bg: "bg-[var(--info)]/20 border-[var(--info)]/50",
  },
  great: {
    label: "Great",
    color: "text-[var(--success)]",
    bg: "bg-[var(--success)]/20 border-[var(--success)]/50",
  },
};

/**
 * EffectBadge - Displays effect/impact level
 */
export function EffectBadge({ effect, variant = "default", className }: EffectBadgeProps) {
  const config = EFFECT_CONFIG[effect];
  if (!config) return null;

  return (
    <span
      className={cn(
        // rounded-none: GlyphKit pixel-perfect — no border-radius (overrides shadcn default)
        "inline-flex items-center font-medium rounded-none border",
        variant === "default"
          ? "px-2 py-1 text-[length:var(--typo-label)]"
          : "px-1.5 py-0.5 text-[10px]",
        config.color,
        config.bg,
        className
      )}
    >
      {config.label}
    </span>
  );
}

/**
 * PositionEffectBadge - Combined position and effect display
 */
export interface PositionEffectBadgeProps {
  position: Position;
  effect: EffectLevel;
  variant?: "default" | "compact";
  className?: string;
}

export function PositionEffectBadge({
  position,
  effect,
  variant = "default",
  className,
}: PositionEffectBadgeProps) {
  return (
    <div className={cn("inline-flex items-center gap-1", className)}>
      <PositionBadge position={position} variant={variant} />
      <span className="text-[var(--foreground-muted)]">/</span>
      <EffectBadge effect={effect} variant={variant} />
    </div>
  );
}
