# Reference Files

Key files from the codebase to consult during implementation.

---

## Game Components (apps/web)

### Already Built Components

| File | Purpose |
|------|---------|
| `apps/web/src/components/game/StressBar.tsx` | 9-segment FitD-style stress tracker |
| `apps/web/src/components/game/OutcomeBadge.tsx` | Outcome type badges with animations |
| `apps/web/src/components/game/PositionSelector.tsx` | GM tools for position/effect |
| `apps/web/src/components/game/GMMovesSuggestion.tsx` | GM move suggestions |
| `apps/web/src/components/game/OutcomeDisplay.tsx` | Full outcome card display |
| `apps/web/src/components/game/HPBar.tsx` | Health bar component |
| `apps/web/src/components/game/CharacterCard.tsx` | Character display card |
| `apps/web/src/components/game/DiceDisplay.tsx` | Dice roll visualization |
| `apps/web/src/components/game/CombatStatus.tsx` | Combat tracker display |
| `apps/web/src/components/game/index.ts` | Export index for game components |

### Interrupt Forms

| File | Purpose |
|------|---------|
| `apps/web/src/components/interrupts/forms/PushRollForm.tsx` | Push roll decision |
| `apps/web/src/components/interrupts/forms/ResistConsequenceForm.tsx` | Resist consequence decision |
| `apps/web/src/components/interrupts/forms/PositionEffectForm.tsx` | GM position/effect setting |
| `apps/web/src/components/interrupts/forms/RollTestForm.tsx` | Roll test request form |
| `apps/web/src/components/interrupts/InterruptRouter.tsx` | Interrupt type routing |
| `apps/web/src/components/interrupts/index.ts` | Interrupt exports |

### Views

| File | Purpose |
|------|---------|
| `apps/web/src/components/views/GMView.tsx` | GM screen layout |
| `apps/web/src/components/views/PlayerView.tsx` | Player screen layout |
| `apps/web/src/components/views/SharedView.tsx` | Shared/spectator layout |
| `apps/web/src/components/views/ViewRouter.tsx` | Role-based view routing |

### Contexts

| File | Purpose |
|------|---------|
| `apps/web/src/contexts/GameStateContext.tsx` | Game state management |
| `apps/web/src/contexts/EventBusContext.tsx` | Event subscription |
| `apps/web/src/contexts/DialogContext.tsx` | Dialog management |
| `apps/web/src/contexts/InterruptContext.tsx` | Interrupt handling |

---

## Motion Components (mythx-theme)

### Core Animation

| File | Purpose |
|------|---------|
| `packages/mythx-theme/src/motion/core/PixelMotion.tsx` | Base animation wrapper |
| `packages/mythx-theme/src/motion/core/pixel-utils.ts` | createPixelTransition, snapAnimationTarget |
| `packages/mythx-theme/src/motion/core/pixel-easing.ts` | pixelEasing presets (retro2, retro4, retro8) |

### Existing Components

| File | Purpose |
|------|---------|
| `packages/mythx-theme/src/motion/components/PixelCard.tsx` | Card with hover/select animations |
| `packages/mythx-theme/src/motion/components/PixelButton.tsx` | Button variants pattern |
| `packages/mythx-theme/src/motion/components/PixelDialog.tsx` | Entry/exit animation patterns |
| `packages/mythx-theme/src/motion/components/PixelStatusBar.tsx` | Fill animation, segment bar |

### Hooks

| File | Purpose |
|------|---------|
| `packages/mythx-theme/src/motion/hooks/usePixelAnimation.ts` | Imperative animation control |
| `packages/mythx-theme/src/motion/hooks/usePixelSpring.ts` | Spring physics with pixel constraints |
| `packages/mythx-theme/src/motion/hooks/useReducedMotion.ts` | Accessibility check |

---

## Type Definitions

### From @rpg-mcp/types

| Type | Purpose |
|------|---------|
| `SessionState` | Full session data |
| `Character` | Character data |
| `TestOutcome` | Roll test result |
| `Position` | "controlled" \| "risky" \| "desperate" |
| `EffectLevel` | "limited" \| "standard" \| "great" |
| `OutcomeType` | Five-tier outcome |
| `StressTracker` | Stress state |

### From @rpg-mcp/mythx-theme

| Type | Purpose |
|------|---------|
| `PixelMotionProps` | Animation wrapper props |
| `PixelButtonProps` | Button props |

---

## Event System

| File | Purpose |
|------|---------|
| `packages/tools/src/events/types.ts` | Event types and channels |
| `packages/tools/src/events/index.ts` | EventTypes, Channels exports |

### Key Event Types

```typescript
EventTypes.TEST_RESOLVED      // Roll outcome
EventTypes.STRESS_CHANGED     // Stress update
EventTypes.COMBAT_STATE_CHANGED
EventTypes.CHARACTER_UPDATED
EventTypes.CLOCK_TICKED
```

### Channel Patterns

```typescript
Channels.session(sessionId)    // Session-wide events
Channels.dice(sessionId)       // Dice roll events
Channels.combat(sessionId)     // Combat events
Channels.character(characterId) // Character events
```

---

## Storybook Reference

| File | Purpose |
|------|---------|
| `stories/Motion/Overview.mdx` | Motion module documentation |
| `stories/paranoia/` | Genre-specific component stories |
| `stories/atlas/` | Atlas UI stories |

### Story Patterns

```tsx
// Component story structure
export default {
  title: "Game/ComponentName",
  component: ComponentName,
  parameters: {
    layout: "centered",
  },
};

export const Default: Story = {
  args: {
    // default props
  },
};

export const Variants: Story = {
  render: () => (
    <div className="flex gap-4">
      <ComponentName variant="a" />
      <ComponentName variant="b" />
    </div>
  ),
};
```

---

## Quick Access Commands

```bash
# View existing game components
cat apps/web/src/components/game/index.ts

# View interrupt context types
cat apps/web/src/contexts/InterruptContext.tsx

# View view router pattern
cat apps/web/src/components/views/ViewRouter.tsx

# View PixelMotion props
cat packages/mythx-theme/src/motion/core/PixelMotion.tsx

# Check existing session page
cat apps/web/src/app/\(frontend\)/world/\[worldId\]/session/\[sessionId\]/page.tsx
```

---

## Files to Create (Implementation)

| File | Purpose |
|------|---------|
| `apps/web/src/app/(frontend)/play/[sessionId]/page.tsx` | New session route |
| `apps/web/src/app/(frontend)/solo/[sessionId]/page.tsx` | Solo mode route |
| `apps/web/src/components/game/OutcomePanel.tsx` | Fixed panel for outcomes |
| `apps/web/src/components/game/GMToolsPanel.tsx` | GM controls panel |
| `apps/web/src/components/game/ControlModeSelector.tsx` | AI mode toggle |
| `apps/web/src/components/game/AISuggestionsPanel.tsx` | AI suggestions |
| `apps/web/src/components/views/SoloView.tsx` | Solo mode layout |
| `apps/web/src/components/game/AIPartyMemberCard.tsx` | AI party display |
| `apps/web/src/components/game/SituationPanel.tsx` | Current status |
| `apps/web/src/components/game/ActionInput.tsx` | Player action entry |

---

## Files to Modify (Integration)

| File | Change |
|------|--------|
| `apps/web/src/components/views/GMView.tsx` | Add right sidebar |
| `apps/web/src/components/views/PlayerView.tsx` | Add right sidebar |
| `apps/web/src/components/views/SharedView.tsx` | Minimal shell |
| `apps/web/src/components/game/CharacterCard.tsx` | Add stress prop |
| `apps/web/src/components/game/index.ts` | Export new components |
