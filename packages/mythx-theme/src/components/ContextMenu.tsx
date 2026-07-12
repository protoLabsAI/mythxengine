/**
 * ContextMenu — right-click menu on the `DropdownMenuItem[]` model
 * (items, separators, disabled, danger — shared `MenuList` renderer).
 *
 * Opens at the pointer coordinates, clamped to the viewport (no portal,
 * no floating-ui — position is `fixed`, measured and nudged in a layout
 * effect; if real collision *detection* ever becomes necessary, that's a
 * future floating-ui consideration). Also keyboard-openable via Shift+F10
 * or the ContextMenu key when focus is inside the target surface, per the
 * APG menu pattern; the menu itself gets roving ArrowUp/ArrowDown focus,
 * Home/End, Enter/Space to activate, Escape/Tab/outside-click to close.
 *
 * ## ⚠️ Containing-block constraint
 *
 * The menu is `position: fixed` and placed with `clientX`/`clientY`
 * (viewport coordinates). CSS makes any ancestor with a `transform`,
 * `filter`, `backdrop-filter`, `perspective`, `contain: paint/layout`, or
 * `will-change` of those properties the **containing block** for fixed
 * descendants — the menu is then positioned (and viewport-clamped)
 * relative to THAT ancestor, not the viewport, and lands in the wrong
 * place. This includes framer-motion elements mid-animation
 * (`motion.div` applies `transform` while animating). Don't wrap a
 * ContextMenu target in a transformed/filtered ancestor; if that becomes
 * unavoidable, the fix is a portal/floating-ui (noted above as the future
 * consideration), not coordinate math.
 *
 * @example
 * <ContextMenu
 *   items={[
 *     { label: "Inspect", onSelect: inspect },
 *     { separator: true },
 *     { label: "Delete", onSelect: remove, danger: true },
 *   ]}
 * >
 *   <MapTile />
 * </ContextMenu>
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import type { DropdownMenuItem } from "./DropdownMenu.js";
import { MenuList } from "./MenuList.js";

/** Minimum gap between the menu edge and the viewport edge, px. */
const VIEWPORT_MARGIN = 4;

export interface ContextMenuProps {
  /** Menu items — same model as `DropdownMenu`. */
  items: DropdownMenuItem[];
  /** The surface that owns the context menu. */
  children: React.ReactNode;
  /** Suppress the menu (native context menu applies again). */
  disabled?: boolean;
  pixelFont?: boolean;
  /** Class overrides for the wrapper element. */
  className?: string;
  /** Class overrides for the menu surface. */
  menuClassName?: string;
  /** Called when the menu opens or closes. */
  onOpenChange?: (open: boolean) => void;
}

export function ContextMenu({
  items,
  children,
  disabled = false,
  pixelFont = false,
  className,
  menuClassName,
  onOpenChange,
}: ContextMenuProps) {
  const menuId = React.useId();
  const [position, setPosition] = React.useState<{ x: number; y: number } | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const wrapperRef = React.useRef<HTMLDivElement | null>(null);
  const restoreFocusRef = React.useRef<HTMLElement | null>(null);

  const open = position !== null;

  // Synchronous open flag: `close` can re-enter within one event turn
  // (Escape restores focus while the list is still mounted, which fires
  // the list's focus-leave close) — state alone lags a render behind.
  const openRef = React.useRef(open);
  openRef.current = open;

  const openAt = (x: number, y: number) => {
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    openRef.current = true;
    setPosition({ x, y });
    onOpenChange?.(true);
  };

  const close = React.useCallback(
    (restoreFocus = false) => {
      if (!openRef.current) return;
      openRef.current = false;
      setPosition(null);
      onOpenChange?.(false);
      if (restoreFocus) restoreFocusRef.current?.focus?.();
    },
    [onOpenChange]
  );

  // Clamp into the viewport once the menu has a measurable size.
  React.useLayoutEffect(() => {
    if (!open || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const maxX = window.innerWidth - rect.width - VIEWPORT_MARGIN;
    const maxY = window.innerHeight - rect.height - VIEWPORT_MARGIN;
    const clampedX = Math.max(VIEWPORT_MARGIN, Math.min(position.x, maxX));
    const clampedY = Math.max(VIEWPORT_MARGIN, Math.min(position.y, maxY));
    if (clampedX !== position.x || clampedY !== position.y) {
      setPosition({ x: clampedX, y: clampedY });
    }
  }, [open, position]);

  // Outside interaction closes.
  React.useEffect(() => {
    if (!open) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      close();
    };
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [open, close]);

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    openAt(e.clientX, e.clientY);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      e.preventDefault();
      const rect =
        (e.target as HTMLElement | null)?.getBoundingClientRect() ??
        wrapperRef.current?.getBoundingClientRect();
      openAt(rect ? rect.left + rect.width / 2 : 0, rect ? rect.top + rect.height / 2 : 0);
    }
  };

  return (
    <div
      ref={wrapperRef}
      className={cn("relative", className)}
      onContextMenu={handleContextMenu}
      onKeyDown={handleKeyDown}
    >
      {children}
      {open && (
        <div
          ref={menuRef}
          className={cn(
            "fixed z-50 min-w-[10rem] py-1",
            "bg-[var(--surface-elevated)] text-[var(--foreground)]",
            "border-pixel border-[var(--primary)] shadow-pixel-raised",
            "rounded-none",
            menuClassName
          )}
          style={{ left: position.x, top: position.y }}
        >
          <MenuList
            id={menuId}
            items={items}
            pixelFont={pixelFont}
            autoFocus
            onItemSelected={() => close()}
            onRequestClose={() => close(true)}
            onFocusLeave={() => close()}
          />
        </div>
      )}
    </div>
  );
}
