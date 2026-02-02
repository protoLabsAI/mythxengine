/**
 * PixelStatusBar - Animated progress/health bar with fill effects
 */

import React from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import {
  fillVariants,
  damageVariants,
  lowHealthVariants,
  statusBarVariantPresets,
  type StatusBarVariantPreset,
} from "../variants/status-bar.js";
import { useReducedMotion } from "../hooks/useReducedMotion.js";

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
 * PixelSegmentBar - Discrete segment-based bar (like hearts in Zelda)
 */
export interface PixelSegmentBarProps {
  /** Current value (number of filled segments) */
  value: number;
  /** Maximum value (total segments) */
  max: number;
  /** Segment render function */
  renderSegment?: (props: { filled: boolean; index: number }) => React.ReactNode;
  /** Gap between segments */
  gap?: number;
  /** Additional class name */
  className?: string;
}

export function PixelSegmentBar({
  value,
  max,
  renderSegment,
  gap = 4,
  className,
}: PixelSegmentBarProps) {
  const shouldReduceMotion = useReducedMotion();
  // Clamp max to non-negative to prevent Array.from errors
  const safeMax = Math.max(0, max);
  const safeValue = Math.max(0, Math.min(value, safeMax));
  const segments = Array.from({ length: safeMax }, (_, i) => i < safeValue);

  const defaultSegment = ({ filled, index }: { filled: boolean; index: number }) => (
    <motion.div
      key={index}
      variants={shouldReduceMotion ? undefined : statusBarVariantPresets.segment}
      animate={filled ? "filled" : "empty"}
      style={{
        width: "16px",
        height: "16px",
        backgroundColor: filled ? "currentColor" : "transparent",
        border: "2px solid currentColor",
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
    >
      {segments.map((filled, index) =>
        renderSegment
          ? renderSegment({ filled, index })
          : defaultSegment({ filled, index })
      )}
    </div>
  );
}
