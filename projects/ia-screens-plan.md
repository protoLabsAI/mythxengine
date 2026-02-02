# Information Architecture & Screens Plan

**Date**: 2026-02-02
**Status**: Planning
**Scope**: Engine overhaul UI integration across apps

---

## Current Architecture Summary

### Two Applications

| App | Location | Purpose | Status |
|-----|----------|---------|--------|
| `mythxengine/apps/web` | This repo | Core RPG engine, world generation | Legacy/Deprecated |
| `rabbit-hole/apps/rabbit-hole` | External | Production multi-game platform | Primary |

### Game Systems

| System | Pattern | Features |
|--------|---------|----------|
| **Atlas** | Campaign-hierarchical | Modes (locker/travel/combat/poi), pressure tracks, slot inventory |
| **Paranoia** | Flat session-based | 3-surface, clearance-gated, secret societies, tribunals |
| **Generic** (to be added) | Session-based | Engine overhaul mechanics (stress, position/effect, outcomes) |

### 3-Surface Architecture (All Systems)

```
┌─────────────────────────────────────────────────────────────────┐
│                        GAME SESSION                              │
├─────────────────┬─────────────────┬─────────────────────────────┤
│   GM VIEW       │  PLAYER VIEW    │      SHARED VIEW            │
│   (Private)     │  (Personal)     │      (Public/Projector)     │
├─────────────────┼─────────────────┼─────────────────────────────┤
│ Full state      │ Own character   │ Public state only           │
│ All secrets     │ Own secrets     │ No secrets                  │
│ All controls    │ Action controls │ Read-only                   │
│ GM moves        │ Push/Resist     │ Outcome animations          │
│ Position/Effect │ Stress display  │ Combat status               │
│ Treason/Meta    │ Party HP only   │ Timer/clock displays        │
└─────────────────┴─────────────────┴─────────────────────────────┘
```

---

## Engine Overhaul Components

### New Mechanics to Surface

| Mechanic | GM Needs | Player Needs | Shared Needs |
|----------|----------|--------------|--------------|
| **Three-tier Outcomes** | See all outcomes + GM moves | See own outcomes | See public outcomes with animation |
| **Position/Effect** | Set before roll | See framing for own rolls | Not shown (internal) |
| **Stress** | View all, adjust any | View own, push/resist | Not shown (private) |
| **GM Moves** | Suggestions on failure/partial | Not shown | Not shown |
| **Trauma** | Track all players | See own trauma | Not shown |

### Components Built (in `apps/web/src/components/game/`)

| Component | Purpose | Ready? |
|-----------|---------|--------|
| `StressBar` | Display/interact with stress | ✅ |
| `OutcomeBadge` | Show outcome type | ✅ |
| `PositionBadge`, `EffectBadge` | Show position/effect | ✅ |
| `PositionSelector`, `EffectSelector` | GM sets framing | ✅ |
| `GMMovesSuggestion` | Show GM moves for failures | ✅ |
| `OutcomeDisplay` | Full outcome card | ✅ |

### Interrupt Forms Built (in `apps/web/src/components/interrupts/forms/`)

| Form | Purpose | Ready? |
|------|---------|--------|
| `PushRollForm` | Player pushes a roll | ✅ |
| `ResistConsequenceForm` | Player resists consequence | ✅ |
| `PositionEffectForm` | GM frames an action | ✅ |

---

## Screen Inventory

### Current Screens (per game system)

#### Atlas Screens
| Route | Screen | Purpose |
|-------|--------|---------|
| `/gm/campaigns/[cid]/session/[sid]` | GM Session | Full combat/travel/poi management |
| `/player/[sid]` | Player Session | Character-focused play |
| `/shared/[sid]` | Shared Display | Projector view |

#### Paranoia Screens
| Route | Screen | Purpose |
|-------|--------|---------|
| `/gm/paranoia/[sid]` | Paranoia GM | Friend Computer control |
| `/player/paranoia/[sid]` | Paranoia Player | Troubleshooter interface |
| `/shared/paranoia/[sid]` | Paranoia Shared | Public display + tribunals |

#### Web App Screens (Legacy)
| Route | Screen | Purpose |
|-------|--------|---------|
| `/` | Landing | World selector |
| `/generate` | World Generation | Create worlds |
| `/world/[wid]` | World Detail | Session list |
| `/world/[wid]/session/[sid]` | Session | Unified game view |

