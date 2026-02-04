"use client";

import {
  forwardRef,
  useEffect,
  useCallback,
  type ReactNode,
  type HTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";
import { useKeyboardNav } from "@/hooks";
import {
  useKeyboardNavContextOptional,
  type NavRegion,
} from "@/contexts/KeyboardNavContext";

/**
 * Props for navigable grid items
 */
export interface NavigableGridItemProps {
  /** Item index (required for keyboard nav) */
  index: number;
  /** Whether this item is selected */
  isSelected: boolean;
  /** Row index */
  row: number;
  /** Column index */
  column: number;
  /** Ref callback for focus management */
  setRef: (el: HTMLElement | null) => void;
  /** Props to spread on the item element */
  itemProps: {
    tabIndex: number;
    "aria-selected": boolean;
    "data-selected": boolean;
    onClick: () => void;
    onFocus: () => void;
  };
}

/**
 * Render function type for grid items
 */
export type NavigableGridRenderItem<T> = (
  item: T,
  props: NavigableGridItemProps
) => ReactNode;

/**
 * Props for NavigableGrid component
 */
export interface NavigableGridProps<T>
  extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "onSelect"> {
  /** Array of items to render */
  items: T[];
  /** Number of columns in the grid */
  columns: number;
  /** Render function for each item */
  renderItem: NavigableGridRenderItem<T>;
  /** Key extractor function (defaults to index) */
  keyExtractor?: (item: T, index: number) => string;
  /** Callback when item is selected */
  onSelect?: (item: T, index: number) => void;
  /** Callback for back/cancel action */
  onBack?: () => void;
  /** Whether navigation wraps at edges */
  wrap?: boolean;
  /** Initial selected index */
  initialIndex?: number;
  /** Navigation region for context registration */
  region?: NavRegion;
  /** Whether keyboard navigation is enabled */
  enabled?: boolean;
  /** Gap between items */
  gap?: "none" | "sm" | "md" | "lg";
  /** Cell size variant */
  cellSize?: "sm" | "md" | "lg";
  /** Empty state message */
  emptyMessage?: ReactNode;
}

const gapClasses = {
  none: "gap-0",
  sm: "gap-1",
  md: "gap-2",
  lg: "gap-4",
};

const cellSizeClasses = {
  sm: "[--cell-size:48px]",
  md: "[--cell-size:64px]",
  lg: "[--cell-size:80px]",
};

/**
 * NavigableGrid - Keyboard-navigable grid layout
 *
 * A wrapper component that adds 2D keyboard navigation to a grid of items.
 * Supports arrow keys, WASD, Enter/Space, and Escape.
 *
 * @example
 * ```tsx
 * <NavigableGrid
 *   items={inventoryItems}
 *   columns={4}
 *   renderItem={(item, { isSelected, itemProps, setRef }) => (
 *     <ItemSlot
 *       ref={setRef}
 *       {...itemProps}
 *       item={item}
 *       selected={isSelected}
 *     />
 *   )}
 *   onSelect={(item) => useItem(item)}
 *   onBack={() => closeInventory()}
 * />
 * ```
 */
function NavigableGridInner<T>(
  {
    items,
    columns,
    renderItem,
    keyExtractor = (_, i) => String(i),
    onSelect,
    onBack,
    wrap = true,
    initialIndex = 0,
    region,
    enabled: enabledProp = true,
    gap = "md",
    cellSize = "md",
    emptyMessage = "No items",
    className,
    style,
    ...divProps
  }: NavigableGridProps<T>,
  ref: React.ForwardedRef<HTMLDivElement>
) {
  const navContext = useKeyboardNavContextOptional();

  // Register with context if region provided
  useEffect(() => {
    if (region && navContext && enabledProp) {
      navContext.pushRegion(region);
      return () => navContext.popRegion(region.id);
    }
  }, [region, navContext, enabledProp]);

  // Determine if this grid should be active
  const isContextActive = region
    ? navContext?.isRegionActive(region.id) ?? true
    : true;
  const enabled = enabledProp && isContextActive;

  const handleSelect = useCallback(
    (index: number) => {
      const item = items[index];
      if (item !== undefined) {
        onSelect?.(item, index);
      }
    },
    [items, onSelect]
  );

  const {
    selectedIndex,
    handleKeyDown,
    getItemProps,
    itemRefs,
    containerRef,
  } = useKeyboardNav({
    items: items.length,
    columns,
    wrap,
    onSelect: handleSelect,
    onBack,
    enabled,
    initialIndex,
  });

  // Handle empty state
  if (items.length === 0) {
    return (
      <div
        ref={ref}
        className={cn(
          "grid place-items-center",
          "text-[var(--foreground-muted)] text-sm font-pixel text-center py-8",
          className
        )}
        {...divProps}
      >
        {emptyMessage}
      </div>
    );
  }

  return (
    <div
      ref={(el) => {
        // Handle both forwarded ref and internal ref
        if (typeof ref === "function") {
          ref(el);
        } else if (ref) {
          ref.current = el;
        }
        containerRef.current = el;
      }}
      className={cn(
        "grid",
        gapClasses[gap],
        cellSizeClasses[cellSize],
        className
      )}
      style={{
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        ...style,
      }}
      role="grid"
      aria-colcount={columns}
      aria-rowcount={Math.ceil(items.length / columns)}
      onKeyDown={handleKeyDown}
      {...divProps}
    >
      {items.map((item, index) => {
        const key = keyExtractor(item, index);
        const isSelected = selectedIndex === index;
        const row = Math.floor(index / columns);
        const column = index % columns;
        const props = getItemProps(index);

        return (
          <div
            key={key}
            role="gridcell"
            aria-rowindex={row + 1}
            aria-colindex={column + 1}
          >
            {renderItem(item, {
              index,
              isSelected,
              row,
              column,
              itemProps: props,
              setRef: (el) => {
                if (el) {
                  itemRefs.current.set(index, el);
                } else {
                  itemRefs.current.delete(index);
                }
              },
            })}
          </div>
        );
      })}
    </div>
  );
}

// Forward ref with generic type
export const NavigableGrid = forwardRef(NavigableGridInner) as <T>(
  props: NavigableGridProps<T> & { ref?: React.ForwardedRef<HTMLDivElement> }
) => ReactNode;

export default NavigableGrid;
