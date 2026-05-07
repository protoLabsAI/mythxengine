"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";
import { MenuItem } from "./MenuItem";
import { usePixelTransition } from "@/hooks/use-pixel-transition";

export interface MenuOption {
  id: string;
  label: string;
  description?: string;
  href?: string;
  transitionStyle?: "scanline" | "fade" | "wipe";
  /** Open link in new tab (skips view transitions) */
  external?: boolean;
  /** Action callback instead of navigation */
  onAction?: () => void;
}

interface GameMenuProps {
  options: MenuOption[];
  title?: string;
  className?: string;
}

export function GameMenu({ options, title, className }: GameMenuProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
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
          setSelectedIndex((prev) => (prev > 0 ? prev - 1 : options.length - 1));
          break;
        case "ArrowDown":
        case "s":
        case "S":
          e.preventDefault();
          setSelectedIndex((prev) => (prev < options.length - 1 ? prev + 1 : 0));
          break;
        case "Enter":
        case " ": {
          e.preventDefault();
          const option = options[selectedIndex];
          if (option) {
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
      if (option) {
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
          <MenuItem
            key={option.id}
            ref={(el) => {
              itemRefs.current[index] = el;
            }}
            label={option.label}
            description={option.description}
            isSelected={selectedIndex === index}
            isHovered={hoveredIndex === index}
            onSelect={() => handleSelect(index)}
            onHover={() => setHoveredIndex(index)}
          />
        ))}
      </div>
    </nav>
  );
}
