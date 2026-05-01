# Reference Files

Key files from the comp projects to reference during implementation.

## rogue-borg (Primary Reference)

### State Management

| File                                                                                  | Purpose                               |
| ------------------------------------------------------------------------------------- | ------------------------------------- |
| `comps/rogue-borg/src/app/(frontend)/dashboard/context/GameStateContext.tsx`          | Session state with subscription model |
| `comps/rogue-borg/src/app/(frontend)/dashboard/context/EventBusContext.tsx`           | WebSocket wrapper with typed methods  |
| `comps/rogue-borg/src/app/(frontend)/dashboard/context/DialogContext.tsx`             | Dialog/modal queue with resolvers     |
| `comps/rogue-borg/src/app/(frontend)/dashboard/context/ForwardedInterruptContext.tsx` | Interrupt forwarding                  |
| `comps/rogue-borg/src/app/(frontend)/dashboard/hooks/useEventBus.ts`                  | WebSocket hook with reducer           |

### Game Components

| File                                                                                       | Purpose                         |
| ------------------------------------------------------------------------------------------ | ------------------------------- |
| `comps/rogue-borg/src/app/(frontend)/dashboard/components/shared/HPBar.tsx`                | Health bar with semantic colors |
| `comps/rogue-borg/src/app/(frontend)/dashboard/components/shared/DiceDisplay.tsx`          | Dice roll visualization         |
| `comps/rogue-borg/src/app/(frontend)/dashboard/components/shared/ConditionBadge.tsx`       | Status effect badges            |
| `comps/rogue-borg/src/app/(frontend)/dashboard/components/CombatStatus.tsx`                | Combat tracker display          |
| `comps/rogue-borg/src/app/(frontend)/dashboard/components/player/PlayerCharacterSheet.tsx` | Character sheet                 |

### Interrupt Forms

| File                                                                                        | Purpose                 |
| ------------------------------------------------------------------------------------------- | ----------------------- |
| `comps/rogue-borg/src/app/(frontend)/dashboard/config/interruptConfig.tsx`                  | Interrupt type registry |
| `comps/rogue-borg/src/app/(frontend)/dashboard/components/interrupts/RollTestForm.tsx`      | Dice roll form          |
| `comps/rogue-borg/src/app/(frontend)/dashboard/components/interrupts/DeclareStakesForm.tsx` | Stakes declaration      |
| `comps/rogue-borg/src/app/(frontend)/dashboard/components/interrupts/ProposeActionForm.tsx` | Player action input     |
| `comps/rogue-borg/src/app/(frontend)/dashboard/components/interrupts/CombatActionBar.tsx`   | Combat choices          |

### Styling

| File                                             | Purpose                               |
| ------------------------------------------------ | ------------------------------------- |
| `comps/rogue-borg/src/app/(frontend)/styles.css` | Semantic color system (CSS variables) |

### Views

| File                                                                            | Purpose          |
| ------------------------------------------------------------------------------- | ---------------- |
| `comps/rogue-borg/src/app/(frontend)/dashboard/components/views/GMView.tsx`     | GM interface     |
| `comps/rogue-borg/src/app/(frontend)/dashboard/components/views/PlayerView.tsx` | Player interface |
| `comps/rogue-borg/src/app/(frontend)/dashboard/components/views/SharedView.tsx` | Spectator view   |

## rabbit-hole.io (GM Tools Reference)

| File                                                                                                          | Purpose                    |
| ------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `comps/rabbit-hole.io/apps/rabbit-hole/app/gm/campaigns/[campaignId]/session/[sessionId]/GMSessionClient.tsx` | GM session interface       |
| `comps/rabbit-hole.io/apps/rabbit-hole/app/gm/worlds/[worldId]/worldbuilder/WorldbuilderClient.tsx`           | World builder UI           |
| `comps/rabbit-hole.io/handoffs/2026-01-24_GM_TOOL_PLATFORM_PIVOT.md`                                          | Architecture documentation |

### Key Patterns from rabbit-hole.io

- **Floating Toolbar**: Top-left toolbar for navigation and session controls
- **Action Queue**: GM approval workflow for player actions
- **Player Panel**: Real-time HP tracking with color-coded bars
- **Yjs Integration**: Real-time collaborative state sync

## content-creation (LangGraph UI Reference)

| File                                                                            | Purpose                         |
| ------------------------------------------------------------------------------- | ------------------------------- |
| `comps/content-creation/apps/web/src/app/solo/[sessionId]/solo-game-client.tsx` | Solo game interface             |
| `comps/content-creation/PRD.md`                                                 | Full architecture documentation |

### Key Patterns from content-creation

- **ConversationTurn Format**: Structured chat messages with speaker types
- **Tension Meter**: 0-10 scale visualization
- **Party Sidebar**: Character cards with HP and status
- **Scene Framing**: Scene goal and beat tracking

## Current apps/web Files to Modify

| File                                                                       | Modification                          |
| -------------------------------------------------------------------------- | ------------------------------------- |
| `apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/page.tsx` | Add context providers, enhance layout |
| `apps/web/src/app/globals.css`                                             | Add semantic color variables          |
| `apps/web/src/hooks/useEventBus.ts`                                        | Add interrupt handling                |
| `apps/web/src/components/chat-interface.tsx`                               | Integrate with new contexts           |

## Quick Access Commands

```bash
# View rogue-borg context files
ls comps/rogue-borg/src/app/\(frontend\)/dashboard/context/

# View rogue-borg shared components
ls comps/rogue-borg/src/app/\(frontend\)/dashboard/components/shared/

# View rogue-borg interrupt forms
ls comps/rogue-borg/src/app/\(frontend\)/dashboard/components/interrupts/

# View color system
cat comps/rogue-borg/src/app/\(frontend\)/styles.css | head -100

# View interrupt config
cat comps/rogue-borg/src/app/\(frontend\)/dashboard/config/interruptConfig.tsx
```

## Type Definitions to Import

From `@mythxengine/types`:

- `SessionState`
- `CharacterSnapshot`
- `CombatSnapshot`
- `GameSnapshot`

From rogue-borg (adapt as needed):

- `PendingInterrupt`
- `InterruptType`
- `ChatMessage`
- `EventBusAction`
