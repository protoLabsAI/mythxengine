# World Generation Pipeline Optimization

**Date**: 2026-03-21
**Status**: Proposal
**Related**: `packages/tools/src/generation/`, `packages/tools/src/worldpack/`

---

## Overview

Analysis of the world generation process based on building "The Ashen Kingdoms" world pack. The current pipeline takes 25-30 minutes for a medium world and suffers from save failures, sequential bottlenecks, agent overhead, and cross-reference coherence problems. This document proposes optimizations across speed, richness, architecture, and creative features.

## Current Pipeline

### Phases & Timing

| Phase     | Content                                | Parallelism       | Wall-Clock                     |
| --------- | -------------------------------------- | ----------------- | ------------------------------ |
| 1         | World seed                             | Sequential        | ~30s                           |
| 2         | Archetypes, Monsters, Items, Locations | 4 parallel agents | ~687s (bottleneck: monsters)   |
| 3         | NPCs, Encounters, Narrative            | 3 parallel agents | ~725s (bottleneck: encounters) |
| 4         | Situations, Arcs                       | Sequential        | ~1494s                         |
| 5         | Assemble + Validate                    | Sequential        | ~30s                           |
| **Total** |                                        |                   | **~25-30 min**                 |

### Output Size (The Ashen Kingdoms)

4 archetypes, 6 locations, 10 monsters, 15 items, 5 NPCs, 10 encounters, 4 situations, 2 arcs, narrative block.

### Tool Call Pattern Per Content Type

```
generate_<type>  -->  returns prompt text  -->  agent executes prompt (LLM)  -->  save_generation_result
      1 call              agent overhead                  1 call                       1 call
```

3 tool calls per content type. 9 content types = 27 tool calls minimum, plus retries.

---

## Problem Statement

### P0 -- Save Failures & Duplicates

`save_generation_result` frequently throws "data argument" errors from the manifest file writer. The data is actually persisted, but the error causes agents to retry, which:

- Doubles generation time for affected content types
- Creates duplicate entries (e.g., 30 items instead of 15)
- Assembly does not deduplicate

### P0 -- Sequential Waterfall

Situations require NPCs + locations. Arcs require situations. This creates a strict waterfall where phases 3 and 4 cannot overlap, adding ~20 minutes of sequential time.

### P1 -- Agent Overhead

Each content-generator subagent incurs ~30s of startup and context-loading cost. With 7+ agents per build, that is ~3.5 minutes lost to scaffolding alone.

### P1 -- Prompt Round-Trips

The generate tool returns a prompt for the agent to execute externally, then the agent saves the result. This 3-call pattern could be collapsed to 1 call if the tool executed the LLM prompt internally.

### P1 -- Cross-Reference Coherence

Parallel generators cannot reference each other's entity IDs. Observed problems:

- Archetypes invent item IDs that do not match actual generated items
- Locations use descriptive connection strings instead of entity IDs
- Monsters reference locations that may not exist
- No shared ID registry across generators

### P2 -- No Progress Feedback

Users see nothing until agents complete. No intermediate status, no streaming, no progress events.

### P2 -- Missing Content Types

The schema supports conditions (status effects) and factions (political groups), but the generator produces neither.

### P2 -- Thin Narrative

Narrative output is limited to opening scenes, hooks, conflicts, and resolution patterns. No session-by-session pacing guide or act structure.

---

## Section 1: Speed Optimization

### 1.1 Fix Save Failures (P0, Size: S)

Diagnose and fix the "data argument" error in `save_generation_result`. This is the single highest-ROI fix -- eliminating retries alone could cut 30-40% of wall-clock time for affected content types.

- Investigate the manifest file writer for race conditions (parallel saves to the same manifest)
- Add file-level locking or queue writes through a single writer
- Add deduplication logic to assembly: match on entity name + type, keep latest

### 1.2 ID Pre-Allocation (P0, Size: M)

Assign entity IDs before generation so all generators can cross-reference from the start.

```
Phase 0: Pre-allocate IDs
  - 4 archetype IDs: arch-001..004
  - 6 location IDs: loc-001..006
  - 10 monster IDs: mon-001..010
  - 15 item IDs: item-001..015
  - 5 NPC IDs: npc-001..005

Phase 1+: Each generator receives the full ID manifest
  - Archetypes can reference item-003, item-007 as starting equipment
  - Locations can reference loc-002 as a connection target
  - Monsters can reference loc-004 as a habitat
```

This eliminates the coherence problem and enables fuller parallelism since generators no longer need to wait for each other's output.

### 1.3 Direct LLM Execution (P1, Size: L)

Replace the 3-call pattern (generate -> execute -> save) with a single tool call that handles the full cycle internally.

Current flow:

```
Agent calls generate_monsters  -->  gets prompt text back
Agent sends prompt to LLM      -->  gets content back
Agent calls save_generation_result  -->  saves content
```

