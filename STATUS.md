# RPG MCP Server - Development Status

**Last Updated:** 2026-01-29
**Session:** Prompt Enhancement & Tone System

---

## Summary

Enhanced all GM prompts with comprehensive guidance based on expert GM principles. Added a tone variable system for genre-adaptive narration (Dark, Heroic, Comedy, Mystery, Horror). Prompts now include fail-forward philosophy, player agency emphasis, and tone-specific vocabulary.

---

## Features Implemented This Session

### 1. Tone System (Complete)

Added `{{TONE}}` variable to all relevant prompts enabling genre-adaptive narration.

**Supported Tones:**
| Tone | Feel |
|------|------|
| Dark / Gritty | Oppressive, dangerous, morally gray |
| Heroic / Adventure | Exciting, larger-than-life, triumphant |
| Comedy / Lighthearted | Fun, absurd, playful |
| Mystery / Noir | Shadowy, complex, morally ambiguous |
| Horror | Uneasy, wrongness, creeping dread |

**Implementation:**
- Tone selected during world creation (play.md Phase 2b)
- Stored as session note with `#tone` tag
- All prompts adapt vocabulary, stakes, and atmosphere to tone

### 2. Enhanced GM Prompts (Complete)

**File: `game-master/system.md`**
- Added Core Philosophy section (Players Are Stars, Authority Through Consistency, Every Word Matters)
- Added Narrative Techniques (Personal Stakes, NPCs With Personality, Emotional Honesty, Session Flow)
- Added Improvisation section (Yes And..., Fail Forward, Use Player Ideas, Multiple Paths)
- Reorganized tools, resolution, combat, and checklists
- Added Forbidden Actions section

**File: `shared/tone-guide.md`**
- Complete rewrite with 5 tone profiles
- Vocabulary lists per tone (environment, emotion, combat, sound)
- Emotional registers for exploration, combat, victory, defeat
- Examples adapting the same content to each tone
- Universal style rules (voice, specificity, brevity, rhythm)

**File: `game-master/action-resolution.md`**
- Added `{{TONE}}` variable
- Added explicit Fail Forward principle with examples
- Added Multiple Paths guidance (force, cunning, social, knowledge, patience)
- Added Player Agency section
- Added Stakes by Tone section
- Added `alternative_approaches` to output format

**File: `game-master/combat-narration.md`**
- Added `{{TONE}}` variable
- Added Players Are Heroes philosophy
- Added Player Moments section (let players describe kills)
- Added Vocabulary by Tone (5 complete vocabulary sets)
- Added Emotional Beats (tension, release, near miss, turning point)
- Added tone-specific examples for each tone
- Added condition descriptions by tone table

### 3. Updated play.md Plugin (Complete)

- Added tone selection step during world creation
- Added Core Philosophy section
- Added Tone Adaptation Guide
- Added Fail Forward examples
- Improved GM Reminders (Do/Don't lists)
- Added NPC Portrayal section referencing skills and subagent

### 4. NPC Skills & Deep Roleplay Subagent (Complete)

**New Skills** (in `plugins/world-builder/skills/`):

| Skill | Purpose |
|-------|---------|
| `npc-expansion` | Expand basic NPC concept into detailed, playable profile |
| `situation-generator` | Generate rich scene circumstances with stakes, power dynamics, constraints |
| `roleplay-npc` | Quick in-character NPC dialogue using method acting principles |

**New Subagent** (in `plugins/world-builder/agents/`):

| Agent | Purpose |
|-------|---------|
| `deep-roleplay` | Full method acting treatment for pivotal character moments (PREP/TAKE/DRILL) |

**When to Use:**
- **Routine dialogue**: Use `roleplay-npc` skill (fast, in main context)
- **NPC details needed**: Use `npc-expansion` skill
- **Scene setup**: Use `situation-generator` skill
- **Pivotal moments**: Use `deep-roleplay` subagent (villain confrontations, emotional revelations)

---

## Test Status

```bash
pnpm test  # All 64 tests pass
```

| Package | Tests | Status |
|---------|-------|--------|
| @rpg-mcp/types | 24 | ✅ Pass |
| @rpg-mcp/engine | 29 | ✅ Pass |
| @rpg-mcp/prompts | 11 | ✅ Pass |

---

## Files Changed (Full List)

### Prompts Package
- `packages/prompts/src/raw/game-master/system.md` - Major rewrite with GM philosophy
- `packages/prompts/src/raw/game-master/action-resolution.md` - Added fail forward, tone adaptation
- `packages/prompts/src/raw/game-master/combat-narration.md` - Added tone vocabulary, player moments
- `packages/prompts/src/raw/shared/tone-guide.md` - Complete rewrite with 5 tone profiles
- `packages/prompts/src/__tests__/langfuse-executor.test.ts` - Updated for new tone guide

### Plugin
- `plugins/world-builder/commands/play.md` - Tone selection, GM philosophy, NPC portrayal section
- `plugins/world-builder/skills/npc-expansion.md` - NEW: Expand NPCs into detailed profiles
- `plugins/world-builder/skills/situation-generator.md` - NEW: Generate scene circumstances
- `plugins/world-builder/skills/roleplay-npc.md` - NEW: Quick NPC dialogue
- `plugins/world-builder/agents/deep-roleplay.md` - NEW: Method acting for pivotal moments

---

## Previous Session Features (Still Active)

### Game Time Tracking
- `gameTime: GameTime` in SessionState
- Tools: `get_time`, `set_time`, `advance_time`
- Automatic time consistency enforcement

### Deadline Tracking
- `deadlines: Deadline[]` in SessionState
- Tools: `add_deadline`, `remove_deadline`
- Automatic flag setting on expiration
- Warning when deadlines approach

### Time-Based Condition Expiration
- `expiresAtGameTime?: GameTime` on Condition
- `durationMinutes` parameter on `add_combat_condition`
- Automatic removal on `advance_time`

---

## Known Issues

None currently.

---

## Recommended Next Steps

1. **Test tone system in gameplay** - Create sessions with different tones and verify narration adapts
2. **Add tone to session metadata** - Currently stored as note, could add to SessionState directly
3. **Tone-specific world generation** - Adapt generated content to match tone
4. **Add more MCP server tests** - Tools currently lack unit tests
5. **NPC schedules** - Future enhancement: NPCs available at certain times

---

## How to Test Tone System

```bash
# Restart Claude Code to reload plugin
# Then run /rpg:play

# During world creation:
# 1. Select world concept
# 2. Select tone (new step)
# 3. Create character
# 4. Play - narration should match selected tone
```

---

## Session Data

Active test sessions in `data/sessions/`:
- `game-springfield-2.json` - Homer in Springfield Underworld (Dark tone)

Saved world packs in `data/worldpacks/`:
- `springfield-underworld.json` - Simpsons Halloween world

---

## Build Commands

```bash
pnpm install    # Install dependencies
pnpm build      # Build all packages
pnpm test       # Run all tests (64 total)
pnpm clean      # Clean build artifacts
```
