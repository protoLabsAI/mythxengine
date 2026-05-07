# UI Consistency Audit — Size Picker + Theme Picker

**Status:** Draft, written 2026-05-07.
**Trigger:** Two user-reported bugs while locking in the UI: (1) the S/M/L size picker doesn't change chat fonts; (2) the theme picker doesn't actually swap colors.

**TL;DR — both pickers have correct UI / state plumbing, but their _application_ layer leaks:**

- **Size picker:** the typography system writes the right CSS vars, but ~600 size declarations across components bypass it (raw `text-sm`, `text-[10px]`, inline `fontSize: 9`). Concentrated in chat, game-event cards, settings, and the `ui/*` primitives.
- **Theme picker:** **structural bug.** `generateCSSVariables` writes only **indexed** vars (`--color-primary-500`), but every component consumes **singular** vars (`--primary`, `--surface`, `--foreground`, etc.) which are statically defined in `globals.css` and never overwritten. Theme toggle is essentially a no-op visually.

The theme bug is a focused fix (one file in `packages/mythx-theme/`); the size picker is a long-tail migration with a clear codemod path.

---

## 1. The system (already in place)

```text
apps/web/src/lib/typography.ts
  ├─ FONT_SCALES: Record<FontScale, Record<TypographyToken, number>>
  │   sm   md   lg
  │   8    9   10   label
  │   8    9   10   secondary
  │   10   12  13   body
  │   10   11  12   heading
  │   12   13  15   title
  ├─ getFontScale() / setFontScale() — localStorage round-trip
  ├─ applyFontScale(scale)  — writes --typo-* CSS vars on :root
  └─ STORAGE_KEY = "mythx-font-scale"

apps/web/src/hooks/useFontScale.ts
  ├─ Reads localStorage on mount, applies CSS vars
  ├─ Listens for cross-tab `storage` events to keep tabs in sync
  └─ Re-exports setScale() for the settings picker

apps/web/src/app/layout.tsx
  └─ useFontScale() called on root → applies scale on every page

apps/web/src/components/settings/tabs/DisplayTab.tsx
  └─ FontScaleSection — three-button radio for sm / md / lg

apps/web/src/lib/styles.ts → typo.*
  ├─ typo.label     → font-pixel + text-[length:var(--typo-label)] + uppercase
  ├─ typo.secondary → font-pixel + text-[length:var(--typo-secondary)]
  ├─ typo.body      → text-[length:var(--typo-body)]
  ├─ typo.bodyPixel → font-pixel + text-[length:var(--typo-body)]
  ├─ typo.heading   → font-pixel + text-[length:var(--typo-heading)] + uppercase
  └─ typo.title     → font-pixel + text-[length:var(--typo-title)]
```

End to end, this is correct: change scale → all `text-[length:var(--typo-X)]` rules update → components re-render at the new size without re-layout. The choice survives reload + propagates across tabs.

**One small flash bug:** `globals.css:68-74` defines the root vars at the **sm-scale** values (10/8/8/10/11), but `useFontScale` defaults to `"md"` on first load (12/9/9/11/13). On hydration the CSS vars jump from sm → md, causing a one-frame text size flicker. Trivial fix: change the `:root { ... }` block to match `FONT_SCALES.md`.

---

## 2. Compliance heatmap

Counts of size-related declarations that **bypass** the typo system (raw `text-{xs,sm,base,lg,xl}`, `text-[Npx]`, inline `fontSize: N`):

| Domain                         | Files | Worst offenders (per-file count)                                                                           |
| ------------------------------ | ----- | ---------------------------------------------------------------------------------------------------------- |
| `components/game-events/*`     | ~14   | `ClockTickCard` (19), `StressChangeCard` (15), `CharacterUpdateCard` (13), `AttackResultCard` (13)         |
| `components/chat/*`            | ~9    | `GameChatMessages` (21), `GameChat` (14), `ChatSessionList` (9), `ActSummaryCard` (9)                      |
| `components/game/*`            | ~15   | `AISuggestionsPanel` (19), `CombatView` (14), `ClockDisplay` (14), `ScenePanel` (12), `CharacterCard` (10) |
| `components/settings/*`        | ~10   | the entire tabs/\* tree — settings UI was built before the typo helpers landed                             |
| `components/ui/*` (shadcn-ish) | ~10   | `button`, `card`, `input`, `select`, `pixel-tabs`, `pixel-slider` — Tailwind defaults                      |

**Repo-wide totals (in `apps/web/src/components/`):**

- `text-{xs,sm,base,lg,xl,2xl}` raw classes: **241 occurrences**
- Hardcoded `text-[Npx]` or `fontSize: N` inline: **377 occurrences**
- References to `--typo-*`: **2 occurrences** _(in components — the rest are imported via `typo._` helpers, which ARE compliant)\*

