/**
 * OutcomeBadge + OUTCOME_TIERS — the five-tier resolution vocabulary
 * (critical_success / success / partial / failure / critical_failure).
 *
 * Ported from `apps/web/src/components/game/OutcomeBadge.tsx` (canonical
 * OUTCOME_CONFIG map) and consolidating the TIER_LABEL / TIER_STYLE maps
 * duplicated in `apps/web/src/components/frame/OutcomeCard.tsx` and
 * `apps/web/src/components/frame/PushOverlay.tsx`.
 *
 * Colors read the outcome-tier theme tokens (`--outcome-*`, emitted by the
 * CSS generator for every preset — see `resolveOutcomeColors`), with the
 * status-color fallbacks the app surfaces used before the tokens existed.
 *
 * Motion is opt-in per the G0 pattern: static DOM by default, animated via
 * the injected motion runtime when `GlyphMotionProvider` is mounted.
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import { Icon } from "./Icon.js";
import { useReducedMotion } from "../motion/hooks/useReducedMotion.js";
import { useMotionRuntime } from "../motion-runtime/index.js";

/** The five outcome tiers, in descending order of success. */
export const OUTCOME_TIER_IDS = [
  "critical_success",
  "success",
  "partial",
  "failure",
  "critical_failure",
] as const;

/**
 * Outcome tier id. Structurally identical to `OutcomeType` from
 * `@mythxengine/types` — kept as a local literal union so the design
 * system stays dependency-free.
 */
export type OutcomeTier = (typeof OUTCOME_TIER_IDS)[number];

export type OutcomeTierAnimation = "none" | "pulse" | "bounce" | "shake";

export interface OutcomeTierMeta {
  /** Display label, e.g. "Critical Success". */
  label: string;
  /** Compact label, e.g. "CRIT!". */
  shortLabel: string;
  /** Banner form for resolution cards, e.g. "PARTIAL — YES, BUT…". */
  bannerLabel: string;
  /** Icon id in the GlyphKit registry. */
  iconId: string;
  /** Theme token holding the tier color, e.g. "--outcome-partial". */
  cssVar: string;
  /** Mount animation this tier earns (when a motion runtime is present). */
  animation: OutcomeTierAnimation;
}

/**
 * Metadata for the five outcome tiers — labels, icons, theme tokens, and
 * mount animations. The single source both for `OutcomeBadge` and for
 * consumers composing their own tier surfaces (banners, roll logs).
 */
export const OUTCOME_TIERS: Record<OutcomeTier, OutcomeTierMeta> = {
  critical_success: {
    label: "Critical Success",
    shortLabel: "CRIT!",
    bannerLabel: "CRITICAL SUCCESS",
    iconId: "ui-outcome-critical-success",
    cssVar: "--outcome-critical-success",
    animation: "bounce",
  },
  success: {
    label: "Success",
    shortLabel: "SUCCESS",
    bannerLabel: "SUCCESS",
    iconId: "ui-outcome-success",
    cssVar: "--outcome-success",
    animation: "none",
  },
  partial: {
    label: "Partial Success",
    shortLabel: "PARTIAL",
    bannerLabel: "PARTIAL — YES, BUT…",
    iconId: "ui-outcome-partial",
    cssVar: "--outcome-partial",
    animation: "pulse",
  },
  failure: {
    label: "Failure",
    shortLabel: "FAIL",
    bannerLabel: "FAILURE",
    iconId: "ui-outcome-failure",
    cssVar: "--outcome-failure",
    animation: "none",
  },
  critical_failure: {
    label: "Critical Failure",
    shortLabel: "CRIT FAIL",
    bannerLabel: "CRITICAL FAILURE",
    iconId: "ui-outcome-critical-failure",
    cssVar: "--outcome-critical-failure",
    animation: "shake",
  },
};

/** True for critical_success / success. */
export function isSuccessful(outcome: OutcomeTier): boolean {
  return outcome === "critical_success" || outcome === "success";
}

/** True for critical_success / success / partial. */
export function isPartialOrBetter(outcome: OutcomeTier): boolean {
  return outcome === "critical_success" || outcome === "success" || outcome === "partial";
}

/**
 * Tier color classes reading the outcome tokens, with the status-color
 * fallbacks the app used before the tokens existed (crit/partial ← warning,
 * failure ← error).
 */
