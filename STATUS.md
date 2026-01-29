# RPG MCP Server - Development Status

**Last Updated:** 2026-01-29
**Session:** Game Time & World State Tracking

---

## Summary

Implemented comprehensive game time tracking with deadline management and time-based condition expiration. The system now prevents the GM from accidentally having time go backwards and provides automatic countdown tracking for timed scenarios.

---

## Features Implemented This Session

### 1. Game Time Tracking (Complete)

**Files Modified:**
- `packages/types/src/session/index.ts` - Added `gameTime: GameTime` to SessionState
- `packages/types/src/game/state.ts` - Added helper functions
- `packages/mcp-server/src/tools/time.ts` - New time tools
- `packages/mcp-server/src/tools/index.ts` - Registered time tools

**New Tools:**
| Tool | Description |
|------|-------------|
| `get_time` | Returns current game time + active deadlines |
| `set_time` | Sets day/hour/minute (GM override) |
| `advance_time` | Advances time, checks deadlines/conditions |

**Tested:** Yes - used in gameplay session

### 2. Deadline Tracking (Complete)

**Files Modified:**
- `packages/types/src/game/state.ts` - Added `Deadline` interface
- `packages/types/src/session/index.ts` - Added `deadlines: Deadline[]`
- `packages/mcp-server/src/tools/time.ts` - Deadline tools

**New Tools:**
| Tool | Description |
|------|-------------|
| `add_deadline` | Create countdown (expiresIn or expiresAt) |
| `remove_deadline` | Remove a deadline by ID |

**Features:**
- Deadlines can set session flags when they expire
- Warning when deadlines are within 1 hour
- `advance_time` reports expired and approaching deadlines

**Tested:** Not yet - build passes

### 3. Time-Based Condition Expiration (Complete)

**Files Modified:**
- `packages/types/src/game/conditions.ts` - Added `expiresAtGameTime?: GameTime`
- `packages/mcp-server/src/tools/combat.ts` - Updated `add_combat_condition`

**Features:**
- Conditions can have `durationMinutes` for time-based expiration
- `advance_time` automatically removes expired conditions
- Reports which conditions expired on which characters

**Tested:** Not yet - build passes

### 4. Tests Added (Complete)

**New Test File:** `packages/types/src/__tests__/time.test.ts`
- 24 tests for time utility functions
- All passing

**Fixed:** `packages/prompts/src/__tests__/langfuse-executor.test.ts`
- Updated stale assertion (PLAYER_ACTION → PLAYER_CHARACTER)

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

### Types Package
- `packages/types/src/game/state.ts` - Deadline type, time helpers
- `packages/types/src/game/conditions.ts` - expiresAtGameTime field
- `packages/types/src/session/index.ts` - gameTime, deadlines fields
- `packages/types/src/__tests__/time.test.ts` - NEW: time tests
- `packages/types/package.json` - Added vitest

### MCP Server Package
- `packages/mcp-server/src/tools/time.ts` - 5 time tools (NEW)
- `packages/mcp-server/src/tools/combat.ts` - durationMinutes support
- `packages/mcp-server/src/tools/index.ts` - Registered time tools

### Prompts Package
- `packages/prompts/src/raw/game-master/system.md` - Time docs
- `packages/prompts/src/__tests__/langfuse-executor.test.ts` - Fixed test

### Plugin
- `plugins/world-builder/commands/play.md` - Time/deadline usage

---

## Known Issues

None currently.

---

## Recommended Next Steps

1. **Test deadlines in gameplay** - Create a timed scenario and verify countdown works
2. **Test condition expiration** - Apply a timed buff and advance time to see it expire
3. **Add more MCP server tests** - Tools currently lack unit tests
4. **NPC schedules** - Future enhancement: NPCs available at certain times
5. **Day/night cycle** - Future enhancement: Different encounters by time of day

---

## How to Test Time Features

```bash
# Restart Claude Code to reload MCP server
# Then run these tool calls:

mcp__rpg__create_session({ sessionId: "test", name: "Test" })
mcp__rpg__get_time({ sessionId: "test" })
# → Day 1, 6:00 AM

mcp__rpg__set_time({ sessionId: "test", hour: 19 })
# → Day 1, 7:00 PM

mcp__rpg__add_deadline({
  sessionId: "test",
  id: "midnight",
  name: "Midnight",
  description: "Bad things happen",
  expiresAt: { day: 2, hour: 0, minute: 0 }
})
# → Shows 5 hours remaining

mcp__rpg__advance_time({ sessionId: "test", minutes: 240 })
# → Day 1, 11:00 PM
# → approachingDeadlines: ["Midnight - 1 hour remaining"]

mcp__rpg__advance_time({ sessionId: "test", minutes: 60 })
# → Day 2, 12:00 AM
# → expiredDeadlines: ["Midnight"]
```

---

## Session Data

Active test sessions in `data/sessions/`:
- `game-springfield-2.json` - Homer in Springfield Underworld (8:00 PM, Kwik-E-Mart)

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
