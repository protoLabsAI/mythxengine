# Component Design

API design, props, state machine, and usage examples for the Loot Reveal system.

## Overview

The loot reveal system provides genre-appropriate item discovery animations. A treasure chest for fantasy, a data cube for sci-fi, a requisition form for paranoia, etc.

## Core Component: `LootReveal`

### Props Interface

```typescript
interface LootRevealProps {
  /** The item being revealed */
  item: WorldItem;

  /** Genre determines animation style */
  genre: "fantasy" | "sci-fi" | "paranoia" | "horror" | "dungeon";

  /** Rarity affects glow intensity, particle count (derived from tags if not provided) */
  rarity?: "common" | "uncommon" | "rare" | "epic" | "legendary";

  /** Current reveal state (controlled mode) */
  state?: "closed" | "opening" | "revealed";

  /** Initial state for uncontrolled mode (default: "closed") */
  defaultState?: "closed" | "opening" | "revealed";

  /** Auto-open after mount in uncontrolled mode (default: false) */
  autoReveal?: boolean;

  /** Called when user clicks/interacts to open */
  onOpen?: () => void;

  /** Called when reveal animation completes */
  onRevealComplete?: () => void;

  /** Called when user dismisses/collects the item */
  onCollect?: (item: WorldItem) => void;

  /** Show detailed item stats after reveal (default: true) */
  showDetails?: boolean;

  /** Size variant */
  variant?: "default" | "compact" | "large";

  /** Additional CSS classes */
  className?: string;
}
```

### State Machine

```
┌─────────┐    onOpen()    ┌─────────┐    animation    ┌──────────┐
│ CLOSED  │ ─────────────► │ OPENING │ ──────────────► │ REVEALED │
└─────────┘                └─────────┘    complete     └──────────┘
     │                                                       │
     │                     onCollect()                       │
     └───────────────────────────────────────────────────────┘
                          (reset/next)
```

### Basic Usage

```tsx
import { LootReveal } from "@/components/game";
import { useState } from "react";

function TreasureChestScene() {
  const [state, setState] = useState<"closed" | "opening" | "revealed">("closed");
  const item = { id: "sword-1", name: "Flamebrand", kind: "weapon", ... };

  return (
    <LootReveal
      item={item}
      genre="fantasy"
      state={state}
      onOpen={() => setState("opening")}
      onRevealComplete={() => setState("revealed")}
      onCollect={(item) => {
        addToInventory(item);
        setState("closed"); // Reset for next item
      }}
    />
  );
}
```

### Controlled vs Uncontrolled

**Controlled** (recommended for game integration):
```tsx
<LootReveal
  item={item}
  genre="fantasy"
  state={externalState}
  onOpen={handleOpen}
  onRevealComplete={handleRevealComplete}
/>
```

**Uncontrolled** (for simple demos):
```tsx
<LootReveal
  item={item}
  genre="fantasy"
  defaultState="closed"
  autoReveal // Opens automatically after mount
/>
```

---

## Sub-Component: `LootContainer`

The genre-specific container that holds the item before reveal.

### Props Interface

```typescript
interface LootContainerProps {
  /** Genre determines visual style */
  genre: "fantasy" | "sci-fi" | "paranoia" | "horror" | "dungeon";

  /** Container state */
  state: "closed" | "opening" | "open";

  /** Rarity affects container glow/decoration */
  rarity?: Rarity;

  /** Called when opening animation completes */
  onOpenComplete?: () => void;

  /** Click handler */
  onClick?: () => void;

  /** Children rendered inside container */
  children?: React.ReactNode;

  className?: string;
}
```

### Genre Containers

| Genre | Container | Visual |
|-------|-----------|--------|
| Fantasy | Treasure chest | Wooden chest with metal bindings, lid opens upward |
| Sci-Fi | Data cube | Glowing cube, panels separate to reveal hologram |
| Paranoia | Requisition form | Paper form with Alpha Complex seal, stamp appears |
| Horror | Locked box | Rusted metal, chains fall away, creaks open |
| Dungeon | Loot pile | Coins/gems scatter, item rises from pile |

