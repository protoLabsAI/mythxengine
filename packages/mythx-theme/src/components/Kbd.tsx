/**
 * Kbd — keyboard key cap.
 *
 * Renders a semantic `<kbd>` styled as a chunky pixel key: raised border
 * with a thicker bottom edge for the keycap silhouette.
 *
 * @example
 * Press <Kbd>Esc</Kbd> to close, or <Kbd size="sm">⌘</Kbd><Kbd size="sm">K</Kbd>.
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface KbdProps extends React.HTMLAttributes<HTMLElement> {
  /** Size variant. */
  size?: "sm" | "default";
}

export const Kbd = React.forwardRef<HTMLElement, KbdProps>(
  ({ className, size = "default", ...props }, ref) => (
    <kbd
      ref={ref}
      className={cn(
        "inline-flex items-center justify-center rounded-none align-middle",
        "border-pixel border-b-4 border-[color-mix(in_srgb,var(--foreground-muted)_50%,transparent)]",
        "bg-[var(--surface-elevated)] text-[var(--foreground)]",
        "font-pixel uppercase tracking-wider",
        size === "sm" && "min-w-5 px-1 py-0.5 text-[9px]",
        size === "default" && "min-w-6 px-1.5 py-0.5 text-[length:var(--typo-label,11px)]",
        className
      )}
      {...props}
    />
  )
);
Kbd.displayName = "Kbd";
