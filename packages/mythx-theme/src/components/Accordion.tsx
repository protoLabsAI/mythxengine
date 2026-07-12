/**
 * Accordion — stacked disclosure sections composed from
 * `CollapsibleContent`, with the WAI-ARIA APG accordion keyboard pattern:
 * ArrowUp/ArrowDown move focus between headers (wrapping), Home/End jump
 * to the first/last header, Enter/Space toggle. Headers are buttons
 * wrapped in real heading elements; panels are labelled regions.
 *
 * `single` mode (default) keeps at most one section open; `multiple`
 * allows any combination. Controlled via `value`/`onValueChange`
 * (always an array of open item values) or uncontrolled via
 * `defaultValue`.
 *
 * @example
 * <Accordion
 *   items={[
 *     { value: "gear", trigger: "Gear", content: <GearList /> },
 *     { value: "spells", trigger: "Spells", content: <SpellList /> },
 *   ]}
 * />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import { CollapsibleContent } from "./Collapsible.js";

export interface AccordionItemDef {
  /** Stable identifier for the section. */
  value: string;
  /** Header label/content. */
  trigger: React.ReactNode;
  /** Panel content. */
  content: React.ReactNode;
  disabled?: boolean;
}

export interface AccordionProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "onChange" | "defaultValue"
> {
  items: AccordionItemDef[];
  /** `single` (default): at most one open section. `multiple`: any number. */
  mode?: "single" | "multiple";
  /** Open item values (controlled). */
  value?: string[];
  /** Initial open item values when uncontrolled. */
  defaultValue?: string[];
  /** Called with the next set of open item values. */
  onValueChange?: (value: string[]) => void;
  /**
   * `single` mode only: clicking the open header closes it. Default true.
   */
  collapsible?: boolean;
  /** Heading level wrapping each header button. Default 3. */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  /** Pixel-font uppercase headers. Default false. */
  pixelFont?: boolean;
}

export function Accordion({
  items,
  mode = "single",
  value: valueProp,
  defaultValue,
  onValueChange,
  collapsible = true,
  headingLevel = 3,
  pixelFont = false,
  className,
  ...props
}: AccordionProps) {
  const baseId = React.useId();
  const [uncontrolledValue, setUncontrolledValue] = React.useState<string[]>(
    () => defaultValue ?? []
  );
  const isControlled = valueProp !== undefined;
  const openValues = isControlled ? valueProp : uncontrolledValue;

  const headerRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const Heading = `h${headingLevel}` as "h2" | "h3" | "h4" | "h5" | "h6";

  const setOpenValues = (next: string[]) => {
    if (!isControlled) setUncontrolledValue(next);
    onValueChange?.(next);
  };

  const toggle = (item: AccordionItemDef) => {
    const isOpen = openValues.includes(item.value);
    if (mode === "multiple") {
      setOpenValues(
        isOpen ? openValues.filter((v) => v !== item.value) : [...openValues, item.value]
      );
      return;
    }
    if (isOpen) {
      if (collapsible) setOpenValues([]);
      return;
    }
    setOpenValues([item.value]);
  };

  const enabledIndexes = items.map((item, i) => (item.disabled ? -1 : i)).filter((i) => i >= 0);

  const moveFocus = (fromIndex: number, delta: 1 | -1) => {
    if (enabledIndexes.length === 0) return;
    const position = enabledIndexes.indexOf(fromIndex);
    const next =
      position === -1 ? 0 : (position + delta + enabledIndexes.length) % enabledIndexes.length;
    headerRefs.current[enabledIndexes[next]]?.focus();
  };

  const handleHeaderKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        moveFocus(index, 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        moveFocus(index, -1);
        break;
      case "Home":
        e.preventDefault();
        if (enabledIndexes.length > 0) headerRefs.current[enabledIndexes[0]]?.focus();
        break;
      case "End":
        e.preventDefault();
        if (enabledIndexes.length > 0)
          headerRefs.current[enabledIndexes[enabledIndexes.length - 1]]?.focus();
        break;
    }
  };

  return (
    <div
      className={cn(
        "flex flex-col",
        "border-pixel border-[color-mix(in_srgb,var(--foreground-muted)_40%,transparent)]",
        "divide-y-2 divide-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]",
        className
      )}
      {...props}
    >
      {items.map((item, i) => {
        const open = openValues.includes(item.value);
        const headerId = `${baseId}-header-${i}`;
        const panelId = `${baseId}-panel-${i}`;
        return (
          <div key={item.value} className="flex flex-col">
            <Heading className="m-0">
              <button
                ref={(el) => {
                  headerRefs.current[i] = el;
                }}
                type="button"
                id={headerId}
                aria-expanded={open}
                aria-controls={panelId}
                disabled={item.disabled}
                onClick={() => toggle(item)}
                onKeyDown={(e) => handleHeaderKeyDown(e, i)}
                className={cn(
                  "flex w-full items-center gap-2 px-3 py-2 text-left",
                  "text-[length:var(--typo-body,14px)] font-medium text-[var(--foreground)]",
                  "hover:bg-[color-mix(in_srgb,var(--primary)_10%,transparent)]",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)]",
                  "disabled:opacity-50 disabled:cursor-not-allowed",
                  open && "text-[var(--primary)]",
                  pixelFont && "font-pixel uppercase tracking-wider"
                )}
              >
                <span
                  aria-hidden
                  className="inline-block select-none transition-transform duration-[var(--duration-fast,100ms)] [transition-timing-function:steps(2,end)]"
                  style={{ transform: open ? "rotate(90deg)" : "none" }}
                >
                  ▸
                </span>
                <span className="flex-1">{item.trigger}</span>
              </button>
            </Heading>
            <CollapsibleContent open={open} id={panelId} role="region" aria-labelledby={headerId}>
              <div className="px-3 py-2 text-[length:var(--typo-body,14px)] text-[var(--foreground-secondary)]">
                {item.content}
              </div>
            </CollapsibleContent>
          </div>
        );
      })}
    </div>
  );
}
