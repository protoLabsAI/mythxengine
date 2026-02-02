/**
 * PixelIcon - Animated icon/cursor wrapper with blink, bob, pulse effects
 */

import React from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cursorVariantPresets, type CursorVariantPreset } from "../variants/cursor.js";
import { useReducedMotion } from "../hooks/useReducedMotion.js";

/**
 * Animation state names for each variant type
 */
const animationStates: Record<CursorVariantPreset, string> = {
  blink: "blink",
  bob: "bob",
  pulse: "pulse",
  spin: "spin",
  arrow: "point",
  loadingDot: "loading",
  attention: "attention",
  wiggle: "wiggle",
};

/**
 * Props for PixelIcon component
 */
export interface PixelIconProps extends Omit<HTMLMotionProps<"span">, "variants"> {
  /** Animation type */
  animation?: CursorVariantPreset;
  /** Animation intensity (for variants that support it) */
  intensity?: "normal" | "strong" | "fast";
  /** Whether the animation is active */
  active?: boolean;
  /** Custom index for staggered animations */
  index?: number;
  /** Children (the icon content) */
  children: React.ReactNode;
}

/**
 * PixelIcon - An animated icon/cursor wrapper
 *
 * @example
 * ```tsx
 * <PixelIcon animation="blink">
 *   <span>▶</span>
 * </PixelIcon>
 *
 * <PixelIcon animation="bob" active={isHovered}>
 *   <ChevronIcon />
 * </PixelIcon>
 * ```
 */
export function PixelIcon({
  animation = "pulse",
  intensity = "normal",
  active = true,
  index = 0,
  children,
  className,
  style,
  ...props
}: PixelIconProps) {
  const shouldReduceMotion = useReducedMotion();
  const variants = cursorVariantPresets[animation];

  // Get the appropriate animation state based on intensity
  const getAnimationState = (): string => {
    if (!active || shouldReduceMotion) {
      return animation === "blink" ? "visible" : "still";
    }

    const baseState = animationStates[animation];

    // Some variants have intensity modifiers
    if (intensity === "fast" && animation === "blink") {
      return "fastBlink";
    }
    if (intensity === "strong" && animation === "pulse") {
      return "strongPulse";
    }
    if (intensity === "fast" && animation === "spin") {
      return "fastSpin";
    }
    if (intensity === "strong" && animation === "bob") {
      return "bounce";
    }

    return baseState;
  };

  const getInitialState = (): string => {
    if (animation === "blink") return "visible";
    if (animation === "arrow") return "idle";
    return "still";
  };

  return (
    <motion.span
      className={className}
      variants={shouldReduceMotion ? undefined : variants}
      initial={getInitialState()}
      animate={getAnimationState()}
      custom={index}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
      {...props}
    >
      {children}
    </motion.span>
  );
}

/**
 * PixelCursor - Selection cursor arrow
 */
export interface PixelCursorProps extends Omit<PixelIconProps, "animation" | "children"> {
  /** Whether this item is selected */
  selected?: boolean;
  /** Cursor character (default: ▶) */
  character?: string;
}

export function PixelCursor({
  selected = false,
  character = "▶",
  ...props
}: PixelCursorProps) {
  return (
    <PixelIcon
      animation="arrow"
      active={!selected}
      {...props}
    >
      <motion.span
        variants={cursorVariantPresets.arrow}
        animate={selected ? "selected" : "point"}
      >
        {character}
      </motion.span>
    </PixelIcon>
  );
}

/**
 * PixelLoadingDots - Animated loading indicator
 */
export interface PixelLoadingDotsProps {
  /** Number of dots */
  count?: number;
  /** Dot character */
  character?: string;
  /** Gap between dots */
  gap?: number;
  /** Additional class name */
  className?: string;
}

export function PixelLoadingDots({
  count = 3,
  character = "●",
  gap = 4,
  className,
}: PixelLoadingDotsProps) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <span
      className={className}
      style={{
        display: "inline-flex",
        gap: `${gap}px`,
      }}
    >
      {Array.from({ length: count }, (_, i) => (
        <motion.span
          key={i}
          variants={shouldReduceMotion ? undefined : cursorVariantPresets.loadingDot}
          initial="idle"
          animate="loading"
          custom={i}
        >
          {character}
        </motion.span>
      ))}
    </span>
  );
}

/**
 * PixelSpinner - Rotating loading spinner
 */
export interface PixelSpinnerProps extends Omit<PixelIconProps, "animation" | "children"> {
  /** Spinner character */
  character?: string;
  /** Size in pixels */
  size?: number;
}

export function PixelSpinner({
  character = "◐",
  size = 16,
  style,
  ...props
}: PixelSpinnerProps) {
  return (
    <PixelIcon
      animation="spin"
      style={{
        fontSize: `${size}px`,
        width: `${size}px`,
        height: `${size}px`,
        ...style,
      }}
      {...props}
    >
      {character}
    </PixelIcon>
  );
}
