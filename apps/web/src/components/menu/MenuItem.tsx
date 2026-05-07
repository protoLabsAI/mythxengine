"use client";

import { forwardRef } from "react";
import { cn } from "@/lib/utils";
import { MenuCursor } from "./MenuCursor";

interface MenuItemProps {
  label: string;
  isSelected: boolean;
  isHovered: boolean;
  onSelect: () => void;
  onHover: () => void;
}

export const MenuItem = forwardRef<HTMLButtonElement, MenuItemProps>(
  ({ label, isSelected, isHovered, onSelect, onHover }, ref) => {
    return (
      <button
        ref={ref}
        type="button"
        onClick={onSelect}
        onMouseEnter={onHover}
        onFocus={onHover}
        className={cn(
          "flex items-center w-full text-left px-4 py-3",
          "font-pixel text-[length:var(--typo-title)]",
          "focus:outline-none",
          isSelected || isHovered ? "text-[var(--primary)]" : "text-[var(--foreground-muted)]"
        )}
        aria-selected={isSelected}
      >
        <MenuCursor isSelected={isSelected} isHovered={isHovered} />
        <span>{label}</span>
      </button>
    );
  }
);

MenuItem.displayName = "MenuItem";
