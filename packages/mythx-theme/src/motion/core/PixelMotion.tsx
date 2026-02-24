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
 * Supported element types for PixelMotion
 */
export type PixelMotionElement = "div" | "button" | "span" | "section" | "article" | "a" | "li" | "ul";

/**
 * Base props for PixelMotion component (motion-specific)
 *
 * Includes explicit element-specific props (type, href, disabled, etc.)
 * to avoid TypeScript intersection resolution issues with the polymorphic
 * HTMLAttributes union.
 */
interface PixelMotionBaseProps {
  /** HTML element to render as */
  as?: PixelMotionElement;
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

  // Explicit element-specific props — avoids TS intersection resolution issues
  /** Button type (when as="button") */
  type?: "button" | "submit" | "reset";
  /** Link href (when as="a") */
  href?: string;
  /** Link target (when as="a") */
  target?: React.HTMLAttributeAnchorTarget;
  /** Link rel (when as="a") */
  rel?: string;
  /** Disabled state (when as="button") */
  disabled?: boolean;
}

/**
 * Props for PixelMotion component with HTML attributes
 * Includes all possible HTML attributes for buttons, divs, and other elements
 */
export type PixelMotionProps = PixelMotionBaseProps & 
  React.HTMLAttributes<HTMLElement> & 
  React.ButtonHTMLAttributes<HTMLButtonElement> & 
  React.AnchorHTMLAttributes<HTMLAnchorElement>;

/**
 * Motion props that we pass to framer-motion components.
 *
 * Note: Framer Motion's types are extremely complex with deeply nested conditional
 * types that cause "union type too complex" errors. We use a simplified interface
 * here and cast to the motion component's expected type at the call site.
 * This is a pragmatic solution that doesn't affect runtime behavior.
 */
type MotionPropsBase = React.HTMLAttributes<HTMLElement> & 
  React.ButtonHTMLAttributes<HTMLButtonElement> & 
  React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  variants?: Variants;
  initial?: AnimationTarget;
  animate?: AnimationTarget;
  whileHover?: AnimationTarget;
  whileTap?: AnimationTarget;
  whileFocus?: AnimationTarget;
  whileDrag?: AnimationTarget;
  whileInView?: AnimationTarget;
  exit?: AnimationTarget;
  transition?: Transition;
};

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
  ...htmlAttributes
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

  // Build motion props with our simplified interface
  const motionProps: MotionPropsBase = {
    ...htmlAttributes,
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
  };

  // Create the motion component based on 'as' prop
  // Cast is needed due to framer-motion's complex union types
  const MotionComponent = motion[as] as React.ComponentType<MotionPropsBase & { children?: React.ReactNode }>;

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
