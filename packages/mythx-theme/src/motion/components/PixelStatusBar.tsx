/**
 * PixelStatusBar - Animated progress/health bar with fill effects
 */

import React from "react";
import { motion, type HTMLMotionProps, type Variants } from "framer-motion";
import {
  fillVariants,
  damageVariants,
  lowHealthVariants,
  statusBarVariantPresets,
  type StatusBarVariantPreset,
} from "../variants/status-bar.js";
import { useReducedMotion } from "../hooks/useReducedMotion.js";
import { pixelEasing, pixelDurations } from "../core/pixel-easing.js";

/**
 * Props for PixelStatusBar component
 */
export interface PixelStatusBarProps extends Omit<HTMLMotionProps<"div">, "variants"> {
  /** Current value */
  value: number;
  /** Maximum value (default: 100) */
  max?: number;
  /** Animation variant preset */
  variant?: StatusBarVariantPreset;
  /** Whether to show low health warning animation */
  showLowWarning?: boolean;
  /** Low health threshold percentage (default: 25) */
  lowThreshold?: number;
  /** Critical health threshold percentage (default: 10) */
  criticalThreshold?: number;
  /** Fill color (CSS color) */
  fillColor?: string;
  /** Background color (CSS color) */
  backgroundColor?: string;
  /** Children (usually not needed) */
  children?: React.ReactNode;
}

/**
 * PixelStatusBar - A progress bar with pixel-perfect fill animations
 *
 * @example
 * ```tsx
 * <PixelStatusBar
 *   value={75}
 *   max={100}
 *   variant="fill"
 *   fillColor="var(--color-health)"
 * />
 * ```
 */
export function PixelStatusBar({
  value,
  max = 100,
  variant = "fill",
  showLowWarning = true,
  lowThreshold = 25,
  criticalThreshold = 10,
  fillColor = "currentColor",
  backgroundColor = "rgba(0, 0, 0, 0.3)",
  className,
  style,
  children,
  ...props
}: PixelStatusBarProps) {
  const shouldReduceMotion = useReducedMotion();

  // Guard against nonpositive max values
  const percent = max <= 0 ? 0 : Math.min(100, Math.max(0, (value / max) * 100));
  const isLow = percent <= lowThreshold && percent > criticalThreshold;
  const isCritical = percent <= criticalThreshold;

  // Select fill variants based on variant prop
  const fillVariant = statusBarVariantPresets[variant] ?? fillVariants;

  // Get the appropriate low health state
  const getLowHealthState = () => {
    if (!showLowWarning) return "normal";
    if (isCritical) return "critical";
    if (isLow) return "warning";
    return "normal";
  };

  // Container animation for low health warning
  const containerVariants = shouldReduceMotion ? undefined : lowHealthVariants;
  const containerState = getLowHealthState();

  return (
    <motion.div
      className={className}
      variants={containerVariants}
      animate={containerState}
      style={{
        position: "relative",
        overflow: "hidden",
        backgroundColor,
        ...style,
      }}
      {...props}
    >
      <motion.div
        variants={shouldReduceMotion ? undefined : fillVariant}
        initial={shouldReduceMotion ? undefined : "empty"}
        animate={shouldReduceMotion ? undefined : "fill"}
        custom={percent}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          height: "100%",
          width: "100%",
          backgroundColor: fillColor,
          transformOrigin: "left",
          // Apply direct transform when reduced motion is preferred
          ...(shouldReduceMotion && { transform: `scaleX(${percent / 100})` }),
        }}
      />
      {children}
    </motion.div>
  );
}

/**
 * PixelHealthBar - Specialized health bar with damage flash
 */
export interface PixelHealthBarProps extends Omit<PixelStatusBarProps, "variant"> {
  /** Whether damage was just taken (triggers flash) */
  damaged?: boolean;
  /** Whether it was critical damage */
  criticalDamage?: boolean;
}

