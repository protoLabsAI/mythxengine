/**
 * Command — ⌘K-style command palette on the shared listbox core.
 *
 * Full-width filter input at the top over an always-visible grouped
 * result list (`role="combobox"` input + `role="listbox"` results,
 * active-descendant visual cursor — same APG plumbing as `Combobox`).
 * Keyboard-first: ArrowDown/Up navigate with wrap and skip disabled
 * items, Enter runs the active item's `onSelect`, matched substrings are
 * highlighted, per-item `shortcut` renders as a `Kbd` cap. The INLINE
 * palette never traps Tab — it is one tab stop and focus moves on
 * naturally. `CommandDialog` is modal and DOES trap Tab (every `Dialog`
 * traps focus while open), returning focus to the opener on close.
 *
 * Escape layering (G2 convention — topmost layer consumes exclusively):
 * while filtering, Escape CLEARS the query and stops propagation; with
 * an empty query it propagates untouched, so a host `Dialog`'s Escape
 * listener closes the dialog on the next press. `CommandDialog` relies
 * on exactly this: Escape #1 clears the filter, Escape #2 closes.
 *
 * Works standalone inline (renders a bordered panel) and composed inside
 * `Dialog` via `CommandDialog`. No portal, no floating-ui — the list is
 * in-flow, so there is nothing to position.
 *
 * @example
 * <Command
 *   aria-label="Actions"
 *   items={[
 *     { label: "Roll dice", onSelect: roll, group: "Play", shortcut: "R" },
 *     { label: "Open map", onSelect: openMap, group: "Play" },
 *     { label: "Delete session", onSelect: nuke, disabled: true },
 *   ]}
 * />
 *
 * <CommandDialog open={paletteOpen} onClose={() => setPaletteOpen(false)} items={items} />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import { Dialog } from "./Dialog.js";
import { Kbd } from "./Kbd.js";
import {
  defaultOptionFilter,
  groupEntries,
  useListboxNav,
  listboxOptionClass,
  listboxGroupHeaderClass,
  ListboxEmpty,
  HighlightMatch,
  type OptionFilter,
} from "./listbox-core.js";

export interface CommandItem {
  /** Visible label — also the default match target and identity. */
  label: string;
  /** Runs when the item is chosen (Enter or click). */
  onSelect: () => void;
  /**
   * Stable identity when labels can collide. Defaults to the label;
   * colliding defaults are de-duplicated by occurrence index (with a
   * dev-mode warning) so DOM ids stay unique and keyboard/pointer agree —
   * but prefer an explicit `value` for stable identity.
   */
  value?: string;
  disabled?: boolean;
  /** Optional group heading. Adjacent items sharing a group merge under one header. */
  group?: string;
  /** Keyboard shortcut hint, rendered as a `Kbd` cap (display only). */
  shortcut?: string;
  icon?: React.ReactNode;
}

export interface CommandBaseProps {
  items: CommandItem[];
  /** Match predicate. Default: case-insensitive substring on the label. */
  filter?: OptionFilter;
  /** Controlled query text. */
  query?: string;
  /** Uncontrolled initial query. */
  defaultQuery?: string;
  onQueryChange?: (query: string) => void;
  /** Called after a chosen item's own `onSelect` ran (CommandDialog closes here). */
  onItemSelect?: (item: CommandItem) => void;
  /** Input placeholder. Default "TYPE A COMMAND…". */
  placeholder?: string;
  /** Empty-results slot. Default: pixel "NO SIGNAL". */
  emptyState?: React.ReactNode;
  pixelFont?: boolean;
  /**
   * Focus the input on mount. Default false. (`CommandDialog` does NOT
   * set this — its Dialog focus trap provides initial focus instead, so
   * focus-return on close captures the real opener.)
   */
  autoFocus?: boolean;
  /** Draw the standalone panel border. Default true (CommandDialog turns it off). */
  bordered?: boolean;
  /** Wrapper class overrides. */
  className?: string;
  /** Result-list class overrides (e.g. max-height). */
  listClassName?: string;
}

/**
 * The standalone palette input is a `role="combobox"`, which must have an
 * accessible name — so a caller passes `aria-label`, `aria-labelledby`,
 * or both. Neither is a type error.
 */
export type CommandAccessibleName =
  | { "aria-label": string; "aria-labelledby"?: string }
  | { "aria-label"?: string; "aria-labelledby": string };

export type CommandProps = CommandBaseProps & CommandAccessibleName;

interface KeyedCommandItem {
  item: CommandItem;
  /**
   * Collision-proof identity: `value ?? label`, with a `#n` suffix
   * appended on repeats — bumped past any key already taken (including an
   * item whose own value is literally `X#1`). Stable across renders for a stable list
   * (same order → same suffixes), unique within one render, so DOM ids
   * never collide and keyboard/pointer always agree on the same item.
   */
  key: string;
  /** Un-suffixed identity passed to `filter` as `option.value`. */
  matchValue: string;
  /** Hoisted for `groupEntries`. */
  group?: string;
}

