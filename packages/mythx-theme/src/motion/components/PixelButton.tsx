/**
 * PixelButton - Animated button wrapper with retro press effects
 */

import React from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { buttonVariantPresets, type ButtonVariantPreset } from "../variants/button.js";
import { useReducedMotion } from "../hooks/useReducedMotion.js";

/**
 * Props for PixelButton component
 */
export interface PixelButtonProps extends Omit<HTMLMotionProps<"button">, "variants"> {
  /** Animation variant preset */
  variant?: ButtonVariantPreset;
  /** Whether the button is disabled */
  disabled?: boolean;
  /** Children */
  children?: React.ReactNode;
}

/**
 * PixelButton - A button with pixel-perfect press animations
 *
 * @example
 * ```tsx
 * <PixelButton variant="pixel" onClick={() => console.log('clicked')}>
 *   Press Start
 * </PixelButton>
 * ```
 */
export function PixelButton({
  variant = "default",
  disabled = false,
  children,
  className,
  ...props
}: PixelButtonProps) {
  const shouldReduceMotion = useReducedMotion();
  const variants = buttonVariantPresets[variant];

  return (
    <motion.button
      type="button"
      className={className}
      variants={shouldReduceMotion ? undefined : variants}
      initial="initial"
      whileHover={shouldReduceMotion ? undefined : (disabled ? undefined : "hover")}
      whileTap={shouldReduceMotion ? undefined : (disabled ? undefined : "tap")}
      animate={disabled ? "disabled" : "initial"}
      disabled={disabled}
      {...props}
    >
      {children}
    </motion.button>
  );
}
