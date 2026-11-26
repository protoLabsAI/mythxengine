# GlyphKit Token Reference

Quick reference for all CSS variables and design tokens in GlyphKit.

## Color Tokens

### Semantic Colors

| Variable | Description | Example Value |
|----------|-------------|---------------|
| `--color-primary-500` | Primary brand color | `#9686ab` (fantasy) |
| `--color-accent-500` | Accent/highlight color | `#d4a72c` (fantasy) |
| `--color-secondary-500` | Secondary color | `#8b6914` |
| `--color-success-500` | Success state | `#2d7a30` |
| `--color-error-500` | Error state | `#c73030` |
| `--color-warning-500` | Warning state | `#ff6600` |
| `--color-info-500` | Info state | `#0066cc` |

### Color Scale Shades

Each color supports shades 50-950:

```
--color-primary-50   (lightest)
--color-primary-100
--color-primary-200
--color-primary-300
--color-primary-400
--color-primary-500  (base - required)
--color-primary-600
--color-primary-700
--color-primary-800
--color-primary-900
--color-primary-950  (darkest)
```

### Background Colors

| Variable | Description | Dark Mode |
|----------|-------------|-----------|
| `--background-primary` | Main background | `#0a0a0c` |
| `--background-secondary` | Subtle contrast | `#12121a` |
| `--background-tertiary` | Deeper sections | `#1a1a24` |

### Foreground Colors

| Variable | Description | Dark Mode |
|----------|-------------|-----------|
| `--foreground-primary` | Main text | `#f0f0f5` |
| `--foreground-secondary` | Secondary text | `#c0c0d0` |
| `--foreground-muted` | Disabled/hint text | `#808090` |

### Surface Colors

| Variable | Description | Dark Mode |
|----------|-------------|-----------|
| `--surface-primary` | Card/panel background | `#16161e` |
| `--surface-elevated` | Raised elements | `#1e1e28` |
| `--surface-overlay` | Modal overlay | `rgba(10, 10, 12, 0.9)` |

## Outcome Tier Colors

The five-tier resolution vocabulary (`critical_success` … `critical_failure`)
has two tokens per tier, emitted by the generator for every preset and color
scheme. The names are exported as constants from
`packages/mythx-theme/src/generator/css-generator.ts` — use
`OUTCOME_CSS_VARS[tier]` / `OUTCOME_FOREGROUND_CSS_VARS[tier]` rather than
typing the names by hand.

### Tier fill colors (`OUTCOME_CSS_VARS`)

| Variable | Tier | Derived from (when not pinned) |
|----------|------|--------------------------------|
| `--outcome-critical-success` | Critical success | `warning-500`, else `accent-500` |
| `--outcome-success` | Success | `success-500`, else `accent-500` |
| `--outcome-partial` | Partial | `warning-500`, else `accent-500` |
| `--outcome-failure` | Failure | `error-500`, else `primary-500` |
| `--outcome-critical-failure` | Critical failure | `error-500`, else `primary-500` |

Resolved by `resolveOutcomeColors()`. Built-in presets pin only the tiers whose
derived color fails 3:1 contrast against the 20%-mix badge background.

### On-tier text colors (`OUTCOME_FOREGROUND_CSS_VARS`)

The text color for content sitting **on** a filled tier color (filled outcome
banners). Every value clears 4.5:1 contrast against its tier fill.

| Variable | Sits on |
|----------|---------|
| `--outcome-critical-success-foreground` | `--outcome-critical-success` |
| `--outcome-success-foreground` | `--outcome-success` |
| `--outcome-partial-foreground` | `--outcome-partial` |
| `--outcome-failure-foreground` | `--outcome-failure` |
| `--outcome-critical-failure-foreground` | `--outcome-critical-failure` |

**Derivation** (`resolveOutcomeForegroundColors()`): for each tier, the
generator measures WCAG contrast between the resolved tier fill and four
candidates, in order — the scheme's `foreground.primary`, the scheme's
`background.primary`, `#000000`, `#ffffff` — and picks the highest. Ties keep
the earlier candidate, so a preset's own colors win over pure black/white.
Since every color has at least 4.58:1 against black or white, the pick always
clears 4.5:1. A tier fill that isn't hex (e.g. an `rgb()` value) can't be
measured, so it falls back to the scheme foreground, else black.

**Override:** a preset can pin any tier's on-tier color in
`colors.<scheme>.outcome.foreground` (the `foreground` block of
`OutcomeColorOverridesSchema`). The block is partial and strict: pinned
tiers win, the others keep deriving, and unknown keys are rejected.

```ts
colors: {
  dark: {
    // ...
    outcome: {
      partial: "#…",                    // pin a tier fill
      foreground: { partial: "#…" },    // pin the text on that fill
    },
  },
},
```

```css
.outcome-banner--partial {
  background: var(--outcome-partial);
  color: var(--outcome-partial-foreground);
}
```

The **2 Foundation/Theme/Color Palette → Outcome Tiers** story renders each
fill with its banner word in the matching foreground token; switch presets in
the toolbar to check contrast per preset.

## Paranoia Clearance Colors

Only available in `alpha-complex` theme:

| Variable | Color |
|----------|-------|
| `--clearance-infrared` | `#1a1a1a` |
| `--clearance-red` | `#cc0000` |
| `--clearance-orange` | `#ff6600` |
| `--clearance-yellow` | `#ffcc00` |
| `--clearance-green` | `#00cc00` |
| `--clearance-blue` | `#0066cc` |
| `--clearance-indigo` | `#4b0082` |
| `--clearance-violet` | `#8b00ff` |
| `--clearance-ultraviolet` | `#ffffff` |

