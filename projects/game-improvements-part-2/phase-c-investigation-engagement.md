# Phase C: Investigation & Engagement

## Overview

Add advanced tools for specific play modes: mystery/investigation tracking and engagement hook generation. These support the deeper Alexandrian techniques around hypothesis testing and player investment.

**Complexity:** High
**Estimated Scope:** 3 new tool files, new schemas
**Dependencies:** Phase A (leads), Phase B (scene framing)

---

## Components

### C1. Mystery/Investigation Mode

**Problem:** No hypothesis tracking, no null result handling, no evidence board. Critical for running mysteries per the Alexandrian guide.

**From GM Mastery 101:**
> "The core of mystery play is acquiring knowledge, but null results (investigating and finding nothing because a clue doesn't exist) are essential for hypothesis testing."

**New Schema:** `Investigation`

```typescript
const InvestigationSchema = z.object({
  id: z.string(),
  name: z.string(),                        // "The Merchant's Disappearance"
  status: z.enum(["active", "solved", "cold", "abandoned"]),

  // The truth (GM-only reference)
  truth: z.object({
    summary: z.string(),
    perpetrator: z.string().optional(),
    motive: z.string().optional(),
    method: z.string().optional(),
    keyFacts: z.array(z.string()),
  }),

  // Evidence board
  evidence: z.array(z.object({
    id: z.string(),
    description: z.string(),
    source: z.string(),                    // Where/how it was found
    discoveredAt: z.object({ day: z.number(), hour: z.number() }),
    connects: z.array(z.string()).optional(),  // Other evidence IDs
    interpretation: z.string().optional(),      // Player's read on it
    isRedHerring: z.boolean().optional(),       // GM flag
  })),

  // Player hypotheses
  hypotheses: z.array(z.object({
    id: z.string(),
    statement: z.string(),                 // "The butler did it"
    status: z.enum(["active", "confirmed", "refuted", "abandoned"]),
    supportingEvidence: z.array(z.string()),   // Evidence IDs
    contradictingEvidence: z.array(z.string()),
    tests: z.array(z.object({              // Ways to verify/refute
      description: z.string(),
      result: z.enum(["untested", "supports", "refutes", "inconclusive"]).optional(),
    })),
  })),

  // Null results tracked
  nullResults: z.array(z.object({
    search: z.string(),                    // What they looked for
    location: z.string().optional(),
    timestamp: z.object({ day: z.number(), hour: z.number() }),
    meaning: z.string(),                   // Why nothing was there (GM reference)
  })),

  // Remaining questions
  openQuestions: z.array(z.string()),

  // Related situations
  situationIds: z.array(z.string()),
});
```

**New Tools:**

| Tool | Purpose |
|------|---------|
| `start_investigation` | Begin tracking a mystery |
| `add_evidence` | Record discovered evidence |
| `add_hypothesis` | Record player theory |
| `test_hypothesis` | Check hypothesis against evidence/truth |
| `record_null_result` | Log a search that found nothing |
| `get_investigation_status` | Current board state |
| `suggest_next_steps` | What could players investigate next |

**File:** `packages/mcp-server/src/tools/investigation.ts`

```typescript
// Tool signatures
start_investigation(sessionId, {
  name: string,
  truth: { summary, perpetrator?, motive?, method?, keyFacts },
  situationIds?: string[],
})

add_evidence(sessionId, investigationId, {
  description: string,
  source: string,
  connects?: string[],       // Other evidence IDs
})

add_hypothesis(sessionId, investigationId, {
  statement: string,
  supportingEvidence?: string[],
})

test_hypothesis(sessionId, investigationId, hypothesisId, {
  test: string,              // What they did to test it
  result: "supports" | "refutes" | "inconclusive",
})

record_null_result(sessionId, investigationId, {
  search: string,
  location?: string,
  meaning: string,           // GM-only: why nothing was there
})

get_investigation_status(sessionId, investigationId)
// Returns: Full investigation with evidence, hypotheses, null results

suggest_next_steps(sessionId, investigationId)
// Returns: { leads: Lead[], questions: string[], tests: string[] }
```

**Null Result Guidance:**
From the Alexandrian: null results matter for hypothesis testing. The tool should:
- Track what was searched and where
- Store GM note on why nothing was found
- Help GM deliver null results meaningfully (not just "you find nothing")

---

### C2. Portable Clues System

**Problem:** Leads are situation-bound. The Lazy DM pattern suggests "secrets and clues" as portable facts that can be revealed anywhere.

**New Schema:** `PortableClue`

