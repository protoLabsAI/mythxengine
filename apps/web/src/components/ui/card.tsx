"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Card component with GlyphKit pixel-perfect theming
 *
 * Uses CSS variables for whitelabel theming across all 5 genre themes.
 * Pixel-perfect with sharp edges and 2px borders.
 */

const Card = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & {
    /** Visual variant */
    variant?: "default" | "elevated" | "outlined";
  }
>(({ className, variant = "default", ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      // Base pixel-perfect styles
      "rounded-none border-2",
      // Variant styles
      variant === "default" && ["border-[var(--foreground-muted)]/30 bg-[var(--surface)]"],
      variant === "elevated" && [
        "border-[var(--foreground-muted)]/40 bg-[var(--surface-elevated)]",
        "shadow-[4px_4px_0_0_rgba(0,0,0,0.3)]",
      ],
      variant === "outlined" && ["border-[var(--foreground-muted)]/50 bg-transparent"],
      className
    )}
    {...props}
  />
));
Card.displayName = "Card";

const CardHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "flex flex-col space-y-1.5 p-4",
        "border-b-2 border-[var(--foreground-muted)]/30",
        className
      )}
      {...props}
    />
  )
);
CardHeader.displayName = "CardHeader";

const CardTitle = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLHeadingElement> & {
    /** Apply pixel font */
    pixelFont?: boolean;
  }
>(({ className, pixelFont = true, ...props }, ref) => (
  <h3
    ref={ref}
    className={cn(
      "text-[length:var(--typo-title)] font-semibold leading-none tracking-tight",
      "text-[var(--foreground)]",
      pixelFont && "font-pixel",
      className
    )}
    {...props}
  />
));
CardTitle.displayName = "CardTitle";

const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn("text-[length:var(--typo-body)] text-[var(--foreground-muted)]", className)}
    {...props}
  />
));
CardDescription.displayName = "CardDescription";

const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => <div ref={ref} className={cn("p-4", className)} {...props} />
);
CardContent.displayName = "CardContent";

const CardFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "flex items-center p-4",
        "border-t-2 border-[var(--foreground-muted)]/30",
        className
      )}
      {...props}
    />
  )
);
CardFooter.displayName = "CardFooter";

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent };
