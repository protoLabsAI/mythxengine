/**
 * DropdownMenu — click-triggered menu of items.
 *
 * Thin styled wrapper over `Popover` that renders a `MenuItem[]` array.
 * For richer custom content, just use `Popover` directly.
 *
 * Item shape:
 *   - { label, onSelect, disabled?, icon? }
 *   - { separator: true } for visual dividers
 *
 * @example
 * <DropdownMenu
 *   trigger={<Button>Actions</Button>}
 *   items={[
 *     { label: "Inspect", onSelect: () => …, icon: "🔍" },
 *     { label: "Equip", onSelect: () => … },
 *     { separator: true },
 *     { label: "Drop", onSelect: () => …, disabled: false },
 *   ]}
 * />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import { Popover, type PopoverPlacement } from "./Popover.js";

export type DropdownMenuItem =
  | {
      label: string;
      onSelect: () => void;
      disabled?: boolean;
      icon?: React.ReactNode;
      separator?: false;
    }
  | {
      separator: true;
    };

export interface DropdownMenuProps {
  trigger: React.ReactElement;
  items: DropdownMenuItem[];
  placement?: PopoverPlacement;
  pixelFont?: boolean;
  className?: string;
}

export function DropdownMenu({
  trigger,
  items,
  placement = "bottom",
  pixelFont = false,
  className,
}: DropdownMenuProps) {
  const [open, setOpen] = React.useState(false);
  return (
    <Popover
      trigger={trigger}
      open={open}
      onOpenChange={setOpen}
      placement={placement}
      className={cn("py-1", className)}
    >
      <ul role="menu" className="flex flex-col">
        {items.map((item, i) => {
          if (item.separator) {
            return (
              <li
                key={i}
                aria-hidden
                className="my-1 h-[2px] mx-2 bg-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]"
              />
            );
          }
          return (
            <li key={i} role="none">
              <button
                role="menuitem"
                type="button"
                disabled={item.disabled}
                onClick={() => {
                  if (item.disabled) return;
                  item.onSelect();
                  setOpen(false);
                }}
                className={cn(
                  "w-full text-left px-3 py-2",
                  "flex items-center gap-2",
                  "text-[length:var(--typo-body,14px)] text-[var(--foreground)]",
                  "transition-colors duration-100 [transition-timing-function:steps(1,end)]",
                  "hover:bg-[color-mix(in_srgb,var(--primary)_15%,transparent)]",
                  "focus-visible:outline-none focus-visible:bg-[color-mix(in_srgb,var(--primary)_20%,transparent)]",
                  "disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent",
                  pixelFont && "font-pixel uppercase tracking-wider"
                )}
              >
                {item.icon && <span aria-hidden>{item.icon}</span>}
                <span className="flex-1">{item.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Popover>
  );
}
