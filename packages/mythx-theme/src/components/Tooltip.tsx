/**
 * Tooltip — lightweight hover/focus tooltip with retro framing.
 *
 * Zero deps beyond what the rest of the lib already pulls in. Uses a
 * `<span>` trigger that wraps the child and renders a positioned tip on
 * hover/focus. No portal — the tip is a sibling of the trigger so z-index
 * and stacking behave predictably inside common layouts (dialogs, lists).
 *
 * Not a full Popover replacement (no positioning collision detection, no
 * placement flipping). For richer behavior, reach for a Popover primitive
 * when one is added.
 *
 * @example
 * <Tooltip label="Save (⌘S)">
 *   <Button variant="ghost" size="icon">…</Button>
 * </Tooltip>
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export type TooltipPlacement = "top" | "bottom" | "left" | "right";

export interface TooltipProps {
  /** Text or rich content shown in the tooltip. */
  label: React.ReactNode;
  /** Trigger element — receives hover/focus listeners via cloning. */
  children: React.ReactElement;
  /** Where the tip sits relative to the trigger. Default `top`. */
  placement?: TooltipPlacement;
  /** Delay (ms) before showing. Default 150. */
  openDelay?: number;
  /** Apply the pixel font to the label. */
  pixelFont?: boolean;
  /** Disable the tooltip without removing the trigger. */
  disabled?: boolean;
  className?: string;
}

const placementClass: Record<TooltipPlacement, string> = {
  top: "bottom-full left-1/2 -translate-x-1/2 mb-1",
  bottom: "top-full left-1/2 -translate-x-1/2 mt-1",
  left: "right-full top-1/2 -translate-y-1/2 mr-1",
  right: "left-full top-1/2 -translate-y-1/2 ml-1",
};

export function Tooltip({
  label,
  children,
  placement = "top",
  openDelay = 150,
  pixelFont = false,
  disabled = false,
  className,
}: TooltipProps) {
  const [open, setOpen] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const tooltipId = React.useId();

  const cancelTimer = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const handleEnter = () => {
    if (disabled) return;
    cancelTimer();
    timer.current = setTimeout(() => setOpen(true), openDelay);
  };

  const handleLeave = () => {
    cancelTimer();
    setOpen(false);
  };

  React.useEffect(() => () => cancelTimer(), []);

  // Splice listeners onto the child element. Preserve any existing handlers.
  const child = React.Children.only(children) as React.ReactElement<Record<string, unknown>>;
  const trigger = React.cloneElement(child, {
    onMouseEnter: (e: React.MouseEvent) => {
      (child.props.onMouseEnter as ((e: React.MouseEvent) => void) | undefined)?.(e);
      handleEnter();
    },
    onMouseLeave: (e: React.MouseEvent) => {
      (child.props.onMouseLeave as ((e: React.MouseEvent) => void) | undefined)?.(e);
      handleLeave();
    },
    onFocus: (e: React.FocusEvent) => {
      (child.props.onFocus as ((e: React.FocusEvent) => void) | undefined)?.(e);
      handleEnter();
    },
    onBlur: (e: React.FocusEvent) => {
      (child.props.onBlur as ((e: React.FocusEvent) => void) | undefined)?.(e);
      handleLeave();
    },
    "aria-describedby": open ? tooltipId : undefined,
  });

  return (
    <span className="relative inline-flex">
      {trigger}
      {open && !disabled && (
        <span
          id={tooltipId}
          role="tooltip"
          className={cn(
            "absolute z-50 pointer-events-none",
            "whitespace-nowrap px-2 py-1",
            "bg-[var(--surface-elevated)] text-[var(--foreground)]",
            "border-pixel border-[var(--primary)] shadow-pixel-raised",
            "text-[length:var(--typo-label,11px)]",
            pixelFont && "font-pixel uppercase tracking-wider",
            placementClass[placement],
            className
          )}
        >
          {label}
        </span>
      )}
    </span>
  );
}
