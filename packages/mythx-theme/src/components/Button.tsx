/**
 * Button - composed primitive bundling visual variants (cva) + retro motion.
 *
 * Replaces the old `PixelButton` (animation-only) and the per-app shadcn
 * `Button` clones. Visual styling reads from theme CSS vars emitted by
 * `ThemeProvider`. Motion is opt-in: renders static DOM unless a
 * `GlyphMotionProvider` (from `@mythxengine/glyphkit/motion`) is mounted,
 * in which case the retro motion presets animate via the injected runtime.
 *
 * @example
 * <Button variant="pixel" size="lg">START</Button>
 * <Button variant="neon" motion="glow">JACK IN</Button>
 * <Button variant="ghost" motion="none">Cancel</Button>
 */

"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/cn.js";
import { buttonVariantPresets } from "../motion/variants/button.js";
import { useReducedMotion } from "../motion/hooks/useReducedMotion.js";
import {
  stripMotionProps,
  useMotionRuntime,
  type GlyphMotionPassthroughProps,
} from "../motion-runtime/index.js";

/**
 * Motion preset names for Button. Kept as a literal list (rather than
 * `keyof typeof buttonVariantPresets`) so the top-level `.d.ts` never
 * references framer-motion types; a unit test guards against drift from
 * the preset map in `motion/variants/button.ts`.
 */
export const BUTTON_MOTION_PRESETS = ["default", "pixel", "neon", "ghost", "icon"] as const;
export type ButtonMotionPreset = (typeof BUTTON_MOTION_PRESETS)[number];

const buttonClassVariants = cva(
  [
    "inline-flex items-center justify-center whitespace-nowrap text-[length:var(--typo-body,14px)] font-medium",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
    "disabled:pointer-events-none disabled:opacity-50",
    "border-0",
  ].join(" "),
  {
    variants: {
      variant: {
        default: [
          "bg-[var(--primary)] text-[var(--primary-foreground)]",
          "hover:brightness-110",
          "shadow-pixel-raised",
        ].join(" "),
        destructive: [
          "bg-[var(--error)] text-[var(--foreground)]",
          "hover:brightness-110",
          "shadow-pixel-raised",
        ].join(" "),
        outline: [
          "border-pixel border-[var(--primary)]",
          "bg-transparent text-[var(--foreground)]",
          "hover:bg-[var(--surface-elevated)]",
        ].join(" "),
        secondary: [
          "bg-[var(--surface-elevated)] text-[var(--foreground)]",
          "border-pixel border-[var(--foreground-muted)]",
          "hover:border-[var(--primary)]",
          "shadow-pixel-inset",
        ].join(" "),
        ghost: ["bg-transparent text-[var(--foreground)]", "hover:bg-[var(--surface)]"].join(" "),
        link: ["text-[var(--primary)] underline-offset-4", "hover:underline"].join(" "),
        pixel: [
          "bg-[var(--primary)] text-[var(--primary-foreground)]",
          "border-pixel-thick border-[var(--accent)]",
          "shadow-pixel-hard",
          "hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none",
          "active:translate-x-[4px] active:translate-y-[4px] active:shadow-none",
          "transition-none",
        ].join(" "),
        neon: [
          "bg-transparent text-[var(--primary)]",
          "border-pixel border-[var(--primary)]",
          "shadow-pixel-glow",
          "hover:shadow-pixel-neon",
          "effect-crt",
        ].join(" "),
        clearance: [
          "bg-[var(--color-red,#cc0000)] text-[var(--foreground)]",
          "border-pixel border-[var(--foreground)]",
          "hover:brightness-110",
          "shadow-pixel-raised",
        ].join(" "),
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 px-3 text-[length:var(--typo-label,11px)]",
        lg: "h-10 px-8",
        xl: "h-12 px-10 text-[length:var(--typo-title,16px)]",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

// Motion variant default per visual variant.
const motionDefaults: Record<
  NonNullable<VariantProps<typeof buttonClassVariants>["variant"]>,
  ButtonMotionPreset
> = {
  default: "default",
  destructive: "default",
  outline: "ghost",
  secondary: "default",
  ghost: "ghost",
  link: "ghost",
  pixel: "pixel",
  neon: "neon",
  clearance: "default",
};

type MotionMode = ButtonMotionPreset | "none";

export interface ButtonProps
  extends
    Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children">,
    GlyphMotionPassthroughProps,
    VariantProps<typeof buttonClassVariants> {
  /** Motion preset to apply. Defaults to the canonical pairing for the visual variant; pass `"none"` to disable animation. */
  motion?: MotionMode;
  /** Apply the pixel font to the label. */
  pixelFont?: boolean;
  /** Button label / contents. */
  children?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, motion: motionMode, pixelFont, disabled, children, ...props },
    ref
  ) => {
    const shouldReduceMotion = useReducedMotion();
    const runtime = useMotionRuntime();
    const resolvedVariant = variant ?? "default";
    const resolvedMotion: MotionMode = motionMode ?? motionDefaults[resolvedVariant];
    const useStaticButton = !runtime || shouldReduceMotion || resolvedMotion === "none";

    const composedClass = cn(
      buttonClassVariants({ variant, size, className }),
      pixelFont && "font-pixel text-[length:var(--typo-label,11px)] tracking-wider"
    );

    if (useStaticButton) {
      // Strip motion-only props before forwarding to the DOM button.
      const rest = stripMotionProps(props);
      return (
        <button
          ref={ref}
          type="button"
          className={composedClass}
          disabled={disabled}
          {...(rest as React.ButtonHTMLAttributes<HTMLButtonElement>)}
        >
          {children}
        </button>
      );
    }

    const MotionButton = runtime.motion.button;
    const motionVariants = buttonVariantPresets[resolvedMotion];

    return (
      <MotionButton
        ref={ref}
        type="button"
        className={composedClass}
        disabled={disabled}
        variants={motionVariants}
        initial="initial"
        whileHover={disabled ? undefined : "hover"}
        whileTap={disabled ? undefined : "tap"}
        animate={disabled ? "disabled" : "initial"}
        {...props}
      >
        {children}
      </MotionButton>
    );
  }
);
Button.displayName = "Button";

export { buttonClassVariants as buttonVariants };
