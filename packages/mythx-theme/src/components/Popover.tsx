/**
 * Popover — click-triggered positioned float.
 *
 * Sibling of `Tooltip` (which is hover/focus-triggered). Same no-portal
 * positioning model — the float is rendered next to the trigger so
 * stacking behaves predictably inside dialogs and scrollable lists.
 *
 * Click outside or press Escape to dismiss. Controlled via `open`+
 * `onOpenChange` props for cases where the parent owns the state, or
 * uncontrolled (initial open=false, internal toggle) when the trigger
 * manages itself via a render-prop pattern is overkill.
 *
 * @example
 * function FilterMenu() {
 *   const [open, setOpen] = useState(false);
 *   return (
 *     <Popover
 *       open={open}
 *       onOpenChange={setOpen}
 *       trigger={<Button>Filters</Button>}
 *       placement="bottom"
 *     >
 *       <div className="p-3">
 *         <Label>Genre</Label>
 *         <Select>…</Select>
 *       </div>
 *     </Popover>
 *   );
 * }
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export type PopoverPlacement = "top" | "bottom" | "left" | "right";

const placementClass: Record<PopoverPlacement, string> = {
  top: "bottom-full left-1/2 -translate-x-1/2 mb-2",
  bottom: "top-full left-1/2 -translate-x-1/2 mt-2",
  left: "right-full top-1/2 -translate-y-1/2 mr-2",
  right: "left-full top-1/2 -translate-y-1/2 ml-2",
};

export interface PopoverProps {
  /** Trigger element. Click toggles open state. */
  trigger: React.ReactElement;
  /** Controlled open state. */
  open: boolean;
  /** Called when the popover should toggle. */
  onOpenChange: (open: boolean) => void;
  /** Where the popover sits relative to the trigger. Default `bottom`. */
  placement?: PopoverPlacement;
  /** Close when clicking outside the popover. Default true. */
  closeOnOutsideClick?: boolean;
  /** Close on Escape key. Default true. */
  closeOnEscape?: boolean;
  /** Popover surface class overrides. */
  className?: string;
  /** Popover contents. */
  children: React.ReactNode;
}

export function Popover({
  trigger,
  open,
  onOpenChange,
  placement = "bottom",
  closeOnOutsideClick = true,
  closeOnEscape = true,
  className,
  children,
}: PopoverProps) {
  const popoverId = React.useId();
  const popoverRef = React.useRef<HTMLDivElement | null>(null);
  const triggerRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (!closeOnOutsideClick) return;
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      onOpenChange(false);
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (closeOnEscape && e.key === "Escape") {
        // Consume exclusively: the popover is the topmost layer, so a
        // host Dialog (window keydown, bubble phase — fires after this
        // document listener) must not also close on the same keypress.
        e.preventDefault();
        e.stopPropagation();
        onOpenChange(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open, closeOnOutsideClick, closeOnEscape, onOpenChange]);

  const child = React.Children.only(trigger) as React.ReactElement<Record<string, unknown>>;
  const triggerEl = React.cloneElement(child, {
    ref: (el: HTMLElement | null) => {
      triggerRef.current = el;
      const existingRef = (child as unknown as { ref?: unknown }).ref;
      if (typeof existingRef === "function") (existingRef as (e: unknown) => void)(el);
      else if (existingRef && typeof existingRef === "object")
        (existingRef as { current: unknown }).current = el;
    },
    onClick: (e: React.MouseEvent) => {
      (child.props.onClick as ((e: React.MouseEvent) => void) | undefined)?.(e);
      onOpenChange(!open);
    },
    "aria-haspopup": "dialog",
    "aria-expanded": open,
    "aria-controls": open ? popoverId : undefined,
  });

  return (
    <span className="relative inline-flex">
      {triggerEl}
      {open && (
        <div
          ref={popoverRef}
          id={popoverId}
          role="dialog"
          className={cn(
            "absolute z-40 min-w-[10rem]",
            "bg-[var(--surface-elevated)] text-[var(--foreground)]",
            "border-pixel border-[var(--primary)] shadow-pixel-raised",
            "rounded-none",
            placementClass[placement],
            className
          )}
        >
          {children}
        </div>
      )}
    </span>
  );
}
