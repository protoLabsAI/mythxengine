# M0 Phase 3: Icon System Completion

**Duration**: 1 week
**Owner**: Frontend Lead
**Dependencies**: None - can run parallel to Phase 1-2
**Parallel Work**: Phase 1 (Engine Overhaul) and Phase 2 (Type System)

---

## Overview

Complete the GlyphKit design system by replacing all emoji placeholders with proper pixel art icons. This ensures visual consistency and professionalism across the application.

**Reference**: `projects/web-app-architecture/icon-system.md`

**Current Status** (from web-app-architecture):

- ✅ Batch 0 started
- ⏳ Icon registry in progress
- ⏳ Components need migration

---

## Tasks

### 1. Install Icon Packages (0.5 days)

**Install pixelarticons**:

```bash
pnpm add pixelarticons
pnpm add -D @types/pixelarticons
```

**Install lucide-react** (fallback):

```bash
pnpm add lucide-react
```

**Verify**:

```bash
# Check package.json
cat apps/web/package.json | grep pixelarticons
cat apps/web/package.json | grep lucide-react
```

---

### 2. Create Icon Registry (1 day)

**Create icon mapping types**:

**File**: `packages/mythx-theme/src/icons/types.ts`

```typescript
/**
 * Semantic icon names used throughout the application.
 * Maps to actual icon implementations via registry.
 */
export type IconName =
  // Actions
  | "attack"
  | "defend"
  | "move"
  | "interact"
  | "inventory"
  | "equip"
  | "unequip"
  | "use"
  | "drop"

  // Conditions
  | "blinded"
  | "charmed"
  | "deafened"
  | "exhausted"
  | "frightened"
  | "grappled"
  | "incapacitated"
  | "invisible"
  | "paralyzed"
  | "petrified"
  | "poisoned"
  | "prone"
  | "restrained"
  | "stunned"
  | "unconscious"

  // Stats
  | "health"
  | "stress"
  | "armor"
  | "speed"
  | "strength"
  | "dexterity"
  | "constitution"
  | "intelligence"
  | "wisdom"
  | "charisma"

  // Items
  | "weapon"
  | "armor-item"
  | "consumable"
  | "treasure"
  | "key"
  | "scroll"
  | "potion"

  // UI
  | "close"
  | "menu"
  | "settings"
  | "help"
  | "search"
  | "filter"
  | "sort"
  | "plus"
  | "minus"
  | "chevron-up"
  | "chevron-down"
  | "chevron-left"
  | "chevron-right"

  // Themes
  | "theme-fantasy"
  | "theme-scifi"
  | "theme-paranoia"
  | "theme-horror"
  | "theme-dungeon";

export interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  title?: string;
}
```

**File**: `packages/mythx-theme/src/icons/registry.ts`

```typescript
import type { IconName } from "./types.js";

/**
 * Icon registry mapping semantic names to icon implementations.
 * Supports fallback chain: pixelarticons → lucide → Unicode fallback
 */
export const ICON_REGISTRY: Record<
  IconName,
  {
    pixelart?: string; // pixelarticons icon name
    lucide?: string; // lucide-react icon name
    fallback: string; // Unicode character fallback
  }
> = {
  // Actions
  attack: {
    pixelart: "sword",
    lucide: "Swords",
    fallback: "⚔️",
  },
  defend: {
    pixelart: "shield",
    lucide: "Shield",
    fallback: "🛡️",
  },
  // ... (continue for all IconName values)

  // Conditions
  blinded: {
    pixelart: "eye-closed",
    lucide: "EyeOff",
    fallback: "👁️",
  },
  poisoned: {
    pixelart: "skull",
    lucide: "Skull",
    fallback: "☠️",
  },

  // Stats
  health: {
    pixelart: "heart",
    lucide: "Heart",
    fallback: "❤️",
  },
  stress: {
    pixelart: "zap",
    lucide: "Zap",
    fallback: "⚡",
  },

  // ... etc
};
```

---

### 3. Create Icon Component (1 day)

