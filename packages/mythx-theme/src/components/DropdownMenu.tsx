/**
 * DropdownMenu — click-triggered menu of items.
 *
 * Thin styled wrapper over `Popover` that renders a `MenuItem[]` array.
 * For richer custom content, just use `Popover` directly.
 *
 * Item shape:
 *   - { label, onSelect, disabled?, danger?, icon? }
 *   - { separator: true } for visual dividers
 *
 * The same item model powers `ContextMenu` and `Menubar` (shared
 * `MenuList` renderer with APG menu keyboard navigation).
 *
 * @example
 * <DropdownMenu
 *   trigger={<Button>Actions</Button>}
 *   items={[
 *     { label: "Inspect", onSelect: () => …, icon: "🔍" },
 *     { label: "Equip", onSelect: () => … },
 *     { separator: true },
 *     { label: "Drop", onSelect: () => …, danger: true },
 *   ]}
 * />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import { Popover, type PopoverPlacement } from "./Popover.js";
import { MenuList } from "./MenuList.js";

export type DropdownMenuItem =
  | {
      label: string;
      onSelect: () => void;
      disabled?: boolean;
      /** Destructive item — painted with the error token. */
      danger?: boolean;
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
  const wrapperRef = React.useRef<HTMLSpanElement | null>(null);
  return (
    <span ref={wrapperRef} className="contents">
      <Popover
        trigger={trigger}
        open={open}
        onOpenChange={setOpen}
        placement={placement}
        className={cn("py-1", className)}
        aria-label="Menu"
      >
        <MenuList
          items={items}
          pixelFont={pixelFont}
          onItemSelected={() => setOpen(false)}
          onRequestClose={() => setOpen(false)}
          onFocusLeave={(next) => {
            // Tab (or any focus departure) closes the menu — unless focus
            // moved back to the trigger, whose own click-toggle must not
            // race a focusout-close into an immediate reopen.
            if (!next || !wrapperRef.current?.contains(next)) setOpen(false);
          }}
        />
      </Popover>
    </span>
  );
}