```typescript
const PortableClueSchema = z.object({
  id: z.string(),

  // The revelation
  information: z.string(),                 // What they learn
  significance: z.enum(["minor", "moderate", "major", "critical"]),

  // Flexibility
  suggestedSources: z.array(z.object({
    type: z.enum(["npc", "location", "document", "observation", "item"]),
    id: z.string().optional(),
    description: z.string(),
  })),

  // Restrictions
  prerequisites: z.object({
    requiredFlags: z.array(z.string()).optional(),
    requiredEvidence: z.array(z.string()).optional(),  // For investigation mode
    notBefore: z.object({ day: z.number(), hour: z.number() }).optional(),
  }).optional(),

  // Impact
  revealsLeadTo: z.string().optional(),    // Situation ID
  setsFlags: z.array(z.string()).optional(),

  // Tracking
  revealed: z.boolean(),
  revealedAt: z.object({ day: z.number(), hour: z.number() }).optional(),
  revealedVia: z.string().optional(),      // How it was actually revealed

  // GM notes
  gmNotes: z.string().optional(),
});
```

**New Tools:**

| Tool | Purpose |
|------|---------|
| `create_portable_clue` | Define a new portable clue |
| `get_unrevealed_clues` | List clues that haven't been discovered |
| `reveal_clue` | Mark clue as discovered |
| `suggest_clue_delivery` | How to naturally deliver a clue in current context |
| `import_leads_as_clues` | Convert situation leads to portable clues |

**File:** `packages/mcp-server/src/tools/portable-clues.ts`

```typescript
// Tool signatures
create_portable_clue(sessionId, {
  information: string,
  significance: "minor" | "moderate" | "major" | "critical",
  suggestedSources: Array<{ type, id?, description }>,
  prerequisites?: { ... },
  revealsLeadTo?: string,
  setsFlags?: string[],
})

get_unrevealed_clues(sessionId, filters?: {
  significance?: string,
  locationId?: string,      // Has this location as suggested source
  npcId?: string,           // Has this NPC as suggested source
})

reveal_clue(sessionId, clueId, {
  via: string,              // How it was actually revealed
})

suggest_clue_delivery(sessionId, clueId, {
  currentLocationId?: string,
  presentNpcIds?: string[],
  currentActivity?: string,
})
// Returns: Suggestions for naturally introducing this clue

import_leads_as_clues(sessionId, situationId)
// Converts situation's outgoing leads to portable clues
```

---

### C3. Engagement Hook Generator

**Problem:** "Make it treasure, make it personal, make it mystery" - but there's no tool support for these engagement encodings.

**From GM Mastery 101:**
> "Make lore 'stick' via: short bursts; plot integration; treasure; mystery; personal ties; physical handouts; repetition with variation."

**New Tools:**

| Tool | Purpose |
|------|---------|
| `personalize_content` | Connect content to PC backstory |
| `treasurify_information` | Package info as valuable discovery |
| `mystify_content` | Break content into revelations |
| `generate_engagement_hooks` | Suggest hooks for current situation |

**File:** `packages/mcp-server/src/tools/engagement.ts`

```typescript
// Tool signatures
personalize_content(sessionId, {
  content: string,           // The information/event to personalize
  characterId: string,       // PC to connect it to
})
// Returns: { connection: string, delivery: string, impact: string }
// Uses character's background, personality, flags

treasurify_information(sessionId, {
  information: string,       // Lore or plot point to make valuable
  context: string,           // Current situation
})
// Returns: { asItem: string, asDocument: string, asReward: string }
// Suggestions for packaging info as treasure

mystify_content(sessionId, {
  fullRevelation: string,    // Complete information
  fragmentCount: number,     // How many pieces to break it into
})
// Returns: { fragments: string[], suggestedOrder: number[], discoveryMethods: string[] }

generate_engagement_hooks(sessionId, {
  situationId?: string,
  locationId?: string,
  theme?: string,
})
// Returns: { hooks: Array<{ type: "personal"|"treasure"|"mystery"|"threat", description, delivery }> }
```

**Personalization Logic:**
1. Load character background, personality, flags
2. Find connections to content:
   - Shared locations (homeland, past travels)
   - Related NPCs (family, rivals, mentors)
   - Thematic links (fears, goals, values)
3. Suggest delivery that emphasizes connection

**Treasure Packaging:**
- As item: "An ancient journal containing..."
- As document: "A letter addressed to..."
- As reward: "The grateful NPC offers..."

---

## Implementation Order

1. **C2: Portable Clues** - Builds on leads, immediately useful
2. **C1: Investigation Mode** - Uses portable clues and leads
3. **C3: Engagement Hooks** - Enhances all other systems

---

## Files to Create/Modify

