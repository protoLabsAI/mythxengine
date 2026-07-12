/**
 * EmptyState — centered placeholder for empty lists, searches, and
 * fresh sessions: icon, title, description, and an action slot.
 *
 * The `arcade` variant leans into attract-mode energy: scanline overlay,
 * accent title, and a blinking action slot — built for "INSERT COIN".
 *
 * @example
 * <EmptyState
 *   icon={<Icon name="ui-search" size="xl" />}
 *   title="No results"
 *   description="Try a different incantation."
 *   action={<Button variant="outline">Clear filters</Button>}
 * />
 *
 * <EmptyState variant="arcade" title="GAME OVER" action={<span>INSERT COIN</span>} />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface EmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Icon slot rendered above the title. */
  icon?: React.ReactNode;
  /** Heading line. */
  title: string;
  /** Supporting copy under the title. */
  description?: string;
  /** Action slot (button, link, "INSERT COIN"…). Blinks in the arcade variant. */
  action?: React.ReactNode;
  /** Visual treatment. Default "default"; "arcade" adds scanlines + blink. */
  variant?: "default" | "arcade";
}

export const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(
  (
    { className, icon, title, description, action, variant = "default", children, ...props },
    ref
  ) => {
    const arcade = variant === "arcade";
    return (
      <div
        ref={ref}
        className={cn(
          "flex flex-col items-center justify-center gap-3 rounded-none p-8 text-center",
          "border-pixel border-dashed border-[color-mix(in_srgb,var(--foreground-muted)_40%,transparent)]",
          arcade && "effect-scanlines border-solid border-[var(--primary)] bg-[var(--background)]",
          className
        )}
        {...props}
      >
        {icon && (
          <div
            aria-hidden="true"
            className={cn("text-[var(--foreground-muted)]", arcade && "text-[var(--primary)]")}
          >
            {icon}
          </div>
        )}
        <h3
          className={cn(
            "font-pixel text-[length:var(--typo-title,16px)] uppercase tracking-wider",
            arcade ? "text-[var(--accent)] effect-crt" : "text-[var(--foreground)]"
          )}
        >
          {title}
        </h3>
        {description && (
          <p className="max-w-sm text-[length:var(--typo-body,14px)] text-[var(--foreground-muted)]">
            {description}
          </p>
        )}
        {children}
        {action && (
          <div
            className={cn(
              "mt-1",
              arcade &&
                "font-pixel uppercase tracking-wider text-[var(--foreground)] animate-pixel-blink"
            )}
          >
            {action}
          </div>
        )}
      </div>
    );
  }
);
EmptyState.displayName = "EmptyState";
