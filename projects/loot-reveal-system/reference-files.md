# Reference Files

Key files from the codebase to consult during implementation.

## World/Item Types

### Item Schema

| File                                                  | Purpose                                                       |
| ----------------------------------------------------- | ------------------------------------------------------------- |
| `packages/worlds/src/schema/world.ts` (lines 156-225) | WorldItem interface, WeaponProps, ArmorProps, ConsumableProps |
| `packages/types/src/game/character.ts` (lines 64-73)  | CharacterEquipment interface                                  |
| `packages/types/src/game/actions.ts` (lines 68-74)    | UseItemAction type                                            |

### Item Generation & Parsing

| File                                                   | Purpose                                               |
| ------------------------------------------------------ | ----------------------------------------------------- |
| `packages/tools/src/generation/generate-items.ts`      | Item generation tool, damage/armor scaling guidelines |
| `packages/tools/src/generation/parsers/item-parser.ts` | XML to WorldItem parsing, kind mapping                |
| `packages/tools/src/worldpack/entity-lookup.ts`        | getItemTool for fetching items by ID                  |

---

## Motion Components (mythx-theme)

### Core Animation

| File                                                   | Purpose                                      |
| ------------------------------------------------------ | -------------------------------------------- |
| `packages/mythx-theme/src/motion/core/PixelMotion.tsx` | Base animation wrapper, PixelMotionProps     |
| `packages/mythx-theme/src/motion/core/pixel-utils.ts`  | createPixelTransition, snapAnimationTarget   |
| `packages/mythx-theme/src/motion/core/pixel-easing.ts` | pixelEasing presets (retro2, retro4, retro8) |

### Existing Components to Reference

| File                                                            | Purpose                           |
| --------------------------------------------------------------- | --------------------------------- |
| `packages/mythx-theme/src/motion/components/PixelCard.tsx`      | Card with hover/select animations |
| `packages/mythx-theme/src/motion/components/PixelButton.tsx`    | Button variants pattern           |
| `packages/mythx-theme/src/motion/components/PixelDialog.tsx`    | Entry/exit animation patterns     |
| `packages/mythx-theme/src/motion/components/PixelStatusBar.tsx` | Fill animation, segment bar       |

### Animation Variants

| File                                                     | Purpose                          |
| -------------------------------------------------------- | -------------------------------- |
| `packages/mythx-theme/src/motion/variants/button.ts`     | Button variant presets pattern   |
| `packages/mythx-theme/src/motion/variants/card.ts`       | Card variant presets             |
| `packages/mythx-theme/src/motion/variants/status-bar.ts` | Fill, damage, lowHealth variants |

### Hooks

| File                                                         | Purpose                               |
| ------------------------------------------------------------ | ------------------------------------- |
| `packages/mythx-theme/src/motion/hooks/usePixelAnimation.ts` | Imperative animation control          |
| `packages/mythx-theme/src/motion/hooks/usePixelSpring.ts`    | Spring physics with pixel constraints |
| `packages/mythx-theme/src/motion/hooks/useReducedMotion.ts`  | Accessibility check                   |

---

## Game Components (apps/web)

### Existing Patterns

| File                                             | Purpose                                    |
| ------------------------------------------------ | ------------------------------------------ |
| `apps/web/src/components/game/OutcomeBadge.tsx`  | Badge with config-driven animation mapping |
| `apps/web/src/components/game/DiceDisplay.tsx`   | Reveal/tumble animation                    |
| `apps/web/src/components/game/StressBar.tsx`     | Segmented display with state               |
| `apps/web/src/components/game/CharacterCard.tsx` | Card variants (default, compact, mini)     |

### Component Index

| File                                    | Purpose                            |
| --------------------------------------- | ---------------------------------- |
| `apps/web/src/components/game/index.ts` | Export pattern for game components |

---

## Interrupt System (for LootReveal integration)

| File                                                     | Purpose                                             |
| -------------------------------------------------------- | --------------------------------------------------- |
| `apps/web/src/contexts/InterruptContext.tsx`             | InterruptType enum, InterruptRequest interface      |
| `apps/web/src/components/interrupts/InterruptRouter.tsx` | Type-to-component mapping pattern                   |
| `apps/web/src/components/interrupts/forms/`              | Form component patterns (props, onSubmit, onCancel) |

---

## Event System (for item reveal events)

| File                                        | Purpose                        |
| ------------------------------------------- | ------------------------------ |
| `apps/web/src/server/eventBus/types.ts`     | BusEvent, EventTypes, Channels |
| `apps/web/src/contexts/EventBusContext.tsx` | useEventListener hook          |

---

## Quick Access Commands

```bash
# View WorldItem schema
cat packages/worlds/src/schema/world.ts | head -n 230 | tail -n 80

# View PixelCard for animation patterns
cat packages/mythx-theme/src/motion/components/PixelCard.tsx

# View existing game component exports
cat apps/web/src/components/game/index.ts

# View interrupt form pattern
cat apps/web/src/components/interrupts/forms/RollTestForm.tsx
```

---

## Type Definitions to Import

From `@mythxengine/worlds`:

- `WorldItem` - Main item interface
- `ItemKind` - "weapon" | "armor" | "consumable" | "special" | "misc"
- `WeaponProps` - Weapon-specific properties
- `ArmorProps` - Armor-specific properties
- `ConsumableProps` - Consumable-specific properties

From `@mythxengine/mythx-theme/motion`:

- `PixelMotion`, `PixelMotionProps` - Base animation wrapper
- `PixelCard` - Card component
- `pixelEasing` - Easing presets
- `usePixelAnimation` - Imperative control hook
- `useReducedMotion` - Accessibility hook

From `@mythxengine/types`:

- `AbilityName` - "STR" | "AGI" | "WIT" | "CON"

---

## Storybook Reference

| File                          | Purpose                          |
| ----------------------------- | -------------------------------- |
| `stories/Motion/Overview.mdx` | Motion module documentation      |
| `stories/paranoia/`           | Genre-specific component stories |

When implementing, create stories in:

```
stories/loot/
├── LootReveal.stories.tsx
├── ItemDisplay.stories.tsx
└── GenreContainers.stories.tsx
```