---

## Proposed IA Changes

### Option A: Extend Existing Views

Add engine overhaul components to existing GM/Player/Shared views.

**Pros:** Minimal route changes, reuses existing infrastructure
**Cons:** May bloat existing views, harder to test in isolation

### Option B: Generic Game System Route

Add a new `/generic/` or `/rpg/` system alongside Atlas and Paranoia.

```
/gm/rpg/[sessionId]          → Generic GM View with full engine mechanics
/player/rpg/[sessionId]      → Generic Player View
/shared/rpg/[sessionId]      → Generic Shared View
```

**Pros:** Clean separation, can evolve independently
**Cons:** More routes to maintain

### Option C: Feature Flags per Session

Session metadata includes `features: { stress: true, positionEffect: true }` to enable mechanics.

**Pros:** Most flexible, works with any system
**Cons:** Complex conditional rendering

---

## Recommended Approach: Option A + C Hybrid

1. **Extend existing ViewRouter** in `apps/web` to conditionally render stress/outcome components
2. **Use session config** to toggle features per game system
3. **Keep interrupt forms universal** - they work via InterruptContext regardless of view

### Implementation Phases

#### Phase 1: Core Component Integration (apps/web)

Update existing views to include new components:

**GMView additions:**
- Stress overview panel (all players)
- Position/Effect setter (GM tool)
- GM Moves panel (context-aware)
- Outcome display in roll results

**PlayerView additions:**
- Personal stress bar (prominent)
- Push/Resist buttons (when applicable)
- Outcome badge on roll results

**SharedView additions:**
- Public outcome animations
- Combat status with turn indicator
- No stress/secrets visible

#### Phase 2: Feature Toggle System

```typescript
interface SessionFeatures {
  stress: boolean;           // Enable stress mechanics
  positionEffect: boolean;   // Enable FitD framing
  threeTierOutcomes: boolean; // Enable partial success
  gmMoves: boolean;          // Show GM move suggestions
}

// In session state
meta: {
  systemSlug: "atlas" | "paranoia" | "generic",
  features: SessionFeatures,
}
```

#### Phase 3: Rabbit-hole Integration

Port components to `rabbit-hole/apps/rabbit-hole` and integrate with Atlas/Paranoia.

---

## Screen-by-Screen Component Placement

### GM View (apps/web)

```
┌────────────────────────────────────────────────────────────────────┐
│ Header: Time | Connection Status                                   │
├─────────────────────────┬──────────────────────────────────────────┤
│ LEFT SIDEBAR (w-72)     │ MAIN CONTENT                             │
│                         │                                          │
│ ┌─────────────────────┐ │ ┌──────────────────────────────────────┐ │
│ │ GM View Label       │ │ │ Chat / Narrative                     │ │
│ ├─────────────────────┤ │ │                                      │ │
│ │ Time Tracker        │ │ │ [Outcome cards appear here on rolls] │ │
│ ├─────────────────────┤ │ │                                      │ │
│ │ Combat Status       │ │ │                                      │ │
│ │ (if active)         │ │ │                                      │ │
│ ├─────────────────────┤ │ └──────────────────────────────────────┘ │
│ │ Players Panel       │ │                                          │
│ │ ┌─────────────────┐ │ │ ┌──────────────────────────────────────┐ │
│ │ │ Character Card  │ │ │ │ GM Tools Panel (collapsible)         │ │
│ │ │ + StressBar     │ │ │ │ ┌──────────────┐ ┌────────────────┐  │ │
│ │ │ + HP            │ │ │ │ │ Position/    │ │ Quick Actions  │  │ │
│ │ │ + Conditions    │ │ │ │ │ Effect       │ │ - Add Stress   │  │ │
│ │ └─────────────────┘ │ │ │ │ Selector     │ │ - Tick Clock   │  │ │
│ │ (repeat per player) │ │ │ └──────────────┘ └────────────────┘  │ │
│ ├─────────────────────┤ │ │                                      │ │
│ │ NPCs (if any)       │ │ │ ┌──────────────────────────────────┐ │ │
│ ├─────────────────────┤ │ │ │ GM Moves Suggestion Panel        │ │ │
│ │ Clocks              │ │ │ │ (context-aware, shows after      │ │ │
│ │ ┌─────────────────┐ │ │ │ │  failure/partial outcomes)       │ │ │
│ │ │ ClockDisplay    │ │ │ │ └──────────────────────────────────┘ │ │
│ │ └─────────────────┘ │ │ └──────────────────────────────────────┘ │
│ └─────────────────────┘ │                                          │
│                         │                                          │
│ ┌─────────────────────┐ │                                          │
│ │ GM Controls Footer  │ │                                          │
│ └─────────────────────┘ │                                          │
└─────────────────────────┴──────────────────────────────────────────┘
```