export function PixelHealthBar({
  damaged = false,
  criticalDamage = false,
  ...props
}: PixelHealthBarProps) {
  const shouldReduceMotion = useReducedMotion();

  const getDamageState = () => {
    if (!damaged) return "normal";
    if (criticalDamage) return "critical";
    return "damage";
  };

  return (
    <motion.div
      variants={shouldReduceMotion ? undefined : damageVariants}
      animate={getDamageState()}
    >
      <PixelStatusBar variant="fill" {...props} />
    </motion.div>
  );
}

/**
 * Props passed to a custom `PixelSegmentBar` segment renderer
 */
export interface PixelSegmentRenderProps {
  /** Segment is within `value` */
  filled: boolean;
  /** Segment index (0-based) */
  index: number;
  /**
   * Segment is one of the `preview` segments directly after `value` — the
   * ones a pending cost (a push, a resist) is about to fill.
   */
  preview: boolean;
  /**
   * The preview runs past `max` (value + preview > max). True on every
   * preview segment when set, so a renderer can paint them all as the
   * overflow ("trauma certain") state.
   */
  previewOverflow: boolean;
  /**
   * Segment is filled and sits past `capacity` (load meter only) — the
   * over-encumbered spill. Always false without `capacity`.
   */
  overCapacity: boolean;
}

/**
 * PixelSegmentBar - Discrete segment-based bar (like hearts in Zelda)
 */
export interface PixelSegmentBarProps {
  /** Current value (number of filled segments) */
  value: number;
  /** Maximum value (total segments) */
  max: number;
  /**
   * Cost preview: the next `preview` segments after `value` render in an
   * "about to fill" style. When value + preview exceeds `max`, the bar sets
   * `data-preview-overflow="true"` and every preview segment renders in
   * `--error`. Omit (or pass 0) for a plain bar.
   */
  preview?: number;
  /**
   * Load meter: the carrying limit. When set the bar renders
   * max(value, capacity) segments (more if a preview runs past both), draws
   * a capacity mark after segment `capacity`, paints filled segments past it
   * in a hatched `--error` style and sets `data-over-capacity="true"` on the
   * root when value > capacity. A preview past `capacity` is an overflow.
   * Omit for a plain bar — markup is unchanged.
   */
  capacity?: number;
  /**
   * Expose the bar as an ARIA meter: `role="meter"`, `aria-label`,
   * `aria-valuemin=0`, `aria-valuemax` (capacity ?? max), `aria-valuenow`
   * and `aria-valuetext` ("N of C", or "Over-encumbered, N of C" past
   * capacity). Omit for no role.
   */
  meter?: { label: string };
  /** Segment render function */
  renderSegment?: (props: PixelSegmentRenderProps) => React.ReactNode;
  /** Gap between segments */
  gap?: number;
  /** Additional class name */
  className?: string;
}

/**
 * Stepped flash for preview segments — two hard steps, no tweening, so it
 * reads as a retro blink rather than a fade.
 */
const segmentPreviewVariants: Variants = {
  preview: {
    opacity: [1, 0.35, 1],
    transition: {
      duration: pixelDurations.slow * 2,
      ease: pixelEasing.retro2,
      repeat: Infinity,
    },
  },
};

/** Static hatch for segments past capacity — no motion, so nothing to reduce. */
const overCapacityHatch =
  "repeating-linear-gradient(45deg, var(--error) 0 2px, transparent 2px 4px)";

