# Handoff: Storybook Coverage Implementation

**Date**: 2026-02-02
**Handoff Number**: 013

---

## Overview/Summary

Implemented comprehensive Storybook story coverage for 35+ components across the MythxEngine UI. This work establishes visual documentation and testing infrastructure for all game components, interrupt forms, views, and generate components. Stories are created but Storybook itself is not yet installed in the project.

## Background/Context

- A 4-phase plan guided this implementation: Phase 1 (Game Components), Phase 2 (Interrupt Forms), Phase 3 (Views & Generate), Phase 4 (Low Priority). The plan specified story conventions, mock data patterns, and file organization.
- The project uses React 19, Tailwind CSS, and the custom `@mythxengine/mythx-theme` design system
- Components follow FitD (Forged in the Dark) game mechanics: five-tier outcomes, position/effect, stress mechanics
- Many components require context providers (GameStateContext, EventBusContext, ThemeProvider) - stories simulate these with mock data

## Current State

All planned story files have been created:

### Phase 1 - Game Components (11 files) ✅

- [x] `stories/Game/StatusBars.stories.tsx` - HPBar + StressBar
- [x] `stories/Game/OutcomeBadge.stories.tsx` - Five-tier outcomes
- [x] `stories/Game/ConditionBadge.stories.tsx` - 40+ conditions with animations
- [x] `stories/Game/DiceDisplay.stories.tsx` - Dice rolling with animation
- [x] `stories/Game/ClockDisplay.stories.tsx` - FitD countdown/progress clocks
- [x] `stories/Game/CharacterCard.stories.tsx` - Character display
- [x] `stories/Game/TimeTracker.stories.tsx` - Time-of-day periods
- [x] `stories/Game/CombatStatus.stories.tsx` - Initiative order
- [x] `stories/Game/PositionSelector.stories.tsx` - Position/effect selection
- [x] `stories/Game/GMMovesSuggestion.stories.tsx` - GM moves matrix
- [x] `stories/Game/OutcomeDisplay.stories.tsx` - Full test result cards

### Phase 2 - Interrupt Forms (12 files) ✅

- [x] `stories/Interrupts/_mocks.ts` - Shared mock data and helpers
- [x] `stories/Interrupts/ConfirmationForm.stories.tsx`
- [x] `stories/Interrupts/SelectionForm.stories.tsx`
- [x] `stories/Interrupts/FreeTextForm.stories.tsx`
- [x] `stories/Interrupts/PlayerActionForm.stories.tsx`
- [x] `stories/Interrupts/CombatActionForm.stories.tsx`
- [x] `stories/Interrupts/RollTestForm.stories.tsx`
- [x] `stories/Interrupts/PositionEffectForm.stories.tsx`
- [x] `stories/Interrupts/PushRollForm.stories.tsx`
- [x] `stories/Interrupts/ResistConsequenceForm.stories.tsx`
- [x] `stories/Interrupts/InterruptRouter.stories.tsx`
- [x] `stories/Interrupts/InterruptOverlay.stories.tsx`

### Phase 3 - Views & Generate (8 files) ✅

- [x] `stories/Views/_decorators.tsx` - Mock data helpers
- [x] `stories/Views/GMView.stories.tsx`
- [x] `stories/Views/PlayerView.stories.tsx`
- [x] `stories/Views/SharedView.stories.tsx`
- [x] `stories/Views/ViewRouter.stories.tsx`
- [x] `stories/Generate/GenerateInput.stories.tsx`
- [x] `stories/Generate/GenerationProgress.stories.tsx`
- [x] `stories/Generate/SuggestionBadges.stories.tsx`

### Phase 4 - Low Priority Components (4 files) ✅

- [x] `stories/Fantasy/DialogueBox.stories.tsx`
- [x] `stories/Components/Input.stories.tsx`
- [x] `stories/Components/ScrollArea.stories.tsx`
- [x] `stories/Theme/ThemeSelector.stories.tsx`

**Remaining:**

- [ ] Install and configure Storybook in the project
- [ ] Add Storybook scripts to `apps/web/package.json`

## Technical Approach

### Story Conventions

```typescript
import type { Meta, StoryObj } from "@storybook/react";

const meta: Meta<typeof ComponentName> = {
  title: "Category/ComponentName",
  component: ComponentName,
  parameters: { layout: "centered" },
  argTypes: {
    variant: { control: "select", options: ["default", "compact"] },
  },
};
export default meta;
type Story = StoryObj<typeof ComponentName>;

export const Default: Story = {
  args: {
    /* defaults */
  },
};
```

### Mock Data Patterns

- `stories/Interrupts/_mocks.ts` - Shared interrupt mock data
- `stories/Views/_decorators.tsx` - Character, combat, time, clock mock data

### Context-Dependent Components

