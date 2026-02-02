# Event-to-UI Mapping

Maps event types from the EventBus to UI components that should react to them. This ensures GlyphKit components are ready for event-driven integration.

## Event Flow Architecture

```
┌─────────────┐     Event        ┌─────────────┐     WebSocket     ┌─────────────┐
│  MCP Tools  │────────────────▶│  EventBus   │─────────────────▶│  Frontend   │
│  (Backend)  │                  │  (Server)   │                   │  (React)    │
└─────────────┘                  └─────────────┘                   └─────────────┘
                                        │
                                        ▼
                                 ┌─────────────┐
                                 │  Channel    │
                                 │  Routing    │
                                 └─────────────┘
                                        │
                    ┌───────────────────┼───────────────────┐
                    ▼                   ▼                   ▼
             session:id:dice    session:id:combat   session:id:state
```

## Channel → UI Component Mapping

### `session:{id}:dice` Channel

| Event Type | UI Component | Animation | Description |
|------------|--------------|-----------|-------------|
| `DICE_ROLLED` | `DiceDisplay` | Roll animation | Show dice result with optional crit/fumble effects |
| `TEST_RESOLVED` | `DiceDisplay` + `HPBar` | Success/fail flash | Show roll vs DR, update any affected stats |
| `CUSTOM_TEST_RESOLVED` | `DiceDisplay` | Custom animation | Show specialized test result |

**GlyphKit Ready:**
- [ ] `PixelStatusBar` with animated fill for skill checks
- [ ] Dice roll variants in motion system (bounce, tumble)
- [ ] Success/failure flash variants (green glow, red shake)

### `session:{id}:combat` Channel

| Event Type | UI Component | Animation | Description |
|------------|--------------|-----------|-------------|
| `COMBAT_STARTED` | `CombatStatus` | Scale-in, danger glow | Show combat tracker with turn order |
| `COMBAT_ENDED` | `CombatStatus` | Fade out | Remove combat tracker |
| `TURN_ADVANCED` | `CombatStatus` | Highlight shift | Move highlight to current combatant |
| `DAMAGE_DEALT` | `HPBar` + `CharacterCard` | Damage flash | Red flash on target, HP bar animation |
| `DAMAGE_TAKEN` | `HPBar` + `CharacterCard` | Damage flash | Same as DAMAGE_DEALT |
| `CONDITION_APPLIED` | `ConditionBadge` | Badge pop-in | Add condition with animation |
| `CONDITION_REMOVED` | `ConditionBadge` | Badge fade | Remove condition with animation |

**GlyphKit Ready:**
- [x] `PixelStatusBar` with damage/heal variants
- [ ] Combat tracker container with turn highlight animation
- [ ] Condition badge pop-in/out animations
- [ ] Screen shake variant for critical hits

### `session:{id}:state` Channel

| Event Type | UI Component | Animation | Description |
|------------|--------------|-----------|-------------|
| `SESSION_UPDATED` | Various | Depends on field | General state refresh |
| `TIME_ADVANCED` | `TimeTracker` | Clock tick | Update time display |
| `DEADLINE_ADDED` | `TimeTracker` | Alert pulse | Show new deadline |
| `DEADLINE_EXPIRED` | `TimeTracker` | Warning flash | Deadline triggered |
| `SCENE_ENTERED` | Chat/Narrative | Scene transition | Narrative block with scene description |

**GlyphKit Ready:**
- [ ] Time tracker component with clock animation
- [ ] Deadline countdown animation
- [ ] Scene transition variants (fade, wipe, pixelate)

### `session:{id}:character` Channel

| Event Type | UI Component | Animation | Description |
|------------|--------------|-----------|-------------|
| `CHARACTER_CREATED` | `CharacterCard` | Slide in | New character in sidebar |
| `CHARACTER_UPDATED` | `CharacterCard` + `HPBar` | Stat pulse | Refresh character display |
| `CHARACTER_DELETED` | `CharacterCard` | Fade out | Remove from sidebar |
| `CHARACTER_DEFEATED` | `CharacterCard` | Death animation | Skull icon, gray out |

**GlyphKit Ready:**
- [x] Card hover/select animations
- [ ] Character defeat animation (grayscale fade, skull)
- [ ] Stat change pulse effect

### `session:{id}:gm` Channel

| Event Type | UI Component | Animation | Description |
|------------|--------------|-----------|-------------|
| `CLOCK_STARTED` | `ClocksPanel` | Clock appear | New situation clock |
| `CLOCK_TICKED` | `ClocksPanel` | Segment fill | Progress clock forward |
| `CLOCK_PAUSED` | `ClocksPanel` | Dim effect | Visual pause indicator |
| `LEAD_REVEALED` | `LeadsPanel` | Clue sparkle | Discovery animation |
| `RELATIONSHIP_UPDATED` | `NPCPanel` | Disposition shift | NPC attitude indicator |

**GlyphKit Ready:**
- [ ] Clock segment fill animation
- [ ] Lead/clue sparkle effect (use fantasy sparkleVariants)
- [ ] NPC disposition indicator animation

### `session:{id}:agent` Channel

| Event Type | UI Component | Animation | Description |
|------------|--------------|-----------|-------------|
| `AGENT_THINKING` | `ChatInterface` | Typing indicator | Show agent is processing |
| `INTERRUPT_REQUEST` | `InterruptOverlay` | Modal slide/scale | Show player input form |
| `INTERRUPT_RESOLVED` | `InterruptOverlay` | Modal close | Hide form, continue game |

