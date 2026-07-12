/**
 * Menubar — horizontal bar of menus on the `DropdownMenuItem[]` model,
 * with the WAI-ARIA APG menubar keyboard pattern:
 *
 * - ArrowLeft/ArrowRight move focus across the bar (wrapping); while a
 *   menu is open they close it and open the adjacent one
 * - Enter/Space/ArrowDown open the focused menu and focus its first item
 * - Escape closes the open menu and returns focus to the bar (consumed —
 *   it never also closes a host Dialog)
 * - Tab out of an open menu closes it; focus continues down the tab order
 * - Roving tabindex: one Tab stop for the whole bar (the first *enabled*
 *   menu; kept valid as `menus` changes)
 *
 * Menus reuse the shared `MenuList` renderer (ArrowUp/ArrowDown roving
 * focus, Home/End, disabled + danger items). No portal — each menu is
 * absolutely positioned under its bar item.
 *
 * @example
 * <Menubar
 *   menus={[
 *     { label: "File", items: [{ label: "Save", onSelect: save }] },
 *     { label: "Party", items: [{ label: "Rest", onSelect: rest }] },
 *   ]}
 * />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import type { DropdownMenuItem } from "./DropdownMenu.js";
import { MenuList } from "./MenuList.js";

export interface MenubarMenu {
  /** Bar item label. */
  label: string;
  /** Menu items — same model as `DropdownMenu`. */
  items: DropdownMenuItem[];
  disabled?: boolean;
}

export interface MenubarProps extends React.HTMLAttributes<HTMLDivElement> {
  menus: MenubarMenu[];
  pixelFont?: boolean;
  /** Accessible name for the bar. Default "Menubar". */
  "aria-label"?: string;
}

