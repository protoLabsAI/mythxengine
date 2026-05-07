import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * Button variants using CSS variables for theming
 * Supports pixel-perfect shadow styles for retro aesthetic
 */
const buttonVariants = cva(
  [
    "inline-flex items-center justify-center whitespace-nowrap text-[length:var(--typo-body)] font-medium",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
    "disabled:pointer-events-none disabled:opacity-50",
    "border-0", // Reset border for pixel shadow
  ].join(" "),
  {
    variants: {
      variant: {
        // Primary action - uses theme primary color
        default: [
          "bg-[var(--primary)] text-[var(--primary-foreground)]",
          "hover:brightness-110",
          "shadow-pixel-raised",
        ].join(" "),

        // Destructive action - uses theme error color
        destructive: [
          "bg-[var(--error)] text-[var(--foreground)]",
          "hover:brightness-110",
          "shadow-pixel-raised",
        ].join(" "),

        // Outline button with pixel border
        outline: [
          "border-pixel border-[var(--primary)]",
          "bg-transparent text-[var(--foreground)]",
          "hover:bg-[var(--surface-elevated)]",
        ].join(" "),

        // Secondary button - uses surface color
        secondary: [
          "bg-[var(--surface-elevated)] text-[var(--foreground)]",
          "border-pixel border-[var(--foreground-muted)]",
          "hover:border-[var(--primary)]",
          "shadow-pixel-inset",
        ].join(" "),

        // Ghost button - minimal styling
        ghost: ["bg-transparent text-[var(--foreground)]", "hover:bg-[var(--surface)]"].join(" "),

        // Link button - text only
        link: ["text-[var(--primary)] underline-offset-4", "hover:underline"].join(" "),

        // Pixel button - retro game style with hard shadow
        pixel: [
          "bg-[var(--primary)] text-[var(--primary-foreground)]",
          "border-pixel-thick border-[var(--accent)]",
          "shadow-pixel-hard",
          "hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none",
          "active:translate-x-[4px] active:translate-y-[4px] active:shadow-none",
          "transition-none",
        ].join(" "),

        // Neon button - glowing sci-fi style
        neon: [
          "bg-transparent text-[var(--primary)]",
          "border-pixel border-[var(--primary)]",
          "shadow-pixel-glow",
          "hover:shadow-pixel-neon",
          "effect-crt",
        ].join(" "),

        // Clearance button - for Paranoia theme
        clearance: [
          "bg-[var(--color-red)] text-[var(--foreground)]",
          "border-pixel border-[var(--foreground)]",
          "hover:brightness-110",
          "shadow-pixel-raised",
        ].join(" "),
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 px-3 text-[length:var(--typo-label)]",
        lg: "h-10 px-8",
        xl: "h-12 px-10 text-[length:var(--typo-title)]",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  /** Apply pixel font to button text */
  pixelFont?: boolean;
}

/**
 * Button component with pixel-perfect theming support
 *
 * @example
 * ```tsx
 * // Default themed button
 * <Button>Click me</Button>
 *
 * // Pixel-style retro button
 * <Button variant="pixel" pixelFont>START GAME</Button>
 *
 * // Neon sci-fi button
 * <Button variant="neon">INITIATE</Button>
 * ```
 */
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, pixelFont, ...props }, ref) => {
    return (
      <button
        className={cn(
          buttonVariants({ variant, size, className }),
          pixelFont && "font-pixel text-[length:var(--typo-label)] tracking-wider"
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
