/**
 * PixelCard - Animated card wrapper with selection effects
 */

import React from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cardVariantPresets, type CardVariantPreset } from "../variants/card.js";
import { useReducedMotion } from "../hooks/useReducedMotion.js";

/**
 * Props for PixelCard component
 */
export interface PixelCardProps extends Omit<HTMLMotionProps<"div">, "variants"> {
  /** Animation variant preset */
  variant?: CardVariantPreset;
  /** Whether the card is selected */
  selected?: boolean;
  /** Index for fan/grid animations */
  index?: number;
  /** Children */
  children?: React.ReactNode;
}

/**
 * PixelCard - A card with pixel-perfect hover and selection animations
 *
 * @example
 * ```tsx
 * <PixelCard variant="selectable" selected={isSelected} onClick={handleSelect}>
 *   Card Content
 * </PixelCard>
 * ```
 */
export function PixelCard({
  variant = "default",
  selected = false,
  index = 0,
  children,
  className,
  ...props
}: PixelCardProps) {
  const shouldReduceMotion = useReducedMotion();
  const variants = cardVariantPresets[variant];

  // Determine animation state based on variant type
  const getAnimateState = () => {
    if (variant === "selectable" && selected) {
      return "selected";
    }
    if (variant === "fan") {
      return "enter";
    }
    if (variant === "grid") {
      return "visible";
    }
    return "initial";
  };

  const getInitialState = () => {
    if (variant === "fan" || variant === "grid") {
      return "hidden";
    }
    return "initial";
  };

  return (
    <motion.div
      className={className}
      variants={shouldReduceMotion ? undefined : variants}
      initial={getInitialState()}
      animate={getAnimateState()}
      whileHover={shouldReduceMotion ? undefined : "hover"}
      whileTap={shouldReduceMotion ? undefined : "tap"}
      exit={variant === "fan" ? "exit" : undefined}
      custom={index}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/**
 * PixelCardFan - Container for fan-spread card layout
 */
export interface PixelCardFanProps {
  /** Children (should be PixelCard components) */
  children: React.ReactNode;
  /** Additional class name */
  className?: string;
}

// Set display name for type checking in PixelCardFan
PixelCard.displayName = "PixelCard";

/**
 * Check if a React element is a PixelCard component
 */
function isPixelCard(child: React.ReactElement): child is React.ReactElement<PixelCardProps> {
  return (
    child.type === PixelCard ||
    (typeof child.type === "function" && (child.type as { displayName?: string }).displayName === "PixelCard")
  );
}

export function PixelCardFan({ children, className }: PixelCardFanProps) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="enter"
      exit="exit"
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-end",
        perspective: "1000px",
      }}
    >
      {React.Children.map(children, (child, index) => {
        // Only clone PixelCard components, return others unchanged
        if (React.isValidElement(child) && isPixelCard(child)) {
          return React.cloneElement(child, {
            variant: "fan",
            index,
          });
        }
        return child;
      })}
    </motion.div>
  );
}