Proposed flow:

```
Agent calls generate_monsters(execute=true)  -->  tool runs LLM + saves internally
```

This requires the tools layer to have LLM access, which means injecting an LLM client into the tool context. For the LangGraph transport this is natural (the agent already has a model). For MCP, this would require configuration of an API key.

### 1.4 Batch Generation (P1, Size: M)

Combine related content into fewer, larger prompts to reduce overhead and improve coherence.

| Current          | Proposed Batch                     | Benefit                             |
| ---------------- | ---------------------------------- | ----------------------------------- |
| Archetypes alone | Archetypes + starting items        | IDs match, no invented references   |
| Monsters alone   | Monsters + conditions they inflict | Conditions generated automatically  |
| Locations alone  | Locations + sub-locations          | Nested structure from the start     |
| NPCs alone       | NPCs + faction memberships         | Factions emerge from NPC generation |

### 1.5 Flatten the Waterfall (P1, Size: M)

With ID pre-allocation (1.2), situations no longer need to wait for NPCs and locations to finish. The dependency graph becomes:

```
Current:
  seed --> [archetypes, monsters, items, locations] --> [npcs, encounters, narrative] --> situations --> arcs

Proposed:
  seed --> ID pre-allocation --> [archetypes, monsters, items, locations, npcs, encounters, narrative, situations] --> arcs
```

This collapses phases 2-4 into a single parallel phase, saving ~15 minutes.

Arcs still depend on situations, but if situation IDs are pre-allocated, even arcs can start in parallel with a "placeholder situation summary" that gets filled in later.

### 1.6 Reduce Agent Count (P1, Size: M)

Replace the agent-per-content-type pattern with 2-3 larger agents:

- **Structure Agent**: Seed, archetypes, locations, items (world skeleton)
- **Population Agent**: Monsters, NPCs, encounters, conditions, factions (world inhabitants)
- **Narrative Agent**: Narrative, situations, arcs (story structure)

Fewer agents = less startup overhead, better cross-content coherence within each agent.

### 1.7 Streaming Saves (P2, Size: M)

Save content incrementally as it is generated rather than waiting for the full content type to complete. Each entity (individual monster, individual location) is saved as soon as it is ready.

### 1.8 Generation Events (P2, Size: S)

Emit events during generation for real-time UI progress:

- `generation:phase_started` -- phase name, expected content types
- `generation:content_saved` -- entity type, ID, name
- `generation:phase_completed` -- phase name, duration, entity count
- `generation:error` -- content type, error message, will-retry flag

### Speed Optimization Summary

| Optimization         | Priority | Size | Estimated Time Savings           |
| -------------------- | -------- | ---- | -------------------------------- |
| Fix save failures    | P0       | S    | 5-10 min (eliminates retries)    |
| ID pre-allocation    | P0       | M    | Enables 1.5                      |
| Direct LLM execution | P1       | L    | 2-3 min (eliminates round-trips) |
| Batch generation     | P1       | M    | 3-5 min (fewer prompts)          |
| Flatten waterfall    | P1       | M    | 10-15 min (full parallelism)     |
| Reduce agent count   | P1       | M    | 2-3 min (less startup overhead)  |
| Streaming saves      | P2       | M    | Perceived speed improvement      |
| Generation events    | P2       | S    | UX improvement only              |

**Target**: Reduce wall-clock from 25-30 min to 5-8 min for a medium world.

---

## Section 2: Richness & Scope

### 2.1 Conditions Generation (P1, Size: M)

Generate status effects tied to monsters and environments. The schema already supports conditions but the generator skips them.

Examples for The Ashen Kingdoms:

- **Ash-Sickness** -- accumulated exposure to volcanic ash, progressive debuff
- **Divine Burn** -- holy damage over time from temple guardians
- **Blightrot** -- infection from undead contact, spreads if untreated
- **Frostbite** -- environmental hazard in mountain passes

Implementation: Add a `generate_conditions` tool or batch conditions with monster generation (see 1.4).

### 2.2 Factions Generation (P1, Size: M)

Generate formal faction objects with relationships, resources, goals, and territory. Currently, factions are implied by NPCs and narrative but never formalized.

Each faction should include:

- Name, description, goals, resources
- Relationship scores to other factions (-100 to +100)
- Territory (location IDs)
- Key members (NPC IDs)
- Clock: faction agenda progress (ties into situation clocks)

### 2.3 Sub-Locations (P2, Size: M)

Support nested locations -- rooms within buildings, districts within cities, floors within dungeons.

Current: Locations are flat. "The Ashen Citadel" is a single entity.
Proposed: "The Ashen Citadel" contains "Throne Room", "Dungeon", "Armory" as child locations, each with their own encounters and NPCs.

