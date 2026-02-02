# Item Integration

WorldItem schema mapping, rarity derivation, and item display logic.

## Overview

The loot system needs to work with the existing `WorldItem` schema from the game engine. This document covers how to map item data to visual display.

---

## WorldItem Schema Reference

From `packages/worlds/src/schema/world.ts`:

```typescript
interface WorldItem {
  id: string;
  name: string;
  kind: "weapon" | "armor" | "consumable" | "special" | "misc";
  description: string;
  flavor: string;      // Thematic flavor text
  tags: string[];      // Filtering/categorization tags
  slots: number;       // Inventory slots consumed

  // Type-specific properties (optional)
  weapon?: {
    damage: string;         // Dice expression: "d4" | "d6" | "d8" | "d10" | "d12"
    ability: AbilityName;   // "STR" | "AGI" | "WIT" | "CON"
    properties?: string[];  // e.g., ["melee", "two-handed", "fire"]
  };

  armor?: {
    damageReduction: number;  // 1=light, 2=medium, 3=heavy
    properties?: string[];
  };

  consumable?: {
    uses: number;
    effect: string;           // Mechanical effect ID
    effectDescription: string; // Narrative description
  };
}
```

---

## Rarity Derivation

The schema uses `tags[]` rather than explicit rarity. Derive rarity from tags:

```typescript
type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

const RARITY_TAGS: Record<Rarity, string[]> = {
  legendary: ["legendary", "artifact", "mythic", "unique"],
  epic: ["epic", "exceptional", "masterwork"],
  rare: ["rare", "enchanted", "magical"],
  uncommon: ["uncommon", "quality", "fine"],
  common: [], // Default
};

// Explicit order ensures consistent priority (highest first)
const RARITY_ORDER: Rarity[] = ["legendary", "epic", "rare", "uncommon", "common"];

function deriveRarity(item: WorldItem): Rarity {
  const itemTags = new Set(item.tags.map(t => t.toLowerCase()));

  // Check rarities in priority order
  for (const rarity of RARITY_ORDER) {
    const keywords = RARITY_TAGS[rarity];
    if (keywords.some(keyword => itemTags.has(keyword))) {
      return rarity;
    }
  }

  // Fallback: derive from weapon damage or armor value
  if (item.weapon) {
    const damageMap: Record<string, Rarity> = {
      "d12": "epic",
      "d10": "rare",
      "d8": "uncommon",
      "d6": "common",
      "d4": "common",
    };
    return damageMap[item.weapon.damage] ?? "common";
  }

  if (item.armor && item.armor.damageReduction >= 3) {
    return "rare";
  }

  return "common";
}
```

---

## Rarity Visual Mapping

```typescript
const RARITY_CONFIG: Record<Rarity, {
  color: string;
  bgColor: string;
  borderColor: string;
  glowColor: string;
  particleCount: number;
}> = {
  common: {
    color: "text-gray-400",
    bgColor: "bg-gray-500/10",
    borderColor: "border-gray-500/30",
    glowColor: "transparent",
    particleCount: 0,
  },
  uncommon: {
    color: "text-green-400",
    bgColor: "bg-green-500/10",
    borderColor: "border-green-500/30",
    glowColor: "rgba(34, 197, 94, 0.3)",
    particleCount: 5,
  },
  rare: {
    color: "text-blue-400",
    bgColor: "bg-blue-500/10",
    borderColor: "border-blue-500/30",
    glowColor: "rgba(59, 130, 246, 0.4)",
    particleCount: 10,
  },
  epic: {
    color: "text-purple-400",
    bgColor: "bg-purple-500/10",
    borderColor: "border-purple-500/30",
    glowColor: "rgba(168, 85, 247, 0.5)",
    particleCount: 18,
  },
  legendary: {
    color: "text-amber-400",
    bgColor: "bg-amber-500/10",
    borderColor: "border-amber-500/50",
    glowColor: "rgba(251, 191, 36, 0.6)",
    particleCount: 25,
  },
};
```

---

## Item Kind Icons

```typescript
const ITEM_KIND_ICONS: Record<WorldItem["kind"], {
  icon: string;
  label: string;
}> = {
  weapon: { icon: "⚔️", label: "Weapon" },
  armor: { icon: "🛡️", label: "Armor" },
  consumable: { icon: "🧪", label: "Consumable" },
  special: { icon: "✨", label: "Special" },
  misc: { icon: "📦", label: "Miscellaneous" },
};

// Custom icon component with fallback for unknown kinds
function ItemKindIcon({ kind }: { kind: WorldItem["kind"] }): JSX.Element {
  const iconMap: Record<string, JSX.Element> = {
    weapon: <SwordIcon />,
    armor: <ShieldIcon />,
    consumable: <PotionIcon />,
    special: <StarIcon />,
    misc: <BoxIcon />,
  };
  // Return fallback icon for unknown kinds
  return iconMap[kind] ?? <QuestionMarkIcon />;
}
```