The two-vs-many disparity is misleading because `typo.*` helpers are also a form of compliance. A more accurate compliant-count comes from grepping `typo\\.` import sites — most page surfaces (HudBar, AppBar, PartyPanel, NarrativeChat headers) use the helpers correctly. The non-compliance is concentrated in:

1. **Inline cards** (`game-events/*Card.tsx`) — built case by case, picked up `text-sm` / `text-[10px]` along the way
2. **Tabs + dialogs in settings** — never migrated
3. **`ui/*`** primitives — Tailwind defaults, never adopted the scale

---

## 3. Common violation patterns

### 3.1 The "mostly compliant, then leaks" pattern

`CharacterUpdateCard.tsx` is typical: the header and HP chip use `typo.heading` / `--typo-body`, but the per-change list at line 139 is plain `text-sm`:

```tsx
<span className="text-sm text-[var(--foreground-secondary)] flex items-start gap-2">
```

At `sm` scale (body=10) this renders bigger than the surrounding card title (heading=10). At `lg` scale (body=13) the change-list shrinks below the rest of the card. Either direction breaks visual hierarchy.

### 3.2 Hardcoded `text-[10px]` / `text-[8px]`

Common in multiplayer / debug surfaces:

```tsx
// ChorusChannel.tsx
style={{ fontSize: "9px" }}
// MultiplayerDebugPanel.tsx
fontSize: 10,
// ScenePanel.tsx
<span style={{ color: "var(--primary)", fontSize: "10px" }}>
```

These were "pixel-perfect at md" decisions baked into source. They don't scale.

### 3.3 `ui/*` shadcn primitives

`button.tsx`, `card.tsx`, `input.tsx`, etc. set their own `text-sm` / `text-base` defaults. Wrapping components rarely override them, so any `Button` / `Card` in the app renders at Tailwind's defaults regardless of the user's scale. This is the highest-volume issue: every form, every dialog, every modal in the settings tree.

### 3.4 Unconditional `text-xs` for "small" UI bits

Filter chips, tag labels, footnotes — usually `text-xs` (12px). Should be `typo.label` (8px at sm, 10px at lg).

---

## 4. What the size picker should actually change (and currently doesn't reliably)

The user toggles **sm / md / lg** expecting the **whole UI** to follow. With the current state:

| Surface                                | Reacts?                                                |
| -------------------------------------- | ------------------------------------------------------ |
| HudBar (top-of-game header)            | ✓                                                      |
| AppBar / breadcrumbs                   | ✓                                                      |
| PartyPanel (sidebar)                   | ✓ for HP/name; ✗ for condition chips (mixed)           |
| NarrativeChat user / GM bubbles        | ~ (assistant text uses Markdown; raw `text-sm` inside) |
| GameChatMessages tool-cards            | partial — most cards mix `--typo-X` with `text-sm`     |
| Game-events cards                      | partial — same mix as chat tool-cards                  |
| Settings tabs                          | mostly NO (hardcoded Tailwind sizes)                   |
| ui/\* primitives (Button, Input, etc.) | NO — Tailwind defaults                                 |
| Multiplayer / debug panels             | NO — inline pixel sizes                                |

The user's mental model is "S/M/L = small/medium/large everything." Today it's closer to "S/M/L = the parts of the UI someone remembered to wire."

---

## 5. Prioritized action list

### P0 — close the most visible leaks (1-2 days)

1. **Fix the hydration flash** — change `globals.css:68-74` to match `FONT_SCALES.md` (12/9/9/11/13). One-line diff per var. Removes the size jump on every initial page load.

2. **Migrate game-event cards.** All 14 files in `components/game-events/*Card.tsx` mix typo helpers with raw classes. These render in the chat stream constantly — biggest perceived "this isn't reacting" surface. Pattern: replace `text-sm` → `typo.body`, `text-xs` → `typo.label`, `text-[10px]` → `typo.body`.

3. **Migrate inline chat surfaces.** `GameChatMessages.tsx` (21 violations), `NarrativeChat.tsx`, `PixelAssistantMessage.tsx`. The Markdown-rendered GM body deserves a dedicated `typo.bodyMarkdown` variant or a className passed through ReactMarkdown's components prop.

### P1 — the settings tree + ui/\* primitives (3-5 days)

1. **Audit `components/ui/*` primitives.** `button`, `card`, `input`, `select`, `textarea`, `pixel-tabs`, `pixel-slider`, `pixel-checkbox`, `connection-status`, `sidebar-header`. Each gets a sweep replacing Tailwind size defaults with the appropriate `typo.*` helper. Highest blast radius — every form in the app benefits.