export function Menubar({
  menus,
  pixelFont = false,
  className,
  "aria-label": ariaLabel = "Menubar",
  ...props
}: MenubarProps) {
  const baseId = React.useId();
  const [openIndex, setOpenIndex] = React.useState<number | null>(null);
  const barRef = React.useRef<HTMLDivElement | null>(null);
  const buttonRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  const enabledIndexes = React.useMemo(
    () => menus.map((menu, i) => (menu.disabled ? -1 : i)).filter((i) => i >= 0),
    [menus]
  );

  // Roving tab stop starts on the first ENABLED menu — initializing to 0
  // unconditionally would put the bar's only tabindex=0 on a disabled
  // button, making the whole menubar keyboard-unreachable.
  const [focusIndex, setFocusIndex] = React.useState(() => enabledIndexes[0] ?? -1);

  // Keep the roving stop valid when `menus` changes (item disabled or
  // removed out from under it). Tabindex only — no focus steal.
  React.useEffect(() => {
    setFocusIndex((current) =>
      enabledIndexes.includes(current) ? current : (enabledIndexes[0] ?? -1)
    );
  }, [enabledIndexes]);

  const focusBarItem = (index: number) => {
    setFocusIndex(index);
    buttonRefs.current[index]?.focus();
  };

  const moveAcross = (fromIndex: number, delta: 1 | -1, keepOpen: boolean) => {
    if (enabledIndexes.length === 0) return;
    const position = enabledIndexes.indexOf(fromIndex);
    const next =
      position === -1 ? 0 : (position + delta + enabledIndexes.length) % enabledIndexes.length;
    const nextIndex = enabledIndexes[next];
    if (keepOpen) {
      setOpenIndex(nextIndex);
      setFocusIndex(nextIndex);
    } else {
      focusBarItem(nextIndex);
    }
  };

  const openMenu = (index: number) => {
    setOpenIndex(index);
    setFocusIndex(index);
  };

  const closeMenu = (returnFocus = false) => {
    const current = openIndex;
    setOpenIndex(null);
    if (returnFocus && current !== null) focusBarItem(current);
  };

  // Outside interaction closes the open menu.
  React.useEffect(() => {
    if (openIndex === null) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (target && barRef.current?.contains(target)) return;
      setOpenIndex(null);
    };
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [openIndex]);

  const handleBarItemKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    switch (e.key) {
      case "ArrowRight":
        e.preventDefault();
        moveAcross(index, 1, openIndex !== null);
        break;
      case "ArrowLeft":
        e.preventDefault();
        moveAcross(index, -1, openIndex !== null);
        break;
      case "ArrowDown":
      case "Enter":
      case " ":
        e.preventDefault();
        openMenu(index);
        break;
      case "Home":
        e.preventDefault();
        if (enabledIndexes.length > 0) focusBarItem(enabledIndexes[0]);
        break;
      case "End":
        e.preventDefault();
        if (enabledIndexes.length > 0) focusBarItem(enabledIndexes[enabledIndexes.length - 1]);
        break;
      case "Escape":
        if (openIndex !== null) {
          e.preventDefault();
          // Consume exclusively — a host Dialog must not close on the
          // same keypress that closed the menu.
          e.stopPropagation();
          closeMenu(true);
        }
        break;
    }
  };

  return (
    <div
      ref={barRef}
      role="menubar"
      aria-label={ariaLabel}
      className={cn(
        "flex items-stretch",
        "bg-[var(--surface)] text-[var(--foreground)]",
        "border-pixel border-[color-mix(in_srgb,var(--foreground-muted)_40%,transparent)]",
        className
      )}
      {...props}
    >
      {menus.map((menu, i) => {
        const open = openIndex === i;
        const menuId = `${baseId}-menu-${i}`;
        return (
          <span key={i} role="none" className="relative inline-flex">
            <button
              ref={(el) => {
                buttonRefs.current[i] = el;
              }}
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={open}
              aria-controls={open ? menuId : undefined}
              disabled={menu.disabled}
              tabIndex={i === focusIndex ? 0 : -1}
              onClick={() => (open ? closeMenu() : openMenu(i))}
              onMouseEnter={() => {
                // Menubar affordance: once any menu is open, pointing at a
                // sibling switches to it.
                if (openIndex !== null && openIndex !== i && !menu.disabled) openMenu(i);
              }}
              onFocus={() => setFocusIndex(i)}
              onKeyDown={(e) => handleBarItemKeyDown(e, i)}
              className={cn(
                "px-3 py-2",
                "text-[length:var(--typo-body,14px)]",
                "transition-colors duration-100 [transition-timing-function:steps(1,end)]",
                "hover:bg-[color-mix(in_srgb,var(--primary)_15%,transparent)]",
                "focus-visible:outline-none focus-visible:bg-[color-mix(in_srgb,var(--primary)_20%,transparent)]",
                "disabled:opacity-50 disabled:cursor-not-allowed",
                open && "bg-[color-mix(in_srgb,var(--primary)_20%,transparent)]",
                pixelFont && "font-pixel uppercase tracking-wider"
              )}
            >
              {menu.label}
            </button>
            {open && (
              <div
                className={cn(
                  "absolute left-0 top-full z-40 mt-1 min-w-[10rem] py-1",
                  "bg-[var(--surface-elevated)] text-[var(--foreground)]",
                  "border-pixel border-[var(--primary)] shadow-pixel-raised",
                  "rounded-none"
                )}
              >
                <MenuList
                  id={menuId}
                  items={menu.items}
                  pixelFont={pixelFont}
                  autoFocus
                  aria-label={menu.label}
                  onItemSelected={() => closeMenu(true)}
                  onRequestClose={() => closeMenu(true)}
                  onFocusLeave={(next) => {
                    // Tab (or any focus departure) closes the menu without
                    // restoring focus — unless focus moved back into the
                    // bar itself (e.g. mousedown on a bar item, which must
                    // keep its own click-toggle semantics).
                    if (!next || !barRef.current?.contains(next)) closeMenu(false);
                  }}
                  onArrowOut={(direction) => moveAcross(i, direction === "right" ? 1 : -1, true)}
                />
              </div>
            )}
          </span>
        );
      })}
    </div>
  );
}