### Player View (apps/web)

```
┌────────────────────────────────────────────────────────────────────┐
│ Header: Time (compact) | Connection                                │
├─────────────────────────┬──────────────────────────────────────────┤
│ LEFT SIDEBAR (w-64)     │ MAIN CONTENT                             │
│                         │                                          │
│ ┌─────────────────────┐ │ ┌──────────────────────────────────────┐ │
│ │ Combat Status       │ │ │ Chat / Narrative                     │ │
│ │ (compact, if active)│ │ │                                      │ │
│ ├─────────────────────┤ │ │ [Outcome cards for own rolls]        │ │
│ │ MY CHARACTER        │ │ │                                      │ │
│ │ ┌─────────────────┐ │ │ │ ┌──────────────────────────────────┐ │ │
│ │ │ Name + Turn?    │ │ │ │ │ [PushRollForm overlay when      │ │ │
│ │ │ HP Bar          │ │ │ │ │  agent requests push decision]  │ │ │
│ │ │ ────────────────│ │ │ │ └──────────────────────────────────┘ │ │
│ │ │ STRESS BAR      │◄│ │ │                                      │ │
│ │ │ [●●●○○○○○○] 3/9 │ │ │ │ ┌──────────────────────────────────┐ │ │
│ │ │ ────────────────│ │ │ │ │ [ResistConsequenceForm overlay  │ │ │
│ │ │ Conditions      │ │ │ │ │  when consequence offered]      │ │ │
│ │ │ Trauma (if any) │ │ │ │ └──────────────────────────────────┘ │ │
│ │ └─────────────────┘ │ │ │                                      │ │
│ ├─────────────────────┤ │ └──────────────────────────────────────┘ │
│ │ PARTY (limited)     │ │                                          │
│ │ ┌─────────────────┐ │ │                                          │
│ │ │ Ally Name       │ │ │                                          │
│ │ │ HP Bar (mini)   │ │ │                                          │
│ │ │ (no stress!)    │ │ │                                          │
│ │ └─────────────────┘ │ │                                          │
│ └─────────────────────┘ │                                          │
└─────────────────────────┴──────────────────────────────────────────┘

Key: Stress bar is PROMINENT for player (they manage it)
     Party members show HP only (stress is private)
```

### Shared View (apps/web)

```
┌────────────────────────────────────────────────────────────────────┐
│                      SHARED DISPLAY (Projector)                    │
├─────────────────────────┬──────────────────────────────────────────┤
│ LEFT PANEL (w-80)       │ MAIN PANEL                               │
│                         │                                          │
│ ┌─────────────────────┐ │ ┌──────────────────────────────────────┐ │
│ │ TIME (detailed)     │ │ │ NARRATIVE / STORY FEED               │ │
│ │ Day 3, 14:32        │ │ │                                      │ │
│ │ [☀️ Afternoon]      │ │ │ [Recent narrative text]              │ │
│ ├─────────────────────┤ │ │                                      │ │
│ │ COMBAT STATUS       │ │ │ ┌──────────────────────────────────┐ │ │
│ │ (if active)         │ │ │ │ OUTCOME ANIMATION AREA           │ │ │
│ │ Round 3 / Turn: Vex │ │ │ │                                  │ │ │
│ │ Initiative Order... │ │ │ │ [OutcomeDisplay with large       │ │ │
│ ├─────────────────────┤ │ │ │  animation for public rolls]     │ │ │
│ │ HEROES              │ │ │ │                                  │ │ │
│ │ ┌─────────────────┐ │ │ │ │ ┌────────────────────────────┐  │ │ │
│ │ │ Character Card  │ │ │ │ │ │  PARTIAL SUCCESS!         │  │ │ │
│ │ │ HP Bar          │ │ │ │ │ │  ◐ 12 vs 15 (-3)          │  │ │ │
│ │ │ (no stress!)    │ │ │ │ │ └────────────────────────────┘  │ │ │
│ │ │ Conditions      │ │ │ │ │                                  │ │ │
│ │ └─────────────────┘ │ │ │ └──────────────────────────────────┘ │ │
│ │ (repeat per hero)   │ │ │                                      │ │
│ ├─────────────────────┤ │ │ [No stress shown - private]          │ │
│ │ OTHER CHARACTERS    │ │ │ [No GM moves shown - GM only]        │ │
│ │ (compact)           │ │ │ [No position/effect - internal]      │ │
│ ├─────────────────────┤ │ │                                      │ │
│ │ CLOCKS              │ │ └──────────────────────────────────────┘ │
│ │ ┌─────────────────┐ │ │                                          │
│ │ │ [●●●●○○] Guard  │ │ │                                          │
│ │ │ [●●○○○○] Ritual │ │ │                                          │
│ │ └─────────────────┘ │ │                                          │
│ └─────────────────────┘ │                                          │
│                         │                                          │
│ ┌─────────────────────┐ │                                          │
│ │ 🟢 Live | Shared    │ │                                          │
│ └─────────────────────┘ │                                          │
└─────────────────────────┴──────────────────────────────────────────┘

Key: No stress, no secrets, no GM tools
     Public outcomes with celebratory animations
     Great for streaming/spectating
```

