/**
 * DieFace — a square, pixel-bordered die face showing a rolled value in the
 * pixel font, with a short stepped "tumble" before it settles (#998).
 *
 * KJ's #998 decision puts dice faces on the play surface inside the
 * OutcomeCard only: the d20 face replaces the roll text, and the tumble
 * plays only on the live beat. Consumers pass `tumble={false}` for replayed
 * frames; with `prefers-reduced-motion` the final face shows at once.
 *
 * The tumble is deterministic — the intermediate faces are
 * `(value + i) % sides + 1`, never random — so tests and stories are stable,
 * and it always ends on `value`. Framer-free like TypewriterText: the steps
 * are a plain timer, gated by the shared `useReducedMotion` hook.
 *
 * Text is at least `--typo-label` (the #998 type floor). Colours are theme
 * tokens only: neutral reads `--foreground` / `--border`; the critical tones
 * read the outcome tokens with the status-colour fallbacks OutcomeBadge uses.
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import { useReducedMotion } from "../motion/hooks/useReducedMotion.js";

export type DieFaceTone = "neutral" | "critical-success" | "critical-failure";
export type DieFaceSize = "sm" | "default";

export interface DieFaceProps {
  /** The rolled value the face settles on. */
  value: number;
  /** Number of sides on the die. Default 20. */
  sides?: number;
  /** Play the stepped tumble before settling. Default true. */
  tumble?: boolean;
  /** Colour tone. Default "neutral". */
  tone?: DieFaceTone;
  /** "sm" fits the 16px OutcomeCard banner; "default" is 32px. */
  size?: DieFaceSize;
  className?: string;
}

/** Number of intermediate faces shown before the final value. */
export const DIE_FACE_TUMBLE_STEPS = 8;
/** Milliseconds per tumble step (8 × 60ms ≈ 480ms). */
export const DIE_FACE_STEP_MS = 60;

/**
 * The deterministic face shown at tumble step `step` (0-based) for a die of
 * `sides` that will settle on `value`.
 */
export function dieFaceTumbleValue(value: number, sides: number, step: number): number {
  const s = Math.max(1, Math.floor(sides));
  return (((value + step) % s) + s) % s + 1;
}

/** Tone → colour classes (theme tokens only). */
export const DIE_FACE_TONE_CLASSES: Record<DieFaceTone, string> = {
  neutral: "text-[var(--foreground)] border-[var(--border)]",
  "critical-success": [
    "text-[var(--outcome-critical-success,var(--warning))]",
    "border-[var(--outcome-critical-success,var(--warning))]",
  ].join(" "),
  "critical-failure": [
    "text-[var(--outcome-critical-failure,var(--error))]",
    "border-[var(--outcome-critical-failure,var(--error))]",
  ].join(" "),
};

const SIZE_CLASSES: Record<DieFaceSize, string> = {
  sm: "h-4 min-w-4 px-px border-2 text-[length:var(--typo-label,11px)]",
  default:
    "h-8 min-w-8 px-1 border-[length:var(--border-thick,2px)] text-[length:var(--typo-title,16px)]",
};

/**
 * DieFace — pixel die face with a reduced-motion-safe deterministic tumble.
 *
 * @example
 * <DieFace value={17} />
 * <DieFace value={20} tone="critical-success" size="sm" tumble={isLiveBeat} />
 */
export function DieFace({
  value,
  sides = 20,
  tumble = true,
  tone = "neutral",
  size = "default",
  className,
}: DieFaceProps) {
  const reduced = useReducedMotion();
  const animate = tumble && !reduced;
  // `step` counts tumble faces shown; reaching DIE_FACE_TUMBLE_STEPS settles.
  const [step, setStep] = React.useState(animate ? 0 : DIE_FACE_TUMBLE_STEPS);

  // A new roll resets the tumble during render, not in an effect: an effect
  // runs after paint, so the new final value would flash for one frame first.
  const rollKey = `${animate ? 1 : 0}:${sides}:${value}`;
  const [prevRollKey, setPrevRollKey] = React.useState(rollKey);
  if (prevRollKey !== rollKey) {
    setPrevRollKey(rollKey);
    setStep(animate ? 0 : DIE_FACE_TUMBLE_STEPS);
  }

  React.useEffect(() => {
    if (!animate) return;
    const id = setInterval(() => {
      setStep((s) => {
        if (s + 1 >= DIE_FACE_TUMBLE_STEPS) clearInterval(id);
        return Math.min(s + 1, DIE_FACE_TUMBLE_STEPS);
      });
    }, DIE_FACE_STEP_MS);
    return () => clearInterval(id);
  }, [animate, value, sides]);

  const tumbling = animate && step < DIE_FACE_TUMBLE_STEPS;
  const shown = tumbling ? dieFaceTumbleValue(value, sides, step) : value;

  return (
    <span
      role="img"
      aria-label={`d${sides} rolled ${value}`}
      data-tone={tone}
      data-size={size}
      data-tumbling={tumbling ? "true" : "false"}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-none border-solid",
        "bg-[var(--surface)] font-pixel leading-none tabular-nums",
        SIZE_CLASSES[size],
        DIE_FACE_TONE_CLASSES[tone],
        className
      )}
    >
      <span aria-hidden="true" data-face={shown}>
        {shown}
      </span>
    </span>
  );
}
