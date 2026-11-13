# MythxEngine MCP Server

A Model Context Protocol server for tabletop RPG game mechanics. Provides tools for dice rolling, character management, combat tracking, world generation, session persistence, and runtime GM support.

## Commands

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Type check (uses tsgo for fast type checking)
pnpm tsgo --noEmit

# Run tests
pnpm test

# Clean build artifacts
pnpm clean

# Start the MCP server
node packages/mcp-server/dist/index.js
```

## Architecture

### Monorepo Structure

```
mythxengine/
├── apps/
│   ├── web/             # Next.js 15 web app — player-facing UI, PWA-enabled
│   └── agent/           # LangGraph agent server — AI GM orchestration
├── packages/
│   ├── types/           # Core type definitions (zero deps except zod)
│   ├── engine/          # Pure game mechanics (RNG, dice, combat)
│   ├── tools/           # Transport-agnostic shared tools
│   ├── mcp-server/      # MCP server with tools and state
│   ├── storage/         # File-based persistence managers
│   ├── prompts/         # Agent prompts with Langfuse integration
│   └── worlds/          # World pack schemas and definitions
├── plugins/             # Claude Code plugins (skills, subagents)
├── docs/                # Documentation
├── projects/            # Project tracking (completed work)
├── handoffs/            # Session handoff documents
├── data/                # Runtime session data (gitignored)
├── turbo.json           # Build orchestration
└── pnpm-workspace.yaml
```

### Package Dependencies

```
@mythxengine/types          (zod only)
     ↑
@mythxengine/engine         (depends on types)
     ↑
@mythxengine/tools          (depends on types, engine)
     ↑
@mythxengine/mcp-server     (depends on tools, types, engine, worlds, @modelcontextprotocol/sdk)

