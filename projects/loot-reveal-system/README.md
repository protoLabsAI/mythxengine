# Loot Reveal System

Genre-specific animated loot reveal components for TTRPG item discovery moments.

## Status: Design Complete - Ready for Implementation

Research complete. Item data shapes documented. Component API designed. Ready to build when prioritized.

## Quick Links

| Document | Description |
|----------|-------------|
| [Component Design](./component-design.md) | API, props, state machine, usage examples |
| [Genre Animations](./genre-animations.md) | Animation specs per genre (Fantasy, Sci-Fi, etc.) |
| [Item Integration](./item-integration.md) | WorldItem schema, rarity mapping, display logic |
| [Reference Files](./reference-files.md) | Key files from engine and existing motion components |

## Source References

### World Items (`packages/worlds/src/schema/world.ts`)
**Best for:** Item data shape, weapon/armor/consumable properties

Key paths:
- `packages/worlds/src/schema/world.ts` - `WorldItem` schema
- `packages/types/src/game/character.ts` - `CharacterEquipment` interface

### Motion Components (`packages/mythx-theme/src/motion/`)
**Best for:** Animation patterns, pixel-perfect transitions, genre variants

Key paths:
- `packages/mythx-theme/src/motion/components/PixelCard.tsx` - Card animations
- `packages/mythx-theme/src/motion/variants/` - Animation variant presets
- `packages/mythx-theme/src/motion/core/pixel-utils.ts` - Transition helpers

### Existing Game Components (`apps/web/src/components/game/`)
**Best for:** Component patterns, GlyphKit integration, existing UI patterns

Key paths:
- `apps/web/src/components/game/OutcomeBadge.tsx` - Badge with animation mapping
- `apps/web/src/components/game/DiceDisplay.tsx` - Reveal animation pattern

## Integration Context

The Loot Reveal System integrates with the engine's outcome and event systems:

### Outcome-to-Reveal Mapping

| Outcome | Reveal Behavior |
|---------|-----------------|
| `critical_success` | Bonus item or upgraded rarity |
| `success` | Standard reveal animation |
| `partial` | Reveal with complication (trapped chest, cursed item hint) |
| `failure` | No reveal, or reveal of decoy/lesser item |
| `critical_failure` | Trap triggers, mimic activates, etc. |

### Component Integration

- `<LootReveal>` should subscribe to combat/outcome events for automatic triggering
- `<LootContainer>` state transitions can be driven by position/effect mechanics
- `<ItemRarityGlow>` intensity can reflect effect level (limited/standard/great)

### Event Coordination

The system emits and responds to these events:

| Event | Direction | Purpose |
|-------|-----------|---------|
| `ITEM_REVEALED` | Emit | When item reveal animation completes |
| `COMBAT_ENDED` | Subscribe | Trigger loot drop after victory |
| `STRESS_CHANGED` | Subscribe | Visual feedback on stress-related reveals |

### Stress/Trauma Integration

- High stress (6+) can affect reveal animations (shakier, more dramatic)
- Trauma conditions may unlock special horror-genre reveal variants
- Resist mechanics can apply to trapped containers

## Current State Analysis

**Has:**
- WorldItem schema with kind, tags, weapon/armor/consumable properties
- PixelMotion, PixelCard components for animations
- Genre variant system in mythx-theme
- Game components following established patterns

**Missing:**
- Loot reveal container components
- Genre-specific reveal animations
- Item display card component
- Rarity glow/particle effects
- Multi-item loot drop support

## Architecture Overview

```
<LootReveal>                    # Orchestrating component
  ├── <LootContainer>           # Genre-specific container (chest, crate, form)
  │     └── [closed/opening animation]
  ├── <LootRevealAnimation>     # The reveal transition
  │     └── [particles, glow, effects]
  └── <ItemDisplay>             # Revealed item card
        ├── <ItemRarityGlow>    # Rarity-based effects
        ├── <ItemIcon>          # Item type icon
        └── <ItemStats>         # Weapon/armor/consumable details
```

## Key Patterns Summary

### 1. State Machine Pattern
Component uses `closed → opening → revealed` state machine, matching existing interrupt/dialog patterns.

### 2. Genre Variant System
Each genre has distinct container and animation variants, following mythx-theme's genre variant approach.

### 3. Rarity from Tags
Since WorldItem uses `tags[]` not explicit rarity, derive rarity from tag presence (e.g., `tags.includes("legendary")`).

### 4. Composable Sub-Components
Break into small, reusable pieces: container, animation, display, glow. Can be used independently.

## Next Steps (When Ready)

1. Create `ItemDisplay` component first (useful standalone, needed by LootReveal)
2. Build `LootContainer` with Fantasy genre (treasure chest)
3. Add `LootRevealAnimation` with state machine
4. Compose into `LootReveal` orchestrator
5. Add remaining genres (Sci-Fi, Paranoia, Horror, Dungeon)
6. Add `LootDrop` for multi-item reveals