2. **Migrate `components/settings/*`.** `SettingsOverlay`, `SettingsRow`, `SettingsSection`, every `tabs/*Tab.tsx`. Once `ui/*` is migrated this gets simpler since most settings UI delegates to those primitives.

### P2 — long tail (shipped)

1. **~~Sweep `components/game/*` ad-hoc panels~~ (shipped).** All 21 files in `components/game/*` migrated. Ditto every other `apps/web/src` tsx file (35+ additional files across frontend pages, license modal, solo-wizard, inventory, multiplayer, debug, etc.) — full repo sweep rather than scoped, since the perl one-liner was the same regardless.

2. **~~Multiplayer + debug~~ (shipped).** Folded into the repo-wide sweep above; deferring them was the original plan but the marginal cost was zero.

3. **~~Add an ESLint rule~~ (shipped).** `no-restricted-syntax` rule in `eslint.config.mjs` (`apps/web/**` block) flags raw `text-{xs,sm,base,lg,xl,2xl,3xl}` in both string literals and template-literal segments. Warn-level (not error) so a stray addition doesn't block CI but shows up in editors / PR review. The `text-[Npx]` pixel-literal escape hatch is intentionally left in place for now — small handful of legitimate cases in image-rendered icons; flagging them would make the rule too noisy. Mop up in P3 if/when a clear policy lands.

### P3 — refinements (when bored / on signal)

1. **Reconsider the `sm` scale's body=10px.** It's identical to current `:root` defaults, which means users on `sm` see no change from "no choice yet" — making the picker feel like a no-op for first-time touchers. Consider sm=9 (or rename "sm" to "compact" / "default" and add an even-smaller "tiny" option below).

2. **Document the `typo.*` helpers in a Storybook story.** The system is good but undiscoverable — new contributors keep reaching for `text-sm` because that's what their muscle memory does. A one-page "Typography" Storybook entry with do/don't side-by-side fixes the muscle memory.

---

## 6. Theme picker — the structural bug

### 6.1 The wiring (correct)

```text
apps/web/src/app/(frontend)/SettingsProviders.tsx
  └─ ThemeProvider (themes=themeRegistry, storageKey="mythx-theme")
       └─ SettingsProvider (onThemeChange={setTheme})
            └─ ThemeSync (settings.display.theme ←→ themeId)

components/settings/tabs/DisplayTab.tsx
  └─ <Select value={settings.theme} onChange={updateSetting("theme", …)} />

packages/mythx-theme/src/registry/theme-registry.ts
  └─ themeRegistry: { kingdom-quest, neon-terminal, alpha-complex, shadow-realm, deep-dungeon }

packages/mythx-theme/src/provider/ThemeProvider.tsx
  └─ useEffect → root.setAttribute("data-theme", themeId)
                + Object.entries(cssVariables).forEach(setProperty)
```

The user's click reaches `setTheme()` correctly. `themeId` updates. `localStorage` persists. `data-theme` attribute on `<html>` updates. **Then nothing changes visually.** Why?

### 6.2 The bug

`packages/mythx-theme/src/generator/css-generator.ts:290` — `generateCSSVariables`:

```ts
addColorScale("primary", colors.primary);     // → --color-primary-{50..900}
addColorScale("accent",  colors.accent);      // → --color-accent-{50..900}
…
vars["--background-primary"] = colors.background.primary;
vars["--theme-name"] = theme.name;
vars["--theme-genre"] = theme.genre;
```

It writes the **indexed scale** (`--color-primary-500`) and **a few `*-primary` aliases** (`--background-primary`).

**It does NOT write the singular vars that components actually consume.**

`apps/web/src/app/globals.css:120-160ish` defines:

```css
:root {
  --foreground: #f0f0f5;
  --surface: #16161e;
  --primary: #9686ab;
  --accent: #d4a72c;
  …
}
```

These are **static** to the kingdom-quest palette. `ThemeProvider`'s runtime never overwrites them. So:

- Component does `bg-[var(--primary)]` → gets `#9686ab` (purple) regardless of theme choice.
- Component does `bg-[var(--color-primary-500)]` → would react to theme, but ~zero components use this form.

A repo grep confirms: components consume `var(--primary)`, `var(--surface)`, `var(--foreground)`, `var(--accent)` ubiquitously. None of those are emitted by the runtime path.

### 6.3 Fix

Two viable approaches, in order of preference:

1. **Extend `generateCSSVariables` to emit the singular aliases** (preferred). Single-file fix in `packages/mythx-theme/src/generator/css-generator.ts`. Add at the end of the function, before `return vars`:

   ```ts
   // Singular aliases — these are what most components actually
   // consume (`var(--primary)` etc.). The indexed forms above are
   // for components that explicitly want a specific shade.
   vars["--primary"] = colors.primary["500"];
   vars["--accent"] = colors.accent["500"];
   vars["--background"] = colors.background.primary;
   vars["--surface"] = colors.surface.primary;
   if (colors.surface.elevated) vars["--surface-elevated"] = colors.surface.elevated;
   if (colors.surface.overlay) vars["--surface-overlay"] = colors.surface.overlay;
   vars["--foreground"] = colors.foreground.primary;
   if (colors.foreground.secondary) vars["--foreground-secondary"] = colors.foreground.secondary;
   if (colors.foreground.muted) vars["--foreground-muted"] = colors.foreground.muted;
   if (colors.error) vars["--destructive"] = colors.error["500"];
   if (colors.error) vars["--error"] = colors.error["500"];
   if (colors.success) vars["--success"] = colors.success["500"];
   if (colors.warning) vars["--warning"] = colors.warning["500"];
   if (colors.info) vars["--info"] = colors.info["500"];
   ```

   Then **delete the static singular vars** from `globals.css` (or keep them as fallback for SSR's first paint, but expect the runtime override on hydration). Components don't change at all.

2. **Migrate components to use indexed vars** (`var(--color-primary-500)` etc.). Much higher blast radius (every `var(--primary)` in the repo) and doesn't actually help because the indexed path was already working — it's the singular consumers that needed help.

**Approach #1 is the fix.** Estimated diff: ~25 lines in the generator + ~10 lines removed from `globals.css`. Visual verification at the 5 themes covers it.

### 6.4 Bonus finding — the `globals.css` static defaults are the kingdom-quest palette

The static `--primary: #9686ab` etc. in globals.css matches kingdom-quest's primary-500. So the user's first paint always shows kingdom-quest colors, even if their stored preference is shadow-realm. After fix #1, this becomes irrelevant (the runtime overrides on every paint). But worth knowing while debugging — if approach #1 isn't applied, the visible theme is "whichever palette globals.css happens to encode."

---

## 7. Open questions

- **Is the lg scale large enough for accessibility users?** Largest body size today is 13px. If accessibility is a real goal (vs just "I prefer bigger"), there should probably be an `xl` at ~16px. Decision call.
- **Should the scale also affect `font-pixel` letter-spacing / `tracking-*`?** Pixel fonts at small sizes need different tracking than at large sizes; the current system only changes size, not tracking. Lower priority but worth a look once P0+P1 land.
- **Server-mirror?** The font scale is purely client-localStorage today, which is right for a personal preference. Don't accidentally migrate to the SettingsContext server-mirror pattern just because other settings live there.
- **Theme: should the static `globals.css` singular vars stay as SSR fallback?** If yes, they should match `shadow-realm` (the configured default), not the current kingdom-quest values. If approach §6.3 #1 lands cleanly, they're dead code and should just be deleted.

---

## 8. Pickup brief for the next engineer

If you're picking this up cold:

1. **The theme bug (§6) is a one-PR fix and should ship first.** Single-file diff in `packages/mythx-theme/src/generator/css-generator.ts` adding singular-var emissions, plus deletion of the static singular vars in `globals.css`. Verify at all 5 themes — `kingdom-quest` (purple/gold), `neon-terminal` (cyan/magenta), `alpha-complex` (red/yellow), `shadow-realm` (sickly green/crimson), `deep-dungeon` (default fallback). The visual diff is the test.

2. **Then P0.1 of the typography list** — change `globals.css:68-74` to match `FONT_SCALES.md`. Removes hydration flash on every page load.

3. **Then P0.2** — game-event cards. One PR for all 14 files. Use `typo.body` / `typo.label` / `typo.heading` based on intent.

4. **Before tackling P1, write the migration codemod** (jscodeshift / ts-morph) — `text-sm` → `cn(prevClassName, typo.body)`, etc. The settings tree + ui/\* are mechanical enough that automation pays for itself.

5. **The Storybook story (P3.10) is worth doing alongside P0.2** — it'll be the reference for everyone touching ui/\* in P1.

Spec touchpoints:

**Size picker:**

- `apps/web/src/lib/typography.ts` — single source of truth for the scale
- `apps/web/src/lib/styles.ts` — single source of truth for `typo.*`
- `apps/web/src/app/globals.css:68-74` — the boot defaults
- `apps/web/src/components/settings/tabs/DisplayTab.tsx` — the picker UI

**Theme picker:**

- `packages/mythx-theme/src/generator/css-generator.ts:290` — the broken runtime emit (the fix lives here)
- `packages/mythx-theme/src/provider/ThemeProvider.tsx` — applies the vars (no change needed once generator is fixed)
- `apps/web/src/app/globals.css` — static singular var defaults (delete or align with shadow-realm)
- `apps/web/src/app/(frontend)/SettingsProviders.tsx` — wires SettingsContext ←→ ThemeProvider