@mythxengine/prompts        (standalone, Langfuse integration)
@mythxengine/worlds         (depends on types)
```

### Web-app HTTP surface

The Next.js app (`apps/web`) exposes the world-pack CRUD surface that
backs the world-browser UI (read/edit/delete world packs and their 10
entity types, generate or upload entity images, expose Zod schemas as
JSON Schema). Entity mutations use optimistic concurrency via a
`compiled_version` ETag and refuse to drop entities with inbound
references unless `?force=true` is passed.

See [docs/world-pack-crud-api.md](./docs/world-pack-crud-api.md) for the
full endpoint map, error codes, and concurrency model.

Session routes also include `DELETE /api/sessions/:id` (same operation
as the `delete_session` tool, exposed for the frame surface and test
harnesses; 404 on unknown id) and the frame-loop routes below.

### Frame Loop (current play surface)

The play surface pivoted (2026-06-10) from the chat-stream SoloView to a
**frame loop**: one composed retro screen per turn instead of a scrolling
transcript. It is the only play surface: the chat SoloView and the
`/api/chat` GM route were retired (#872, decided in #863), and every
session routes to `/frame/[sessionId]`. New games start at `/new-game`.

Pipeline:

1. **Contract** — `GameFrame` in `packages/types/src/frames.ts`: scene
   type (exploration/combat/dialogue/shop/rest), image slot
   (pending/ready/none — narration never waits on art), narration,
   per-scene band data, party HUD, clocks, suggested actions.
2. **Projection** — `GET /api/sessions/:id/frame` projects persisted
   session state into a GameFrame (`apps/web/src/server/frames/project.ts`).
3. **Turn executor** — `POST /api/sessions/:id/frame/turn` runs one GM
   turn via `runFrameTurn` (`apps/web/src/server/frames/executor.ts`):
   runs the `onSessionStart` lifecycle hook, builds the full system
   prompt (session snapshot + world summary), replays recent
   `frameHistory` as conversation memory, streams narration deltas live
   over the event bus (`stream-events.ts`, append-only), and returns the
   complete next frame.
4. **Scene art** — the image slot resolves from the compiled pack, then
   from the world-media manifest (art generated after compile lands only
   there). With neither, the frame ships `status: "pending"` and
   `requestSceneArt` (`apps/web/src/server/frames/scene-art.ts`) generates
   detached once the frame is stored. Every pending slot resolves — in the
   stored frame and on the session chat channel, **by frame id**:
   `FRAME_IMAGE_READY` swaps the art in; `FRAME_IMAGE_UNAVAILABLE`
   (unreachable or disabled provider, failed or timed-out generation, no
   image) settles the slot to `none` and the viewport collapses. After two consecutive
   failures in a session, its frames ship `none` outright for five minutes instead of
   pulsing for art that won't come. A reload never serves `pending`,
   because a restart can cut a generation off: `/frame` and
   `/frame/history` read it back as `none`, and art that lands later
   still swaps in by id. Push responses also sanitize stored pending; the page
   settles missed outcomes after 60 seconds, beyond the server's 45-second bound.
   Narration never waits on art, and a failed
   generation is never an error.
5. **Page** — `/frame/[sessionId]` renders `FrameSurface`
   (`apps/web/src/components/frame/`, layout A "Crawler" — scene art as
   the hero viewport, party/world column, narration beneath, action bar
   across the bottom) with ◀▶
   navigation through `GET .../frame/history` (last 100 frames).

The forward plan for the turn itself (a phased, beat-based turn) is
#863; see [docs/frame-loop-design.md](./docs/frame-loop-design.md) for the
presentation model.

> **Direction (2026-09-01):** MythxEngine itself is the product — the
> protoAgent fork is archived. The target is February's vision: a 16-bit
> retro storytelling desktop game, with the World Forge as a game-menu
> entry. The `GameFrame` contract is kept (it is February's `set_stage`,
> formalized); the play surface moved from Terminal to layout A, and the
> shell and dead engines are being consolidated. Plan of record:
> [handoffs/036-feb-vision-restoration.md](./handoffs/036-feb-vision-restoration.md).
>
> **Current state of the work (2026-09-10):**
> [handoffs/037-reliability-pass-and-sprint-handoff.md](./handoffs/037-reliability-pass-and-sprint-handoff.md)
> — what landed, the open human gates, the ordered next-sprint queue, and
> the traps that cost the most time (read §6 before debugging).
>
> **Latest (2026-11-13):**
> [handoffs/038-mythxengineer-board-and-phase-0.md](./handoffs/038-mythxengineer-board-and-phase-0.md)
> — #863 Phase 0 results (latency unchanged, prompt caching off), the
> mythxEngineer agent and its board, and the in-flight token audit.

## MCP Tools (162 tools)

**Architecture Note:** Most MCP tools are now adapters over shared transport-agnostic tool implementations from `@mythxengine/tools`. The MCP server uses the `toMCPTools()` adapter to convert shared tools to MCP format, providing dependency injection for session management, world packs, and rules context. This allows the same tool logic to be used across MCP, LangGraph, and other transports.

### Dice Tools (3)

- `roll_dice` - Roll any dice expression (e.g., "2d6+3", "d20")
- `roll_test` - Perform skill/ability tests with position/effect framing, returns five-tier outcome and suggested GM moves
- `roll_custom_test` - Perform a custom test defined in the world pack rules (e.g., panic check, sanity roll)

### Stress Tools (6) - FitD-Style Mechanics, or Stress as a Penalty

- `get_stress` - Get a character's current stress, trauma status, and push safety
- `push_roll` - Spend 2 stress for +1d6 bonus after failure/partial
- `resist_consequence` - Spend 1-3 stress to reduce consequence severity
- `recover_stress` - Recover stress during rest (2 per short rest, all on long rest)
- `flashback` - Spend 2 stress for retroactive preparation
- `adjust_stress` - Add stress (number or dice), relieve it (never below the minimum), or move the minimum

### Character Tools (8)

- `create_character` - Create a new character (`id` optional — auto-slugged from name when omitted)
- `get_character` - Get character details
- `heal_character` - Restore HP (capped at max)
- `damage_character` - Deal narrative/environmental damage (combat uses `attack`/`apply_damage`)
- `apply_condition` - Add a condition outside combat (combat uses `add_combat_condition`)
- `remove_condition` - Remove a condition by id or display name
- `list_characters` - List all characters in session
- `delete_character` - Remove a character

### Inventory Tools (9)

- `upgrade_inventory` - Convert a character from narrative to itemized inventory mode
- `list_inventory` - List items, equipped status, weight, and gold
- `add_item` - Add an item (from world pack template or custom)
- `remove_item` - Remove an item (quantity-aware for stackables)
- `modify_gold` - Add or subtract gold
- `equip_item` - Equip an item to an equipment slot
- `unequip_item` - Unequip an item (stays in inventory)
- `use_item` - Use a consumable and apply its effects
- `transfer_item` - Move an item between characters or party inventory

### Session Tools (9)

- `create_session` - Start a new game session
- `load_session` - Load an existing session by ID
- `list_sessions` - List all sessions
- `add_note` - Add timestamped session note
- `search_notes` - Search notes by keyword/tags
- `delete_session` - Delete a session (also exposed as `DELETE /api/sessions/:id` on the web surface)
- `set_play_mode` - Set interactive vs. auto play mode
- `update_pacing_state` - Track tension level, phase transitions, spotlight rotation
- `add_npc` - Register a fabricated NPC with a stable `npcId`

### Combat Tools (8)

- `start_combat` - Initialize combat with combatants (inline enemies need only `name`; id auto-slugged, hp/armor/abilities default)
- `roll_initiative` - Roll initiative and set turn order
- `attack` - Perform an attack
- `apply_damage` - Apply damage directly
- `add_combat_condition` - Add condition to combatant
- `next_turn` - Advance to next turn
- `end_combat` - End combat with outcome
- `get_combat_state` - Get current combat state

### Time Tools (5)

- `get_time` - Get current game time and active deadlines
- `set_time` - Set game time (GM override)
- `advance_time` - Advance time by minutes
- `add_deadline` - Create a timed deadline/countdown
- `remove_deadline` - Remove a deadline

### Player Tools (7)

- `create_player` - Add human or AI player
- `get_player` - Get player details
- `list_players` - List all players in session
- `update_player` - Update player status or AI persona
- `delete_player` - Remove a player
- `assign_character` - Link player to character
- `update_companion_state` - Update an AI companion's loyalty, mood, grievances, memories

### Turn Coordination Tools (8)

- `start_turns` - Begin turn-based coordination
- `get_current_turn` - Get active player info
- `advance_turn` - Move to next player
- `end_turns` - Return to free-form play
- `request_player_input` - Mark human player as awaiting input
- `submit_player_action` - Record human player's action
- `get_ai_player_context` - Get context for AI decision
- `submit_ai_player_action` - Record AI player's action

### Location Tools (1) - Party Position

- `set_party_location` - Update the session's current party location (must exist in the active world pack)

### Shop Tools (3) - Commerce

- `browse_shop` - Open a shop from world pack NPC/location data (sets the shop stage)
- `buy_item` - Purchase an item; deducts gold, adds to inventory
- `sell_item` - Sell an inventory item for gold (default 50% of value)

### Rest Tools (1) - Recovery

- `take_rest` - Run a short/long/camp rest: recover HP and stress, advance time, optionally clear conditions

### Dialogue Tools (2) - Structured NPC Conversation

- `start_dialogue` - Start a structured NPC dialogue with portrait and response choices
- `advance_dialogue` - Continue with the next line and choices, or end the conversation

### World Generation Tools (17)

- `generate_world_seed` - Create world foundation from prompt
- `generate_archetypes` - Create playable character classes
- `generate_monsters` - Create enemies by threat tier
- `generate_items` - Create equipment and gear
- `generate_encounters` - Create combat/event/social encounters
- `generate_locations` - Create places with connections
- `generate_npcs` - Create named characters
- `generate_conditions` - Create status effects and conditions
- `generate_narrative` - Create plot hooks and guidance
- `generate_situations` - Create Alexandrian node-based situations
- `generate_arcs` - Create story arcs grouping situations
- `generate_factions` - Create factions with NPCs as members and locations as territory
- `batch_generate` - Return all generation prompts at once for parallel LLM execution
- `save_generation_result` - Save LLM-generated content back to the session
- `get_generation_status` - Check generation progress by phase
- `resume_generation` - Resume interrupted generation from file state
- `assemble_world_pack` - Combine content into final pack

> **Architecture note**: the canonical generation pipeline is the
> deterministic LangGraph workflow in `packages/agents/src/graph/`,
> not these MCP tools. The tools exist for ad-hoc / agent-driven
> use cases. See [`packages/agents/README.md`](./packages/agents/README.md)
> for the full architecture, defense layers, and the playbook for
> adding a new domain.

### World Expansion Tools (4)

- `expand_location` - Add detail to a location
- `expand_archetype` - Add detail to an archetype
- `expand_npc` - Add detail to an NPC
- `expand_monster` - Add detail to a monster

### World Augmentation Tools (2)

- `start_augmentation` - Begin adding new content to existing world pack
- `merge_augmentation` - Merge generated content into world pack

### World Pack Tools (17)

- `validate_world_pack` - Check for errors and missing references
- `export_world_pack` - Export to JSON/markdown
- `import_world_pack` - Import a pack from a JSON file or inline JSON (validated; refuses to replace an existing id unless `overwrite`)
- `list_world_packs` - List all world packs
- `load_world_pack` - Inspect a world pack: meta and section counts by default, a section a page at a time, the whole pack only with `full: true`
- `load_world_summary` - Load compact GM reference (~15KB)
- `delete_world_pack` - Remove a world pack
- `get_archetype` - Get full archetype details
- `get_location` - Get full location details
- `get_npc` - Get full NPC details
- `get_monster` - Get full monster details
- `get_item` - Get full item details
- `get_encounter` - Get full encounter details
- `get_condition` - Get full condition details
- `get_situation` - Get full situation details
- `get_arc` - Get full arc details
- `get_faction` - Get full faction details

### Book Tools (5) - Print-Ready Output

- `generate_rulebook` - Generate the standalone rulebook prompt
- `save_rulebook_result` - Save executed rulebook content
- `generate_world_books` - Generate GM book / player book / bestiary / campaign setting prompts for a world pack
- `save_book_result` - Save executed book content
- `generate_appendices` - Generate appendices (items, conditions, encounters) for a world pack

### Lookup Tools (3) - Deterministic Research

- `quick_research` - Fast entity lookup with fuzzy matching (~5ms per lookup)
- `batch_lookup` - Efficient multi-entity lookup in one call
- `lookup_rule` - Pull exact rulebook entries by id or tag from `@mythxengine/rulebook`

### Clock Tools (7) - Runtime GM Support

- `start_situation_clock` - Begin tracking situation countdown
- `tick_clock` - Advance clock by one stage
- `get_active_clocks` - Query all running clocks
- `pause_clock` - Suspend a clock
- `resume_clock` - Resume a paused clock
- `reveal_clock` - Make a hidden clock visible on the player HUD
- `check_clock_triggers` - Check for triggered effects

### Lead/Clue Tools (5) - Runtime GM Support

- `get_available_leads` - Query discoverable leads
- `reveal_lead` - Mark lead as discovered
- `search_leads` - Find leads by situation/location/NPC
- `get_discovered_leads` - List discovered leads
- `suggest_lead_opportunity` - Three Clue Rule support

### Relationship Tools (5) - Runtime GM Support

- `get_relationship` - Query NPC relationship state
- `initialize_relationship` - Set up NPC tracking
- `update_relationship` - Record interactions, shift attitude
- `list_relationships` - All tracked NPCs
- `get_npc_disposition` - Quick attitude check

### GM Guidance Tool (1) - Runtime GM Support

- `get_gm_guidance` - Contextual advice (stuck, resolution, pacing, tone, npc modes)

### Skill Tools (1) - Runtime GM Playbooks

- `load_skill` - Load a runtime GM skill playbook on demand (combat-runner, companion-intelligence, engine-flows, image-generation, player-interaction)

### Scene Framing Tools (4) - Session Flow

- `analyze_scene` - Detect pacing issues (dragging/rushed)
- `suggest_scene_cut` - Transition recommendations
- `frame_scene` - Generate scene descriptions
- `suggest_actions` - Offer 2-4 action chips for the frame's action bar, with pre-roll `stakes` (position/effect) so the player reads the odds before committing

### Encounter Tools (3) - Session Flow

- `generate_encounter` - Create balanced encounters on-demand
- `scale_encounter` - Adjust difficulty
- `get_encounter_suggestions` - Context-appropriate encounters

### Investigation Tools (8) - Mystery Mode

- `start_investigation` - Begin mystery tracking
- `add_evidence` - Record discovered evidence
- `add_hypothesis` - Track player theories
- `test_hypothesis` - Evaluate against evidence
- `record_null_result` - Log meaningful negative results
- `get_investigation_status` - Full board view
- `suggest_investigation_steps` - Next actions
- `update_investigation_status` - Mark solved/cold/abandoned

### Portable Clue Tools (5) - Flexible Revelations

- `create_portable_clue` - Create flexible revelation
- `get_unrevealed_clues` - Query available clues
- `reveal_clue` - Mark discovered
- `suggest_clue_delivery` - Context-aware introduction
- `import_leads_as_clues` - Convert leads to portable format

### Engagement Tools (4) - Player Investment

- `personalize_content` - Connect to PC backstory
- `treasurify_information` - Package as items/documents
- `mystify_content` - Fragment into discoveries
- `generate_engagement_hooks` - Create varied hooks

## MCP Resources

- `rpg://sessions` - List all sessions
- `rpg://session/:id` - Full session data
- `rpg://session/:id/character/:charId` - Character data

