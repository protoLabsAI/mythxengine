/**
 * Combobox — APG editable combobox: text input + filterable listbox popup.
 *
 * `role="combobox"` input with `aria-expanded` / `aria-controls` /
 * `aria-activedescendant` over a `role="listbox"` popup of
 * `role="option"` rows (visual cursor only — DOM focus never leaves the
 * input). ArrowDown/ArrowUp navigate with wrap-around and skip disabled
 * options (ArrowUp from closed opens on the LAST option per APG);
 * Enter selects the active option; Escape closes the popup first, then a
 * second Escape clears the combobox; Home/End stay text-editing keys
 * (they move the input caret, never the list cursor). Typing filters —
 * case-insensitive substring on the label by default, `filter` prop to
 * customize. Tab or any focus departure closes the popup.
 *
 * Escape layering: while consuming (popup open, or clearing text) Escape
 * is stopped with `stopPropagation` so a host `Dialog` doesn't close on
 * the same keypress; a no-op Escape (closed + empty) propagates.
 *
 * No portal, no floating-ui: the popup renders absolutely inside the
 * wrapper (string `placement`, like `Popover`), so stacking behaves
 * predictably inside dialogs and scrollable lists.
 *
 * ## ⚠️ Containing-block note
 *
 * The popup is absolutely positioned against the wrapper, so unlike
 * `ContextMenu` it survives transformed ancestors — but any ancestor
 * with `overflow: hidden` (or a `transform` / `filter` / `will-change`
 * creating a paint containment) will clip or offset it. Keep the
 * combobox out of clipping ancestors, or give them headroom for the
 * popup.
 *
 * @example
 * <Combobox
 *   aria-label="Weapon"
 *   placeholder="SELECT WEAPON…"
 *   options={[
 *     { value: "sword", label: "Rust Sword", group: "Melee" },
 *     { value: "bow", label: "Short Bow", group: "Ranged", disabled: true },
 *   ]}
 *   onValueChange={setWeapon}
 * />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import { Spinner } from "./Spinner.js";
import {
  defaultOptionFilter,
  groupEntries,
  useListboxNav,
  listboxOptionClass,
  listboxGroupHeaderClass,
  ListboxEmpty,
  type OptionFilter,
} from "./listbox-core.js";

export type ComboboxPlacement = "top" | "bottom";

export interface ComboboxOption {
  value: string;
  label: string;
  disabled?: boolean;
  /** Optional group heading. Adjacent options sharing a group merge under one header. */
  group?: string;
}

export interface ComboboxProps {
  /** Selectable options. */
  options: ComboboxOption[];
  /** Controlled selected value. */
  value?: string;
  /** Uncontrolled initial selected value. */
  defaultValue?: string;
  /** Called with the selected option's value ("" when cleared via Escape). */
  onValueChange?: (value: string) => void;
  /** Called with the raw input text on every edit (async-loading hook). */
  onInputValueChange?: (text: string) => void;
  /** Match predicate. Default: case-insensitive substring on the label. */
  filter?: OptionFilter;
  placeholder?: string;
  disabled?: boolean;
  /** Show a Spinner in the popup instead of options (async fetch). */
  loading?: boolean;
  /** Accessible label for the loading spinner. Default "Loading options". */
  loadingLabel?: string;
  /** Empty-results slot. Default: pixel "NO SIGNAL". */
  emptyState?: React.ReactNode;
  /** Where the popup sits relative to the input. Default "bottom". */
  placement?: ComboboxPlacement;
  pixelFont?: boolean;
  /** Input element id. */
  id?: string;
  /** Wrapper class overrides. */
  className?: string;
  /** Input class overrides. */
  inputClassName?: string;
  /** Popup surface class overrides. */
  listClassName?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}