### 2.4 Monster Ecology (P2, Size: S)

Define relationships between monsters: spawning chains, pack hierarchies, predator-prey dynamics.

- Blightmother spawns Ash Shamblers
- Ember Wolves hunt in packs, flee from Fire Drakes
- Corrupted Treants are Blightrot-infected normal Treants

This enriches encounter design and gives GMs emergent narrative hooks.

### 2.5 NPC Relationship Webs (P2, Size: S)

Auto-generate relationship graphs during NPC generation. Each NPC gets a `relationships` array:

```
{ targetId: "npc-003", type: "rival", intensity: 0.7, reason: "Competing for guild leadership" }
```

### 2.6 Encounter Chains (P2, Size: M)

Sequences of encounters that form mini-adventures. A chain has a trigger, 3-5 linked encounters, and a resolution.

Example: "The Blighted Caravan" -- merchant caravan attacked by Ash Shamblers (combat) -> survivors tell of Blightmother sighting (social) -> track Blightmother to lair (exploration) -> confront Blightmother (boss combat).

### 2.7 Random Tables (P2, Size: S)

Generate rollable tables per location:

- Loot tables (d20)
- Rumor tables (d10)
- Random encounter tables (d12)
- Weather/environment tables (d6)

These are the bread and butter of sandbox play.

---

## Section 3: Creative Ideas

### 3.1 Seed Variation (P2, Size: S)

Generate 3 seed variants from the same prompt. Present summaries to the user and let them pick or combine.

```
Prompt: "A volcanic kingdom where gods walk among mortals"

Variant A: The Ashen Kingdoms -- political intrigue, dying gods
Variant B: Caldera of the Divine -- active volcanism, god-wars
Variant C: The Smoldering Accord -- post-war, uneasy peace between mortals and gods
```

### 3.2 Tone Slider (P2, Size: S)

Add a `tone` parameter to world seed generation:

```
tone: number  // -1.0 (grimdark) to +1.0 (hopepunk)
```

This adjusts prompt templates to emphasize different narrative qualities:

- `-1.0`: Brutal, unforgiving, morally gray, resource-scarce
- `0.0`: Balanced, classic fantasy
- `+1.0`: Heroic, hopeful, community-building, restoration

### 3.3 Evolutionary Iteration (P1, Size: L)

Generate a draft world, analyze it for gaps, auto-generate fill content.

```
Pass 1: Generate all content types
Pass 2: Run validate_world_pack, identify:
  - Unreferenced entities (orphan items, unused locations)
  - Missing cross-references (monsters without habitats)
  - Sparse locations (locations with no encounters)
  - Dead-end situations (no connecting leads)
Pass 3: Auto-generate fill content to close gaps
Pass 4: Re-validate, report remaining issues
```

### 3.4 World DNA (P1, Size: M)

A compact representation (~500 tokens) of the world's core identity that can be used to generate consistent new content on the fly during play.

```json
{
  "themes": ["ash", "divine_corruption", "fallen_empire"],
  "tone": -0.3,
  "technology": "medieval_plus_divine_artifacts",
  "magic": "divine_channeling_with_corruption_risk",
  "conflicts": ["mortal_autonomy_vs_divine_control", "preservation_vs_change"],
  "aesthetics": ["volcanic_glass", "obsidian_architecture", "ember_light"],
  "naming_patterns": { "places": "The [Adjective] [Noun]", "people": "Slavic-inspired" }
}
```

This enables procedural expansion (3.5) and cross-world pollination (3.6).

### 3.5 Procedural Expansion (P1, Size: L)

Generate new locations, NPCs, and encounters on-demand during play sessions, consistent with the world DNA.

When the party travels "east of the Ashen Citadel" and no location exists there, the GM calls:

```
expand_world(direction="east", context="party seeking the Blightmother's lair")
```

And gets a new location, 2-3 NPCs, and an encounter -- all consistent with the world seed and existing content.

### 3.6 Player-Driven Content (P2, Size: M)

Generate content based on player character backstories. Parse backstory text to extract:

- Mentioned locations (add to world or link to existing)
- Named NPCs (generate as full entities)
- Implied organizations (create factions)
- Personal quests (create situations)

### 3.7 Living World Simulation (P2, Size: L)

Between sessions, advance faction clocks and world state automatically:

- Factions pursue their agendas (tick faction clocks)
- NPCs react to party actions (shift relationships)
- World events trigger based on clock completions
- Generate a "world update" summary for the GM before each session

---

## Section 4: Technical Architecture

### 4.1 Generation Pipeline (P0, Size: L)

Replace the agent-per-content-type pattern with a single orchestrated pipeline.