## Claude Desktop Configuration

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "rpg": {
      "command": "node",
      "args": ["/absolute/path/to/mythxengine/packages/mcp-server/dist/index.js"]
    }
  }
}
```

## Environment Variables

- `RPG_MCP_DATA_DIR` - Base directory for all data (default: `./data`). Contains:
  - `mythx.db` - the SQLite database (WAL mode for safe multi-process access —
    MCP server + web app): sessions, world packs, messages, acts, gameplay
    events, story pages, push subscriptions
  - media asset files (world/session images) alongside the db
  - `imagegen-config.json` - the server-side mirror of Settings → Image Gen,
    read on every image generation (never cached at import)
  - Legacy JSON layouts (`<id>.session.json`, `worlds/<pack-id>.world.json`)
    are upgraded by `packages/storage/src/migrate-v0-to-v1.ts`
- `LANGFUSE_PUBLIC_KEY` - Langfuse public key (optional)
- `LANGFUSE_SECRET_KEY` - Langfuse secret key (optional)
- `MYTHX_TRACE_CONTENT` - set to `false` to suppress prompt/response content
  in Langfuse traces (the incognito switch: span structure, timing, and token
  usage still export, but trace/observation inputs and outputs and the AI
  SDK's generation prompts/completions are omitted). Default on; content
  values are capped at 8,000 chars with a truncation marker either way
- `PIXELGEN_URL` - pixelgen server used when Settings → Image Gen has no URL
- `IMAGE_API_URL` / `IMAGE_API_KEY` / `IMAGE_MODEL` - OpenAI-compatible images
  endpoint, used when Settings has no URL (preferred over `PIXELGEN_URL`).
  A URL set in Settings always wins. With none configured, image generation
  is off and frames show no art — there is no default host.

## Key Design Principles

0. **Greenfield project — no legacy data to support.** Don't add backwards-compatibility shims, "legacy tolerance" branches, or migration scaffolding. If a stored entity fails its current schema, that's a bug at the source (generation pipeline, manual edit, etc.) — fix it there, not at every consumer. Validation at API boundaries is strict: invalid in → 400, no exceptions. The same rule applies to renamed fields, removed flags, and changed enum values: delete the old code path, don't keep it for "old data".

1. **Deterministic Engine** - All mechanics use seeded RNG (Mulberry32). Same seed + actions = same outcome.

2. **Pure Game Logic** - Engine package has no I/O, fully testable.

3. **SQLite Persistence** - One `mythx.db` (WAL mode) holds sessions, world packs, and event history, shared safely across processes (MCP server + web app); media assets stay on disk.

4. **Type Safety** - Full TypeScript with Zod validation at boundaries. **Never use `any` type** - always use proper types from the appropriate packages (e.g., `WorldContentPack` from `@mythxengine/worlds`, `SessionState` from `@mythxengine/types`). If types are missing, add them to the source package rather than using `any`.

5. **Tiered Access** - World packs accessible via summary (~15KB) or full pack, with on-demand lookup tools.

6. **Alexandrian Principles** - GM tools implement Three Clue Rule, fail forward, node-based design.

7. **FitD-Inspired Mechanics** - Five-tier outcomes, position/effect framing, stress mechanics, and GM move suggestions.

## Core Mechanics

### Five-Tier Outcome System

Every `roll_test` and `attack` returns an outcome:

| Outcome            | Margin        | Description                           |
| ------------------ | ------------- | ------------------------------------- |
| `critical_success` | ≥10 or nat 20 | Full success + bonus effect           |
| `success`          | ≥0            | Full intended effect                  |
| `partial`          | -4 to -1      | "Yes, but..." - effect + complication |
| `failure`          | <-4           | No success + GM move                  |
| `critical_failure` | nat 1         | Disaster, severe consequences         |

The `success` boolean is kept for backwards compatibility: `true` for critical_success/success, `false` otherwise.

### Position & Effect

Set before rolling to calibrate stakes:

**Position (Risk Level):**

- `controlled` - Safe approach, minor consequences on failure
- `risky` - Standard stakes (default)
- `desperate` - High danger, severe consequences

**Effect Level:**

- `limited` - Partial progress even on success
- `standard` - Full intended result (default)
- `great` - Bonus effects beyond expectation

### GM Moves

On partial/failure, the system suggests contextual GM moves based on position:

| Position   | Suggested Moves                                                   |
| ---------- | ----------------------------------------------------------------- |
| Controlled | drain_resources, reveal_unwelcome_truth                           |
| Risky      | inflict_harm, put_someone_in_spot, tick_clock, offer_hard_bargain |
| Desperate  | inflict_harm (severe), use_their_flaw, turn_move_against_them     |

### Stress Mechanics

Characters track stress (max 9 by default) for FitD-style meta-currency:

- **Push** - After failure/partial, spend 2 stress for +1d6 bonus
- **Resist** - Spend 1-3 stress (by severity) to reduce consequence
- **Flashback** - Spend 2 stress for retroactive preparation
- **Trauma** - When stress exceeds max, gain trauma (narrative consequence)

### Clock Auto-Tick

Both `roll_test` and `attack` support `autoTickClockIds` parameter:

- On partial/failure outcomes, specified clocks automatically tick
- Results include `clocksTicked` array with stage changes
- Events emitted for real-time sync

## Development

### Adding a Shared Tool (Recommended)

Shared tools are transport-agnostic and work with both MCP and LangGraph.

1. Create tool in `packages/tools/src/<domain>/`
2. Define input schema with Zod (single source of truth)
3. Use `defineSharedTool()` helper
4. Export from domain `index.ts`
5. Re-export from `packages/tools/src/index.ts`

```typescript
// packages/tools/src/dice/roll-dice.ts
import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";
import { EventTypes, GameChannels, emitEvent } from "../events/index.js";