---

## Interrupt Flow Diagrams

### Push Roll Flow

```
Agent detects partial/failure outcome
          │
          ▼
   ┌──────────────────┐
   │ INTERRUPT_REQUEST │
   │ type: PUSH_ROLL   │
   │ context: {        │
   │   currentOutcome  │
   │   originalRoll    │
   │   currentStress   │
   │   pushCost        │
   │ }                 │
   └──────────────────┘
          │
          ▼
   ┌──────────────────┐
   │ InterruptOverlay  │
   │ renders           │
   │ PushRollForm      │
   └──────────────────┘
          │
    ┌─────┴─────┐
    ▼           ▼
[Accept]    [Push It!]
    │           │
    │           ▼
    │    Roll bonus dice
    │    Apply stress
    │    Calculate new outcome
    │           │
    └─────┬─────┘
          ▼
   ┌──────────────────┐
   │ INTERRUPT_RESPONSE│
   │ {                 │
   │   pushed: bool    │
   │   newOutcome      │
   │   stressSpent     │
   │ }                 │
   └──────────────────┘
          │
          ▼
   Agent continues with outcome
```

### GM Position/Effect Flow

```
Player declares action
          │
          ▼
   ┌──────────────────┐
   │ INTERRUPT_REQUEST │
   │ type: SET_POS_EFF │
   │ context: {        │
   │   action: string  │
   │   characterName   │
   │   suggested...    │
   │ }                 │
   └──────────────────┘
          │
          ▼
   ┌──────────────────┐
   │ InterruptOverlay  │
   │ renders           │
   │ PositionEffectForm│
   │ (GM VIEW ONLY)    │
   └──────────────────┘
          │
          ▼
   GM selects position + effect
          │
          ▼
   ┌──────────────────┐
   │ INTERRUPT_RESPONSE│
   │ {                 │
   │   position        │
   │   effect          │
   │ }                 │
   └──────────────────┘
          │
          ▼
   Agent proceeds to ROLL_TEST
   with position/effect attached
```

---

## Next Steps

1. [ ] **Review and approve this IA plan**
2. [ ] **Update GMView** to include stress panel + position/effect setter
3. [ ] **Update PlayerView** to include prominent stress bar
4. [ ] **Update SharedView** to show public outcome animations
5. [ ] **Add feature flags** to session metadata
6. [ ] **Test interrupt flow** end-to-end
7. [ ] **Port to rabbit-hole app** for Atlas/Paranoia integration

---

## Open Questions

1. **Should stress be visible to other players?**
   - Option A: Completely private (current plan)
   - Option B: Show count only (no interaction)
   - Option C: Show to party members

2. **Position/Effect timing:**
   - Option A: GM sets before every roll (full FitD)
   - Option B: GM sets only when requested (lighter touch)
   - Option C: Default to risky/standard, GM overrides when needed

3. **Outcome display duration:**
   - How long should outcome cards stay visible?
   - Auto-dismiss or require acknowledgment?

4. **Shared view animations:**
   - Full outcome cards or just badges?
   - Sound effects for criticals?
