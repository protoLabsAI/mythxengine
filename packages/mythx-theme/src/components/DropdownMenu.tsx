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
  return (
    <Popover
      trigger={trigger}
      open={open}
      onOpenChange={setOpen}
      placement={placement}
      className={cn("py-1", className)}
    >
      <MenuList
        items={items}
        pixelFont={pixelFont}
        onItemSelected={() => setOpen(false)}
        onRequestClose={() => setOpen(false)}
      />
    </Popover>
  );
}
