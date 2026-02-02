/**
 * PixelMotion - Core wrapper component for pixel-perfect animations
 * Wraps Framer Motion with retro-style constraints
 */

import React from "react";
import { motion, type Transition, type Variants } from "framer-motion";
import { createPixelTransition, snapAnimationTarget } from "./pixel-utils.js";
import { pixelDurations, type PixelDuration, type PixelSteps, getStepCount } from "./pixel-easing.js";
import { useReducedMotion } from "../hooks/useReducedMotion.js";

/**
 * Animation target type - simplified for ease of use
 */
export type AnimationTarget = Record<string, number | string | number[] | string[] | undefined>;

/**
 * Props for PixelMotion component
 */
export interface PixelMotionProps {
  /** HTML element to render as */
  as?: "div" | "button" | "span" | "section" | "article" | "a" | "li" | "ul";
  /** Number of animation steps (2, 4, or 8) or preset name */
  steps?: number | PixelSteps;
  /** Animation duration preset or seconds */
  duration?: PixelDuration | number;
  /** Whether to snap position values to integers */
  pixelSnap?: boolean;
  /** Custom transition override */
  transition?: Transition;
  /** Initial animation state */
  initial?: AnimationTarget;
  /** Animate to state */
  animate?: AnimationTarget;
  /** Hover state */
  whileHover?: AnimationTarget;
  /** Tap/press state */
  whileTap?: AnimationTarget;
  /** Focus state */
  whileFocus?: AnimationTarget;
  /** Drag state */
  whileDrag?: AnimationTarget;
  /** In view state */
  whileInView?: AnimationTarget;
  /** Exit state */
  exit?: AnimationTarget;
  /** Animation variants */
  variants?: Variants;
  /** Children */
  children?: React.ReactNode;
  /** Class name */
  className?: string;
  /** Style */
  style?: React.CSSProperties;
  /** Click handler */
  onClick?: React.MouseEventHandler;
  /** Disabled state */
  disabled?: boolean;
}

/**
 * Snap motion values to pixels if enabled
 */
function processAnimationState(
  state: AnimationTarget | undefined,
  pixelSnap: boolean
): AnimationTarget | undefined {
  if (!state || !pixelSnap) return state;
  return snapAnimationTarget(state);
}

/**
 * PixelMotion component - wraps framer-motion with pixel-perfect defaults
 *
 * @example
 * ```tsx
 * <PixelMotion
 *   as="button"
 *   steps={4}
 *   duration="fast"
 *   whileHover={{ y: -2 }}
 *   whileTap={{ y: 2 }}
 * >
 *   Press Start
 * </PixelMotion>
 * ```
 */
export function PixelMotion({
  as = "div",
  steps = 4,
  duration = "normal",
  pixelSnap = true,
  transition: transitionOverride,
  initial,
  animate,
  whileHover,
  whileTap,
  whileFocus,
  whileDrag,
  whileInView,
  exit,
  variants,
  children,
  className,
  style,
  onClick,
  disabled,
}: PixelMotionProps) {
  const shouldReduceMotion = useReducedMotion();

  // Calculate step count
  const stepCount = typeof steps === "number" ? steps : getStepCount(steps);

  // Calculate duration in seconds
  const durationValue = typeof duration === "number" ? duration : pixelDurations[duration];

  // Create default transition
  const defaultTransition = createPixelTransition(stepCount, durationValue);

  // Merge with override
  const finalTransition = transitionOverride
    ? { ...defaultTransition, ...transitionOverride }
    : defaultTransition;

  // Process animation states for pixel snapping
  const processedInitial = processAnimationState(initial, pixelSnap);
  const processedAnimate = processAnimationState(animate, pixelSnap);
  const processedHover = shouldReduceMotion ? undefined : processAnimationState(whileHover, pixelSnap);
  const processedTap = shouldReduceMotion ? undefined : processAnimationState(whileTap, pixelSnap);
  const processedFocus = shouldReduceMotion ? undefined : processAnimationState(whileFocus, pixelSnap);
  const processedDrag = shouldReduceMotion ? undefined : processAnimationState(whileDrag, pixelSnap);
  const processedInView = shouldReduceMotion ? undefined : processAnimationState(whileInView, pixelSnap);
  const processedExit = processAnimationState(exit, pixelSnap);

  // Use reduced motion transition if needed
  const motionTransition = shouldReduceMotion
    ? { duration: 0 }
    : finalTransition;

  // Build motion props - use type assertion to avoid overly complex union types
  const motionProps = {
    className,
    style,
    onClick,
    disabled,
    variants,
    initial: processedInitial,
    animate: processedAnimate,
    whileHover: processedHover,
    whileTap: processedTap,
    whileFocus: processedFocus,
    whileDrag: processedDrag,
    whileInView: processedInView,
    exit: processedExit,
    transition: motionTransition,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;

  // Create the motion component based on 'as' prop
  const MotionComponent = motion[as];

  return (
    <MotionComponent {...motionProps}>
      {children}
    </MotionComponent>
  );
}

/**
 * Type helper for creating typed PixelMotion variants
 */
export type PixelMotionComponent = React.FC<PixelMotionProps>;

/**
 * Pre-typed common element variants
 */
export const PixelMotionDiv = PixelMotion;
export const PixelMotionButton: React.FC<PixelMotionProps> = (props) => (
  <PixelMotion as="button" {...props} />
);
export const PixelMotionSpan: React.FC<PixelMotionProps> = (props) => (
  <PixelMotion as="span" {...props} />
);
export const PixelMotionSection: React.FC<PixelMotionProps> = (props) => (
  <PixelMotion as="section" {...props} />
);
