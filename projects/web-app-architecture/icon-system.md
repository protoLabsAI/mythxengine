# Icon System Architecture

Pixel icon system for the MythxEngine design system, replacing emoji with proper icons.

## Overview

Replace emoji-based icons throughout the application with a unified icon system using:

- **Pixelarticons** (MIT) - SVG icons for UI chrome (24px grid, `currentColor`)
- **CC0 PNG packs** - Fantasy items/conditions (16px grid, sprite sheets)

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│ Icon Registry (packages/mythx-theme/src/icons/)                 │
├─────────────────────────────────────────────────────────────────┤
│ icon-registry.ts        Central registry + lookup functions     │
│ ui-icons.ts             Pixelarticons SVG mappings (UI chrome)  │
│ condition-icons.ts      Condition → icon mappings (30+ states)  │
│ item-icons.ts           Item category icons (weapons, potions)  │
│ genre-icons.ts          Theme/genre icons (fantasy, scifi, etc) │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│ Icon Component (packages/mythx-theme/src/components/Icon.tsx)   │
├─────────────────────────────────────────────────────────────────┤
│ • Accept icon name from registry OR children (backward compat)  │
│ • Size presets: xs(16), sm(24), md(32), lg(48), xl(64)         │
│ • Color via currentColor (inherits from parent)                 │
│ • Fallback chain: SVG → PNG → emoji                            │
│ • Animation presets (existing: blink, bob, pulse, etc.)        │
└─────────────────────────────────────────────────────────────────┘
```

---

## Icon Sources (License-Safe for White-Label)

| Source                       | Use Case                            | Format             | License |
| ---------------------------- | ----------------------------------- | ------------------ | ------- |
| **Pixelarticons**            | UI chrome (close, arrows, settings) | SVG 24×24          | MIT     |
| **Kenney Game Icons**        | Generic UI affordances              | PNG + SVG          | CC0     |
| **RandallCurtis 16-Bit RPG** | Fantasy items (inventory)           | PNG 16×16 + scales | CC0     |
| **Kettoman RPG Essentials**  | Starter items (weapons, potions)    | PNG 16×16          | CC0     |
| **OGA Shade packs**          | Weapons, assorted items             | PNG 16×16          | CC0     |

**NOT bundled** (no redistribution): CraftPix, Pixeltier, mochamiruku, Kazzter

---

## Icon Registry Design

```typescript
// packages/mythx-theme/src/icons/icon-registry.ts

export type IconSize = "xs" | "sm" | "md" | "lg" | "xl";
export type IconCategory = "ui" | "condition" | "item" | "genre";

export interface IconDefinition {
  name: string;
  category: IconCategory;
  svg?: React.ComponentType<{ className?: string }>;  // Pixelarticons
  sprite?: { sheet: string; x: number; y: number };   // PNG sprite
  emoji?: string;                                      // Fallback
}

export const iconRegistry: Record<string, IconDefinition> = {
  // UI Icons (Pixelarticons SVG)
  "ui-close": { name: "close", category: "ui", svg: CloseIcon, emoji: "✕" },
  "ui-menu": { name: "menu", category: "ui", svg: MenuIcon, emoji: "☰" },
  "ui-arrow-right": { name: "arrow-right", category: "ui", svg: ArrowIcon, emoji: "→" },

  // Condition Icons (PNG sprite + emoji fallback)
  "condition-poisoned": { name: "poisoned", category: "condition", sprite: {...}, emoji: "💀" },
  "condition-stunned": { name: "stunned", category: "condition", sprite: {...}, emoji: "⚡" },
  // ... 30+ conditions

  // Item Icons
  "item-potion": { name: "potion", category: "item", sprite: {...}, emoji: "🧪" },
  "item-sword": { name: "sword", category: "item", sprite: {...}, emoji: "⚔️" },

  // Genre Icons
  "genre-fantasy": { name: "fantasy", category: "genre", emoji: "⚔️" },
  "genre-scifi": { name: "scifi", category: "genre", emoji: "🤖" },
  "genre-paranoia": { name: "paranoia", category: "genre", emoji: "👁️" },
  "genre-horror": { name: "horror", category: "genre", emoji: "💀" },
  "genre-dungeon": { name: "dungeon", category: "genre", emoji: "🏰" },
};

export function getIcon(name: string): IconDefinition | undefined;
export function getIconsByCategory(category: IconCategory): IconDefinition[];
```

---

## Icon Component API

```typescript
// packages/mythx-theme/src/components/Icon.tsx

interface IconProps {
  name: string;                    // Registry lookup key
  size?: IconSize;                 // xs|sm|md|lg|xl (default: sm/24px)
  className?: string;              // Additional classes
  animation?: CursorVariantPreset; // Reuse existing animations
  fallback?: "emoji" | "none";     // What to show if icon not found
}