```typescript
interface GenerationPipeline {
  // Configuration
  seed: WorldSeed;
  idManifest: IDManifest; // Pre-allocated IDs
  config: GenerationConfig; // Counts, tone, options

  // Execution
  start(): AsyncIterable<GenerationEvent>;
  pause(): void;
  resume(): void;
  cancel(): void;

  // State
  status: PipelineStatus;
  progress: { completed: number; total: number; current: string };
  errors: GenerationError[];
}
```

The pipeline manages:

- ID pre-allocation
- Dependency ordering (what can run in parallel vs. sequential)
- Batching related content types
- Error handling and retry with deduplication
- Progress events
- Incremental assembly

### 4.2 Schema-Driven Generation (P1, Size: M)

Use the Zod schemas to constrain LLM output format, reducing validation failures.

Currently, generators rely on prompt instructions to get the right shape. Instead:

- Convert Zod schema to a JSON Schema example
- Include the schema in the prompt as a strict output format
- Validate LLM output against the schema before saving
- On validation failure, send the error back to the LLM for correction (1 retry)

### 4.3 Incremental Assembly (P1, Size: S)

Assemble the world pack incrementally as content arrives, not as a final step.

Current: All content is generated, then `assemble_world_pack` combines it.
Proposed: Each `save_generation_result` call updates the in-progress world pack. Assembly becomes a no-op validation step.

### 4.4 Generation Caching (P2, Size: S)

Cache world seeds and intermediate results:

- Same seed prompt -> same seed (deterministic)
- Failed generation can resume from last successful content type
- `resume_generation` already exists but is underutilized

### 4.5 Concurrent Write Safety (P0, Size: S)

The manifest file writer needs concurrency protection. Options:

- Write lock per world pack ID (simple mutex)
- Append-only log with periodic compaction
- In-memory accumulator with single flush at phase end

---

## Recommended Implementation Order

### Sprint 1: Fix What Is Broken (P0)

1. **Concurrent write safety** (4.5) -- Fix the save failures. Size S.
2. **Save deduplication** (part of 1.1) -- Add dedup logic to assembly. Size S.

Expected outcome: Reliable saves, no duplicate content. Immediate time savings of 5-10 min.

### Sprint 2: Enable Parallelism (P0)

3. **ID pre-allocation** (1.2) -- Assign IDs before generation. Size M.
4. **Flatten the waterfall** (1.5) -- Remove sequential dependencies. Size M.

Expected outcome: All content types can generate in parallel. Time savings of 10-15 min.

### Sprint 3: Reduce Overhead (P1)

5. **Batch generation** (1.4) -- Combine related content types. Size M.
6. **Reduce agent count** (1.6) -- Fewer, larger agents. Size M.
7. **Conditions generation** (2.1) -- Add missing content type. Size M.
8. **Factions generation** (2.2) -- Add missing content type. Size M.

Expected outcome: Fewer round-trips, richer content. Time savings of 3-5 min.

### Sprint 4: Pipeline Architecture (P1)

9. **Generation pipeline** (4.1) -- Single orchestrator. Size L.
10. **Schema-driven generation** (4.2) -- Constrained output. Size M.
11. **Incremental assembly** (4.3) -- Progressive world pack. Size S.
12. **Evolutionary iteration** (3.3) -- Gap analysis and fill. Size L.

Expected outcome: Robust, self-healing pipeline. Target: 5-8 min for medium world.

### Sprint 5: Creative Features (P2)

13. **World DNA** (3.4) -- Compact world identity. Size M.
14. **Procedural expansion** (3.5) -- On-demand content during play. Size L.
15. **Seed variation** (3.1) -- Multiple seed options. Size S.
16. **Tone slider** (3.2) -- Adjustable world tone. Size S.
17. **Generation events** (1.8) -- Real-time progress UI. Size S.

### Sprint 6: Depth (P2)

18. **Sub-locations** (2.3) -- Nested location hierarchy. Size M.
19. **Monster ecology** (2.4) -- Creature relationships. Size S.
20. **NPC relationship webs** (2.5) -- Auto-generated graphs. Size S.
21. **Encounter chains** (2.6) -- Linked encounter sequences. Size M.
22. **Random tables** (2.7) -- Rollable tables per location. Size S.
23. **Player-driven content** (3.6) -- Backstory integration. Size M.
24. **Living world simulation** (3.7) -- Between-session advancement. Size L.

---

## Success Metrics

| Metric                    | Current      | Sprint 2 Target | Sprint 4 Target             |
| ------------------------- | ------------ | --------------- | --------------------------- |
| Wall-clock (medium world) | 25-30 min    | 10-12 min       | 5-8 min                     |
| Save failure rate         | ~30%         | 0%              | 0%                          |
| Duplicate entities        | Common       | None            | None                        |
| Cross-reference errors    | Many         | Rare            | None                        |
| Content types generated   | 9            | 9               | 11 (+ conditions, factions) |
| Tool calls per world      | ~27+ retries | ~20             | ~10-12                      |
