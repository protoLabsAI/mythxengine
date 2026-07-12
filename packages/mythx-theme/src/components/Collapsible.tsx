/**
 * Collapsible — disclosure trigger + height-animated content.
 *
 * Framer-free height animation via the CSS `grid-template-rows: 0fr → 1fr`
 * trick, stepped to match the pixel aesthetic. The content wrapper also
 * transitions `visibility`, so collapsed content is hidden from assistive
 * tech and unreachable by Tab without unmounting (the animation needs the
 * DOM to stay).
 *
 * `CollapsibleContent` is exported separately for composition —
 * `Accordion` builds its panels from it.
 *
 * @example
 * <Collapsible trigger="Quest log">
 *   <p>3 active quests…</p>
 * </Collapsible>
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface CollapsibleContentProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Whether the content is expanded. */
  open: boolean;
}

/**
 * The animated disclosure panel: an outer grid that steps between
 * `0fr`/`1fr` rows, and an inner `overflow-hidden` wrapper holding the
 * content. Content stays mounted while collapsed (hidden via
 * `visibility`).
 */
export const CollapsibleContent = React.forwardRef<HTMLDivElement, CollapsibleContentProps>(
  ({ open, className, children, style, ...props }, ref) => (
    <div
      ref={ref}
      className={cn("grid", className)}
      style={{
        gridTemplateRows: open ? "1fr" : "0fr",
        visibility: open ? "visible" : "hidden",
        transition: [
          "grid-template-rows var(--duration-normal, 200ms) var(--timing-function, steps(4, end))",
          "visibility var(--duration-normal, 200ms)",
        ].join(", "),
        ...style,
      }}
      {...props}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
);
CollapsibleContent.displayName = "CollapsibleContent";

export interface CollapsibleProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "onToggle"> {
  /** Trigger label/content (rendered inside the disclosure button). */
  trigger: React.ReactNode;
  /** Controlled open state. */
  open?: boolean;
  /** Initial open state when uncontrolled. Default false. */
  defaultOpen?: boolean;
  /** Called with the next open state. */
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  /** Pixel-font uppercase trigger. Default false. */
  pixelFont?: boolean;
  /** Class overrides for the trigger button. */
  triggerClassName?: string;
  /** Class overrides for the content region. */
  contentClassName?: string;
}

/**
 * Collapsible — a single disclosure: button with `aria-expanded`/
 * `aria-controls` plus a height-animated content region.
 */
export function Collapsible({
  trigger,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  disabled = false,
  pixelFont = false,
  triggerClassName,
  contentClassName,
  className,
  children,
  ...props
}: CollapsibleProps) {
  const triggerId = React.useId();
  const contentId = React.useId();
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const isControlled = openProp !== undefined;
  const open = isControlled ? openProp : uncontrolledOpen;

  const toggle = () => {
    if (disabled) return;
    const next = !open;
    if (!isControlled) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  return (
    <div className={cn("flex flex-col", className)} {...props}>
      <button
        type="button"
        id={triggerId}
        aria-expanded={open}
        aria-controls={contentId}
        disabled={disabled}
        onClick={toggle}
        className={cn(
          "flex w-full items-center gap-2 px-3 py-2 text-left",
          "text-[length:var(--typo-body,14px)] text-[var(--foreground)]",
          "hover:bg-[color-mix(in_srgb,var(--primary)_10%,transparent)]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          pixelFont && "font-pixel uppercase tracking-wider",
          triggerClassName
        )}
      >
        <span
          aria-hidden
          className="inline-block select-none transition-transform duration-[var(--duration-fast,100ms)] [transition-timing-function:steps(2,end)]"
          style={{ transform: open ? "rotate(90deg)" : "none" }}
        >
          ▸
        </span>
        <span className="flex-1">{trigger}</span>
      </button>
      <CollapsibleContent
        open={open}
        id={contentId}
        role="region"
        aria-labelledby={triggerId}
        className={contentClassName}
      >
        {children}
      </CollapsibleContent>
    </div>
  );
}