function keyItems(items: readonly CommandItem[]): KeyedCommandItem[] {
  const occurrences = new Map<string, number>();
  const usedKeys = new Set<string>();
  const collisions: string[] = [];
  const keyed = items.map((item) => {
    const base = item.value ?? item.label;
    const occurrence = occurrences.get(base) ?? 0;
    occurrences.set(base, occurrence + 1);
    if (occurrence === 1) collisions.push(base);
    // Start from the occurrence index, then bump until the key is unused:
    // `${base}#${n}` can equal another item's literal identity.
    let key = base;
    for (let n = Math.max(occurrence, 1); usedKeys.has(key); n++) key = `${base}#${n}`;
    usedKeys.add(key);
    return {
      item,
      key,
      matchValue: base,
      group: item.group,
    };
  });
  // Dev-only warning; the `typeof process` guard keeps bundler-free ESM
  // consumers (no `process` global) from throwing.
  if (
    collisions.length > 0 &&
    typeof process !== "undefined" &&
    process.env.NODE_ENV !== "production"
  ) {
    console.warn(
      `[glyphkit] Command: duplicate item identity for ${collisions
        .map((c) => `"${c}"`)
        .join(", ")}. ` +
        "Keys were de-duplicated by occurrence index, but pass an explicit " +
        "`value` per item for stable identity."
    );
  }
  return keyed;
}

export function Command({
  items,
  filter = defaultOptionFilter,
  query,
  defaultQuery,
  onQueryChange,
  onItemSelect,
  placeholder = "TYPE A COMMAND…",
  emptyState,
  pixelFont = false,
  autoFocus = false,
  bordered = true,
  className,
  listClassName,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
}: CommandProps) {
  const baseId = React.useId();
  const listboxId = `${baseId}-listbox`;

  const isControlled = query !== undefined;
  const [internalQuery, setInternalQuery] = React.useState(defaultQuery ?? "");
  const currentQuery = isControlled ? query : internalQuery;

  const setQuery = (next: string) => {
    if (!isControlled) setInternalQuery(next);
    onQueryChange?.(next);
  };

  const keyedItems = React.useMemo(() => keyItems(items), [items]);

  const visible = React.useMemo(
    () =>
      currentQuery
        ? keyedItems.filter(({ item, matchValue }) =>
            filter({ value: matchValue, label: item.label }, currentQuery)
          )
        : keyedItems,
    [keyedItems, filter, currentQuery]
  );

  const itemByKey = React.useMemo(() => {
    // Keys are unique post-dedupe, so every visible item is addressable.
    const map = new Map<string, CommandItem>();
    for (const { item, key } of visible) map.set(key, item);
    return map;
  }, [visible]);

  const itemIndexByKey = React.useMemo(() => {
    const map = new Map<string, number>();
    keyedItems.forEach(({ key }, i) => map.set(key, i));
    return map;
  }, [keyedItems]);

  const optionId = (key: string) => `${baseId}-opt-${itemIndexByKey.get(key)}`;

  const navEntries = React.useMemo(
    () => visible.map(({ item, key }) => ({ key, disabled: item.disabled })),
    [visible]
  );

  const { activeKey, setActiveKey, moveActive } = useListboxNav(navEntries, true);

  const activeOptionRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    activeOptionRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [activeKey]);

  const choose = (item: CommandItem) => {
    if (item.disabled) return;
    item.onSelect();
    onItemSelect?.(item);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // IME guard: while a composition session is active (CJK and other
    // composed input), Enter/ArrowUp/ArrowDown belong to the IME — they
    // commit or navigate the composition, not the palette. `keyCode 229`
    // covers the WebKit/legacy edge where the post-composition keydown
    // arrives with `isComposing` already false.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        moveActive(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        moveActive(-1);
        break;
      case "Enter": {
        e.preventDefault();
        const active = activeKey !== null ? itemByKey.get(activeKey) : undefined;
        if (active) choose(active);
        break;
      }
      case "Escape":
        // Topmost-layer convention: consume the Escape only while there
        // is palette state to unwind (an active filter). An empty query
        // lets it propagate so a host Dialog closes on the next press.
        if (currentQuery !== "") {
          e.preventDefault();
          e.stopPropagation();
          setQuery("");
        }
        break;
      // Home/End untouched — they move the input caret (editable field),
      // never the list cursor. The inline palette never traps Tab
      // (CommandDialog's trap lives in Dialog, not here).
    }
  };

  const grouped = groupEntries(visible);

  const renderItem = ({ item, key }: KeyedCommandItem) => {
    const isActive = key === activeKey;
    return (
      <div
        key={key}
        id={optionId(key)}
        role="option"
        aria-selected={isActive}
        aria-disabled={item.disabled || undefined}
        data-active={isActive ? "" : undefined}
        ref={isActive ? activeOptionRef : undefined}
        onClick={() => choose(item)}
        onMouseEnter={() => {
          if (!item.disabled) setActiveKey(key);
        }}
        className={listboxOptionClass({ active: isActive, disabled: item.disabled, pixelFont })}
      >
        {item.icon && <span aria-hidden>{item.icon}</span>}
        <span className="flex-1">
          <HighlightMatch text={item.label} query={currentQuery} />
        </span>
        {item.shortcut && <Kbd size="sm">{item.shortcut}</Kbd>}
      </div>
    );
  };

  return (
    <div
      className={cn(
        "flex w-full flex-col bg-[var(--surface)] text-[var(--foreground)] rounded-none",
        bordered && "border-pixel border-[var(--primary)] shadow-pixel-raised",
        className
      )}
    >
      <div className="flex items-center gap-2 border-b-2 border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)] px-3">
        <span aria-hidden className="font-pixel text-[var(--accent)]">
          ▸
        </span>
        <input
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls={listboxId}
          aria-activedescendant={activeKey !== null ? optionId(activeKey) : undefined}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          autoComplete="off"
          spellCheck={false}
          autoFocus={autoFocus}
          placeholder={placeholder}
          value={currentQuery}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          className={cn(
            "h-10 w-full bg-transparent py-1 text-[length:var(--typo-body,14px)]",
            "text-[var(--foreground)] placeholder:text-[var(--foreground-muted)]",
            "border-none outline-none focus:outline-none focus-visible:outline-none",
            pixelFont && "font-pixel tracking-wider"
          )}
        />
      </div>
      <div
        role="listbox"
        id={listboxId}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        // Keep DOM focus in the input while clicking results.
        onMouseDown={(e) => e.preventDefault()}
        className={cn("max-h-72 overflow-y-auto py-1", listClassName)}
      >
        {grouped.map((block, blockIndex) =>
          block.group === null ? (
            <React.Fragment key={`block-${blockIndex}`}>
              {block.items.map(renderItem)}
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
              {block.items.map(renderItem)}
            </div>
          )
        )}
      </div>
      {visible.length === 0 && <ListboxEmpty>{emptyState}</ListboxEmpty>}
    </div>
  );
}