const TIER_CLASSES: Record<OutcomeTier, string> = {
  critical_success: [
    "text-[var(--outcome-critical-success,var(--warning))]",
    "border-[var(--outcome-critical-success,var(--warning))]",
    "bg-[color-mix(in_srgb,var(--outcome-critical-success,var(--warning))_20%,transparent)]",
  ].join(" "),
  success: [
    "text-[var(--outcome-success,var(--success))]",
    "border-[var(--outcome-success,var(--success))]",
    "bg-[color-mix(in_srgb,var(--outcome-success,var(--success))_20%,transparent)]",
  ].join(" "),
  partial: [
    "text-[var(--outcome-partial,var(--warning))]",
    "border-[var(--outcome-partial,var(--warning))]",
    "bg-[color-mix(in_srgb,var(--outcome-partial,var(--warning))_20%,transparent)]",
  ].join(" "),
  failure: [
    "text-[var(--outcome-failure,var(--error))]",
    "border-[var(--outcome-failure,var(--error))]",
    "bg-[color-mix(in_srgb,var(--outcome-failure,var(--error))_20%,transparent)]",
  ].join(" "),
  critical_failure: [
    "text-[var(--outcome-critical-failure,var(--error))]",
    "border-[var(--outcome-critical-failure,var(--error))]",
    "bg-[color-mix(in_srgb,var(--outcome-critical-failure,var(--error))_30%,transparent)]",
  ].join(" "),
};

export interface OutcomeBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** The outcome tier to display. */
  outcome: OutcomeTier;
  /** Visual variant. Default `default`. */
  variant?: "default" | "compact" | "mini" | "large";
  /** Whether to show the tier icon. Default true (never shown on `mini`). */
  showIcon?: boolean;
  /** Animate on mount when a motion runtime is present. Default true. */
  animate?: boolean;
}

/** Mount-animation passthrough values per tier animation. */
const ANIMATION_PROPS: Record<Exclude<OutcomeTierAnimation, "none">, Record<string, unknown>> = {
  bounce: {
    initial: { y: 0 },
    animate: { y: [0, -4, 0] },
    // duration 0.4 = pixelDurations.slow (pixel-step, not ease)
    transition: { duration: 0.4, repeat: 1 },
  },
  pulse: {
    animate: { scale: [1, 1.05, 1] },
    transition: { duration: 0.4, repeat: Infinity },
  },
  shake: {
    animate: { x: [-2, 2, -2, 2, 0] },
    transition: { duration: 0.4 },
  },
};

/**
 * OutcomeBadge — the five-tier outcome with tokenized colors, icon, and an
 * optional tier-specific mount animation.
 *
 * @example
 * <OutcomeBadge outcome="critical_success" />
 * <OutcomeBadge outcome="partial" variant="compact" />
 */
export function OutcomeBadge({
  outcome,
  variant = "default",
  showIcon = true,
  animate = true,
  className,
  ...props
}: OutcomeBadgeProps) {
  const shouldReduceMotion = useReducedMotion();
  const runtime = useMotionRuntime();
  const meta = OUTCOME_TIERS[outcome];

  // Guard against undefined outcome (e.g. streaming tool call with incomplete args)
  if (!meta) return null;

  const sizeClasses = {
    large: "px-4 py-2 text-[length:var(--typo-title,16px)]",
    default: "px-3 py-1.5 text-[length:var(--typo-body,14px)]",
    compact: "px-2 py-1 text-[length:var(--typo-label,11px)]",
    mini: "px-1.5 py-0.5 text-[10px]",
  };

  const content = (
    <span
      className={cn(
        // rounded-none: pixel-perfect — no border-radius
        "inline-flex items-center gap-1.5 rounded-none border font-bold",
        sizeClasses[variant],
        TIER_CLASSES[outcome],
        className
      )}
      {...props}
    >
      {showIcon && variant !== "mini" && (
        <Icon name={meta.iconId} size="xs" className="text-current" aria-hidden />
      )}
      <span>{variant === "mini" ? meta.shortLabel : meta.label}</span>
    </span>
  );

  if (!animate || meta.animation === "none" || !runtime || shouldReduceMotion) {
    return content;
  }

  const MotionSpan = runtime.motion.span;
  return <MotionSpan {...ANIMATION_PROPS[meta.animation]}>{content}</MotionSpan>;
}
