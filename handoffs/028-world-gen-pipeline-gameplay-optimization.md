# Handoff: World Gen Pipeline & Gameplay Optimization Sprint

**Date**: 2026-03-22
**Handoff Number**: 028

---

## Overview/Summary

Massive optimization sprint covering the entire RPG pipeline — from world generation through gameplay to web app alignment. Started with 10 world-gen friction points from a playtesting session, expanded into gameplay flow optimization, auto-mode implementation, plugin distribution, Langfuse tracing, and web app fixes.

**PRs shipped this session**: #126-#145 (20 PRs merged to main)

## Background/Context

A first real world gen run surfaced 10 friction points (P0-P3). While fixing those, we playtested the RPG through Claude Code and identified additional issues: character creation was 5+ round-trips, combat required pre-creating enemies, LLM tool calls failed on type mismatches, auto-mode forgot itself after context compaction, and the web app couldn't find the SQLite database.

## What Was Shipped

### World Gen Pipeline (PRs #126-#127)

- [x] **Manifest helpers** — shared `entityId()`, `formatManifestList()` prevents "undefined: Name" bugs
- [x] **Batch generate tool** — returns all prompts in one call (10 round-trips → 3)
- [x] **Auto-calculated content counts** from seed tier (small/medium/large)
- [x] **Arcs run in parallel** with situations via pre-allocated IDs
- [x] **Location encounters constrained** — can't invent encounter IDs
- [x] **Generation status tool** — monitor progress mid-build
- [x] **Inline validation during assembly** — fail fast
- [x] **Hook false-positive fix** — cleaner signal

### Character Creation (PR #128)

- [x] **2 user interactions** instead of 5+ (archetype+name+party in one AskUser)
- [x] **Pre-fetch all archetypes** in parallel before asking user
- [x] **multiSelect for companions** — prevents duplicate picks

### Gameplay (PRs #130-#135, #138)

- [x] **Session creation fix** — `generate_world_seed` auto-creates session, no duplicate
- [x] **Phase 2c** — new campaigns in existing worlds via `create_session`
- [x] **Input coercion** — `z.coerce.number()` on time, combat, character tools
- [x] **Inline combat enemies** — `start_combat` accepts `enemies[]` array, no pre-creation
- [x] **Fail forward mandatory** — every failed roll must produce consequences
- [x] **Deadline tracking** — story deadlines must use `add_deadline`
- [x] **Episode summaries** — `add_note` with `["episode", "summary"]` tags
- [x] **No copyrighted names** in character suggestions

### Auto-Mode & AI Companions (PR #132)

- [x] **Persistent playMode** on SessionState — survives context compaction
- [x] **`set_play_mode` tool** — explicit toggle
- [x] **Companion intelligence** — mechanically meaningful actions must call `get_ai_player_context`
- [x] **Playstyle-driven decisions** — tactical/roleplay/cautious/reckless

### Plugin Distribution (PR #133)

- [x] **Self-contained plugin** with bundled hooks in `hooks/` dir
- [x] **Marketplace** at `plugins/.claude-plugin/marketplace.json`
- [x] **Centralized path resolution** — MCP server derives data dir from `import.meta.url`
- [x] Install: add `rpg@mythx-plugins` to `~/.claude/settings.json`

### Langfuse Tracing

- [x] **Stop hook** installed at `~/.claude/hooks/langfuse_hook.py`
- [x] **Project-scoped** — only traces in mythxengine, not globally
- [x] **SDK v3.7 compatible** — fixed `propagate_attributes` import issue
- [x] **`/protolabs:setup-tracing`** skill for easy setup in any project

### Web App Fixes (PRs #137-#145)

- [x] **SQLite webpack fix** — `better-sqlite3` + `bindings` in `webpack.externals`
- [x] **Centralized `data-paths.ts`** — replaced 15 hardcoded DATA_DIR definitions
- [x] **Worlds API returns all 4 world packs** with session counts, genre, author
- [x] **`session.worldPackId` set during assembly** — links sessions to worlds
- [x] **Playstyle in solo wizard** — PartyConfigStep + API wiring
- [x] **Auto-mode toggle in SoloView** — with AUTO badge
- [x] **Companion intelligence prompt** — injected during gameplay phase
- [x] **Auto-mode system prompt** — injected when `playMode === "auto"`
- [x] **Parallel character creation** — `Promise.all` instead of sequential

## Current State / What Remains

### Board Status (Web App Gameplay Alignment Epic)

All 6 features: **Done** ✓

### Open Issue: Game UI Message Routing (Feature on board, P1 Large)

The web app gameplay UI has fundamental issues:

