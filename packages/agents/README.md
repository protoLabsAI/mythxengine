# `@mythxengine/agents`

LangGraph workflows + helpers for the MythxEngine system. Today this
package owns one production graph (world generation) plus shared
helpers used by the AI-SDK chat surface.

| Export                   | Purpose                                                                                                           |
| :----------------------- | :---------------------------------------------------------------------------------------------------------------- |
| `createWorldGenWorkflow` | Deterministic world-pack generation (PR #244–#247) — registered as `worldGenAgent` in `apps/agent/langgraph.json` |
| `buildSystemPrompt` etc. | System-prompt assembly shared between `/api/chat` (streamText) and world-gen                                      |
| `startChatTurnSpan` etc. | OTel telemetry helpers used by `/api/chat` to wrap each chat turn                                                 |

> **Historical note.** This package used to also ship `createRPGDeepAgent`
>
> - `createRPGGraph` + the COORDINATOR / PLAYER_RESEARCHER / DEEP_ROLEPLAY /
>   AI_PLAYER subagent factories that drove a CopilotKit-fronted RPG chat
>   agent. That stack was removed when chat moved off LangGraph onto Vercel
>   AI SDK's `streamText` path. See
>   [`docs/dev/langgraph/chat-architecture.md`](../../docs/dev/langgraph/chat-architecture.md)
>   for the current chat design.

The rest of this README focuses on the world-gen workflow, which has
the most moving parts and the most history.

## Build and type safety

`pnpm --filter @mythxengine/agents build` bundles the runtime and emits public
declarations from source using the workspace's pinned native TypeScript compiler.
`typecheck` runs the same compiler without emitting files; development watch
builds regenerate declarations too. The unused Deep Agents coordinator factory
and handwritten declaration copies have been removed. Production generation
continues to use `createWorldGenWorkflow` directly.

## World Generation Architecture

`createWorldGenWorkflow()` produces a compiled LangGraph that turns a
one-line campaign seed into a fully-cross-referenced `WorldContentPack`.
The flow:

```text
START
  ↓
generateSeed                                  (single LLM call, produces
                                               canonical IDs for all 9 entity
                                               domains; narrative is a parallel
                                               wave-1 worker that produces
                                               guidance, not entities)
  ↓
[7 wave-1 workers in parallel]
  generateArchetypes
  generateMonsters
  generateItems
  generateEncounters
  generateLocations
  generateNPCs
  generateNarrative
  ↓
wave1Complete                                 (convergence)
  ↓
[3 wave-2 workers in parallel]
  generateSituations
  generateArcs
  generateFactions
  ↓
assembleWorldPack
  ↓
END
```

Wave 1 workers receive only the seed (their inputs are independent of
each other). Wave 2 workers depend on wave-1 content (locations + NPCs)
and run after wave-1 converges.

### The seed step is the load-bearing piece

This is where the cross-reference contract is established. Without
seed-time coordination, parallel wave-1 workers would each invent
their own IDs (the archetype generator imagining `item:pulse-rifle`,
the items generator producing `item:rifle-pulse`) and cross-references
would silently dangle.

The seed prompt asks the LLM to produce **names + concepts** for every
entity across all 9 entity domains:

- archetypes, items, monsters, encounters, locations, npcs (wave 1, 6 domains)
- situations, arcs, factions (wave 2, 3 domains)

A 7th wave-1 worker, `generateNarrative`, runs in parallel with the
entity workers but produces narrative guidance (themes, tone notes,
GM hooks) rather than entities — that's why the diagram shows 10
parallel workers but the seed only allocates IDs for 9 domains.

The seed parser then **deterministically slugifies** each name into a
canonical ID (`<domain>:<slug>`). The resulting `WorldSeed` is the
manifest every wave generator references.

### Tier targets are guidance, not caps

`SEED_TARGETS` (in `world-gen-state.ts`) lists per-domain entity counts
for `small`/`medium`/`large` tiers. These are inlined into the seed
prompt. If the model overproduces (target 8 monsters → emits 10) we
run with 10 — wave nodes derive their generation count from
`worldSeed.<domain>Seeds.length` so the rest of the workflow scales
to whatever the model picked. Shortages still trigger retry-with-feedback.

### Wave generators consume the manifest

Each wave-1 / wave-2 node:

1. Pulls its target list from `worldSeed.<domain>Seeds`
2. Embeds the **canonical IDs in order** in its prompt: "generate
   archetypes for these IDs in this exact order…"
3. Embeds **cross-domain ID lists** the model may reference: "items
   available: …", "locations available: …"
4. Parses the LLM's XML output
5. **Reassigns parsed entity IDs by position** from the manifest
   (`reassignIdsByPosition`) — even if the LLM deviated from the
   suggested IDs, the resulting entities get canonical IDs by index
6. **Runs cross-reference resolution** against the seed manifests
   (`resolveArchetypeRefs`, `resolveLocationRefs`, etc.) — see below

## Defense layers (prevention → repair)

Six layers stack to prevent and repair cross-reference breakage. Each
came from a real failure mode observed in production gen runs.

### 1. Pre-allocate canonical IDs in the seed (PR #245)

The seed is the only step that names entities. Wave generators don't
invent IDs — they receive the manifest and use the IDs in order. This
is **prevention**: the most common bug class (parallel generators
disagreeing on IDs) becomes structurally impossible.

### 2. Seed retry on parse error (PR #247)

The seed step is one LLM call producing complex XML. Single failure
used to kill the workflow ("Required tag `<name>` not found or empty").
Now wrapped in `runSeedWithFeedback`:

- Up to 3 attempts with 1.5s delay
- Provider errors (timeout, rate-limit, auth) clear the feedback and
  retry with the original prompt
- Parse errors append the actual error message to the next prompt as
  a `CORRECTION REQUIRED` block

### 3. Seed retry on count shortage (PR #247)

After a successful parse, `checkSeedShortages` validates that all 9
entity domains met `target - 1` (off-by-one tolerance). Shortages re-prompt
with explicit feedback: "monster_seeds: got 5, need 8". Excesses pass
through unchanged.

### 4. Prefix normalization (PR #246)

Some models emit bare slugs (`pulse-rifle`) instead of canonical IDs
(`item:pulse-rifle`) inside cross-reference fields. `normalizeRef` /
`normalizeRefs` (in `@rpg-mcp/tools/manifest-helpers`) prepend the
expected prefix when the captured value lacks `:`. Trims whitespace
and drops empty entries.

Applied in entity parsers (archetype.startingItems, location.connections,
npc.locations, encounter combat/social, faction.territory/keyMembers,
arc.situationIds/climax, situation.actors/locations).

### 5. Structured-only encounter blocks (PR #246)

The legacy `<participants>` block mixed monster + NPC IDs in one list,
forcing the parser to pattern-match prefixes. Removed entirely.
Encounters now emit ONE typed block matching `<type>`:

- `<type>combat</type>` → `<combat><monsters><monster><monster_id>...`
- `<type>social</type>` → `<social><npcs><npc_id>...`
- `<type>exploration|puzzle|event</type>` → `<event><choices>...`

The parser enforces type ↔ block matching: a `combat`-typed encounter
with only a `<social>` block ignores the social block.

### 6. Fuzzy resolve against manifest (PR #247)

After parsing, every cross-reference field on every entity gets
checked against the relevant seed manifest:

- **Exact match** → keep
- **Levenshtein distance ≤ 2** with single clear winner → substitute,
  log warning (e.g. `nanoite-repair-paste` → `nanite-repair-paste`)
- **Ambiguous fuzzy** (multiple equally-close candidates) → drop
  rather than guess wrong
- **No match** → drop with warning log including the original ref +
  parent entity ID

`resolveRef` / `resolveRefs` for arrays + records; `resolveSingleRef`
wrapper in `world-gen-nodes.ts` adds trace logging for single-value
sites (combat spawns, situation actors, arc.climax/hub, etc.).

Each domain gets its own helper in `world-gen-nodes.ts`:
`resolveArchetypeRefs`, `resolveMonsterRefs`, `resolveEncounterRefs`,
`resolveLocationRefs`, `resolveNPCRefs`, `resolveFactionRefs`,
`resolveSituationRefs`, `resolveArcRefs`. Each takes the parsed
entity list + the `WorldSeed` and returns the patched list.

## Adding a new domain

If you add a 10th entity domain (e.g. `vehicles`), the touch points are:

1. **Schema** (`packages/worlds/src/schema/world.ts`): add
   `WorldVehicleSchema`, then `vehicles: z.record(WorldVehicleSchema)`
   on `WorldContentPackSchema`.
2. **Seed schema** (`packages/worlds/src/schema/generation.ts`): add
   `vehicleSeeds` to `WorldSeedSchema`.
3. **Seed parser** (`packages/tools/src/generation/parsers/seed-parser.ts`):
   parse the new `<vehicle_seeds>` block, allocate IDs.
4. **Seed prompt** (`world-gen-nodes.ts` `generateSeedNode`): add the
   `<vehicle_seeds>` XML format and update the `Target counts:` list.
5. **Tier targets** (`world-gen-state.ts` `SEED_TARGETS`): add
   `vehicles: N` to small/medium/large.
6. **Entity parser** (`packages/tools/src/generation/parsers/vehicle-parser.ts`):
   parse `<vehicles>` XML, normalize cross-refs at parse time.
7. **Wave node** (`world-gen-nodes.ts`): add `generateVehiclesNode`
   following the archetype/monster pattern. Read targets from
   `worldSeed.vehicleSeeds`, embed manifest in prompt, reassign IDs
   by position, call `resolveVehicleRefs` after parse.
8. **Resolve helper** (`world-gen-nodes.ts`): `resolveVehicleRefs`
   with the cross-ref fields you added (e.g. owners → npcs).
9. **State annotation** (`world-gen-state.ts`): add `vehicles` array
   field with the standard parallel-collect reducer.
10. **Workflow** (`world-gen-workflow.ts`): add the node, the dispatch
    in `dispatchWave1Workers` or `dispatchWave2Workers` (depending on
    deps), and the convergence edge.
11. **Assemble node** (`world-gen-nodes.ts` `assembleWorldPackNode`):
    include `state.vehicles` in `contentCounts` and `worldPack`.
12. **Tests** (`packages/agents/src/__tests__/world-gen-workflow.test.ts`):
    add `vehicles` to the domains list in the all-tiers test.

## Configuration

The world-gen workflow uses the `world-generator` LLM role from
`packages/agents/src/config/llm-config.ts`. By default this resolves
to the `creative` tier (high-temperature, 16K max-tokens). Override
with `RPG_LLM_API_KEY_WORLD_GENERATOR` or via `llm-config.json`.

## Tracing

Every LLM call is wrapped in a Langfuse callback handler when
`LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` are set. Trace names
follow the pattern `world-gen:<step>` (`world-gen:seed`,
`world-gen:archetypes`, etc.). Seed retries are tagged with
`metadata.attempt`.

## Agent-Flow Lock-In (cc-2.18 patterns)

The chat-side agent loop adopts four patterns extracted from the
leaked Claude Code 2.18 source. Each pattern sits at a different
seam of the request lifecycle; together they make the orchestrator
loop feel less like a single black-box `streamText` call and more
like a structured pipeline with named hookpoints.

### Skills (load on demand)

Domain-specific guidance fragments live at
`packages/prompts/src/skills/<name>.md` with frontmatter (`name`,
`description`, `when_to_load`). The orchestrator's pinned slab
emits a one-line index per skill — the agent reads the index and
calls `load_skill({ name })` to pull a body when the situation
matches its purpose.

Currently shipped: `image-generation`, `engine-flows`,
`companion-intelligence`, `player-interaction`. Cumulative ~327 LOC
/ ~3.5K tokens off the always-loaded pinned slab per gameplay turn,
with no loss of access to the underlying guidance.

Loader: `getSkill(name)` / `listSkills()` in
`@mythxengine/prompts`. Tool: `load_skill` from
`@mythxengine/tools`.

### Tool lifecycle (gate → preTool → handler → postTool)

`apps/web/src/lib/tool-adapter.ts` (the AI SDK adapter) now runs
each tool through:

```
schema validation → gate → preTool → handler → postTool transform
```

- **`gate`** — pre-execution permission check. Returns
  `{ allow: false, reason }` to short-circuit with a structured
  denial the LLM reads as `{ status: "denied", reason }`. Used to
  enforce game-mechanic invariants (e.g. `attack` requires combat
  active, `take_rest` requires combat NOT active). Mirror of
  cc-2.18 `wrappedCanUseTool` in `QueryEngine.ts:244-271`.
- **`preTool`** / **`postTool`** — observation + transform hooks
  for cross-domain reactions (cc-2.18 `Tool.ts:476-481` observer
  chain). Foundation only today; no concrete adopters live in the
  codebase yet (existing tools emit their own audit events through
  the event bus).

Hooks are wrapped in try/catch in the adapter — a buggy hook can't
break the tool. Errors log a warning and the handler result passes
through unchanged.

### Subagent dispatch

`apps/web/src/lib/subagents/` ships a `dispatch_subagent` tool that
spawns a focused worker with:

1. A narrowed tool subset (per-persona `toolNames`)
2. A persona-specific system prompt slice (much smaller than the
   orchestrator's pinned slab)
3. A short `stepCap` (workers resolve one beat)

The dispatcher uses `generateText` (non-streaming) and shares the
parent's `ToolContext` so subagent tool calls land in the same
session storage / event bus / turn-id grouping. A per-turn budget
(3 dispatches / chat request) prevents cost runaway.

Three personas ship today:

- `npc_dialogue` — voices a single NPC with a sharper, more
  characterful line than the orchestrator's broad narration.
- `combat_runner` — resolves one combat beat (read state, pick best
  action, execute, narrate briefly).
- `scene_framer` — produces a cinematic scene transition card for
  mid-narration hand-offs.

Adding a persona: one entry in
`apps/web/src/lib/subagents/personas.ts`. Recovers part of the
COORDINATOR / DEEP_ROLEPLAY split that got removed when chat moved
off LangGraph onto streamText. Mirror of cc-2.18
`coordinator/coordinatorMode.ts:111-369`.

### Typed termination envelope

`/api/chat` emits paired `CHAT_TURN_STARTED` ↔ `CHAT_TURN_FINISHED`
events on the bus. The finished event carries a structured
discriminator:

- `outcome: "success" | "step_cap" | "error"`
- `finishReason` (the AI SDK's reason — `stop` / `tool-calls` /
  `length` / etc.)
- `errorKind: "credential" | "provider"` on the error path
- `phase: "setup"` when the turn dies before `streamText()` returns

Subscribers (story-page generator, training sink, future
automation) can react to specific outcomes instead of polling. The
chat route's outer catch emits a synthetic finish on the
synchronous-throw path, so subscribers always see one
`CHAT_TURN_FINISHED` per `CHAT_TURN_STARTED` — invariant the act-
active POST endpoint can rely on. Mirror of cc-2.18
`QueryEngine.ts:842-1117`.

### Parked

cc-2.18's `interruptBehavior` (per-tool cancellation policy) is on
file but not implemented — the chat route currently has no
`AbortController` plumbing, so adding the field without wiring it
end-to-end would leave dead code. Picking this up requires building
the cancellation infrastructure first; defer until a concrete
cancellation use case lands (e.g. a "stop generation" button).