---

## Sub-Component: `ItemDisplay`

The revealed item card showing name, icon, stats.

### Props Interface

```typescript
interface ItemDisplayProps {
  /** The item to display */
  item: WorldItem;

  /** Rarity for border/glow treatment */
  rarity?: Rarity;

  /** Display variant */
  variant?: "full" | "compact" | "mini";

  /** Whether to show detailed stats */
  showStats?: boolean;

  /** Animation state */
  animate?: "enter" | "idle" | "exit";

  /** Click handler */
  onClick?: () => void;

  className?: string;
}
```

### Display Sections

```
┌─────────────────────────────────────┐
│ [Icon]  FLAMEBRAND           [Rare] │  <- Header: icon, name, rarity badge
├─────────────────────────────────────┤
│ A blade wreathed in eternal flame   │  <- Flavor text
├─────────────────────────────────────┤
│ ⚔️ Weapon • d8 damage • STR        │  <- Stats bar
│ Properties: fire, two-handed        │  <- Tags/properties
└─────────────────────────────────────┘
```

---

## Sub-Component: `ItemRarityGlow`

Particle/glow effects based on rarity.

### Props Interface

```typescript
interface ItemRarityGlowProps {
  /** Rarity determines effect intensity */
  rarity: Rarity;

  /** Whether effect is active */
  active?: boolean;

  /** Genre affects particle style */
  genre?: Genre;

  children: React.ReactNode;
}
```

### Rarity Effects

| Rarity | Glow Color | Particle Count | Effect |
|--------|------------|----------------|--------|
| Common | None | 0 | Subtle shadow |
| Uncommon | Green | 3-5 | Faint shimmer |
| Rare | Blue | 8-12 | Steady glow |
| Epic | Purple | 15-20 | Pulsing glow + sparkles |
| Legendary | Gold/Orange | 25-30 | Intense glow + trails |

---

## Multi-Item: `LootDrop`

For revealing multiple items (monster drops, chest contents).

### Props Interface

```typescript
interface LootDropProps {
  /** Items to reveal */
  items: WorldItem[];

  /** Genre for all items */
  genre: Genre;

  /** Reveal mode */
  revealMode?: "sequential" | "all-at-once" | "player-choice";

  /** Called when individual item collected */
  onCollect?: (item: WorldItem) => void;

  /** Called when all items collected */
  onCollectAll?: () => void;

  /** Show "Take All" button */
  showTakeAll?: boolean;
}
```

### Usage

```tsx
<LootDrop
  items={[sword, potion, goldPouch]}
  genre="dungeon"
  revealMode="sequential"
  onCollect={(item) => addToInventory(item)}
  onCollectAll={() => closeDialog()}
  showTakeAll
/>
```

---

## File Structure

```
apps/web/src/components/game/loot/
├── index.ts
├── LootReveal.tsx
├── LootContainer.tsx
├── LootRevealAnimation.tsx
├── ItemDisplay.tsx
├── ItemRarityGlow.tsx
├── LootDrop.tsx
└── containers/
    ├── FantasyChest.tsx
    ├── SciFiCube.tsx
    ├── ParanoiaForm.tsx
    ├── HorrorBox.tsx
    └── DungeonPile.tsx
```

---

## Integration with Existing Systems

### With Interrupt System

```tsx
// New interrupt type
type InterruptType = ... | "LOOT_REVEAL";

// In InterruptRouter
LOOT_REVEAL: LootRevealForm,

// LootRevealForm.tsx
function LootRevealForm({ interrupt, onSubmit }: InterruptFormProps) {
  const { item, genre } = interrupt.context as LootRevealContext;

  return (
    <LootReveal
      item={item}
      genre={genre}
      state="closed"
      onCollect={(item) => onSubmit({ collected: true, item })}
    />
  );
}
```

### With Event Bus

```typescript
// Emit when item revealed
publish(Channels.game(sessionId), EventTypes.ITEM_REVEALED, {
  item,
  characterId,
  source: "chest" | "monster" | "npc",
});
```
