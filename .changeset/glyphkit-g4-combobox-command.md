---
"@mythxengine/glyphkit": minor
---

Combobox + Command palette — the final GlyphKit 0.2.0 component batch, built on a shared internal listbox core.

**New components** (cva/theme CSS vars + pixel utilities; static DOM — the motion-free dist-graph invariant still holds; no portal, no floating-ui):

- `Combobox` — APG editable combobox: `role="combobox"` text input + filterable `role="listbox"` popup with `aria-expanded`/`aria-controls`/`aria-activedescendant` (visual cursor — DOM focus stays in the input). ArrowDown/Up navigate with wrap-around and skip disabled options (ArrowUp from closed opens on the last option); Enter selects; Escape closes the popup first, then clears the combobox; Home/End remain text-editing keys (input caret, never the list cursor). Typeahead filtering is case-insensitive substring on the label by default with a `filter` prop to customize; the active option is kept while it survives the filter and snaps to the first enabled match when filtered out. Controlled (`value`/`onValueChange`) + uncontrolled (`defaultValue`); `options: { value, label, disabled?, group? }[]` with `role="group"`-labelled non-focusable group headers; loading state (Spinner in the popup); "NO SIGNAL" pixel empty state (`emptyState` slot); string `placement` (`top`/`bottom`) positioned like `Popover`; styling consistent with `Select`/`Input` (dropdown-arrow input, pixel borders, elevated popup surface).
- `Command` — ⌘K-style palette on the same core: full-width filter input over an always-visible grouped result list; keyboard-first (never traps Tab), per-item `onSelect`, optional `shortcut` rendered as `Kbd`, matched-substring highlighting, same empty-state slot. Query is controlled (`query`/`onQueryChange`) or uncontrolled (`defaultQuery`). Works standalone inline (bordered panel) and composed in a dialog.
- `CommandDialog` — `Command` inside the existing `Dialog` (autofocused input, `closeOnSelect`). Escape layering follows the G2 topmost-layer convention and is regression-tested: while a filter query is present, Escape #1 clears only the palette state (consumed with `stopPropagation` so the host Dialog survives); Escape #2 closes the dialog.

**Shared core** (internal `listbox-core`, not exported except `defaultOptionFilter` + the `OptionFilter` type): `useListboxNav` active-descendant cursor hook (wrap, disabled-skip, identity-preserving reset when the visible set changes), group partitioning, match highlighting, and the shared option-row/group-header/empty-state fragments — `Combobox` and `Command` do not duplicate the navigation or filter logic. (`MenuList` could adopt the hook for its enabled-index bookkeeping later; noted, not refactored.)

No breaking changes.