export const RollDiceInputSchema = z.object({
  expression: z.string().describe("Dice expression like '2d6+3'"),
  sessionId: z.string().optional().describe("Session ID for deterministic RNG"),
});

export const rollDiceTool = defineSharedTool({
  name: "roll_dice",
  description: "Roll dice using standard notation",
  inputSchema: RollDiceInputSchema,
  emits: [EventTypes.DICE_ROLLED],
  handler: async (input, ctx) => {
    // Access storage via ctx.sessions, ctx.worldPacks
    // Emit events via ctx.eventBus (no-op for MCP, real for LangGraph)
    const session = input.sessionId ? await ctx.sessions.get(input.sessionId) : null;
    // ... implementation
    return { expression: input.expression, total: 7 };
  },
});
```

The MCP adapter in `packages/mcp-server/src/tools/` automatically:

- Converts Zod schema to JSON Schema
- Injects the ToolContext
- Validates input at runtime

### Adding a Legacy MCP Tool

For tools not yet migrated to shared format:

1. Create tool in `packages/mcp-server/src/tools/`
2. Define input schema with Zod AND JSON Schema (keep in sync manually)
3. Create handler function
4. Export MCPToolEntry
5. Add to tools array in module
6. Re-export from `tools/index.ts`

### Engine Extensions

Engine code in `packages/engine/src/` should:

- Have no external dependencies except types
- Be pure functions (state in, state out)
- Use the RNG interface for randomness
- Be fully unit testable
- **NEVER call runtime functions from `@mythxengine/types`** (like `getGMMoves()`) - engine depends only on type definitions

### Architectural Boundary: Engine vs Tools

The monorepo enforces a strict dependency hierarchy: `types → engine → tools → mcp-server`

**Engine Layer** (`packages/engine/src/`):

- **Responsibility**: Pure game mechanics only
- **Returns**: Outcome type (`critical_success`, `success`, `partial`, `failure`, `critical_failure`)
- **Accepts**: Position as input parameter (for context), but does NOT interpret it
- **Example**: `resolveAttack()` computes hit/miss, damage, and outcome based on mechanics

**Tools Layer** (`packages/tools/src/`):

- **Responsibility**: Business logic, GM support, and user-facing features
- **Uses**: Engine functions to compute mechanics
- **Derives**: GM moves by calling `getGMMoves(outcome, position)` from `@mythxengine/types`
- **Returns**: Both mechanical results AND GM guidance (suggestedMoves, consequenceGuidance)
- **Example**: `attackTool` calls `resolveAttack()`, then derives GM moves based on outcome + position

**Why this matters**:

- Engine remains pure, testable, and reusable across different contexts
- GM guidance logic lives in one place (`@mythxengine/types/src/game/gm-moves.ts`)
- Tools layer provides the contextual support GMs need without polluting core mechanics
- Violations of this boundary break the dependency graph and should be rejected in code review

**Example of correct implementation**:

```typescript
// ❌ WRONG - Engine calling getGMMoves()
export function resolveAttack(options: AttackOptions): AttackResult {
  const outcome = determineOutcome(rollMargin);
  const moves = getGMMoves(outcome, options.position); // ❌ Violates boundary!
  return { outcome, suggestedMoves: moves };
}