View components (GMView, PlayerView, SharedView) require GameStateContext. Stories simulate layouts using underlying components directly to avoid context dependencies.

## Key Files and Documentation

| File                                  | Purpose                                        |
| ------------------------------------- | ---------------------------------------------- |
| `stories/Game/*.stories.tsx`          | Core game UI component stories                 |
| `stories/Interrupts/_mocks.ts`        | Shared mock data for interrupt forms           |
| `stories/Views/_decorators.tsx`       | Mock character/combat/time data                |
| `stories/Views/_components.tsx`       | Shared React components (CharacterDetailPanel) |
| `apps/web/src/components/game/`       | Source game components                         |
| `apps/web/src/components/interrupts/` | Source interrupt components                    |
| `apps/web/src/components/views/`      | Source view components                         |

## Acceptance Criteria

- [x] All 35 planned components have story coverage
- [x] Stories follow consistent patterns with Meta/StoryObj
- [x] Mock data helpers created for complex components
- [x] Type checking passes (tsgo --noEmit)
- [ ] Storybook builds successfully
- [ ] Stories render correctly in Storybook UI
- [ ] All 5 theme variants work via Storybook toolbar

## Open Questions/Considerations

1. **Storybook Installation**: Storybook is not yet installed. Need to add:
   - `@storybook/react`, `@storybook/nextjs` (or `@storybook/react-vite`)
   - `.storybook/main.ts` and `.storybook/preview.ts` configuration
   - Scripts in `apps/web/package.json`

2. **Theme Integration**: ThemeSelector stories use simulated components because actual ThemeProvider isn't available in Storybook context. May need a decorator.

3. **Path Aliases**: Stories use relative imports (`../../apps/web/src/components/...`). May need Storybook path alias configuration to match `@/` imports.

4. **framer-motion**: Some components use framer-motion which may show "use client" warnings in Storybook - these are harmless.

## Next Steps

1. **Install Storybook**:

   ```bash
   cd apps/web
   npx storybook@latest init
   ```

2. **Configure Storybook** (`.storybook/main.ts`):

   ```typescript
   const config: StorybookConfig = {
     stories: ["../../stories/**/*.stories.@(js|jsx|ts|tsx)"],
     framework: "@storybook/nextjs",
     // Add path aliases matching tsconfig
   };
   ```

3. **Add Theme Decorator** (`.storybook/preview.ts`):

   ```typescript
   import { ThemeProvider } from "@mythxengine/mythx-theme";

   const preview: Preview = {
     decorators: [
       (Story) => (
         <ThemeProvider defaultTheme="fantasy">
           <Story />
         </ThemeProvider>
       ),
     ],
   };
   ```

4. **Add Scripts** (`apps/web/package.json`):

   ```json
   {
     "scripts": {
       "storybook": "storybook dev -p 6006",
       "build-storybook": "storybook build"
     }
   }
   ```

5. **Verify**: Run `pnpm storybook` and check all stories render

## Files Created This Session

```
stories/
├── Components/
│   ├── Input.stories.tsx
│   └── ScrollArea.stories.tsx
├── Fantasy/
│   └── DialogueBox.stories.tsx
├── Game/
│   ├── CharacterCard.stories.tsx
│   ├── ClockDisplay.stories.tsx
│   ├── CombatStatus.stories.tsx
│   ├── ConditionBadge.stories.tsx
│   ├── DiceDisplay.stories.tsx
│   ├── GMMovesSuggestion.stories.tsx
│   ├── OutcomeBadge.stories.tsx
│   ├── OutcomeDisplay.stories.tsx
│   ├── PositionSelector.stories.tsx
│   ├── StatusBars.stories.tsx
│   └── TimeTracker.stories.tsx
├── Generate/
│   ├── GenerateInput.stories.tsx
│   ├── GenerationProgress.stories.tsx
│   └── SuggestionBadges.stories.tsx
├── Interrupts/
│   ├── _mocks.ts
│   ├── CombatActionForm.stories.tsx
│   ├── ConfirmationForm.stories.tsx
│   ├── FreeTextForm.stories.tsx
│   ├── InterruptOverlay.stories.tsx
│   ├── InterruptRouter.stories.tsx
│   ├── PlayerActionForm.stories.tsx
│   ├── PositionEffectForm.stories.tsx
│   ├── PushRollForm.stories.tsx
│   ├── ResistConsequenceForm.stories.tsx
│   ├── RollTestForm.stories.tsx
│   └── SelectionForm.stories.tsx
├── Theme/
│   └── ThemeSelector.stories.tsx
└── Views/
    ├── _decorators.tsx
    ├── GMView.stories.tsx
    ├── PlayerView.stories.tsx
    ├── SharedView.stories.tsx
    └── ViewRouter.stories.tsx
```

**Total: 35 new story files + 2 mock/decorator files = 37 files**
