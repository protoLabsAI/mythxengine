/**
 * MenuList — internal shared renderer for the `DropdownMenuItem[]` model
 * (items, separators, disabled, danger) with APG menu keyboard behavior:
 * roving focus via ArrowUp/ArrowDown (wrapping, skipping disabled items),
 * Home/End, Escape to close (consumed exclusively — `stopPropagation` so a
 * host Dialog's window listener doesn't also fire), Tab/focus-leave to
 * close (per APG, Tab moves on and dismisses the menu), and optional
 * ArrowLeft/ArrowRight escape hatches for `Menubar` to move across
 * adjacent menus.
 *
 * Used by `DropdownMenu`, `ContextMenu`, and `Menubar`. Intentionally not
 * exported from the package index — the public item model is
 * `DropdownMenuItem`.
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import type { DropdownMenuItem } from "./DropdownMenu.js";

export interface MenuListProps {
  items: DropdownMenuItem[];
  /** Called after a non-disabled item's `onSelect` runs — close the menu. */
  onItemSelected?: () => void;
  /** Escape pressed inside the menu. */
  onRequestClose?: () => void;
  /**
   * Focus left the list (Tab, outside click that moves focus, …). Per the
   * APG menu pattern the consumer should close the menu WITHOUT restoring
   * focus — the user is navigating away. Receives the element gaining
   * focus (null when focus is lost entirely).
   */
  onFocusLeave?: (nextFocus: Node | null) => void;
  /** ArrowLeft/ArrowRight — `Menubar` moves to the adjacent menu. */
  onArrowOut?: (direction: "left" | "right") => void;
  /** Focus the first enabled item on mount. Default false. */
  autoFocus?: boolean;
  pixelFont?: boolean;
  className?: string;
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}

function isSeparator(item: DropdownMenuItem): item is { separator: true } {
  return item.separator === true;
}

export function MenuList({
  items,
  onItemSelected,
  onRequestClose,
  onFocusLeave,
  onArrowOut,
  autoFocus = false,
  pixelFont = false,
  className,
  id,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
}: MenuListProps) {
  const itemRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  const enabledIndexes = React.useMemo(
    () =>
      items.map((item, i) => (!isSeparator(item) && !item.disabled ? i : -1)).filter((i) => i >= 0),
    [items]
  );

  const [focusIndex, setFocusIndex] = React.useState(() => enabledIndexes[0] ?? -1);

  const focusItem = React.useCallback((index: number) => {
    setFocusIndex(index);
    itemRefs.current[index]?.focus();
  }, []);

  React.useEffect(() => {
    if (autoFocus && enabledIndexes.length > 0) {
      focusItem(enabledIndexes[0]);
    }
    // Mount-only: refocusing on every items identity change would steal focus.
  }, []);

  // Keep the roving tab stop valid when items change: if the current stop
  // was removed or disabled, move it to the first enabled item (tabindex
  // only — no focus steal).
  React.useEffect(() => {
    setFocusIndex((current) =>
      enabledIndexes.includes(current) ? current : (enabledIndexes[0] ?? -1)
    );
  }, [enabledIndexes]);

  const moveFocus = (delta: 1 | -1) => {
    if (enabledIndexes.length === 0) return;
    const position = enabledIndexes.indexOf(focusIndex);
    const next =
      position === -1 ? 0 : (position + delta + enabledIndexes.length) % enabledIndexes.length;
    focusItem(enabledIndexes[next]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        moveFocus(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        moveFocus(-1);
        break;
      case "Home":
        e.preventDefault();
        if (enabledIndexes.length > 0) focusItem(enabledIndexes[0]);
        break;
      case "End":
        e.preventDefault();
        if (enabledIndexes.length > 0) focusItem(enabledIndexes[enabledIndexes.length - 1]);
        break;
      case "Escape":
        e.preventDefault();
        // Consume exclusively: without stopPropagation a host Dialog's
        // window keydown listener would ALSO fire and close the dialog
        // behind the menu on the same keypress.
        e.stopPropagation();
        onRequestClose?.();
        break;
      case "ArrowLeft":
        if (onArrowOut) {
          e.preventDefault();
          onArrowOut("left");
        }
        break;
      case "ArrowRight":
        if (onArrowOut) {
          e.preventDefault();
          onArrowOut("right");
        }
        break;
    }
  };

  return (
    <ul
      role="menu"
      id={id}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      className={cn("flex flex-col", className)}
      onKeyDown={handleKeyDown}
      onBlur={(e) => {
        // APG: Tab (or any focus departure) closes the menu. React's
        // onBlur is the bubbling focusout, so this fires for item blurs
        // too — only act when focus actually left the list.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          onFocusLeave?.(e.relatedTarget as Node | null);
        }
      }}
    >
      {items.map((item, i) => {
        if (isSeparator(item)) {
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
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              role="menuitem"
              type="button"
              disabled={item.disabled}
              tabIndex={i === focusIndex ? 0 : -1}
              onClick={() => {
                if (item.disabled) return;
                item.onSelect();
                onItemSelected?.();
              }}
              onFocus={() => setFocusIndex(i)}
              className={cn(
                "w-full text-left px-3 py-2",
                "flex items-center gap-2",
                "text-[length:var(--typo-body,14px)]",
                "transition-colors duration-100 [transition-timing-function:steps(1,end)]",
                item.danger
                  ? [
                      "text-[var(--error)]",
                      "hover:bg-[color-mix(in_srgb,var(--error)_15%,transparent)]",
                      "focus-visible:outline-none focus-visible:bg-[color-mix(in_srgb,var(--error)_20%,transparent)]",
                    ].join(" ")
                  : [
                      "text-[var(--foreground)]",
                      "hover:bg-[color-mix(in_srgb,var(--primary)_15%,transparent)]",
                      "focus-visible:outline-none focus-visible:bg-[color-mix(in_srgb,var(--primary)_20%,transparent)]",
                    ].join(" "),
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
  );
}
