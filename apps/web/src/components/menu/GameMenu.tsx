"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";
import { MenuItem } from "./MenuItem";
import { usePixelTransition } from "@/hooks/use-pixel-transition";

export interface MenuOption {
  id: string;
  label: string;
  href?: string;
  transitionStyle?: "scanline" | "fade" | "wipe";
  /** Open link in new tab (skips view transitions) */
  external?: boolean;
  /** Action callback instead of navigation */
  onAction?: () => void;
  /**
   * Render dim and unselectable, keeping the item in place. Used for
   * CONTINUE with no runs yet — hiding it would change the menu's
   * length between visits and move every item below it.
   */
  disabled?: boolean;
}

interface GameMenuProps {
  options: MenuOption[];
  title?: string;
  className?: string;
}

/** Advance to the next selectable option, wrapping and skipping disabled ones. */
function stepIndex(options: MenuOption[], from: number, dir: 1 | -1): number {
  let next = from;
  for (let i = 0; i < options.length; i++) {
    next = (next + dir + options.length) % options.length;
    if (!options[next]?.disabled) return next;
  }
  return from;
}

export function GameMenu({ options, title, className }: GameMenuProps) {
  const [selectedIndex, setSelectedIndex] = useState(() =>
    Math.max(
      0,
      options.findIndex((o) => !o.disabled)
    )
  );
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const { navigate } = usePixelTransition();
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case "ArrowUp":
        case "w":
        case "W":
          e.preventDefault();
          setSelectedIndex((prev) => stepIndex(options, prev, -1));
          break;
        case "ArrowDown":
        case "s":
        case "S":
          e.preventDefault();
          setSelectedIndex((prev) => stepIndex(options, prev, 1));
          break;
        case "Enter":
        case " ": {
          e.preventDefault();
          const option = options[selectedIndex];
          if (option && !option.disabled) {
            if (option.onAction) {
              option.onAction();
            } else if (option.external) {
              window.open(option.href, "_blank", "noopener,noreferrer");
            } else if (option.href) {
              navigate(option.href, { style: option.transitionStyle });
            }
          }
          break;
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [options, selectedIndex, navigate]);

  // Focus selected item when selection changes via keyboard
  useEffect(() => {
    itemRefs.current[selectedIndex]?.focus();
  }, [selectedIndex]);

  const handleSelect = useCallback(
    (index: number) => {
      const option = options[index];
      if (option && !option.disabled) {
        setSelectedIndex(index);
        if (option.onAction) {
          option.onAction();
        } else if (option.external) {
          window.open(option.href, "_blank", "noopener,noreferrer");
        } else if (option.href) {
          navigate(option.href, { style: option.transitionStyle });
        }
      }
    },
    [options, navigate]
  );

  return (
    <nav
      className={cn(pixelSurface, "p-4", className)}
      role="menu"
      aria-label={title ?? "Game menu"}
    >
      {title && (
        <h2 className="font-pixel text-[length:var(--typo-title)] text-[var(--foreground)] mb-4 px-4">
          {title}
        </h2>
      )}
      <div className="space-y-1">
        {options.map((option, index) => (
          <div key={option.id} className={option.disabled ? "pointer-events-none opacity-30" : ""}>
            <MenuItem
              ref={(el) => {
                itemRefs.current[index] = el;
              }}
              label={option.label}
              isSelected={selectedIndex === index}
              isHovered={hoveredIndex === index}
              onSelect={() => handleSelect(index)}
              onHover={() => setHoveredIndex(index)}
            />
          </div>
        ))}
      </div>
    </nav>
  );
}