export interface CommandDialogProps extends Omit<
  CommandBaseProps,
  "autoFocus" | "bordered" | "className"
> {
  /**
   * Names both the dialog and the palette. Default "Command palette" —
   * applied only when `aria-labelledby` is absent.
   */
  "aria-label"?: string;
  /** ID of an element that names both the dialog and the palette. */
  "aria-labelledby"?: string;

  /** Controlled open state. */
  open: boolean;
  /** Called when the dialog requests to close (Escape with empty query, overlay click, post-select). */
  onClose: () => void;
  /** Run `onClose` after an item is chosen. Default true. */
  closeOnSelect?: boolean;
  /** Dialog surface class overrides. */
  dialogClassName?: string;
}

/**
 * CommandDialog — `Command` composed inside the existing `Dialog`.
 *
 * Modal, unlike the inline palette: the Dialog's focus trap keeps
 * Tab/Shift+Tab cycling inside the dialog (the trap's initial focus lands
 * on the palette input — the first focusable element) and returns focus
 * to the previously focused element on close. The trap shares the stack
 * with `AlertDialog`, so an alert stacked over the palette composes.
 *
 * Escape layering follows the G2 menu-in-dialog convention: while a
 * filter query is present, Escape #1 only clears the palette (Command
 * consumes it with `stopPropagation`); Escape #2 reaches the Dialog's own
 * listener and closes it. Choosing an item closes the dialog after its
 * `onSelect` runs (`closeOnSelect`).
 */
export function CommandDialog({
  open,
  onClose,
  closeOnSelect = true,
  onItemSelect,
  dialogClassName,
  "aria-label": ariaLabelProp,
  "aria-labelledby": ariaLabelledBy,
  ...commandProps
}: CommandDialogProps) {
  // `aria-labelledby` wins over `aria-label` in name computation, so the
  // "Command palette" default applies only when no labelledby is given.
  const ariaLabel = ariaLabelProp ?? (ariaLabelledBy ? undefined : "Command palette");
  const accessibleName: CommandAccessibleName = ariaLabelledBy
    ? { "aria-labelledby": ariaLabelledBy, "aria-label": ariaLabel }
    : { "aria-label": ariaLabel ?? "Command palette" };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      variant="primary"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      className={cn("p-0", dialogClassName)}
    >
      {/* No `autoFocus` here: the Dialog focus trap provides initial
          focus (input is the first focusable). An autoFocus that fires
          during commit would ALSO poison the trap's focus-return capture
          — document.activeElement would already be inside the dialog. */}
      <Command
        {...commandProps}
        {...accessibleName}
        bordered={false}
        onItemSelect={(item) => {
          onItemSelect?.(item);
          if (closeOnSelect) onClose();
        }}
      />
    </Dialog>
  );
}