// ✅ CORRECT - Engine returns outcome, Tools derives moves
// Engine (packages/engine/src/resolution/combat.ts)
export function resolveAttack(options: AttackOptions): AttackResult {
  const outcome = determineOutcome(rollMargin);
  return { outcome, position: options.position }; // ✅ Just mechanics
}

// Tools (packages/tools/src/combat/attack.ts)
const result = resolveAttack({ position: input.position, ... });
const suggestedMoves = result.outcome === "partial" || result.outcome === "failure"
  ? getGMMoves(result.outcome, input.position) // ✅ Tools layer derives
  : undefined;
```

### Tool Organization

Tools are organized by domain:

```
tools/
├── index.ts              # Registry factory, exports all tools
├── dice/                 # Dice rolling and tests
├── stress/               # Push, resist, flashback, recover
├── characters/           # Character CRUD
├── sessions/             # Session management
├── combat/               # Combat tracker
├── time/                 # Game time management
├── players/              # Multi-player support
├── turns/                # Turn coordination
├── clocks/               # Situation clocks + auto-tick
├── leads/                # Lead/clue discovery
├── relationships/        # NPC relationships
├── gm-guidance/          # Contextual GM advice
├── scene-framing/        # Scene pacing
├── encounters/           # Encounter generation
├── investigation/        # Mystery tracking
├── portable-clues/       # Flexible clues
├── engagement/           # Engagement hooks
├── generation/           # World generation tools
├── expansion/            # World expansion tools
└── worldpack/            # World pack management
```

## React Patterns

### WebSocket Hooks with React Strict Mode

React Strict Mode in development double-mounts components to catch side-effect bugs. This creates race conditions with WebSocket connections:

**The Problem:**

1. Effect runs, starts WebSocket connection
2. Cleanup runs immediately (Strict Mode unmount)
3. Cleanup closes WebSocket, sets ref to `null`
4. Effect runs again (Strict Mode remount)
5. Original WebSocket's `onopen` fires after cleanup, but ref is `null`
6. New connection attempts may fail or race with stale callbacks

**The Solution - Always follow this pattern for WebSocket hooks:**

```typescript
const wsRef = useRef<WebSocket | null>(null);
const reconnectAttemptRef = useRef(0);