## Spacing Tokens

Based on 8px grid unit:

| Variable | Value |
|----------|-------|
| `--grid-unit` | `8px` |
| `--spacing-0_5` | `4px` |
| `--spacing-1` | `8px` |
| `--spacing-1_5` | `12px` |
| `--spacing-2` | `16px` |
| `--spacing-3` | `24px` |
| `--spacing-4` | `32px` |
| `--spacing-6` | `48px` |
| `--spacing-8` | `64px` |

## Border Tokens

| Variable | Value | Use Case |
|----------|-------|----------|
| `--border-thin` | `1px` | Subtle separators |
| `--border-medium` | `2px` | Standard borders |
| `--border-thick` | `4px` | Emphasis, pixel art |

## Shadow Tokens

| Variable | Description | Example |
|----------|-------------|---------|
| `--shadow-inset` | Pressed/inset effect | `inset 2px 2px 0 rgba(0, 0, 0, 0.5)` |
| `--shadow-raised` | Elevated element | `2px 2px 0 rgba(0, 0, 0, 0.8)` |
| `--shadow-glow` | Highlight/focus | `0 0 8px rgba(212, 167, 44, 0.5)` |

## Typography Tokens

### Font Families

| Variable | Fonts | Use Case |
|----------|-------|----------|
| `--font-pixel` | `"Press Start 2P", monospace` | Headers, buttons |
| `--font-terminal` | `"VT323", monospace` | Sci-fi text |
| `--font-body` | `"Georgia", serif` | Body text |

### Font Sizes

| Variable | Value |
|----------|-------|
| `--text-xs` | `8px` |
| `--text-sm` | `12px` |
| `--text-base` | `16px` |
| `--text-lg` | `20px` |
| `--text-xl` | `24px` |

## Animation Tokens

### Timing Functions

| Variable | Value | Description |
|----------|-------|-------------|
| `--timing-function` | `steps(4, end)` | Default retro timing |
| `--timing-pixel` | `steps(4, end)` | Same as default |
| `--timing-smooth` | `steps(8, end)` | Smoother pixel |
| `--timing-instant` | `steps(1, end)` | Jump cut |

### Durations

| Variable | Value |
|----------|-------|
| `--duration-fast` | `100ms` |
| `--duration-normal` | `200ms` |
| `--duration-slow` | `400ms` |

## Metadata Tokens

| Variable | Description |
|----------|-------------|
| `--theme-name` | Current theme ID (e.g., `"kingdom-quest"`) |
| `--theme-genre` | Current genre (e.g., `"fantasy"`) |

## Usage Examples

### Basic Element

```css
.pixel-button {
  background: var(--color-primary-500);
  color: var(--background-primary);
  border: var(--border-medium) solid var(--color-accent-500);
  padding: var(--spacing-2) var(--spacing-4);
  font-family: var(--font-pixel);
  font-size: var(--text-sm);
  box-shadow: var(--shadow-raised);
  transition: all var(--duration-fast) var(--timing-function);
}

.pixel-button:hover {
  box-shadow: var(--shadow-glow);
}

.pixel-button:active {
  box-shadow: var(--shadow-inset);
}
```

### Card Component

```css
.pixel-card {
  background: var(--surface-primary);
  border: var(--border-thick) solid var(--color-primary-700);
  padding: var(--spacing-4);
}

.pixel-card-header {
  color: var(--color-accent-500);
  font-family: var(--font-pixel);
  font-size: var(--text-base);
  margin-bottom: var(--spacing-2);
}

.pixel-card-body {
  color: var(--foreground-primary);
  font-family: var(--font-body);
}
```

### Tailwind Arbitrary Values

```html
<div class="
  bg-[var(--surface-primary)]
  border-[length:var(--border-medium)]
  border-[var(--color-primary-500)]
  p-[var(--spacing-4)]
  shadow-[var(--shadow-raised)]
">
```

## Theme-Specific Values

### Kingdom Quest (Fantasy)

| Token | Value |
|-------|-------|
| Primary | `#9686ab` (purple) |
| Accent | `#d4a72c` (gold) |
| Border Style | `ornate` |
| Effects | `none` |

### Neon Terminal (Sci-Fi)

| Token | Value |
|-------|-------|
| Primary | `#00d4ff` (cyan) |
| Accent | `#ff00ff` (magenta) |
| Border Style | `tech` |
| Effects | `scanlines`, `crt-glow` |
| Font | `VT323` terminal |

### Alpha Complex (Paranoia)

| Token | Value |
|-------|-------|
| Primary | `#cc0000` (red) |
| Accent | `#ffcc00` (yellow) |
| Border Style | `clinical` |
| Effects | `none` |
| Special | Clearance level colors |

### Shadow Realm (Horror)

| Token | Value |
|-------|-------|
| Primary | `#8b2942` (crimson) |
| Accent | `#4a8b2a` (sickly green) |
| Border Style | `gothic` |
| Effects | `vignette` |

### Deep Dungeon (Crawl)

| Token | Value |
|-------|-------|
| Primary | `#4a4a58` (stone gray) |
| Accent | `#e07020` (torchlight) |
| Border Style | `stone` |
| Effects | `none` |
