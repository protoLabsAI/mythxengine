"use client";

import { useState, useCallback, useEffect, useRef } from "react";

/**
 * Options for the useKeyboardNav hook
 */
export interface UseKeyboardNavOptions {
  /** Total number of items in the list/grid */
  items: number;
  /** Number of columns (1 = vertical list, >1 = grid) */
  columns?: number;
  /** Whether navigation wraps around at edges */
  wrap?: boolean;
  /** Callback when item is selected (Enter/Space) */
  onSelect?: (index: number) => void;
  /** Callback when back/cancel is triggered (Escape) */
  onBack?: () => void;
  /** Whether keyboard navigation is enabled */
  enabled?: boolean;
  /** Initial selected index */
  initialIndex?: number;
  /** Orientation for arrow key mapping (horizontal uses left/right as primary) */
  orientation?: "vertical" | "horizontal";
}

/**
 * Return type for the useKeyboardNav hook
 */
export interface UseKeyboardNavReturn {
  /** Currently selected index */
  selectedIndex: number;
  /** Set selected index programmatically */
  setSelectedIndex: (index: number) => void;
  /** Handler to attach to container for keyboard events */
  handleKeyDown: (e: React.KeyboardEvent) => void;
  /** Props to spread on navigable items */
  getItemProps: (index: number) => {
    tabIndex: number;
    "aria-selected": boolean;
    "data-selected": boolean;
    onClick: () => void;
    onFocus: () => void;
  };
  /** Ref to assign to container for focus management */
  containerRef: React.RefObject<HTMLElement | null>;
  /** Ref map for item elements */
  itemRefs: React.MutableRefObject<Map<number, HTMLElement>>;
  /** Focus a specific item */
  focusItem: (index: number) => void;
}

/**
 * useKeyboardNav - Universal keyboard navigation for lists and grids
 *
 * Supports:
 * - Arrow keys for navigation
 * - WASD keys for game-style navigation
 * - Enter/Space for selection
 * - Escape for back/cancel
 * - Grid navigation with configurable columns
 * - Wrapping at edges (optional)
 *
 * @example
 * ```tsx
 * // Vertical list
 * const { selectedIndex, handleKeyDown, getItemProps } = useKeyboardNav({
 *   items: menuOptions.length,
 *   onSelect: (i) => activateOption(menuOptions[i]),
 *   onBack: () => closeMenu(),
 * });
 *
 * // 4-column grid
 * const { selectedIndex, handleKeyDown, getItemProps } = useKeyboardNav({
 *   items: inventoryItems.length,
 *   columns: 4,
 *   onSelect: (i) => useItem(inventoryItems[i]),
 * });
 * ```
 */
