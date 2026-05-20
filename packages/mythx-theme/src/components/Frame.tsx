/**
 * Frame — themed container with a bordered surface and optional title bar.
 *
 * Generalizes the fantasy-only `PixelWindow` so any theme can use it.
 * Border style adapts via the `variant` prop: `default` follows the
 * active theme's `primary`, `ornate` uses the double-border accent
 * treatment (best for fantasy), `tech` is sci-fi-flavored, `simple`
 * uses muted foreground.
 *
 * @example
 * <Frame title="Inventory">
 *   <ul>…</ul>
 * </Frame>
 *
 * <Frame title="Status" variant="tech" headerAction={<Badge>LIVE</Badge>}>
 *   …
 * </Frame>
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

const variantBorder = {
  default: "border-pixel-thick border-[var(--primary)]",
  ornate: "border-pixel-thick border-double border-[var(--accent)]",
  tech: "border-pixel border-[var(--primary)] shadow-pixel-glow",
  gothic: "border-pixel-thick border-[var(--primary)]",
  simple: "border-pixel border-[var(--foreground-muted)]",
} as const;

export type FrameVariant = keyof typeof variantBorder;

export interface FrameProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Optional title bar text. */
  title?: string;
  /** Border treatment. Defaults to `default` (active theme's primary). */
  variant?: FrameVariant;
  /** Override the border color. */
  accentColor?: string;
  /** Element rendered in the header row before the title. */
  headerAction?: React.ReactNode;
  /** When true, the content area fills vertical space (good with ScrollArea). */
  fillContent?: boolean;
  children: React.ReactNode;
}

export const Frame = React.forwardRef<HTMLDivElement, FrameProps>(
  (
    {
      title,
      children,
      className,
      variant = "default",
      accentColor,
      headerAction,
      fillContent = false,
      style,
      ...props
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        className={cn(
          "bg-[var(--surface)] shadow-pixel-raised rounded-none",
          variantBorder[variant],
          fillContent && "flex flex-col",
          className
        )}
        style={accentColor ? { ...style, borderColor: accentColor } : style}
        {...props}
      >
        {(title || headerAction) && (
          <div
            className="px-4 py-2 border-b-2 flex items-center gap-3 flex-shrink-0"
            style={{
              background: accentColor ?? "var(--primary)",
              borderColor: "var(--accent)",
            }}
          >
            {headerAction}
            {title && (
              <h3
                className="font-pixel text-[length:var(--typo-label,11px)] uppercase tracking-wider"
                style={{ color: "var(--primary-foreground)" }}
              >
                {title}
              </h3>
            )}
          </div>
        )}
        <div className={cn("p-4", fillContent && "flex-1 min-h-0 overflow-hidden")}>{children}</div>
      </div>
    );
  }
);
Frame.displayName = "Frame";
