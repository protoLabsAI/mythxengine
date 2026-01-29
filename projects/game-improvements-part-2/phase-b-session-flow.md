# Phase B: Session Flow

## Overview

Add tools that help with session pacing and on-demand content generation. These support the GM in maintaining momentum and creating engaging encounters.

**Complexity:** Medium
**Estimated Scope:** 2 new tool files
**Dependencies:** Phase A (clocks), existing monster/encounter schemas

---

## Components

### B1. Scene Framing Helper

**Problem:** The Alexandrian emphasizes "cut to the next meaningful choice" but there's no tool support for identifying when to cut or what to cut to.

**From GM Mastery 101:**
> "Identify current PC intention, decide whether anything interrupts it, and then cut to the next meaningful choice."

**New Tools:**

| Tool | Purpose |
|------|---------|
| `analyze_scene` | Evaluate current scene for pacing issues |
| `suggest_scene_cut` | Recommend how to transition to next meaningful moment |
| `frame_scene` | Generate opening description for a new scene |

**File:** `packages/mcp-server/src/tools/scene-framing.ts`

```typescript
// Tool signatures
analyze_scene(sessionId, {
  currentActivity: string,     // What's happening now
  playerEnergy: "high" | "medium" | "low",  // GM's read on engagement
  minutesInScene: number,      // How long has this been going
})
// Returns: { pacing: "good" | "dragging" | "rushed", suggestions: string[] }

suggest_scene_cut(sessionId, {
  currentLocation: string,
  partyIntention: string,      // Where are they trying to go / what are they doing
  includeInterruptions: boolean,
})
// Returns: { cutTo: string, transition: string, meaningfulChoice: string }

frame_scene(sessionId, {
  locationId: string,
  timeOfDay?: string,
  mood?: string,
  focusOn?: string[],          // Elements to emphasize
})
// Returns: { description: string, sensoryDetails: string[], promptForPlayers: string }
```

**Scene Analysis Heuristics:**
- Scene dragging if > 15 mins with no meaningful choices
- Scene rushed if < 2 mins and stakes weren't addressed
- Low player energy + dragging = strong cut signal
- Combat scenes exempt from dragging detection

**Integration:**
- Can reference active clocks for urgency
- Can check discovered leads for available threads
- Uses tone from session/world for framing

---

### B2. Encounter Builder

**Problem:** World packs have monsters and encounter templates, but there's no on-demand encounter generation for improvisation.

**From GM Mastery 101:**
> "Build a toolkit of people, places, defenses, capabilities, and information you can deploy flexibly."

**New Tools:**

| Tool | Purpose |
|------|---------|
| `generate_encounter` | Create an encounter matching parameters |
| `scale_encounter` | Adjust difficulty of existing encounter |
| `get_encounter_suggestions` | List encounters that fit current situation |

**File:** `packages/mcp-server/src/tools/encounters.ts`

```typescript
// Tool signatures
generate_encounter(sessionId, {
  difficulty: "easy" | "medium" | "hard" | "deadly",
  type: "combat" | "social" | "puzzle" | "environmental",
  locationId?: string,           // Use location-appropriate monsters
  theme?: string,                // e.g., "ambush", "negotiation", "chase"
  partyLevel?: number,           // For scaling
  includeMonsterIds?: string[],  // Force specific monsters
  excludeMonsterIds?: string[],  // Avoid these
})
// Returns: WorldEncounter with monsters, setup, tactics

scale_encounter(sessionId, encounterId, {
  targetDifficulty: "easy" | "medium" | "hard" | "deadly",
  method: "add_monsters" | "remove_monsters" | "adjust_hp" | "add_minions",
})
// Returns: Modified encounter

get_encounter_suggestions(sessionId, {
  locationId?: string,
  situationId?: string,          // Get encounters related to a situation
  mood?: string,
  limit?: number,
})
// Returns: Array of encounter summaries that fit context
```

**Encounter Generation Logic:**

1. **Monster Selection:**
   - Filter by location biome/type if provided
   - Match theme to monster tags (e.g., "ambush" → monsters with stealth)
   - Balance threat tiers (minions + standard + elite)

2. **Difficulty Scaling:**
   - Easy: Party should win without resource expenditure
   - Medium: Party wins but uses some resources
   - Hard: Real risk, significant resource cost
   - Deadly: Character death possible