const connect = useCallback(() => {
  // Close existing WebSocket before creating new one
  if (wsRef.current) {
    const oldWs = wsRef.current;
    wsRef.current = null;
    oldWs.close(1000, "Reconnecting");
  }

  const ws = new WebSocket(url);
  wsRef.current = ws;

  ws.onopen = () => {
    // Check if this WebSocket is still current (handles race conditions)
    if (wsRef.current !== ws) {
      ws.close(1000, "Stale connection");
      return;
    }
    // ... handle open
  };

  ws.onclose = (event) => {
    // Only process if still current WebSocket
    if (wsRef.current !== ws) return;
    wsRef.current = null;
    // ... handle close/reconnect
  };
}, [url]);

useEffect(() => {
  // Reset reconnect counter on fresh mount
  reconnectAttemptRef.current = 0;
  connect();

  return () => {
    const ws = wsRef.current;
    if (ws) {
      wsRef.current = null; // Clear ref BEFORE closing
      ws.close(1000, "Component unmounting");
    }
  };
}, [connect]);
```

**Key rules:**

1. **Clear ref before closing** - Set `wsRef.current = null` before calling `close()` to prevent stale callbacks
2. **Check ref in callbacks** - Always verify `wsRef.current === ws` before processing events
3. **Reset counters on mount** - Don't set reconnect counters to max during cleanup
4. **Close existing before new** - In `connect()`, close any existing WebSocket first

### Persisting State

The app has two settled persistence patterns. Pick based on whether the
server needs to read the value too.

**Pattern 1 — `useLocalStorage` (client-only):** for ephemeral or
strictly client-side state where there's no reason for the server to
care. The `@uidotdev/usehooks` hook handles the reactive read/write and
gives free cross-tab sync via the `storage` event.

```typescript
import { useLocalStorage } from "@uidotdev/usehooks";