// Usage examples:
<Icon name="ui-close" size="sm" />
<Icon name="condition-poisoned" animation="pulse" />
<Icon name="item-sword" size="lg" className="text-amber-500" />
```

---

## Size Scale (Integer Multiples)

| Size | Pixels | CSS         | Use Case            |
| ---- | ------ | ----------- | ------------------- |
| xs   | 16px   | `w-4 h-4`   | Inline text, badges |
| sm   | 24px   | `w-6 h-6`   | Default UI chrome   |
| md   | 32px   | `w-8 h-8`   | Buttons, cards      |
| lg   | 48px   | `w-12 h-12` | Featured items      |
| xl   | 64px   | `w-16 h-16` | Portraits, hero     |

All sizes are integer multiples of 8px (grid unit) for pixel-perfect rendering.

---

## Integration Points

### ConditionBadge

**File:** `apps/web/src/components/game/ConditionBadge.tsx`

**Current:** Uses emoji strings in `CONDITION_STYLES`

```typescript
const CONDITION_STYLES = {
  poisoned: { color: "bg-green-700", icon: "💀" },
};
```

**After:** Uses Icon component with registry lookup

```typescript
const CONDITION_STYLES = {
  poisoned: { color: "bg-green-700", iconName: "condition-poisoned" },
};

// Render
<Icon name={style.iconName} size="xs" />
```

### ThemeSelector

**File:** `packages/mythx-theme/src/components/ThemeSelector.tsx`

**Current:** Uses emoji strings in `genreIcons`

```typescript
const genreIcons: Record<string, string> = {
  fantasy: "⚔️",
  scifi: "🤖",
  // ...
};
```

**After:** Uses Icon component

```typescript
<Icon name={`genre-${theme.genre}`} size="sm" />
```

### DialogueBox (Future)

Support icon names for portraits:

```typescript
portrait={portrait.startsWith("icon:")
  ? <Icon name={portrait.slice(5)} size="xl" />
  : /* existing URL/emoji logic */}
```

---

## Files to Create

```
packages/mythx-theme/src/
├── icons/
│   ├── index.ts                 # Public exports
│   ├── icon-registry.ts         # Central registry + types
│   ├── ui-icons.ts              # Pixelarticons mappings
│   ├── condition-icons.ts       # Game condition mappings
│   ├── item-icons.ts            # Item category mappings
│   └── genre-icons.ts           # Theme icons (fantasy, scifi)
├── components/
│   └── Icon.tsx                 # New unified Icon component
├── assets/
│   └── icons/                   # PNG sprite sheets (CC0 only)
│       ├── conditions-16.png
│       ├── items-16.png
│       └── weapons-16.png
```

---

## CSS for Pixel-Perfect Rendering

```css
/* In mythx-theme globals or component */
.pixel-icon-sprite {
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}

.pixel-icon-svg {
  /* SVGs already scale cleanly, but ensure no anti-aliasing */
  shape-rendering: crispEdges;
}
```

---

## Storybook Documentation

```
stories/
├── Icons/
│   ├── IconGallery.stories.tsx      # Full icon browser
│   ├── UIIcons.stories.tsx          # Pixelarticons at 24/48/72/96
│   ├── ConditionIcons.stories.tsx   # All 30+ conditions
│   ├── ItemIcons.stories.tsx        # Items at multiple scales
│   └── IconSizes.stories.tsx        # Size comparison chart
```

---

## Installation Steps

1. Install Pixelarticons package:

   ```bash
   pnpm add pixelarticons -w --filter @mythxengine/mythx-theme
   ```

2. Download CC0 assets to `packages/mythx-theme/src/assets/icons/`

3. Create sprite sheets from downloaded PNGs (or use existing sheets)

4. Build icon registry mapping names → assets

5. Create Icon component with fallback chain

6. Update ConditionBadge to use new system

7. Update ThemeSelector to use new system

8. Add Storybook stories for documentation

---

## Implementation Notes

### Backward Compatibility

The Icon component should accept children for custom content, maintaining compatibility with existing usage patterns:

```typescript
// New way (preferred)
<Icon name="ui-close" />

// Old way (still works via children)
<Icon size="sm">✕</Icon>
```

### Fallback Chain

1. **SVG** (Pixelarticons) - Preferred for UI icons
2. **PNG Sprite** - For game-specific icons (conditions, items)
3. **Emoji** - Ultimate fallback if icon not in registry

### Animation Integration

Reuse existing PixelIcon animation variants from `cursor.ts`:

- `blink`, `bob`, `pulse`, `spin`, `arrow`, `loadingDot`, `attention`, `wiggle`

The new Icon component wraps PixelMotion when animation is specified.