export function useKeyboardNav({
  items,
  columns = 1,
  wrap = true,
  onSelect,
  onBack,
  enabled = true,
  initialIndex = 0,
  orientation = "vertical",
}: UseKeyboardNavOptions): UseKeyboardNavReturn {
  const [selectedIndex, setSelectedIndex] = useState(initialIndex);
  const containerRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<Map<number, HTMLElement>>(new Map());

  // Clamp selected index when items change
  useEffect(() => {
    if (items === 0) {
      setSelectedIndex(0);
    } else if (selectedIndex >= items) {
      setSelectedIndex(items - 1);
    }
  }, [items, selectedIndex]);

  const focusItem = useCallback((index: number) => {
    const el = itemRefs.current.get(index);
    if (el) {
      el.focus();
    }
  }, []);

  // Focus selected item when selection changes
  useEffect(() => {
    if (enabled && items > 0) {
      focusItem(selectedIndex);
    }
  }, [selectedIndex, enabled, items, focusItem]);

  const navigate = useCallback(
    (direction: "up" | "down" | "left" | "right") => {
      if (items === 0) return;

      setSelectedIndex((prev) => {
        let next = prev;
        const isGrid = columns > 1;
        const row = Math.floor(prev / columns);
        const col = prev % columns;
        const totalRows = Math.ceil(items / columns);

        switch (direction) {
          case "up":
            if (isGrid) {
              // Grid: move up one row
              if (row > 0) {
                next = prev - columns;
              } else if (wrap) {
                // Wrap to bottom of same column
                const lastRowStart = (totalRows - 1) * columns;
                const targetInLastRow = lastRowStart + col;
                next = targetInLastRow < items ? targetInLastRow : items - 1;
              }
            } else {
              // List: move to previous item
              next = prev > 0 ? prev - 1 : wrap ? items - 1 : prev;
            }
            break;

          case "down":
            if (isGrid) {
              // Grid: move down one row
              const nextRow = prev + columns;
              if (nextRow < items) {
                next = nextRow;
              } else if (wrap) {
                // Wrap to top of same column
                next = col < items ? col : 0;
              }
            } else {
              // List: move to next item
              next = prev < items - 1 ? prev + 1 : wrap ? 0 : prev;
            }
            break;

          case "left":
            if (isGrid) {
              // Grid: move left one column
              if (col > 0) {
                next = prev - 1;
              } else if (wrap) {
                // Wrap to end of previous row or last row
                if (row > 0) {
                  next = row * columns - 1;
                } else {
                  next = items - 1;
                }
              }
            } else if (orientation === "horizontal") {
              // Horizontal list: left means previous
              next = prev > 0 ? prev - 1 : wrap ? items - 1 : prev;
            }
            break;

          case "right":
            if (isGrid) {
              // Grid: move right one column
              const nextCol = prev + 1;
              if (col < columns - 1 && nextCol < items) {
                next = nextCol;
              } else if (wrap) {
                // Wrap to start of next row or first row
                if (row < totalRows - 1) {
                  const nextRowStart = (row + 1) * columns;
                  next = nextRowStart < items ? nextRowStart : 0;
                } else {
                  next = 0;
                }
              }
            } else if (orientation === "horizontal") {
              // Horizontal list: right means next
              next = prev < items - 1 ? prev + 1 : wrap ? 0 : prev;
            }
            break;
        }

        return next;
      });
    },
    [items, columns, wrap, orientation]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (!enabled) return;

      switch (e.key) {
        // Arrow keys
        case "ArrowUp":
          e.preventDefault();
          navigate("up");
          break;
        case "ArrowDown":
          e.preventDefault();
          navigate("down");
          break;
        case "ArrowLeft":
          e.preventDefault();
          navigate("left");
          break;
        case "ArrowRight":
          e.preventDefault();
          navigate("right");
          break;

        // WASD keys (case insensitive)
        case "w":
        case "W":
          e.preventDefault();
          navigate("up");
          break;
        case "s":
        case "S":
          e.preventDefault();
          navigate("down");
          break;
        case "a":
        case "A":
          e.preventDefault();
          navigate("left");
          break;
        case "d":
        case "D":
          e.preventDefault();
          navigate("right");
          break;

        // Confirm
        case "Enter":
        case " ":
          e.preventDefault();
          onSelect?.(selectedIndex);
          break;

        // Back/Cancel
        case "Escape":
          e.preventDefault();
          onBack?.();
          break;

        // Home/End for lists
        case "Home":
          e.preventDefault();
          setSelectedIndex(0);
          break;
        case "End":
          e.preventDefault();
          setSelectedIndex(items - 1);
          break;
      }
    },
    [enabled, navigate, onSelect, onBack, selectedIndex, items]
  );

  const getItemProps = useCallback(
    (index: number) => ({
      tabIndex: index === selectedIndex ? 0 : -1,
      "aria-selected": index === selectedIndex,
      "data-selected": index === selectedIndex,
      onClick: () => {
        setSelectedIndex(index);
        onSelect?.(index);
      },
      onFocus: () => {
        setSelectedIndex(index);
      },
    }),
    [selectedIndex, onSelect]
  );

  return {
    selectedIndex,
    setSelectedIndex,
    handleKeyDown,
    getItemProps,
    containerRef,
    itemRefs,
    focusItem,
  };
}

export default useKeyboardNav;