**File**: `packages/mythx-theme/src/icons/Icon.tsx`

```typescript
"use client";

import React from "react";
import * as LucideIcons from "lucide-react";
import { ICON_REGISTRY } from "./registry.js";
import type { IconProps } from "./types.js";

/**
 * Universal icon component with fallback chain.
 *
 * Render order:
 * 1. Try pixelarticons (preferred)
 * 2. Fallback to lucide-react
 * 3. Fallback to Unicode character
 *
 * @example
 * <Icon name="attack" size={24} />
 * <Icon name="health" className="text-error-500" />
 */
export function Icon({ name, size = 16, className = "", title }: IconProps) {
  const config = ICON_REGISTRY[name];

  if (!config) {
    console.warn(`Icon "${name}" not found in registry`);
    return <span className={className} title={title}>?</span>;
  }

  // Try pixelarticons first
  if (config.pixelart) {
    // Render pixel art icon
    return (
      <i
        className={`pixelarticons pixelarticons-${config.pixelart} ${className}`}
        style={{ width: size, height: size }}
        title={title || name}
        aria-hidden="true"
      />
    );
  }

  // Fallback to lucide
  if (config.lucide) {
    const LucideIcon = LucideIcons[config.lucide as keyof typeof LucideIcons] as any;
    if (LucideIcon) {
      return <LucideIcon size={size} className={className} title={title || name} />;
    }
  }

  // Final fallback to Unicode
  return (
    <span
      className={className}
      style={{ fontSize: size }}
      title={title || name}
      role="img"
      aria-label={name}
    >
      {config.fallback}
    </span>
  );
}
```

---

### 4. Update Existing Components (2 days)

**Migrate ConditionBadge**:

**File**: `apps/web/src/components/game/ConditionBadge.tsx`

```typescript
// Before
export function ConditionBadge({ condition }: Props) {
  const emoji = CONDITION_EMOJI[condition.type] || "⚠️";
  return (
    <Badge>
      <span>{emoji}</span>
      <span>{condition.type}</span>
    </Badge>
  );
}

// After
import { Icon } from "@mythxengine/mythx-theme/icons";

export function ConditionBadge({ condition }: Props) {
  return (
    <Badge>
      <Icon name={condition.type as IconName} size={16} />
      <span>{condition.type}</span>
    </Badge>
  );
}
```

**Migrate ThemeSelector**:

**File**: `apps/web/src/components/theme/ThemeSelector.tsx`

```typescript
// Before
const themes = [
  { id: "fantasy", name: "Kingdom Quest", emoji: "⚔️" },
  { id: "scifi", name: "Neon Terminal", emoji: "🤖" },
  // ...
];

// After
import { Icon } from "@mythxengine/mythx-theme/icons";

const themes = [
  { id: "fantasy", name: "Kingdom Quest", icon: "theme-fantasy" },
  { id: "scifi", name: "Neon Terminal", icon: "theme-scifi" },
  // ...
];

// In render
<Icon name={theme.icon} size={24} />
```

**Other Components to Migrate**:

- [ ] `CharacterCard` - health/stress icons
- [ ] `InventoryPanel` - item type icons
- [ ] `OutcomeBadge` - outcome icons
- [ ] `GMToolsPanel` - action icons
- [ ] `CombatStatus` - combat icons

---

### 5. Add Storybook Icon Gallery (1 day)

**Create icon showcase**:

**File**: `apps/web/src/stories/icons/IconGallery.stories.tsx`

