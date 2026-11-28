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
 *       aria-label="Filters"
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

interface PopoverBaseProps {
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

/**
 * The popover surface is `role="dialog"`, which needs an accessible name:
 * pass exactly one of `aria-label` or `aria-labelledby` (the id of an
 * element inside the popover, e.g. its heading).
 */
export type PopoverProps = PopoverBaseProps &
  (
    | {
        /** Accessible name for the popover dialog. */
        "aria-label": string;
        "aria-labelledby"?: never;
      }
    | {
        /** Id of the element that names the popover dialog. */
        "aria-labelledby": string;
        "aria-label"?: never;
      }
  );

export function Popover({
  trigger,
  open,
  onOpenChange,
  placement = "bottom",
  closeOnOutsideClick = true,
  closeOnEscape = true,
  className,
  children,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
}: PopoverProps) {
  const popoverId = React.useId();
  const popoverRef = React.useRef<HTMLDivElement | null>(null);
  const triggerRef = React.useRef<HTMLElement | null>(null);
  const wrapperRef = React.useRef<HTMLSpanElement | null>(null);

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

    // Escape with focus OUTSIDE the popover (body, or another control in a
    // host Dialog). Capture phase so it runs before a host Dialog's
    // focus-trap Escape (document, bubble) and consumes the press
    // exclusively: the popover is the topmost layer. Escape from inside
    // the popover is handled by the wrapper's React onKeyDown instead, so
    // controls inside it (a Combobox, a menu) still get first refusal.
    const handleEscape = (e: KeyboardEvent) => {
      if (!closeOnEscape || e.key !== "Escape") return;
      const target = e.target as Node | null;
      if (target && wrapperRef.current?.contains(target)) return;
      e.preventDefault();
      e.stopPropagation();
      onOpenChange(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape, true);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape, true);
    };
  }, [open, closeOnOutsideClick, closeOnEscape, onOpenChange]);

  // Escape from inside the popover (trigger or content). React's
  // stopPropagation stops the native event at the root, before a host
  // Dialog's document-level focus-trap Escape, so only the popover closes.
  const handleWrapperKeyDown = (e: React.KeyboardEvent) => {
    if (!open || !closeOnEscape || e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    onOpenChange(false);
  };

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
    <span ref={wrapperRef} className="relative inline-flex" onKeyDown={handleWrapperKeyDown}>
      {triggerEl}
      {open && (
        <div
          ref={popoverRef}
          id={popoverId}
          role="dialog"
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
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
