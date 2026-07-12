/**
 * Card — composed primitive bundling visual variants (cva) + retro motion.
 *
 * Replaces the styled shadcn `Card` clones and the animation-only
 * `PixelCard`. Visual styling reads from theme CSS vars; motion comes from
 * `@mythxengine/glyphkit/motion`. The subcomponents (`CardHeader`, `CardTitle`,
 * `CardDescription`, `CardContent`, `CardFooter`) match the shadcn layout
 * so existing markup transplants cleanly.
 *
 * @example
 * <Card variant="elevated">
 *   <CardHeader><CardTitle>Inventory</CardTitle></CardHeader>
 *   <CardContent>…</CardContent>
 * </Card>
 *
 * <Card variant="default" motion="selectable" selected={isSelected}>
 *   <CardContent>Pickable</CardContent>
 * </Card>
 */

"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/cn.js";
import { cardVariantPresets } from "../motion/variants/card.js";
import { useReducedMotion } from "../motion/hooks/useReducedMotion.js";
import {
  stripMotionProps,
  useMotionRuntime,
  type GlyphMotionPassthroughProps,
} from "../motion-runtime/index.js";

/**
 * Motion preset names for Card. Literal list (not `keyof typeof
 * cardVariantPresets`) so the top-level `.d.ts` never references
 * framer-motion types; a unit test guards against drift.
 */
export const CARD_MOTION_PRESETS = [
  "default",
  "selectable",
  "fan",
  "flip",
  "stack",
  "grid",
] as const;
export type CardMotionPreset = (typeof CARD_MOTION_PRESETS)[number];

const cardClassVariants = cva(["rounded-none border-pixel"].join(" "), {
  variants: {
    variant: {
      default:
        "border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)] bg-[var(--surface)]",
      elevated: [
        "border-[color-mix(in_srgb,var(--foreground-muted)_40%,transparent)] bg-[var(--surface-elevated)]",
        "shadow-pixel-raised",
      ].join(" "),
      outlined:
        "border-[color-mix(in_srgb,var(--foreground-muted)_50%,transparent)] bg-transparent",
      selectable: ["border-[var(--foreground-muted)] bg-[var(--surface)]", "cursor-pointer"].join(
        " "
      ),
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

const motionDefaults: Record<
  NonNullable<VariantProps<typeof cardClassVariants>["variant"]>,
  CardMotionPreset
> = {
  default: "default",
  elevated: "default",
  outlined: "default",
  selectable: "selectable",
};

type MotionMode = CardMotionPreset | "none";

export interface CardProps
  extends
    Omit<React.HTMLAttributes<HTMLDivElement>, "children">,
    GlyphMotionPassthroughProps,
    VariantProps<typeof cardClassVariants> {
  /** Motion preset to apply. Defaults based on `variant`; pass `"none"` to disable. */
  motion?: MotionMode;
  /** Index used by fan/grid motion presets. */
  index?: number;
  /** Selected state for `motion="selectable"` cards. */
  selected?: boolean;
  /** Card contents. */
  children?: React.ReactNode;
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  (
    { className, variant, motion: motionMode, index = 0, selected = false, children, ...props },
    ref
  ) => {
    const shouldReduceMotion = useReducedMotion();
    const runtime = useMotionRuntime();
    const resolvedVariant = variant ?? "default";
    const resolvedMotion: MotionMode = motionMode ?? motionDefaults[resolvedVariant];
    const useStaticDiv = !runtime || shouldReduceMotion || resolvedMotion === "none";

    const composedClass = cn(cardClassVariants({ variant, className }));

    if (useStaticDiv) {
      const rest = stripMotionProps(props);
      return (
        <div
          ref={ref}
          className={composedClass}
          {...(rest as React.HTMLAttributes<HTMLDivElement>)}
        >
          {children}
        </div>
      );
    }

    const MotionDiv = runtime.motion.div;
    const motionVariants = cardVariantPresets[resolvedMotion];

    // Each motion preset has a slightly different lifecycle vocabulary
    // (selectable cares about "selected"; fan/grid have enter/exit; others
    // are simple hover/tap). Encapsulate the picker here so callers don't
    // have to know.
    const getAnimateState = (): string => {
      if (resolvedMotion === "selectable" && selected) return "selected";
      if (resolvedMotion === "fan") return "enter";
      if (resolvedMotion === "grid") return "visible";
      return "initial";
    };
    const getInitialState = (): string =>
      resolvedMotion === "fan" || resolvedMotion === "grid" ? "hidden" : "initial";

    return (
      <MotionDiv
        ref={ref}
        className={composedClass}
        variants={motionVariants}
        initial={getInitialState()}
        animate={getAnimateState()}
        whileHover="hover"
        whileTap="tap"
        exit={resolvedMotion === "fan" ? "exit" : undefined}
        custom={index}
        {...props}
      >
        {children}
      </MotionDiv>
    );
  }
);
Card.displayName = "Card";

export const CardHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "flex flex-col space-y-1.5 p-4",
        "border-b-2 border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]",
        className
      )}
      {...props}
    />
  )
);
CardHeader.displayName = "CardHeader";

export interface CardTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {
  /** Apply the pixel font (default true). */
  pixelFont?: boolean;
}

export const CardTitle = React.forwardRef<HTMLHeadingElement, CardTitleProps>(
  ({ className, pixelFont = true, ...props }, ref) => (
    <h3
      ref={ref}
      className={cn(
        "text-[length:var(--typo-title,16px)] font-semibold leading-none tracking-tight",
        "text-[var(--foreground)]",
        pixelFont && "font-pixel",
        className
      )}
      {...props}
    />
  )
);
CardTitle.displayName = "CardTitle";

export const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn("text-[length:var(--typo-body,14px)] text-[var(--foreground-muted)]", className)}
    {...props}
  />
));
CardDescription.displayName = "CardDescription";

export const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => <div ref={ref} className={cn("p-4", className)} {...props} />
);
CardContent.displayName = "CardContent";

export const CardFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "flex items-center p-4",
        "border-t-2 border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]",
        className
      )}
      {...props}
    />
  )
);
CardFooter.displayName = "CardFooter";

export { cardClassVariants as cardVariants };
