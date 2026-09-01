"use client";

/**
 * MenuBoard — GameMenu's keyboard behaviour and cursor language without
 * the Next router.
 *
 * The real `GameMenu` calls `usePixelTransition().navigate()`, which needs
 * a Next app context Storybook doesn't have. Everything visual here comes
 * from the real `MenuItem` (cursor, type scale, selected/hovered colours);
 * only the navigation is swapped for an `onSelect` callback so the shell
 * comps can be driven in a story.
 *
 * Keep the key handling in sync with apps/web/src/components/menu/GameMenu.tsx.
 */

import React from "react";
import { MenuItem } from "@/components/menu/MenuItem";

export interface BoardOption {
  id: string;
  label: string;
  /** Rendered dim and skipped by the cursor — e.g. CONTINUE with no save. */
  disabled?: boolean;
  /** Short line under the label; the Feb menu had none, save screens want them. */
  note?: string;
}

export function MenuBoard({
  options,
  onSelect,
  className,
}: {
  options: BoardOption[];
  onSelect?: (id: string) => void;
  className?: string;
}) {
  const firstEnabled = Math.max(
    0,
    options.findIndex((o) => !o.disabled)
  );
  const [selectedIndex, setSelectedIndex] = React.useState(firstEnabled);
  const [hoveredIndex, setHoveredIndex] = React.useState<number | null>(null);
  const itemRefs = React.useRef<(HTMLButtonElement | null)[]>([]);

  const step = React.useCallback(
    (dir: 1 | -1) => {
      setSelectedIndex((prev) => {
        let next = prev;
        for (let i = 0; i < options.length; i++) {
          next = (next + dir + options.length) % options.length;
          if (!options[next]?.disabled) return next;
        }
        return prev;
      });
    },
    [options]
  );

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case "ArrowUp":
        case "w":
        case "W":
          e.preventDefault();
          step(-1);
          break;
        case "ArrowDown":
        case "s":
        case "S":
          e.preventDefault();
          step(1);
          break;
        case "Enter":
        case " ": {
          e.preventDefault();
          const option = options[selectedIndex];
          if (option && !option.disabled) onSelect?.(option.id);
          break;
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [options, selectedIndex, onSelect, step]);

  React.useEffect(() => {
    itemRefs.current[selectedIndex]?.focus();
  }, [selectedIndex]);

  return (
    <nav className={className} aria-label="Main menu">
      {options.map((option, index) => (
        <div key={option.id} className={option.disabled ? "pointer-events-none opacity-30" : ""}>
          <MenuItem
            ref={(el) => {
              itemRefs.current[index] = el;
            }}
            label={option.label}
            isSelected={selectedIndex === index}
            isHovered={hoveredIndex === index}
            onSelect={() => {
              if (option.disabled) return;
              setSelectedIndex(index);
              onSelect?.(option.id);
            }}
            onHover={() => !option.disabled && setHoveredIndex(index)}
          />
          {/* No negative margin — the item's focus ring is drawn on the
              button, and pulling the note up puts it under the ring. */}
          {option.note && (
            <p className="mb-1 pl-10 font-mono text-[10px] text-[var(--foreground-muted)]">
              {option.note}
            </p>
          )}
        </div>
      ))}
    </nav>
  );
}