```typescript
import type { Meta, StoryObj } from "@storybook/react";
import { Icon } from "@mythxengine/mythx-theme/icons";
import { ICON_REGISTRY } from "@mythxengine/mythx-theme/icons/registry";

const meta: Meta = {
  title: "Design System/Icons",
  component: Icon,
};

export default meta;

export const Gallery: StoryObj = {
  render: () => (
    <div className="grid grid-cols-6 gap-4 p-8">
      {Object.keys(ICON_REGISTRY).map((iconName) => (
        <div key={iconName} className="flex flex-col items-center gap-2">
          <Icon name={iconName as IconName} size={32} />
          <span className="text-xs">{iconName}</span>
        </div>
      ))}
    </div>
  ),
};

export const Sizes: StoryObj = {
  render: () => (
    <div className="flex items-center gap-4 p-8">
      <Icon name="attack" size={16} />
      <Icon name="attack" size={24} />
      <Icon name="attack" size={32} />
      <Icon name="attack" size={48} />
    </div>
  ),
};

export const Conditions: StoryObj = {
  render: () => (
    <div className="grid grid-cols-4 gap-4 p-8">
      {[
        "blinded",
        "charmed",
        "deafened",
        "exhausted",
        "frightened",
        "grappled",
        "incapacitated",
        "invisible",
        "paralyzed",
        "petrified",
        "poisoned",
        "prone",
        "restrained",
        "stunned",
        "unconscious",
      ].map((condition) => (
        <div key={condition} className="flex items-center gap-2">
          <Icon name={condition as IconName} size={24} />
          <span>{condition}</span>
        </div>
      ))}
    </div>
  ),
};
```

---

### 6. Remove Emoji Placeholders (1 day)

**Search and destroy**:

```bash
# Find all emoji usage
rg "[\p{Emoji}]" apps/web/src/ packages/mythx-theme/src/

# Files likely to have emojis:
# - components/game/*.tsx
# - components/theme/*.tsx
# - Any hardcoded UI strings
```

**Replace with Icon component**:

- [ ] Search for emoji patterns
- [ ] Replace with `<Icon name="..." />`
- [ ] Update tests to reference icon names, not emojis

**Verification**:

```bash
# Should return 0 results (except in stories/docs)
rg "[\p{Emoji}]" apps/web/src/components/ | wc -l
```

---

## Deliverables

### Code

- [ ] Icon registry with 50+ semantic names
- [ ] Icon component with fallback chain
- [ ] All components migrated from emoji
- [ ] Storybook icon gallery

### Documentation

- [ ] Icon usage guide in Storybook
- [ ] TSDoc comments on Icon component
- [ ] Registry addition instructions

### Verification

- [ ] Zero emoji placeholders in components
- [ ] All icons render in Storybook
- [ ] Fallback chain works when pixelarticons unavailable
- [ ] Build succeeds

---

## Verification Commands

```bash
# 1. Build packages
pnpm --filter @mythxengine/mythx-theme build
pnpm --filter @mythxengine/web build

# 2. Check for remaining emojis
rg "[\p{Emoji}]" apps/web/src/components/ | grep -v "stories" | wc -l
# Should output: 0

# 3. Run Storybook
pnpm --filter @mythxengine/web storybook

# 4. Visual regression (if configured)
pnpm --filter @mythxengine/web test-storybook
```

---

## Common Issues & Fixes

### Issue: Pixelarticons CSS not loading

**Fix**:

```typescript
// apps/web/src/app/layout.tsx
import "pixelarticons/css/pixelarticons.css";
```

---

### Issue: Icon not rendering

**Debug**:

```typescript
console.log("Icon config:", ICON_REGISTRY["attack"]);
// Should output: { pixelart: "sword", lucide: "Swords", fallback: "⚔️" }
```

**Fix**: Ensure icon name exists in registry.

---

## Handoff Checklist

Phase 3 is **complete** when:

- [ ] Icon registry has all semantic names
- [ ] Icon component handles fallbacks
- [ ] Zero emoji placeholders in components
- [ ] Storybook gallery renders all icons
- [ ] Build succeeds
- [ ] Visual regression tests pass (if applicable)
- [ ] Team notified that design system is complete

**Next Milestone**: [M1: Core Experience](../m1-core-experience/README.md)

---

## Reference

- Pixelarticons: https://pixelarticons.com/
- Lucide React: https://lucide.dev/guide/packages/lucide-react
- Unicode Emoji List: https://unicode.org/emoji/charts/full-emoji-list.html