1. **Auto-mode toggle defaults to ON** — should be OFF
2. **System messages visible in chat** — `[SYSTEM:START]`, `[SYSTEM:SET_PLAY_MODE]` show in main chat
3. **Tool calls in main chat** — should route to game log side panel
4. **AI SDK message schema error** — `ModelMessage[]` validation failure on system messages
5. **Game should auto-start silently** — no visible bootstrap messages

This needs a proper project plan — it's the gateway to web app gameplay parity with Claude Code.

### Langfuse Tracing

- Hook script installed and tested (traces send to `http://100.109.43.57:3001`)
- But traces aren't appearing in the dashboard yet — may need server restart or the hook isn't firing in the RPG plugin's Claude Code sessions
- Keys: `pk-lf-9ec698ca-...` / `sk-lf-52a92acb-...`

### Automaker Bug Filed

- `create_project` milestones array gets serialized as string by MCP transport
- Feature on automaker board: `feature-1774203719408-pacov80me`

## Key Files

| File                                                               | Purpose                                           |
| ------------------------------------------------------------------ | ------------------------------------------------- |
| `packages/tools/src/generation/manifest-helpers.ts`                | Shared ID formatting + tier content counts        |
| `packages/tools/src/generation/batch-generate.ts`                  | Returns all generation prompts in one call        |
| `packages/tools/src/generation/generation-status.ts`               | Progress monitoring tool                          |
| `packages/tools/src/sessions/set-play-mode.ts`                     | Persistent auto/interactive mode toggle           |
| `packages/tools/src/combat/start-combat.ts`                        | Now accepts inline enemy definitions              |
| `packages/mcp-server/src/config/paths.ts`                          | Centralized data dir resolution (import.meta.url) |
| `apps/web/src/lib/data-paths.ts`                                   | Web app data dir resolution (cwd walking)         |
| `apps/web/next.config.ts`                                          | webpack.externals for better-sqlite3/bindings     |
| `plugins/world-builder/hooks/hooks.json`                           | Plugin-bundled hooks                              |
| `plugins/.claude-plugin/marketplace.json`                          | Plugin marketplace catalog                        |
| `~/.claude/hooks/langfuse_hook.py`                                 | Langfuse tracing hook (global)                    |
| `~/.claude/projects/-Users-kj-dev-mythxengine/settings.local.json` | Langfuse keys                                     |
| `packages/prompts/src/raw/deep-agent/auto-mode.md`                 | Auto-mode system prompt rules                     |
| `packages/prompts/src/raw/deep-agent/companion-intelligence.md`    | Companion AI rules                                |

## Next Steps — Web App UX Project (Plan with `/plan-project`)

### Game UI Redesign (Feature on board: `feature-1774215661781-tijddunku`)

Full layout restructure:

```
┌─────────────────────────────────────────────────────┐
│ HUD BAR (HP, party, time, location, AUTO badge)     │
├──────────────────────────┬──────────────────────────┤
│   NARRATIVE CHAT         │   ARTIFACT PANEL         │
│   (story text, no        │   (art, dice, inventory, │
│    system msgs)          │    scene images, map)    │
├──────────────────────────┴──────────────────────────┤
│ INPUT BAR                                    [Act]  │
└─────────────────────────────────────────────────────┘
                              GAME LOG (collapsible)
```

- Remove left panel → HUD bar at top
- Split center vertically → narrative chat + artifact panel
- System messages → game log only
- Auto-start silently, fix AI SDK schema error

### GlyphKit Design System Audit

The entire app must be pixel-perfect 16-bit GlyphKit styling:

- **PWA update toast** (`apps/web/src/components/ui/sw-update-toast.tsx`) — currently uses inline styles, rounded corners, blue buttons. Needs to be a PixelWindow with theme colors, pixel font, no border-radius.
- **Create a `PixelToast` component** in `@mythxengine/mythx-theme` with Storybook story
- **Audit all components** for non-GlyphKit styling: rounded corners, non-pixel fonts, non-theme colors, smooth animations vs pixel animations
- **Storybook coverage** — ensure all game UI components have stories

### Other Items

- **Verify Langfuse traces** — restart Claude Code, play a game, check dashboard
- **Genre detection tuning** — Bar Citizen shows as "scifi" when it should be "comedy"
- **Test web app gameplay end-to-end** — world selection → character creation → gameplay loop
- **Automaker bug fix** — `create_project` milestones serialization

## Session Statistics

- ~20 PRs merged
- 6-feature epic completed (Web App Gameplay Alignment)
- 3 new tools created (set_play_mode, batch_generate, get_generation_status)
- 2 new prompt files (auto-mode.md, companion-intelligence.md)
- 15 API route files centralized
- 1 plugin marketplace created
- 1 Langfuse tracing pipeline set up
- 1 automaker bug filed