export function PixelSegmentBar({
  value,
  max,
  preview,
  capacity,
  meter,
  renderSegment,
  gap = 4,
  className,
}: PixelSegmentBarProps) {
  const shouldReduceMotion = useReducedMotion();
  const safeCapacity =
    capacity !== undefined && Number.isFinite(capacity) ? Math.max(0, Math.floor(capacity)) : null;
  const hasCapacity = safeCapacity !== null;
  // Clamp max to non-negative to prevent Array.from errors
  const safeMax = Math.max(0, max);
  const safePreview =
    preview !== undefined && Number.isFinite(preview) ? Math.max(0, Math.floor(preview)) : 0;
  const hasPreview = safePreview > 0;
  // A load meter never clips: value (and a preview) past capacity spill
  // beyond the mark instead of being capped at `max`.
  const safeValue = hasCapacity
    ? Math.max(0, Number.isFinite(value) ? Math.floor(value) : 0)
    : Math.max(0, Math.min(value, safeMax));
  const total = hasCapacity ? Math.max(safeValue + safePreview, safeCapacity) : safeMax;
  const limit = hasCapacity ? safeCapacity : safeMax;
  const overCapacity = hasCapacity && safeValue > safeCapacity;
  const previewOverflow = hasPreview && safeValue + safePreview > limit;
  const previewEnd = Math.min(total, safeValue + safePreview);
  const segments = Array.from({ length: total }, (_, i) => ({
    filled: i < safeValue,
    preview: i >= safeValue && i < previewEnd,
    overCapacity: hasCapacity && i < safeValue && i >= safeCapacity,
  }));

  const defaultSegment = ({
    filled,
    index,
    preview: isPreview,
    overCapacity: isOver,
  }: PixelSegmentRenderProps) => {
    if (isOver) {
      return (
        <motion.div
          key={index}
          data-over-capacity="true"
          variants={shouldReduceMotion ? undefined : statusBarVariantPresets.segment}
          animate={shouldReduceMotion ? undefined : "filled"}
          style={{
            width: "16px",
            height: "16px",
            backgroundColor: "transparent",
            backgroundImage: overCapacityHatch,
            border: "2px solid var(--error)",
          }}
        />
      );
    }
    if (isPreview) {
      const previewColor = previewOverflow ? "var(--error)" : "var(--warning)";
      return (
        <motion.div
          key={index}
          data-preview="true"
          variants={shouldReduceMotion ? undefined : segmentPreviewVariants}
          animate={shouldReduceMotion ? undefined : "preview"}
          style={{
            width: "16px",
            height: "16px",
            backgroundColor: "transparent",
            border: `2px dashed ${previewColor}`,
            color: previewColor,
          }}
        />
      );
    }
    return (
      <motion.div
        key={index}
        variants={shouldReduceMotion ? undefined : statusBarVariantPresets.segment}
        animate={shouldReduceMotion ? undefined : filled ? "filled" : "empty"}
        style={{
          width: "16px",
          height: "16px",
          backgroundColor: filled ? "currentColor" : "transparent",
          border: "2px solid currentColor",
        }}
      />
    );
  };

  const meterValueText = `${overCapacity ? "Over-encumbered, " : ""}${safeValue} of ${limit}`;

  const capacityMark = (
    <div
      key="capacity-mark"
      data-capacity-mark="true"
      aria-hidden="true"
      style={{
        width: "var(--border-medium, 2px)",
        alignSelf: "stretch",
        backgroundColor: "var(--foreground-secondary)",
      }}
    />
  );

  return (
    <div
      className={className}
      style={{
        display: "flex",
        gap: `${gap}px`,
      }}
      {...(hasPreview && {
        "data-preview-count": String(safePreview),
        "data-preview-overflow": String(previewOverflow),
      })}
      {...(hasCapacity && {
        "data-capacity": String(safeCapacity),
        "data-over-capacity": String(overCapacity),
      })}
      {...(meter && {
        role: "meter",
        "aria-label": meter.label,
        "aria-valuemin": 0,
        "aria-valuemax": limit,
        "aria-valuenow": safeValue,
        "aria-valuetext": meterValueText,
      })}
    >
      {hasCapacity && safeCapacity === 0 && capacityMark}
      {segments.map(({ filled, preview: isPreview, overCapacity: isOver }, index) => {
        const segmentProps: PixelSegmentRenderProps = {
          filled,
          index,
          preview: isPreview,
          previewOverflow: isPreview && previewOverflow,
          overCapacity: isOver,
        };
        const segment = renderSegment ? renderSegment(segmentProps) : defaultSegment(segmentProps);
        return hasCapacity && index === safeCapacity - 1 ? (
          <React.Fragment key={index}>
            {segment}
            {capacityMark}
          </React.Fragment>
        ) : (
          segment
        );
      })}
    </div>
  );
}
