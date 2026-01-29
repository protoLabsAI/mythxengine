# Game Improvements Part 2: Runtime GM Support & Play Experience

## Overview

This project enhances the rpg-mcp system based on analysis of **The Alexandrian's Game Mastery 101** principles. While Part 1 focused on world generation (Situations & Arcs), Part 2 focuses on **runtime GM support** - helping the AI GM make better decisions during active play.

### Core Insight

The current system has excellent **prep-time tools** (world generation, situation design, three-clue validation) but thin **runtime support**. The GM prompts contain great wisdom but aren't operationally accessible during play.

### Design Principles

| Principle | Application |
|-----------|-------------|
| **Meaningful Player Choice** | Every tool should preserve or enhance player agency |
| **Robustness** | Runtime tools should help recover from missed clues, stuck situations |
| **Prep Efficiency** | Tools should enable improvisation, not require more prep |
| **World Integrity** | State changes must be tracked consistently |
| **Fail Forward** | Even "stuck" states should generate new opportunities |

---

## Phases

### Phase 0: Prompt Enhancement
**Status:** Complete
**Complexity:** Low
**Document:** [phase-0-prompt-enhancement.md](./phase-0-prompt-enhancement.md)

Add player comfort and consent guidance to the GM system prompt. Respect mid-session tone changes and content avoidance requests.

### Phase A: Runtime GM Support
**Status:** Complete
**Complexity:** Medium
**Document:** [phase-a-runtime-gm-support.md](./phase-a-runtime-gm-support.md)

Core runtime tools:
1. Situation Clock Runtime Tools
2. Lead/Clue Discovery Tools
3. GM Context Tool
4. Relationship Tracker

### Phase B: Session Flow
**Status:** Complete
**Complexity:** Medium
**Document:** [phase-b-session-flow.md](./phase-b-session-flow.md)

Session pacing and encounter tools:
1. Scene Framing Helper
2. Encounter Builder

### Phase C: Investigation & Engagement
**Status:** Complete
**Complexity:** High
**Document:** [phase-c-investigation-engagement.md](./phase-c-investigation-engagement.md)

Advanced play mode support:
1. Mystery/Investigation Mode (8 tools)
2. Portable Clues System (5 tools)
3. Engagement Hook Generator (4 tools)

---

## Success Criteria

### Functional
- [x] Clocks can be started, ticked, and queried during play
- [x] GM can query available leads when players are stuck
- [x] NPC relationships are tracked structurally
- [x] Encounters can be generated on-demand
- [x] Investigation mode tracks hypotheses and evidence

### Quality
- [x] All new tools have comprehensive input validation
- [x] Changes integrate with existing session state
- [x] Build passes (`pnpm build`)
- [x] Tests pass (`pnpm test`)

### Experience
- [x] GM gets actionable guidance, not just data
- [x] Player agency is never reduced by new tools
- [x] Runtime tools don't require additional prep

---

## Dependencies

| Phase | Depends On |
|-------|------------|
| Phase 0 | None |
| Phase A | Existing session/character tools, WorldSituation schema |
| Phase B | Phase A (for clocks), existing monster/encounter schemas |
| Phase C | Phase A (for leads), Phase B (for scene framing) |

---

## Key Files Reference

### Existing (to modify)
| File | Purpose |
|------|---------|
| `packages/prompts/src/raw/game-master/system.md` | GM system prompt (Phase 0) |
| `packages/worlds/src/schema/world.ts` | World schemas (relationships) |
| `packages/mcp-server/src/tools/` | Tool implementations |

### New (to create)
| File | Purpose |
|------|---------|
| `packages/mcp-server/src/tools/clocks.ts` | Clock runtime tools |
| `packages/mcp-server/src/tools/leads.ts` | Lead discovery tools |
| `packages/mcp-server/src/tools/relationships.ts` | NPC relationship tracking |
| `packages/mcp-server/src/tools/encounters.ts` | Encounter generation |
| `packages/mcp-server/src/tools/investigation.ts` | Mystery mode tools |

---

## Reference Materials

- `/docs/gm/gm-mastery-101.md` - Alexandrian principles synthesis
- `packages/prompts/src/raw/game-master/` - Existing GM prompts
- `packages/worlds/src/schema/world.ts` - WorldSituation, Lead, Clock schemas
