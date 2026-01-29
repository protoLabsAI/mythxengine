# Handoff: Game Improvements Part 2 - Runtime GM Support

**Date:** 2026-01-29
**Status:** Complete
**Project:** `projects/game-improvements-part-2/`

---

## Summary

Implemented comprehensive runtime GM support based on The Alexandrian's Game Mastery 101 principles. Added ~50 new MCP tools across 9 new tool files to support active gameplay, investigation tracking, and engagement generation.

---

## What Was Done

### Phase 0: Prompt Enhancement
- Added player comfort and consent guidance to GM system prompt
- Covers mid-session tone changes and content avoidance

**File Modified:**
- `packages/prompts/src/raw/game-master/system.md`

### Phase A: Runtime GM Support (17 tools)

| File | Tools | Purpose |
|------|-------|---------|
| `tools/clocks.ts` | 6 | Situation clock management (start, tick, pause, resume, check triggers) |
| `tools/leads.ts` | 5 | Lead/clue discovery with prerequisite checking |
| `tools/relationships.ts` | 5 | NPC relationship tracking with attitude progression |
| `tools/gm-guidance.ts` | 1 | Contextual advice (stuck, resolution, pacing, tone, npc modes) |

### Phase B: Session Flow (6 tools)

| File | Tools | Purpose |
|------|-------|---------|
| `tools/scene-framing.ts` | 3 | Scene analysis, cut suggestions, framing |
| `tools/encounters.ts` | 3 | On-demand encounter generation with threat balancing |

### Phase C: Investigation & Engagement (17 tools)

| File | Tools | Purpose |
|------|-------|---------|
| `tools/investigation.ts` | 8 | Mystery tracking (evidence, hypotheses, null results) |
| `tools/portable-clues.ts` | 5 | Flexible clue delivery (Lazy DM pattern) |
| `tools/engagement.ts` | 4 | Personalization, treasurification, mystification |

### Tiered World Pack Access (Already Implemented)
Verified existing implementation of context-efficient world access:
- `load_world_summary` - Compact ~15KB GM reference
- 10 `get_*` lookup tools for on-demand entity details
- Prompts already updated (`play.md`, `world-creator/system.md`)

---

## Key Files

### New Tool Files (9)
```
packages/mcp-server/src/tools/
├── clocks.ts           # Situation clock runtime
├── leads.ts            # Lead/clue discovery
├── relationships.ts    # NPC relationship tracking
├── gm-guidance.ts      # Contextual GM advice
├── scene-framing.ts    # Scene pacing & transitions
├── encounters.ts       # On-demand encounters
├── investigation.ts    # Mystery/hypothesis tracking
├── portable-clues.ts   # Flexible clue delivery
└── engagement.ts       # Personal/treasure/mystery hooks
```

### Modified Files
```
packages/mcp-server/src/tools/index.ts  # Exports all new tools
packages/types/src/session/index.ts     # Added ActiveClock, DiscoveredLead, NPCRelationship interfaces
packages/prompts/src/raw/game-master/system.md  # Player comfort guidance
```

### Project Documentation
```
projects/game-improvements-part-2/
├── README.md                           # Project overview (all criteria checked)
├── phase-0-prompt-enhancement.md
├── phase-a-runtime-gm-support.md
├── phase-b-session-flow.md
└── phase-c-investigation-engagement.md
```

---

## New Tool Summary

### Clock Tools
- `start_situation_clock` - Begin tracking a situation's countdown
- `tick_clock` - Advance clock by one stage
- `get_active_clocks` - Query all running clocks
- `pause_clock` / `resume_clock` - Suspend/resume clocks
- `check_clock_triggers` - Check for triggered stage effects

### Lead Tools
- `get_available_leads` - Query discoverable leads (respects prerequisites)
- `reveal_lead` - Mark lead as discovered
- `search_leads` - Find leads by situation/location/NPC
- `get_discovered_leads` - List what players have found
- `suggest_lead_opportunity` - Three Clue Rule support

### Relationship Tools
- `get_relationship` - Query NPC relationship state
- `initialize_relationship` - Set up NPC tracking
- `update_relationship` - Record interactions, shift attitude
- `list_relationships` - All tracked NPCs
- `get_npc_disposition` - Quick attitude check

### Scene Tools
- `analyze_scene` - Detect dragging/rushed pacing
- `suggest_scene_cut` - Transition recommendations
- `frame_scene` - Generate scene descriptions

### Encounter Tools
- `generate_encounter` - Create balanced encounters on-demand
- `scale_encounter` - Adjust difficulty
- `get_encounter_suggestions` - Context-appropriate encounters

### Investigation Tools
- `start_investigation` - Begin mystery tracking
- `add_evidence` - Record discovered evidence
- `add_hypothesis` - Track player theories
- `test_hypothesis` - Evaluate against evidence
- `record_null_result` - Log meaningful negative results
- `get_investigation_status` - Full board view
- `suggest_investigation_steps` - Next actions
- `update_investigation_status` - Mark solved/cold/abandoned

### Portable Clue Tools
- `create_portable_clue` - Flexible revelation
- `get_unrevealed_clues` - Query available clues
- `reveal_clue` - Mark discovered
- `suggest_clue_delivery` - Context-aware introduction
- `import_leads_as_clues` - Convert leads to portable format

### Engagement Tools
- `personalize_content` - Connect to PC backstory
- `treasurify_information` - Package as items/documents
- `mystify_content` - Fragment into discoveries
- `generate_engagement_hooks` - Create varied hooks

---

## Verification

```bash
pnpm build  # All packages compile
pnpm test   # All tests pass (93 tests)
```

---

## Design Decisions

1. **State Storage**: Clocks, leads, relationships stored in `SessionState` for persistence
2. **Investigation/Clues**: Stored in `session.worldState` record for flexibility
3. **Threat Balancing**: Uses tier system (minion=1, standard=2, elite=4, boss=8)
4. **Scene Thresholds**: Different timing for combat vs. investigation vs. conversation
5. **Three Clue Rule**: Integrated into lead suggestions and clue creation

---

## Future Considerations

1. **Testing**: The new tools would benefit from unit tests
2. **GM Prompt Integration**: Could add tool usage hints to GM system prompt
3. **Skill Updates**: The `play.md` skill could reference new tools explicitly
4. **Metrics**: Could track tool usage to understand GM patterns

---

## Related Plans

The plan file at `~/.claude/plans/zippy-humming-owl.md` for Tiered World Pack Access is now obsolete - that work was already complete when verified.
