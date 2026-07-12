/**
 * ToggleGroup — a joined strip of pressed-state buttons with single or
 * multiple selection.
 *
 * Single mode behaves like a segmented control (clicking the active item
 * deselects it); multiple mode is independent toggles. One tab stop with
 * arrow-key roving focus; Enter/Space (native button activation) toggles.
 *
 * @example
 * <ToggleGroup
 *   type="single"
 *   aria-label="View"
 *   defaultValue="map"
 *   items={[
 *     { value: "map", label: "Map" },
 *     { value: "log", label: "Log" },
 *   ]}
 * />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface ToggleGroupItem {
  value: string;
  /** Visible label. Provide `ariaLabel` instead for icon-only items. */
  label?: React.ReactNode;
  /** Accessible name for icon-only items. */
  ariaLabel?: string;
  disabled?: boolean;
}

interface ToggleGroupBaseProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "onChange" | "children" | "defaultValue"
> {
  items: ToggleGroupItem[];
  /** Disable the whole group. */
  disabled?: boolean;
  /** Apply the pixel font to item labels. */
  pixelFont?: boolean;
  /** Size variant. */
  size?: "sm" | "default" | "lg";
}

export interface ToggleGroupSingleProps extends ToggleGroupBaseProps {
  /** Selection mode. */
  type?: "single";
  /** Controlled value (null = nothing selected). */
  value?: string | null;
  /** Initial value when uncontrolled. */
  defaultValue?: string | null;
  onValueChange?: (value: string | null) => void;
}

export interface ToggleGroupMultipleProps extends ToggleGroupBaseProps {
  type: "multiple";
  value?: string[];
  defaultValue?: string[];
  onValueChange?: (value: string[]) => void;
}

export type ToggleGroupProps = ToggleGroupSingleProps | ToggleGroupMultipleProps;

const itemSize = {
  sm: "h-8 px-2 text-[length:var(--typo-label,11px)]",
  default: "h-9 px-3 text-[length:var(--typo-body,14px)]",
  lg: "h-10 px-4 text-[length:var(--typo-body,14px)]",
} as const;

function normalize(value: string | string[] | null | undefined): string[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

export const ToggleGroup = React.forwardRef<HTMLDivElement, ToggleGroupProps>((props, ref) => {
  const {
    className,
    items,
    type = "single",
    value,
    defaultValue,
    onValueChange,
    disabled = false,
    pixelFont = false,
    size = "default",
    ...rest
  } = props as ToggleGroupBaseProps & {
    type?: "single" | "multiple";
    value?: string | string[] | null;
    defaultValue?: string | string[] | null;
    onValueChange?: ((value: string | null) => void) | ((value: string[]) => void);
  };

  const [internalValue, setInternalValue] = React.useState<string[]>(() => normalize(defaultValue));
  const isControlled = value !== undefined;
  const selected = isControlled ? normalize(value) : internalValue;
  const itemRefs = React.useRef<Map<string, HTMLButtonElement>>(new Map());

  const enabledItems = items.filter((i) => !i.disabled && !disabled);

  const emit = (next: string[]) => {
    if (!isControlled) setInternalValue(next);
    if (!onValueChange) return;
    if (type === "multiple") {
      (onValueChange as (value: string[]) => void)(next);
    } else {
      (onValueChange as (value: string | null) => void)(next[0] ?? null);
    }
  };

  const toggleItem = (itemValue: string) => {
    const isSelected = selected.includes(itemValue);
    if (type === "multiple") {
      emit(isSelected ? selected.filter((v) => v !== itemValue) : [...selected, itemValue]);
    } else {
      emit(isSelected ? [] : [itemValue]);
    }
  };

  const moveFocus = (fromValue: string, delta: 1 | -1) => {
    const index = enabledItems.findIndex((i) => i.value === fromValue);
    if (index === -1 || enabledItems.length === 0) return;
    const next = enabledItems[(index + delta + enabledItems.length) % enabledItems.length];
    if (next) itemRefs.current.get(next.value)?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent, itemValue: string) => {
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        e.preventDefault();
        moveFocus(itemValue, 1);
        break;
      case "ArrowLeft":
      case "ArrowUp":
        e.preventDefault();
        moveFocus(itemValue, -1);
        break;
      case "Home":
        e.preventDefault();
        if (enabledItems[0]) itemRefs.current.get(enabledItems[0].value)?.focus();
        break;
      case "End": {
        e.preventDefault();
        const last = enabledItems[enabledItems.length - 1];
        if (last) itemRefs.current.get(last.value)?.focus();
        break;
      }
    }
  };

  // Roving tabindex: first selected enabled item, else first enabled item.
  const tabStop =
    enabledItems.find((i) => selected.includes(i.value))?.value ?? enabledItems[0]?.value;

  return (
    <div
      ref={ref}
      role="group"
      aria-disabled={disabled || undefined}
      className={cn("inline-flex items-center", className)}
      {...rest}
    >
      {items.map((item, index) => {
        const isSelected = selected.includes(item.value);
        const isDisabled = disabled || item.disabled;
        return (
          <button
            key={item.value}
            ref={(el) => {
              if (el) itemRefs.current.set(item.value, el);
              else itemRefs.current.delete(item.value);
            }}
            type="button"
            aria-pressed={isSelected}
            aria-label={item.ariaLabel}
            disabled={isDisabled}
            tabIndex={!isDisabled && item.value === tabStop ? 0 : -1}
            onClick={() => !isDisabled && toggleItem(item.value)}
            onKeyDown={(e) => !isDisabled && handleKeyDown(e, item.value)}
            className={cn(
              "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-none",
              "border-pixel border-[color-mix(in_srgb,var(--foreground-muted)_50%,transparent)]",
              "font-medium text-[var(--foreground)]",
              "transition-colors duration-100 [transition-timing-function:steps(1,end)]",
              itemSize[size],
              index > 0 && "-ml-[var(--border-medium,2px)]",
              isSelected
                ? "z-10 border-[var(--primary)] bg-[var(--surface-elevated)] text-[var(--primary)] shadow-pixel-inset"
                : "hover:bg-[var(--surface)]",
              isDisabled && "cursor-not-allowed opacity-50",
              pixelFont &&
                "font-pixel text-[length:var(--typo-label,11px)] uppercase tracking-wider",
              "focus-visible:z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
});
ToggleGroup.displayName = "ToggleGroup";
