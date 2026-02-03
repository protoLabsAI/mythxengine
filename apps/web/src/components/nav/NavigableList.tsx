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
 * Props for navigable list items
 */
export interface NavigableListItemProps {
  /** Item index (required for keyboard nav) */
  index: number;
  /** Whether this item is selected */
  isSelected: boolean;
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
 * Render function type for list items
 */
export type NavigableListRenderItem<T> = (
  item: T,
  props: NavigableListItemProps
) => ReactNode;

/**
 * Props for NavigableList component
 */
export interface NavigableListProps<T>
  extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "onSelect"> {
  /** Array of items to render */
  items: T[];
  /** Render function for each item */
  renderItem: NavigableListRenderItem<T>;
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
  /** Orientation (affects arrow key mapping) */
  orientation?: "vertical" | "horizontal";
  /** Gap between items */
  gap?: "none" | "sm" | "md" | "lg";
  /** Empty state message */
  emptyMessage?: ReactNode;
}

const gapClasses = {
  none: "gap-0",
  sm: "gap-1",
  md: "gap-2",
  lg: "gap-4",
};

/**
 * NavigableList - Keyboard-navigable vertical list
 *
 * A wrapper component that adds keyboard navigation to a list of items.
 * Supports arrow keys, WASD, Enter/Space, and Escape.
 *
 * @example
 * ```tsx
 * <NavigableList
 *   items={menuOptions}
 *   renderItem={(option, { isSelected, itemProps, setRef }) => (
 *     <button
 *       ref={setRef}
 *       {...itemProps}
 *       className={cn("p-2", isSelected && "bg-accent")}
 *     >
 *       {option.label}
 *     </button>
 *   )}
 *   onSelect={(option) => handleSelect(option)}
 *   onBack={() => closeMenu()}
 * />
 * ```
 */
function NavigableListInner<T>(
  {
    items,
    renderItem,
    keyExtractor = (_, i) => String(i),
    onSelect,
    onBack,
    wrap = true,
    initialIndex = 0,
    region,
    enabled: enabledProp = true,
    orientation = "vertical",
    gap = "sm",
    emptyMessage = "No items",
    className,
    ...divProps
  }: NavigableListProps<T>,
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

  // Determine if this list should be active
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
    columns: 1,
    wrap,
    onSelect: handleSelect,
    onBack,
    enabled,
    initialIndex,
    orientation,
  });

  // Handle empty state
  if (items.length === 0) {
    return (
      <div
        ref={ref}
        className={cn(
          "flex flex-col",
          "text-[var(--foreground-muted)] text-sm font-pixel text-center py-4",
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
        "flex",
        orientation === "vertical" ? "flex-col" : "flex-row",
        gapClasses[gap],
        className
      )}
      role="listbox"
      aria-orientation={orientation}
      onKeyDown={handleKeyDown}
      {...divProps}
    >
      {items.map((item, index) => {
        const key = keyExtractor(item, index);
        const isSelected = selectedIndex === index;
        const props = getItemProps(index);

        return (
          <div key={key} role="option" aria-selected={isSelected}>
            {renderItem(item, {
              index,
              isSelected,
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
export const NavigableList = forwardRef(NavigableListInner) as <T>(
  props: NavigableListProps<T> & { ref?: React.ForwardedRef<HTMLDivElement> }
) => ReactNode;

export default NavigableList;
