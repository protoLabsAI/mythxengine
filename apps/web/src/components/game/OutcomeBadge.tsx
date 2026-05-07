"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import type { OutcomeType, Position, EffectLevel } from "@mythxengine/types";

/**
 * Outcome configuration
 */
interface OutcomeConfig {
  label: string;
  shortLabel: string;
  color: string;
  bgColor: string;
  borderColor: string;
  iconId: string;
  animation: "none" | "pulse" | "bounce" | "shake";
}

const OUTCOME_CONFIG: Record<OutcomeType, OutcomeConfig> = {
  critical_success: {
    label: "Critical Success",
    shortLabel: "CRIT!",
    color: "text-[var(--warning)]",
    bgColor: "bg-[var(--warning)]/20",
    borderColor: "border-[var(--warning)]",
    iconId: "ui-outcome-critical-success",
    animation: "bounce",
  },
  success: {
    label: "Success",
    shortLabel: "SUCCESS",
    color: "text-[var(--success)]",
    bgColor: "bg-[var(--success)]/20",
    borderColor: "border-[var(--success)]",
    iconId: "ui-outcome-success",
    animation: "none",
  },
  partial: {
    label: "Partial Success",
    shortLabel: "PARTIAL",
    color: "text-[var(--warning)]",
    bgColor: "bg-[var(--warning)]/20",
    borderColor: "border-[var(--warning)]",
    iconId: "ui-outcome-partial",
    animation: "pulse",
  },
  failure: {
    label: "Failure",
    shortLabel: "FAIL",
    color: "text-[var(--error)]",
    bgColor: "bg-[var(--error)]/20",
    borderColor: "border-[var(--error)]",
    iconId: "ui-outcome-failure",
    animation: "none",
  },
  critical_failure: {
    label: "Critical Failure",
    shortLabel: "CRIT FAIL",
    color: "text-[var(--error)]",
    bgColor: "bg-[var(--error)]/30",
    borderColor: "border-[var(--error)]",
    iconId: "ui-outcome-critical-failure",
    animation: "shake",
  },
};

/**
 * Props for OutcomeBadge component
 */
export interface OutcomeBadgeProps {
  /** The outcome type to display */
  outcome: OutcomeType;
  /** Visual variant */
  variant?: "default" | "compact" | "mini" | "large";
  /** Whether to show icon */
  showIcon?: boolean;
  /** Whether to animate on mount */
  animate?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * OutcomeBadge - Displays outcome type with distinct styling
 *
 * Shows critical_success, success, partial, failure, or critical_failure
 * with appropriate colors, icons, and animations.
 *
 * @example
 * ```tsx
 * <OutcomeBadge outcome="critical_success" />
 * <OutcomeBadge outcome="partial" variant="compact" />
 * ```
 */
export function OutcomeBadge({
  outcome,
  variant = "default",
  showIcon = true,
  animate = true,
  className,
}: OutcomeBadgeProps) {
  const config = OUTCOME_CONFIG[outcome];

  // Guard against undefined outcome (e.g. streaming tool call with incomplete args)
  if (!config) return null;

  const sizeClasses = {
    large: "px-4 py-2 text-[length:var(--typo-title)]",
    default: "px-3 py-1.5 text-[length:var(--typo-body)]",
    compact: "px-2 py-1 text-[length:var(--typo-label)]",
    mini: "px-1.5 py-0.5 text-[10px]",
  };

  const content = (
    <span
      className={cn(
        // rounded-none: GlyphKit pixel-perfect — no border-radius (overrides shadcn default)
        "inline-flex items-center gap-1.5 font-bold rounded-none border",
        sizeClasses[variant],
        config.color,
        config.bgColor,
        config.borderColor,
        className
      )}
    >
      {showIcon && variant !== "mini" && (
        <Icon name={config.iconId} size="xs" className="text-current" aria-hidden />
      )}
      <span>{variant === "mini" ? config.shortLabel : config.label}</span>
    </span>
  );

  if (!animate || config.animation === "none") {
    return content;
  }

  // Map animation names to actual animate props
  const animationProps = {
    bounce: {
      initial: { y: 0 },
      animate: { y: [0, -4, 0] },
      // duration 0.4 = pixelDurations.slow (pixel-step, not ease)
      transition: { duration: 0.4, repeat: 1 },
    },
    pulse: {
      animate: { scale: [1, 1.05, 1] },
      // duration 0.4 = pixelDurations.slow (pixel-step, not ease)
      transition: { duration: 0.4, repeat: Infinity },
    },
    shake: {
      animate: { x: [-2, 2, -2, 2, 0] },
      // duration 0.4 = pixelDurations.slow (pixel-step, not ease)
      transition: { duration: 0.4 },
    },
  }[config.animation];

  if (!animationProps) {
    return content;
  }

  return <PixelMotion {...animationProps}>{content}</PixelMotion>;
}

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

/**
 * Helper to check if outcome is successful
 */
export function isSuccessful(outcome: OutcomeType): boolean {
  return outcome === "critical_success" || outcome === "success";
}

/**
 * Helper to check if outcome allows partial effect
 */
export function isPartialOrBetter(outcome: OutcomeType): boolean {
  return outcome === "critical_success" || outcome === "success" || outcome === "partial";
}