3. **Encounter Context:**
   - Setup: How encounter begins
   - Tactics: How enemies behave
   - Escape routes: How it can end non-lethally
   - Treasure/clues: What's found after

**Schema for Generated Encounter:**

```typescript
const GeneratedEncounterSchema = z.object({
  id: z.string(),
  name: z.string(),
  difficulty: z.enum(["easy", "medium", "hard", "deadly"]),
  type: z.enum(["combat", "social", "puzzle", "environmental"]),

  // Combatants
  monsters: z.array(z.object({
    monsterId: z.string(),
    count: z.number(),
    notes: z.string().optional(),
  })),

  // Narrative
  setup: z.string(),              // How it starts
  environment: z.string(),        // Terrain, lighting, hazards
  tactics: z.string(),            // Enemy behavior
  escalation: z.string().optional(), // If fight goes long

  // Outcomes
  victory: z.object({
    description: z.string(),
    loot: z.array(z.string()),
    clues: z.array(z.string()).optional(),
  }),
  defeat: z.object({
    description: z.string(),
    consequences: z.array(z.string()),
  }),
  escape: z.object({
    how: z.string(),
    consequences: z.array(z.string()),
  }).optional(),

  // Connections
  locationId: z.string().optional(),
  situationId: z.string().optional(),
  leadIds: z.array(z.string()).optional(),
});
```

---

## Implementation Order

1. **B2: Encounter Builder** - Independent, immediately useful
2. **B1: Scene Framing** - Benefits from clock/lead integration

---

## Files to Create/Modify

### New Files
| File | Purpose |
|------|---------|
| `packages/mcp-server/src/tools/scene-framing.ts` | Scene analysis and framing tools |
| `packages/mcp-server/src/tools/encounters.ts` | Encounter generation tools |

### Modified Files
| File | Changes |
|------|---------|
| `packages/mcp-server/src/tools/index.ts` | Export new tools |
| `packages/worlds/src/schema/world.ts` | Add GeneratedEncounter schema if needed |

---

## Verification

```bash
# Build
pnpm build

# Test
pnpm test

# Manual testing
# 1. Load session with world pack containing monsters
# 2. Generate encounter with difficulty "medium" at a location
# 3. Verify monster selection is appropriate
# 4. Scale encounter up to "hard"
# 5. Analyze a scene that's been going 20+ minutes
# 6. Get scene cut suggestion
# 7. Frame a new scene at a different location
```

---

## Acceptance Criteria

### B1: Scene Framing
- [ ] `analyze_scene` correctly identifies dragging scenes
- [ ] `suggest_scene_cut` provides meaningful transition options
- [ ] `frame_scene` generates tone-appropriate descriptions
- [ ] Integrates with active clocks for urgency

### B2: Encounter Builder
- [ ] `generate_encounter` produces balanced encounters
- [ ] Monster selection respects location and theme
- [ ] `scale_encounter` adjusts difficulty appropriately
- [ ] Generated encounters include narrative context (setup, tactics)
- [ ] Encounters can link to situations and leads

---

## Implementation Complete

**Date:** 2026-01-29

### Files Created

| File | Purpose |
|------|---------|
| `packages/mcp-server/src/tools/scene-framing.ts` | 3 scene framing tools |
| `packages/mcp-server/src/tools/encounters.ts` | 3 encounter tools |

### New Tools Summary

**Scene Framing Tools (3):**
- `analyze_scene` - Evaluate current scene for pacing issues (dragging/rushed)
- `suggest_scene_cut` - Recommend transitions to next meaningful choice
- `frame_scene` - Generate opening description for a new scene

**Encounter Tools (3):**
- `generate_encounter` - Create encounters with difficulty/type/theme parameters
- `scale_encounter` - Adjust difficulty of existing encounters
- `get_encounter_suggestions` - List encounters fitting current context

### Key Features

**Scene Analysis:**
- Detects scene types (combat, investigation, conversation, travel)
- Different thresholds for different scene types
- Player energy factored into pacing assessment
- Integrates with active clocks for urgency
- Specific suggestions based on scene type and energy level

**Encounter Generation:**
- Threat-based balancing using monster tiers (minion/standard/elite/boss)
- Theme filtering for thematic encounters
- Location-aware monster selection
- Generated setups and tactics
- Victory/defeat/escape outcomes included

**Pacing Support:**
- "Cut to meaningful choice" philosophy embedded
- Scene type detection for appropriate thresholds
- Interruption suggestions including clock events
- Lead hooks for available story threads