### New Files
| File | Purpose |
|------|---------|
| `packages/mcp-server/src/tools/investigation.ts` | Mystery tracking tools |
| `packages/mcp-server/src/tools/portable-clues.ts` | Flexible clue system |
| `packages/mcp-server/src/tools/engagement.ts` | Engagement hook tools |
| `packages/worlds/src/schema/investigation.ts` | Investigation schemas |
| `packages/worlds/src/schema/clues.ts` | Portable clue schemas |

### Modified Files
| File | Changes |
|------|---------|
| `packages/mcp-server/src/tools/index.ts` | Export new tools |
| `packages/mcp-server/src/state/manager.ts` | Add investigations, clues to session |
| `packages/worlds/src/index.ts` | Export new schemas |

---

## Verification

```bash
# Build
pnpm build

# Test
pnpm test

# Manual testing - Investigation
# 1. Start investigation with known truth
# 2. Add evidence pieces
# 3. Record player hypothesis
# 4. Test hypothesis against evidence
# 5. Record null result from failed search
# 6. Get investigation status with all data

# Manual testing - Portable Clues
# 1. Create portable clue with multiple suggested sources
# 2. Query unrevealed clues at a location
# 3. Get delivery suggestions for current context
# 4. Reveal clue and verify tracking

# Manual testing - Engagement
# 1. Take plot information and personalize for a PC
# 2. Treasurify the same information
# 3. Mystify into fragments
# 4. Generate engagement hooks for a situation
```

---

## Acceptance Criteria

### C1: Investigation Mode
- [ ] Investigations track evidence, hypotheses, null results
- [ ] `test_hypothesis` correctly evaluates against evidence
- [ ] Null results are recorded with GM meaning
- [ ] `suggest_next_steps` provides actionable options

### C2: Portable Clues
- [ ] Clues can have multiple suggested sources
- [ ] Prerequisites gate clue availability
- [ ] `suggest_clue_delivery` adapts to current context
- [ ] Can import leads from situations as portable clues

### C3: Engagement Hooks
- [ ] `personalize_content` finds backstory connections
- [ ] `treasurify_information` provides multiple formats
- [ ] `mystify_content` breaks info into meaningful fragments
- [ ] Generated hooks are actionable and varied

---

## Implementation Complete

**Date:** 2026-01-29

### Files Created

| File | Purpose |
|------|---------|
| `packages/mcp-server/src/tools/investigation.ts` | 8 investigation/mystery tools |
| `packages/mcp-server/src/tools/portable-clues.ts` | 5 portable clue tools |
| `packages/mcp-server/src/tools/engagement.ts` | 4 engagement hook tools |

### New Tools Summary

**Investigation Tools (8):**
- `start_investigation` - Begin tracking a mystery with truth, evidence, hypotheses
- `add_evidence` - Record discovered evidence with connections
- `add_hypothesis` - Record player theories about the mystery
- `test_hypothesis` - Check hypothesis against evidence (supports/refutes/inconclusive)
- `record_null_result` - Log searches that found nothing (critical for hypothesis testing)
- `get_investigation_status` - Full board view: evidence, hypotheses, null results
- `suggest_investigation_steps` - Actionable next steps based on current state
- `update_investigation_status` - Mark investigation solved, cold, or abandoned

**Portable Clue Tools (5):**
- `create_portable_clue` - Create flexible revelation with multiple discovery sources
- `get_unrevealed_clues` - Query available clues filtered by significance/location/NPC
- `reveal_clue` - Mark clue discovered, set flags, track delivery method
- `suggest_clue_delivery` - Context-aware suggestions for natural clue introduction
- `import_leads_as_clues` - Convert situation leads into portable format

**Engagement Tools (4):**
- `personalize_content` - Connect information to PC backstory themes
- `treasurify_information` - Package info as physical items, documents, or rewards
- `mystify_content` - Break complete revelation into fragments for discovery
- `generate_engagement_hooks` - Create varied hooks (personal/treasure/mystery/threat)

### Key Features

**Investigation Mode:**
- Evidence board with connections between pieces
- Hypothesis tracking with supporting/contradicting evidence
- Null result recording with GM-only meaning notes
- Three Clue Rule integrated into suggestions
- Scene type detection for appropriate discoveries

**Portable Clues:**
- Multiple suggested sources per clue (NPC, location, document, observation, item)
- Prerequisite checking (flags, evidence, time windows)
- Significance-based sorting (critical → minor)
- Import from existing situation leads

**Engagement Hooks:**
- Character theme analysis (family, revenge, guilt, faith, etc.)
- Tone-appropriate treasure suggestions
- Mystery fragmentation with WHO/WHAT/WHERE/WHEN/WHY/HOW patterns
- Four hook types: personal, treasure, mystery, threat