function usePendingImage() {
  const [pending, setPending] = useLocalStorage<PendingImage | null>("pending-image", null);

  // Keep a ref to the setter for use in callbacks without causing re-renders
  const setPendingRef = useRef(setPending);
  setPendingRef.current = setPending;

  const onResolved = useCallback(() => {
    setPendingRef.current(null);
  }, []); // No dependency on setPending needed
}
```

Use cases: pending async operations (e.g. image gen requests), draft
state that survives a refresh, transient UI state.

**Pattern 2 — `SettingsContext` slice with server mirror:** for
settings the server needs at request time (LLM connections, telemetry
flag, image-gen config, gateway credentials, etc.). The pattern is
hand-rolled in `apps/web/src/contexts/SettingsContext.tsx`:

- Slice lives on `SettingsState` with a default object.
- `loadFromStorage` / `saveToStorage` read/write the merged
  `rpg-mcp-settings` key in localStorage on mount and on every change.
- A `useEffect` POSTs the slice to a server endpoint
  (`/api/config/<slice>`) so server-side code (chat / world-gen /
  imagegen / OTel filter) reads it from disk via the corresponding
  `getRuntime*` accessor or mirror file.
- For slices that the server can also write (e.g. the LLM connections
  mirror), gate the POST behind a hydration flag so the empty initial
  render doesn't clobber a populated server file.

Don't migrate Pattern 2 slices to `useLocalStorage` — the server mirror
is the load-bearing piece, and `useLocalStorage`'s built-in cross-tab
sync would re-fire the POST flow each time. The hand-rolled merge keeps
control of the round-trip.

## Git workflow

### Stacked PRs on a squash-merge repo

`main` squash-merges PRs. That keeps history flat but breaks "branch
off an unmerged feature branch" stacks: when the parent PR squashes,
its original commit SHA is gone from `main`, so the stacked child
branch still points at a SHA that doesn't exist upstream. Pushing
the child PR shows the parent's diff _as well as_ the child's,
which is wrong.

**Workflow:**

1. **Stacking:** branch off the unmerged parent normally, push as a
   separate PR. Note in the PR description that it's "stacked on #N".
2. **When the parent merges:** rebase the child onto the new `main`:

   ```bash
   git checkout my-stacked-branch
   git fetch origin main
   git rebase origin/main
   git push --force-with-lease origin my-stacked-branch
   ```

   Git detects the parent's squash-equivalent diff is already in
   `main` and auto-skips it during the rebase. The remaining commits
   are just the child's own work. Force-push, PR diff cleans up.

3. **Don't go more than 2 deep.** Each level adds a rebase step;
   three levels means three force-pushes when the bottom merges.

Graphite (`gt`) automates this loop via `gt sync` after a parent
merges, but the org's plan is paid and currently expired — the
manual rebase pattern above is what we use.

> If multiple stacked PRs are in flight and the bottom one merges,
> rebase from bottom-up — rebase the next-up branch onto `main`
> first, force-push, then rebase any further-up branches onto _that_
> branch's new HEAD. The rebase order matches stack order.