**GlyphKit Ready:**
- [x] Dialog slide/scale animations (PixelDialog)
- [ ] Typing indicator animation (blink cursor)
- [ ] Agent thinking overlay effect

## Interrupt Types → Form Components

| Interrupt Type | Form Component | Entry Animation | Border Color |
|----------------|----------------|-----------------|--------------|
| `PROPOSE_ACTION` | `PlayerActionForm` | slideTop | info |
| `CHOOSE_COMBAT_ACTION` | `CombatActionForm` | scale | danger/error |
| `ROLL_TEST` | `RollTestForm` | slideTop | warning |
| `CONFIRMATION` | `ConfirmationForm` | scale | info |
| `SELECTION` | `SelectionForm` | slideBottom | info |
| `DEATH_CHOICE` | `DeathChoiceForm` | scale + shake | danger/error |
| `LOOT_GAIN` | `LootForm` | slideRight | warning (gold) |

**GlyphKit Ready:**
- [x] PixelDialog with all slide/scale variants
- [ ] InterruptFormWrapper with semantic border colors
- [ ] Form-specific entry animations

## Genre-Specific Event Animations

Different themes should use genre-appropriate animations for the same events:

| Event | Fantasy | Sci-Fi | Paranoia | Horror | Dungeon |
|-------|---------|--------|----------|--------|---------|
| Critical Hit | Sword sparkle | Energy burst | Violation shake | Blood splatter | Torch flare |
| Death | Chest close | Hologram fade | Termination | Shadow creep | Stone rumble |
| New Item | Sparkle | Data stream | Form popup | Decay effect | Loot drop |
| Alert | Magic glow | Neon pulse | Computer eye | Heartbeat | Torch flicker |

**GlyphKit Ready:**
- [x] Genre-specific variant presets in motion/variants/genre/
- [ ] Event-to-variant mapping utility

## Required GlyphKit Additions

### Motion Variants to Add

```typescript
// Status effect variants
export const statusEffectVariants = {
  apply: { scale: [0, 1.2, 1], opacity: [0, 1] },
  remove: { scale: [1, 0.8, 0], opacity: [1, 0] },
  pulse: { scale: [1, 1.1, 1], transition: { repeat: Infinity } },
};

// Combat variants
export const combatVariants = {
  damageFlash: { backgroundColor: ['transparent', 'rgba(255,0,0,0.3)', 'transparent'] },
  healFlash: { backgroundColor: ['transparent', 'rgba(0,255,0,0.3)', 'transparent'] },
  turnHighlight: { boxShadow: ['0 0 0 transparent', '0 0 20px var(--accent)', '0 0 0 transparent'] },
};

// Scene transition variants
export const sceneTransitionVariants = {
  fadeIn: { opacity: [0, 1] },
  wipeLeft: { x: ['-100%', '0%'] },
  pixelate: { filter: ['blur(10px)', 'blur(0px)'] },
};
```

### Components to Create

1. **EventListener Hook** - Subscribe to channels and trigger animations
   ```typescript
   const useEventListener = (channel: string, handler: (event: BusEvent) => void) => {
     // Subscribe via EventBusContext
     // Call handler with animation triggers
   };
   ```

2. **AnimatedStatChange** - Wrapper for any stat that shows delta
   ```typescript
   <AnimatedStatChange value={hp} previousValue={previousHp}>
     {({ value, delta }) => <HPBar current={value} max={maxHp} />}
   </AnimatedStatChange>
   ```

3. **EventToast** - Brief notification for events
   ```typescript
   <EventToast event={event} variant={getVariantForEvent(event.type)} />
   ```

## Integration Checklist

When integrating GlyphKit with the event system:

- [ ] Create EventBusContext provider that wraps the app
- [ ] Add useEventSubscription hook for channel subscriptions
- [ ] Map event types to animation triggers in components
- [ ] Create event-to-animation utility for genre-specific mappings
- [ ] Test with mock events in Storybook (no WebSocket needed)
- [ ] Add event timing to animation presets (fast for frequent, slow for dramatic)

## Storybook Testing (No WebSocket)

For testing event-driven UI without the full backend:

```typescript
// In stories, mock the EventBusContext
const MockEventBusProvider = ({ children, events }) => {
  const [lastEvent, setLastEvent] = useState(null);

  // Simulate events from controls
  const triggerEvent = (type, payload) => {
    setLastEvent({ type, payload, timestamp: Date.now() });
  };

  return (
    <EventBusContext.Provider value={{ lastEvent, triggerEvent }}>
      {children}
    </EventBusContext.Provider>
  );
};

// Story with event triggers
export const WithEvents: Story = {
  decorators: [
    (Story) => (
      <MockEventBusProvider>
        <Story />
      </MockEventBusProvider>
    ),
  ],
  play: async ({ canvasElement }) => {
    // Trigger mock events to test animations
    await userEvent.click(canvas.getByText('Trigger Damage'));
  },
};
```

## Priority Order

1. **Combat events** - Most visually impactful, high frequency
2. **Interrupt system** - Critical for player interaction
3. **State updates** - Foundation for reactive UI
4. **GM tools** - Secondary priority, GM-only views
5. **Scene transitions** - Polish, can use simple fades initially
