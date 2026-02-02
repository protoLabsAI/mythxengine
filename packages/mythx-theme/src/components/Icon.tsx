/**
 * Icon - Unified icon component with registry lookup and fallback chain
 *
 * Features:
 * - Looks up icons from the registry by name
 * - Falls back to emoji if SVG not available
 * - Supports animation via PixelIcon integration
 * - Size presets for consistent sizing
 */

"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  getIcon,
  iconSizeMap,
  type IconSize,
} from "../icons/icon-registry.js";
import { cursorVariantPresets, type CursorVariantPreset } from "../motion/variants/cursor.js";
import { useReducedMotion } from "../motion/hooks/useReducedMotion.js";

/**
 * Animation state mappings for each variant type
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
 * Props for the Icon component
 */
export interface IconProps {
  /** Icon name from the registry (e.g., "ui-close", "condition-poisoned") */
  name: string;
  /** Size preset (default: "sm" = 24px) */
  size?: IconSize;
  /** Additional CSS classes */
  className?: string;
  /** Animation type (optional) */
  animation?: CursorVariantPreset;
  /** Animation intensity */
  intensity?: "normal" | "strong" | "fast";
  /** Whether the animation is active */
  active?: boolean;
  /** What to show if icon not found */
  fallback?: "emoji" | "none";
  /** Inline styles */
  style?: React.CSSProperties;
  /** Accessibility label */
  "aria-label"?: string;
  /** Whether icon is hidden from screen readers */
  "aria-hidden"?: boolean;
}

/**
 * Get the animation state based on variant and intensity
 */
function getAnimationState(
  animation: CursorVariantPreset,
  intensity: "normal" | "strong" | "fast",
  active: boolean,
  shouldReduceMotion: boolean
): string {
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
}

/**
 * Get the initial animation state
 */
function getInitialState(animation: CursorVariantPreset): string {
  if (animation === "blink") return "visible";
  if (animation === "arrow") return "idle";
  return "still";
}

/**
 * Icon Component
 *
 * Renders an icon from the registry with optional animation.
 *
 * @example
 * ```tsx
 * // Basic usage
 * <Icon name="ui-close" />
 *
 * // With size
 * <Icon name="ui-menu" size="lg" />
 *
 * // With animation
 * <Icon name="condition-poisoned" animation="pulse" />
 *
 * // With color (via className or parent)
 * <Icon name="ui-warning" className="text-yellow-500" />
 * ```
 */
export function Icon({
  name,
  size = "sm",
  className = "",
  animation,
  intensity = "normal",
  active = true,
  fallback = "emoji",
  style,
  "aria-label": ariaLabel,
  "aria-hidden": ariaHidden,
}: IconProps) {
  const shouldReduceMotion = useReducedMotion();
  const icon = getIcon(name);
  const sizeInPx = iconSizeMap[size];

  // Common style for both SVG and emoji
  const iconStyle: React.CSSProperties = {
    width: sizeInPx,
    height: sizeInPx,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    ...style,
  };

  // If icon not found, show fallback or nothing
  if (!icon) {
    if (fallback === "none") {
      return null;
    }
    // Show a question mark as ultimate fallback
    return (
      <span
        className={`pixel-icon ${className}`}
        style={{ ...iconStyle, fontSize: sizeInPx * 0.75 }}
        role="img"
        aria-label={ariaLabel ?? name}
        aria-hidden={ariaHidden ?? !ariaLabel}
      >
        ?
      </span>
    );
  }

  // Render function to wrap content with animation if needed
  const renderWithAnimation = (content: React.ReactNode) => {
    if (!animation) {
      return (
        <span
          className={`pixel-icon ${className}`}
          style={iconStyle}
          role="img"
          aria-label={ariaLabel ?? icon.name}
          aria-hidden={ariaHidden ?? !ariaLabel}
        >
          {content}
        </span>
      );
    }

    const variants = cursorVariantPresets[animation];

    return (
      <motion.span
        className={`pixel-icon ${className}`}
        style={iconStyle}
        variants={shouldReduceMotion ? undefined : variants}
        initial={getInitialState(animation)}
        animate={getAnimationState(animation, intensity, active, shouldReduceMotion)}
        role="img"
        aria-label={ariaLabel ?? icon.name}
        aria-hidden={ariaHidden ?? !ariaLabel}
      >
        {content}
      </motion.span>
    );
  };

  // Try SVG first
  if (icon.svg) {
    const SvgComponent = icon.svg;
    return renderWithAnimation(
      <SvgComponent
        className="pixel-icon-svg"
        style={{
          width: "100%",
          height: "100%",
          shapeRendering: "crispEdges",
        }}
      />
    );
  }

  // Try sprite next (future enhancement)
  // if (icon.sprite) { ... }

  // Fall back to emoji
  if (fallback === "emoji" && icon.emoji) {
    return renderWithAnimation(
      <span
        style={{
          fontSize: sizeInPx * 0.75,
          lineHeight: 1,
        }}
      >
        {icon.emoji}
      </span>
    );
  }

  // Nothing to render
  if (fallback === "none") {
    return null;
  }

  // Shouldn't reach here, but show emoji as last resort
  return renderWithAnimation(
    <span style={{ fontSize: sizeInPx * 0.75, lineHeight: 1 }}>
      {icon.emoji ?? "?"}
    </span>
  );
}

// Export type for external use
export type { IconSize };
