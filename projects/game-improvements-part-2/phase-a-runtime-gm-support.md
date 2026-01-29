# Phase A: Runtime GM Support

## Overview

Add core runtime tools that help the GM during active play. These bridge the gap between excellent prep-time generation and in-session decision-making.

**Complexity:** Medium
**Estimated Scope:** 4 new tool files, schema extensions
**Dependencies:** Existing session tools, WorldSituation schema

---

## Components

### A1. Situation Clock Runtime Tools

**Problem:** SituationClock schema exists but there are no tools to manage clocks during play. Deadlines exist but clocks are more nuanced (stages, doom progression, consequences).

**New Tools:**

| Tool | Purpose |
|------|---------|
| `start_situation_clock` | Activate a clock from a situation |
| `tick_clock` | Advance a clock by one stage |
| `get_active_clocks` | List all running clocks with status |
| `pause_clock` / `resume_clock` | Suspend/resume clock progression |
| `check_clock_triggers` | Evaluate if any time-based triggers have fired |

**Schema Changes:**
- Add `activeClocks` array to session state
- Track `startedAt`, `currentStage`, `paused` at runtime

**File:** `packages/mcp-server/src/tools/clocks.ts`

```typescript
// Tool signatures
start_situation_clock(sessionId, situationId, clockId?)
tick_clock(sessionId, clockId)
get_active_clocks(sessionId)
pause_clock(sessionId, clockId)
resume_clock(sessionId, clockId)
check_clock_triggers(sessionId) // Returns clocks that have triggered based on game time
```

**Integration with Time:**
- `advance_time` should optionally check clock triggers
- Time-based clock stages compare against current game time
- Event-based stages require manual triggering or flag checks

---

### A2. Lead/Clue Discovery Tools

**Problem:** Leads exist in situations but there's no runtime support for finding available leads or nudging stuck players.

**New Tools:**

| Tool | Purpose |
|------|---------|
| `get_available_leads` | List leads discoverable from current context |
| `reveal_lead` | Mark a lead as discovered, record in session |
| `search_leads` | Find leads by location, NPC, or method |
| `get_discovered_leads` | List all leads players have found |
| `suggest_lead_opportunity` | GM helper: suggest how to surface a lead naturally |

**Schema Changes:**
- Add `discoveredLeads` array to session state
- Track discovery timestamp and method

**File:** `packages/mcp-server/src/tools/leads.ts`

```typescript
// Tool signatures
get_available_leads(sessionId, filters?: { locationId?, npcId?, prominence? })
reveal_lead(sessionId, leadId, discoveryMethod, discoveryContext?)
search_leads(sessionId, query) // Free-text search across lead information
get_discovered_leads(sessionId)
suggest_lead_opportunity(sessionId, targetSituationId) // Returns ways to surface leads to this situation
```

**Three Clue Rule Support:**
- `suggest_lead_opportunity` should return multiple paths to important situations
- Warn if a situation has < 3 discoverable entry points remaining

---

### A3. GM Context Tool

**Problem:** The action-resolution.md prompt has excellent guidance but isn't accessible during play. The GM has to manually recall principles.

**New Tool:**

| Tool | Purpose |
|------|---------|
| `get_gm_guidance` | Context-aware GM advice for current situation |

**Guidance Types:**
- `stuck` - Players seem stuck; suggest leads, scene cuts, NPC interventions
- `resolution` - How to resolve a specific action (references action-resolution.md)
- `pacing` - Scene is dragging; suggest cuts or escalation
- `tone` - Remind GM of current tone and how to maintain it
- `npc` - Quick NPC portrayal guidance for a specific NPC

**File:** `packages/mcp-server/src/tools/gm-guidance.ts`

```typescript
// Tool signature
get_gm_guidance(sessionId, type: "stuck" | "resolution" | "pacing" | "tone" | "npc", context?: {
  action?: string,       // For resolution
  npcId?: string,        // For npc
  sceneDescription?: string // For pacing
})
```

**Response Structure:**
```typescript
{
  guidance: string,           // Main advice
  principles: string[],       // Relevant Alexandrian principles
  suggestions: string[],      // Concrete actions GM can take
  tools: string[],            // MCP tools that might help
  worldContext?: string       // Relevant world/situation info
}
```

---

### A4. Relationship Tracker

**Problem:** The GM prompt says "Track how players treated them" for NPCs, but there's no structured way to do this.

**New Schema:** `NPCRelationship`

```typescript
const NPCRelationshipSchema = z.object({
  npcId: z.string(),

  // Attitude toward party (or specific character)
  attitude: z.enum(["hostile", "unfriendly", "neutral", "friendly", "allied"]),

  // Optional: per-character attitudes
  characterAttitudes: z.record(z.string(), z.enum([
    "hostile", "unfriendly", "neutral", "friendly", "allied"
  ])).optional(),

  // Interaction history
  history: z.array(z.object({
    timestamp: z.object({ day: z.number(), hour: z.number(), minute: z.number() }),
    interaction: z.string(),
    impact: z.enum(["very_negative", "negative", "neutral", "positive", "very_positive"]),
  })),

  // Current state
  knows: z.array(z.string()),        // What NPC knows about party
  owes: z.array(z.string()),         // Favors/debts
  fears: z.array(z.string()),        // What NPC fears from party
  wants: z.array(z.string()),        // What NPC wants from party
});
```

**New Tools:**

| Tool | Purpose |
|------|---------|
| `get_relationship` | Get NPC's current attitude and history |
| `update_relationship` | Record an interaction and attitude change |
| `list_relationships` | All tracked NPC relationships |
| `get_npc_disposition` | Quick check: how does this NPC feel about party? |