export function Combobox({
  options,
  value,
  defaultValue,
  onValueChange,
  onInputValueChange,
  filter = defaultOptionFilter,
  placeholder,
  disabled = false,
  loading = false,
  loadingLabel = "Loading options",
  emptyState,
  placement = "bottom",
  pixelFont = false,
  id,
  className,
  inputClassName,
  listClassName,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
}: ComboboxProps) {
  const baseId = React.useId();
  const listboxId = `${baseId}-listbox`;

  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = React.useState(defaultValue ?? "");
  const selectedValue = isControlled ? value : internalValue;

  const optionByValue = React.useMemo(() => {
    const map = new Map<string, ComboboxOption>();
    options.forEach((option) => map.set(option.value, option));
    return map;
  }, [options]);

  const optionIndexByValue = React.useMemo(() => {
    const map = new Map<string, number>();
    options.forEach((option, i) => map.set(option.value, i));
    return map;
  }, [options]);

  const optionId = (optionValue: string) => `${baseId}-opt-${optionIndexByValue.get(optionValue)}`;

  const selectedLabel = optionByValue.get(selectedValue)?.label ?? "";

  const [inputText, setInputText] = React.useState(selectedLabel);
  const [open, setOpen] = React.useState(false);

  // Keep the input text mirroring the selected option when the value
  // changes from outside (controlled parents). Internal selections set
  // the text directly in select().
  React.useEffect(() => {
    setInputText(optionByValue.get(selectedValue)?.label ?? "");
    // Deliberately keyed on the selection identity ONLY — resyncing on
    // options identity would clobber in-flight typing.
  }, [selectedValue]);

  // Filter only while the text diverges from the selected label: right
  // after selecting (or with an empty input) the full list shows, so
  // reopening a filled combobox browses everything.
  const query = inputText === selectedLabel ? "" : inputText;

  const visible = React.useMemo(
    () => (query ? options.filter((option) => filter(option, query)) : options),
    [options, filter, query]
  );

  const navEntries = React.useMemo(
    () => visible.map((option) => ({ key: option.value, disabled: option.disabled })),
    [visible]
  );

  const { activeKey, setActiveKey, moveActive, activateLast } = useListboxNav(
    navEntries,
    open && !loading
  );

  const activeOptionRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    activeOptionRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [activeKey]);

  const setValue = (next: string) => {
    if (!isControlled) setInternalValue(next);
    onValueChange?.(next);
  };

  const openPopup = (initial: "selected" | "last") => {
    setOpen(true);
    if (initial === "last") activateLast();
    // "selected": point the cursor at the current selection; the nav
    // effect falls back to the first enabled option when it isn't visible.
    else setActiveKey(selectedValue || null);
  };

  const select = (option: ComboboxOption) => {
    if (option.disabled) return;
    setValue(option.value);
    setInputText(option.label);
    setOpen(false);
  };

  const clear = () => {
    setInputText("");
    onInputValueChange?.("");
    if (selectedValue !== "") setValue("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!open) openPopup("selected");
        else moveActive(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        if (!open) openPopup("last");
        else moveActive(-1);
        break;
      case "Enter":
        if (open) {
          // Consumed while navigating — an Enter mid-listbox must not
          // submit a host form.
          e.preventDefault();
          const active = activeKey !== null ? optionByValue.get(activeKey) : undefined;
          if (active) select(active);
          else setOpen(false);
        }
        break;
      case "Escape":
        // APG: close first, then clear. Consume exclusively while doing
        // either (topmost-layer convention — a host Dialog must not also
        // close); a no-op Escape (closed + empty) propagates.
        if (open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
        } else if (inputText !== "") {
          e.preventDefault();
          e.stopPropagation();
          clear();
        }
        break;
      // Home/End intentionally untouched: in an editable combobox they
      // move the input caret, never the list cursor (unlike MenuList).
    }
  };

  const grouped = groupEntries(visible);

  const renderOption = (option: ComboboxOption) => {
    const isActive = option.value === activeKey;
    const isSelected = option.value === selectedValue;
    return (
      <div
        key={option.value}
        id={optionId(option.value)}
        role="option"
        aria-selected={isSelected}
        aria-disabled={option.disabled || undefined}
        data-active={isActive ? "" : undefined}
        ref={isActive ? activeOptionRef : undefined}
        onClick={() => select(option)}
        onMouseEnter={() => {
          if (!option.disabled) setActiveKey(option.value);
        }}
        className={listboxOptionClass({
          active: isActive,
          selected: isSelected,
          disabled: option.disabled,
          pixelFont,
        })}
      >
        <span className="flex-1">{option.label}</span>
        {isSelected && <span aria-hidden>▪</span>}
      </div>
    );
  };

  return (
    <div
      className={cn("relative", className)}
      onBlur={(e) => {
        // Tab (or any focus departure) closes the popup — G2 containment
        // pattern: React's onBlur is the bubbling focusout, so only act
        // when focus actually left the combobox.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <input
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open && activeKey !== null ? optionId(activeKey) : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        disabled={disabled}
        value={inputText}
        onChange={(e) => {
          setInputText(e.target.value);
          onInputValueChange?.(e.target.value);
          if (!open) setOpen(true);
        }}
        onClick={() => {
          if (!open) openPopup("selected");
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          "flex h-9 w-full px-3 py-1 text-[length:var(--typo-body,14px)]",
          "rounded-none border-pixel",
          "bg-[var(--surface)] text-[var(--foreground)]",
          "border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]",
          "placeholder:text-[var(--foreground-muted)]",
          "appearance-none bg-no-repeat pr-8",
          "[background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E\")]",
          "[background-position:right_0.5rem_center]",
          "transition-none",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]",
          "focus-visible:border-[var(--accent)]",
          "disabled:cursor-not-allowed disabled:opacity-50",
          pixelFont && "font-pixel tracking-wider",
          inputClassName
        )}
      />
      {open && (
        <div
          // Keep DOM focus in the input while clicking options — without
          // this the input blurs (closing the popup) before click fires.
          onMouseDown={(e) => e.preventDefault()}
          className={cn(
            "absolute left-0 right-0 z-40",
            placement === "bottom" ? "top-full mt-1" : "bottom-full mb-1",
            "max-h-64 overflow-y-auto",
            "bg-[var(--surface-elevated)] text-[var(--foreground)]",
            "border-pixel border-[var(--primary)] shadow-pixel-raised",
            "rounded-none",
            listClassName
          )}
        >
          <div
            role="listbox"
            id={listboxId}
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
          >
            {!loading &&
              grouped.map((block, blockIndex) =>
                block.group === null ? (
                  <React.Fragment key={`block-${blockIndex}`}>
                    {block.items.map(renderOption)}
                  </React.Fragment>
                ) : (
                  <div
                    key={`block-${blockIndex}`}
                    role="group"
                    aria-labelledby={`${baseId}-grp-${blockIndex}`}
                  >
                    <div
                      id={`${baseId}-grp-${blockIndex}`}
                      role="presentation"
                      className={listboxGroupHeaderClass}
                    >
                      {block.group}
                    </div>
                    {block.items.map(renderOption)}
                  </div>
                )
              )}
          </div>
          {loading && (
            <div className="flex items-center justify-center gap-2 px-3 py-4">
              <Spinner size="sm" label={loadingLabel} />
            </div>
          )}
          {!loading && visible.length === 0 && <ListboxEmpty>{emptyState}</ListboxEmpty>}
        </div>
      )}
    </div>
  );
}