---

## Item Stats Display

### Weapon Display

```tsx
function WeaponStats({ weapon }: { weapon: NonNullable<WorldItem["weapon"]> }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-red-400">{weapon.damage} damage</span>
      <span className="text-gray-500">•</span>
      <span className="text-blue-400">{weapon.ability}</span>
      {weapon.properties?.map(prop => (
        <span key={prop} className="px-1.5 py-0.5 bg-gray-700 rounded text-xs">
          {prop}
        </span>
      ))}
    </div>
  );
}
```

### Armor Display

```tsx
function ArmorStats({ armor }: { armor: NonNullable<WorldItem["armor"]> }) {
  const tierLabel = {
    1: "Light",
    2: "Medium",
    3: "Heavy",
  }[armor.damageReduction] ?? "Unknown";

  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-blue-400">-{armor.damageReduction} damage</span>
      <span className="text-gray-500">•</span>
      <span className="text-gray-400">{tierLabel} armor</span>
    </div>
  );
}
```

### Consumable Display

```tsx
function ConsumableStats({ consumable }: { consumable: NonNullable<WorldItem["consumable"]> }) {
  return (
    <div className="space-y-1 text-sm">
      <div className="flex items-center gap-2">
        <span className="text-green-400">{consumable.uses} uses</span>
      </div>
      <div className="text-gray-400 text-xs">
        {consumable.effectDescription}
      </div>
    </div>
  );
}
```

---

## Complete ItemDisplay Component

```tsx
interface ItemDisplayProps {
  item: WorldItem;
  rarity?: Rarity;
  variant?: "full" | "compact" | "mini";
  showStats?: boolean;
  className?: string;
}

function ItemDisplay({
  item,
  rarity: rarityOverride,
  variant = "full",
  showStats = true,
  className,
}: ItemDisplayProps) {
  const rarity = rarityOverride ?? deriveRarity(item);
  const config = RARITY_CONFIG[rarity];
  const kindIcon = ITEM_KIND_ICONS[item.kind];

  if (variant === "mini") {
    return (
      <div className={cn("flex items-center gap-2", className)}>
        <span>{kindIcon.icon}</span>
        <span className={config.color}>{item.name}</span>
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div className={cn(
        "flex items-center gap-3 p-2 rounded border",
        config.bgColor,
        config.borderColor,
        className
      )}>
        <span className="text-2xl">{kindIcon.icon}</span>
        <div>
          <div className={cn("font-medium", config.color)}>{item.name}</div>
          <div className="text-xs text-gray-500">{kindIcon.label}</div>
        </div>
      </div>
    );
  }

  // Full variant
  return (
    <div className={cn(
      "p-4 rounded-lg border",
      config.bgColor,
      config.borderColor,
      className
    )}
    style={{
      boxShadow: `0 0 20px ${config.glowColor}`,
    }}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="text-2xl">{kindIcon.icon}</span>
          <span className={cn("text-lg font-bold", config.color)}>
            {item.name}
          </span>
        </div>
        <RarityBadge rarity={rarity} />
      </div>

      {/* Flavor text */}
      <p className="text-sm text-gray-400 italic mb-3">
        {item.flavor}
      </p>

      {/* Stats */}
      {showStats && (
        <div className="border-t border-gray-700 pt-2">
          {item.weapon && <WeaponStats weapon={item.weapon} />}
          {item.armor && <ArmorStats armor={item.armor} />}
          {item.consumable && <ConsumableStats consumable={item.consumable} />}
        </div>
      )}

      {/* Slots */}
      {item.slots > 1 && (
        <div className="text-xs text-gray-500 mt-2">
          Takes {item.slots} inventory slots
        </div>
      )}
    </div>
  );
}
```

---

## Rarity Badge Component

```tsx
function RarityBadge({ rarity }: { rarity: Rarity }) {
  const config = RARITY_CONFIG[rarity];

  return (
    <span className={cn(
      "px-2 py-0.5 rounded text-xs font-medium uppercase",
      config.color,
      config.bgColor,
      config.borderColor,
      "border"
    )}>
      {rarity}
    </span>
  );
}
```

---

## Usage with LootReveal

```tsx
function LootScene() {
  const item: WorldItem = {
    id: "sword-flamebrand",
    name: "Flamebrand",
    kind: "weapon",
    description: "A legendary blade wreathed in eternal flame.",
    flavor: "Forged in the heart of Mount Pyrus by the fire giants.",
    tags: ["legendary", "fire", "sword"],
    slots: 2,
    weapon: {
      damage: "d10",
      ability: "STR",
      properties: ["two-handed", "fire"],
    },
  };

  // Rarity will be derived as "legendary" from tags
  return (
    <LootReveal
      item={item}
      genre="fantasy"
      // rarity auto-derived from tags
      state="closed"
      onOpen={() => {}}
    />
  );
}
```