**File:** `packages/mcp-server/src/tools/relationships.ts`

```typescript
// Tool signatures
get_relationship(sessionId, npcId)
update_relationship(sessionId, npcId, {
  interaction: string,
  impact: "very_negative" | "negative" | "neutral" | "positive" | "very_positive",
  attitudeChange?: "hostile" | "unfriendly" | "neutral" | "friendly" | "allied",
  addKnows?: string[],
  addOwes?: string[],
  addFears?: string[],
  addWants?: string[],
})
list_relationships(sessionId)
get_npc_disposition(sessionId, npcId) // Returns attitude + summary
```

**Integration:**
- Store relationships in session state
- Optionally auto-create relationship when NPC is first interacted with
- Link to character flags for cross-referencing

---

## Implementation Order

1. **A1: Clocks** - Foundation for time pressure mechanics
2. **A4: Relationships** - Independent, high value for RP
3. **A2: Leads** - Depends on situations being loaded
4. **A3: GM Guidance** - Ties everything together

---

## Files to Create/Modify

### New Files
| File | Purpose |
|------|---------|
| `packages/mcp-server/src/tools/clocks.ts` | Clock runtime tools |
| `packages/mcp-server/src/tools/leads.ts` | Lead discovery tools |
| `packages/mcp-server/src/tools/gm-guidance.ts` | Context-aware GM advice |
| `packages/mcp-server/src/tools/relationships.ts` | NPC relationship tracking |

### Modified Files
| File | Changes |
|------|---------|
| `packages/mcp-server/src/tools/index.ts` | Export new tools |
| `packages/mcp-server/src/state/manager.ts` | Add clocks, leads, relationships to session state |
| `packages/mcp-server/src/tools/time.ts` | Optionally integrate clock trigger checks |

---

## Verification

```bash
# Build all packages
pnpm build

# Run tests
pnpm test

# Manual testing sequence
# 1. Create session with a world pack containing situations
# 2. Start a clock from a situation
# 3. Advance time and check triggers
# 4. Query available leads
# 5. Reveal a lead and verify tracking
# 6. Create NPC relationship and update it
# 7. Get GM guidance for a stuck situation
```

---

## Acceptance Criteria

### A1: Clocks
- [ ] Can start a clock from any situation with a clock defined
- [ ] Clocks track current stage and started time
- [ ] `check_clock_triggers` correctly identifies fired stages
- [ ] Clock consequences can set flags

### A2: Leads
- [ ] Can query leads by location, NPC, or prominence
- [ ] Revealed leads are tracked in session state
- [ ] `suggest_lead_opportunity` returns multiple paths

### A3: GM Guidance
- [ ] Guidance responses include actionable suggestions
- [ ] "stuck" type suggests available leads and interventions
- [ ] "resolution" type references fail-forward principles

### A4: Relationships
- [ ] Relationships persist across session saves
- [ ] History tracks all interactions with timestamps
- [ ] Attitude changes are recorded with context

---

## Implementation Complete

**Date:** 2026-01-29

### Files Created

| File | Purpose |
|------|---------|
| `packages/types/src/session/index.ts` | Added `ActiveClock`, `DiscoveredLead`, `NPCRelationship` types |
| `packages/mcp-server/src/tools/clocks.ts` | 6 clock tools: start, tick, get, pause, resume, check_triggers |
| `packages/mcp-server/src/tools/leads.ts` | 5 lead tools: get_available, reveal, search, get_discovered, suggest_opportunity |
| `packages/mcp-server/src/tools/relationships.ts` | 5 relationship tools: get, initialize, update, list, get_disposition |
| `packages/mcp-server/src/tools/gm-guidance.ts` | 1 guidance tool with 5 modes: stuck, resolution, pacing, tone, npc |

### New Tools Summary

**Clock Tools (6):**
- `start_situation_clock` - Activate a clock from a situation
- `tick_clock` - Manually advance a clock to next stage
- `get_active_clocks` - List all running clocks with status
- `pause_clock` - Suspend clock progression
- `resume_clock` - Resume a paused clock
- `check_clock_triggers` - Check if time-based triggers have fired

**Lead Tools (5):**
- `get_available_leads` - List leads available for discovery (with filters)
- `reveal_lead` - Mark a lead as discovered
- `search_leads` - Search leads by keyword
- `get_discovered_leads` - List all discovered leads
- `suggest_lead_opportunity` - Suggest ways to surface leads (Three Clue Rule support)

**Relationship Tools (5):**
- `get_relationship` - Get NPC's attitude and history
- `initialize_relationship` - Start tracking an NPC relationship
- `update_relationship` - Record interaction and update attitude
- `list_relationships` - List all tracked relationships
- `get_npc_disposition` - Quick attitude check

**GM Guidance Tool (1 tool, 5 modes):**
- `get_gm_guidance` with types:
  - `stuck` - Suggestions when players are stuck (Three Clue Rule)
  - `resolution` - Action resolution guidance (fail forward)
  - `pacing` - Scene framing and pacing advice
  - `tone` - Tone-specific do's and don'ts
  - `npc` - NPC portrayal guidance based on relationship

### Session State Extensions

Added to `SessionState`:
- `activeClocks?: ActiveClock[]` - Running situation clocks
- `discoveredLeads?: DiscoveredLead[]` - Leads players have found
- `relationships?: Record<string, NPCRelationship>` - NPC relationship tracking
