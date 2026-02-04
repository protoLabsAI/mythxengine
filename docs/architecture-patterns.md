# Architecture Patterns

Design patterns and architectural decisions used in this MCP server.

## Package Dependency Graph

```
@rpg-mcp/types          Zero external deps (only zod for schemas)
     ↑
@rpg-mcp/engine         Pure logic, depends only on types
     ↑
@rpg-mcp/tools          Transport-agnostic tools with adapters
     ↑
     ├─────────────────────────────────────────────────┐
     │                                                 │
@rpg-mcp/mcp-server     I/O: MCP protocol, files   @rpg-mcp/agents    LangGraph agents
                                                       ↑
                                                   @rpg-mcp/prompts    Langfuse-tracked prompts
```

Additional packages:
- `@rpg-mcp/worlds` - World pack schemas (depends on types)
- `@rpg-mcp/prompts` - System prompts with Langfuse integration (standalone)
- `@rpg-mcp/agents` - LangGraph deep agents (depends on tools, prompts)

This layering ensures:
- Types are reusable everywhere
- Engine is fully testable without mocks
- Tools work with MCP, LangGraph, or any future transport
- Server and agents are the only places with side effects

---

## Pure Engine Pattern

The engine package contains **pure functions** with no I/O:

```typescript
// Good: Pure function, all deps passed in
function rollInitiative(combatants: Combatant[], rng: RNG): string[] {
  const results = combatants.map(c => ({
    id: c.id,
    roll: rollDice("d20", rng).total + c.abilities.AGI
  }));
  return results.sort((a, b) => b.roll - a.roll).map(r => r.id);
}

// Bad: Side effects, hard to test
function rollInitiative(combatants: Combatant[]): string[] {
  const results = combatants.map(c => ({
    id: c.id,
    roll: Math.floor(Math.random() * 20) + 1 + c.abilities.AGI  // Non-deterministic!
  }));
  fs.writeFileSync('log.txt', JSON.stringify(results));  // Side effect!
  return results.sort((a, b) => b.roll - a.roll).map(r => r.id);
}
```

### Benefits

1. **Deterministic Testing** - Same inputs = same outputs
2. **Replay Capability** - Record seed + actions, replay exactly
3. **No Mocks Needed** - Pass real (test) data, not mock objects
4. **Portable** - Could run in browser, worker, anywhere

---

## Seeded RNG Pattern

All randomness flows through a seeded RNG:

```typescript
interface RNG {
  random(): number;           // 0 to 1
  integer(min: number, max: number): number;
  getState(): number;         // For persistence
}

// Create from seed
const rng = createRNG(12345);

// Or restore from saved state
const rng = createRNG(session.rngState);

// After operations, save new state
session.rngState = rng.getState();
await saveSession(session);
```

### Why Mulberry32?

- Fast (single multiplication)
- Good statistical properties
- 32-bit state fits in a number
- Deterministic across platforms

```typescript
function mulberry32(seed: number): () => number {
  return function() {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
```

---

## Shared Tool Pattern

Tools are defined once in `@rpg-mcp/tools` and adapted for different transports:

```typescript
// packages/tools/src/dice/roll-dice.ts
import { z } from "zod";
import type { SharedToolDefinition, ToolContext } from "@rpg-mcp/types";

export const RollDiceInputSchema = z.object({
  expression: z.string().describe("Dice expression like '2d6+3'"),
  sessionId: z.string().optional().describe("Session ID for deterministic RNG"),
});

export const rollDiceTool: SharedToolDefinition<typeof RollDiceInputSchema, RollDiceOutput> = {
  name: "roll_dice",
  description: "Roll dice using standard notation",
  inputSchema: RollDiceInputSchema,  // Zod is single source of truth
  emits: ["DICE_ROLLED"],             // Optional: events emitted
  handler: async (input, ctx) => {
    // ctx provides storage and event bus
    const session = input.sessionId
      ? await ctx.sessions.get(input.sessionId)
      : null;
    // ... implementation
    return { expression: input.expression, total: 7 };
  },
};
```

### ToolContext Abstraction

Tools receive a context that abstracts storage and events:

```typescript
interface ToolContext {
  sessions: ISessionManager;      // Session CRUD
  worldPacks: IWorldPackManager;  // World pack CRUD
  getRules: GetRulesFunction;     // Rules context loader
  eventBus: IEventBus;            // Event emission (optional)
}
```

This enables:
- **MCP Server**: File storage + nullEventBus (no-op)
- **LangGraph**: Memory/PayloadCMS + real EventBus
- **Testing**: Mock storage + spy EventBus

### Transport Adapters

**MCP Adapter** (`toMCPTools`):
```typescript
// Converts Zod → JSON Schema, injects context
const mcpTools = toMCPTools(diceTools, createMCPContext());
```

**LangGraph Adapter** (`toLangGraphTools`):
```typescript
// Wraps as LangChain StructuredTool with event emission
const lgTools = toLangGraphTools(diceTools, () => langGraphContext);
```

### EventBus for Real-time Sync

```typescript
// MCP: no-op (file-based, no real-time needs)
export const nullEventBus: IEventBus = {
  publish: () => {},
  subscribe: () => () => {},
  psubscribe: () => () => {},
};

// LangGraph: Memory or Redis implementation
eventBus.publish(GameChannels.state(sessionId), {
  type: EventTypes.DICE_ROLLED,
  payload: { expression, result },
});
```

---

## Deterministic Lookup Pattern

Entity lookups use pure functions instead of LLM subagents:

```typescript
// packages/tools/src/lookup/entity-resolver.ts
interface LookupQuery {
  type: 'monster' | 'npc' | 'location' | 'situation' | 'archetype' | ...;
  id: string;
  includeSecrets?: boolean;  // GM vs player access
  resolveReferences?: boolean;  // Follow cross-references
}

// Pure function - no LLM, no I/O
function resolveEntityLookup(
  pack: WorldContentPack,
  query: LookupQuery
): LookupResult;

// Fuzzy name matching
function searchEntities(
  pack: WorldContentPack,
  query: string,
  types?: LookupEntityType[],
  limit?: number
): SearchResult[];
```

### Why Deterministic?

1. **100x Faster**: ~5ms vs ~500ms with LLM subagent
2. **Zero LLM Cost**: Eliminates 10-20 LLM calls per session
3. **Consistent**: Same query always returns same result
4. **Testable**: Pure functions with no mocks needed

### Shared Tools

Two tools expose the lookup functionality:

```typescript
// Fast single-entity lookup with fuzzy matching
const quickResearchTool = defineSharedTool({
  name: "quick_research",
  inputSchema: z.object({
    worldPackId: z.string(),
    query: z.string(),  // Name, ID, or natural language
    entityType: z.enum([...]).optional(),  // Auto-detect if not provided
    includeSecrets: z.boolean().optional().default(true),
  }),
  handler: async (input, ctx) => {
    const pack = await ctx.worldPacks.get(input.worldPackId);
    const results = searchEntities(pack, input.query, ...);
    return formatEntityAsMarkdown(results[0], { accessLevel: ... });
  },
});

// Efficient multi-entity lookup
const batchLookupTool = defineSharedTool({
  name: "batch_lookup",
  inputSchema: z.object({
    worldPackId: z.string(),
    lookups: z.array(z.object({ type: z.enum([...]), id: z.string() })),
  }),
  handler: async (input, ctx) => { ... },
});
```

### Graph Integration

Deterministic nodes for LangGraph:

```typescript
// packages/agents/src/graph/deterministic-nodes.ts
async function researchWorldPack(
  pack: WorldContentPack,
  query: ResearchQuery
): Promise<ResearchResult> {
  // Parse query to detect entity type
  const entityType = detectEntityType(query.query);

  // Search with fuzzy matching
  const results = searchEntities(pack, query.query, [entityType]);

  // Resolve and format
  const lookup = resolveEntityLookup(pack, { type, id, ... });
  return { markdown: formatEntityAsMarkdown(lookup) };
}
```

---

## Tool Contract Pattern

Every MCP tool follows a consistent structure:

```typescript
interface MCPToolEntry {
  name: string;                              // Unique identifier
  description: string;                       // Shown to AI
  inputSchema: Record<string, unknown>;      // JSON Schema
  handler: (args: unknown) => Promise<unknown>;
}
```

### Input Validation

Shared tools use Zod as single source of truth. The adapter converts Zod → JSON Schema automatically via `zod-to-json-schema`:

```typescript
// Shared tool - Zod only
export const InputSchema = z.object({
  sessionId: z.string().min(1),
  characterId: z.string().min(1),
  damage: z.number().min(0),
});

// MCP adapter handles conversion
const mcpTool = toMCPTool(sharedTool, ctx);
// mcpTool.inputSchema is now JSON Schema
```

Legacy tools still require manual JSON Schema that must be kept in sync with Zod.

---

## Session State Pattern

State is organized by session:

```typescript
interface SessionState {
  metadata: {
    id: string;
    name: string;
    createdAt: string;
    updatedAt: string;
  };
  rng: number;                              // RNG state for determinism
  characters: Record<string, Character>;    // By ID
  enemies: Record<string, Enemy>;           // By ID
  combat: CombatState | null;               // Active combat
  notes: Note[];                            // Session log
}
```

### Why Record<string, T> Over Array?

```typescript
// Array: O(n) lookup, splice for delete
const char = characters.find(c => c.id === id);
characters.splice(characters.indexOf(char), 1);

// Record: O(1) lookup, delete
const char = characters[id];
delete characters[id];
```

### File-Per-Session

Each session is a separate JSON file:

```
data/
├── campaign-2024.json
├── one-shot-goblin.json
└── test-session.json
```

Benefits:
- Easy backup/restore per session
- No database required
- Human-readable for debugging
- Git-friendly (can version control saves)

---

## Error Handling Pattern

Tools should throw descriptive errors:

```typescript
handler: async (args: unknown) => {
  const input = InputSchema.parse(args);

  const session = await sessionManager.get(input.sessionId);
  if (!session) {
    throw new Error(`Session not found: ${input.sessionId}`);
  }

  const character = session.characters[input.characterId];
  if (!character) {
    throw new Error(`Character not found: ${input.characterId}`);
  }

  // Proceed with valid data...
}
```

The server factory catches errors and formats them:

```typescript
try {
  const result = await tool.handler(args);
  return { content: [{ type: "text", text: JSON.stringify(result) }] };
} catch (error) {
  return {
    content: [{ type: "text", text: error.message }],
    isError: true,
  };
}
```

---

## Resource URI Pattern

Resources use custom URI schemes:

```
rpg://sessions                    - List all sessions
rpg://session/{id}                - Full session data
rpg://session/{id}/character/{cid} - Single character
rpg://help                        - Documentation
```

Parsing:

```typescript
async read(uri: string) {
  const url = new URL(uri);
  const path = url.pathname;

  if (path === "/sessions") {
    return { text: JSON.stringify(await listSessions()) };
  }

  const sessionMatch = path.match(/^\/session\/([^/]+)$/);
  if (sessionMatch) {
    const session = await sessionManager.get(sessionMatch[1]);
    return { text: JSON.stringify(session) };
  }

  throw new Error(`Unknown resource: ${uri}`);
}
```

---

## Combat State Machine

Combat follows a clear state machine:

```
                    start_combat
                         │
                         ▼
    ┌─────────────► INITIALIZED
    │                    │
    │             roll_initiative
    │                    │
    │                    ▼
    │    ┌──────── ROUND N ◄───────┐
    │    │           │             │
    │    │       next_turn         │
    │    │           │             │
    │    │           ▼             │
    │    │     TURN (combatant)    │
    │    │           │             │
    │    │    attack/damage/etc    │
    │    │           │             │
    │    │           ▼             │
    │    └─► Last turn? ───No─────►│
    │              │
    │             Yes
    │              │
    │              ▼
    │         New Round
    │              │
    └──────────────┘

         end_combat
              │
              ▼
           ENDED
```

State tracking:

```typescript
interface CombatState {
  active: boolean;
  round: number;
  turnOrder: string[];      // Combatant IDs in initiative order
  turnIndex: number;        // Current position in turnOrder
  currentTurnId: string;    // ID of current combatant
}
```

---

## Condition Duration Pattern

Conditions track duration in various ways:

```typescript
type Duration = number | "permanent" | "until_rest";

interface Condition {
  id: string;
  name: string;
  description: string;
  duration: Duration;
  effects: Effect[];
  stackable: boolean;
}
```

Processing at round end:

```typescript
function processConditions(combatant: Combatant): void {
  combatant.conditions = combatant.conditions.filter(condition => {
    if (typeof condition.duration === "number") {
      condition.duration--;
      return condition.duration > 0;
    }
    return true;  // permanent or until_rest
  });
}
```

---

## Tool Organization Pattern

### Shared Tools (`packages/tools/`)

Transport-agnostic tool definitions (16 tools across 6 domains):

```
packages/tools/src/
├── index.ts              # Re-exports all tools + adapters
├── helpers.ts            # defineSharedTool utility
├── adapters/
│   ├── index.ts
│   ├── mcp-adapter.ts    # SharedTool → MCPToolEntry
│   ├── langgraph-adapter.ts  # SharedTool → LangGraph tool
│   └── zod-to-json.ts    # Zod → JSON Schema
├── context/
│   ├── index.ts
│   ├── mcp-context.ts    # File storage + nullEventBus
│   └── langgraph-context.ts  # With real EventBus
├── events/
│   ├── index.ts
│   ├── channels.ts       # GameChannels, EventTypes
│   └── emitters.ts       # Helper functions
├── dice/                 # 3 tools: roll_dice, roll_test, roll_custom_test
│   ├── index.ts
│   ├── roll-dice.ts
│   ├── roll-test.ts
│   └── roll-custom-test.ts
├── sessions/             # 3 tools: list_sessions, create_session, load_session
│   ├── index.ts
│   ├── list-sessions.ts
│   ├── create-session.ts
│   └── load-session.ts
├── worldpack/            # 2 tools: list_world_packs, load_world_summary
│   ├── index.ts
│   ├── list-world-packs.ts
│   └── load-world-summary.ts
├── characters/           # 4 tools: get, create, update, list
│   ├── index.ts
│   ├── get-character.ts
│   ├── create-character.ts
│   ├── update-character.ts
│   └── list-characters.ts
├── time/                 # 2 tools: get_time, advance_time
│   ├── index.ts
│   ├── get-time.ts
│   └── advance-time.ts
├── notes/                # 2 tools: add_note, search_notes
│   ├── index.ts
│   ├── add-note.ts
│   └── search-notes.ts
└── lookup/               # 2 tools: quick_research, batch_lookup (NEW)
    ├── index.ts          # Re-exports all lookup functionality
    ├── entity-resolver.ts # Pure function entity lookup + fuzzy matching
    ├── formatter.ts      # Markdown formatting (GM/player access)
    └── research-tool.ts  # quick_research + batch_lookup tools
```

Each shared tool exports:
1. Input schema (Zod)
2. Tool definition (`SharedToolDefinition`)
3. Domain index re-exports all tools as array

```typescript
// packages/tools/src/dice/roll-dice.ts
export const RollDiceInputSchema = z.object({ ... });
export const rollDiceTool: SharedToolDefinition<...> = { ... };

// packages/tools/src/dice/index.ts
export * from "./roll-dice.js";
export * from "./roll-test.js";
export const diceTools = [rollDiceTool, rollTestTool, rollCustomTestTool];
```

### MCP Server Tools (`packages/mcp-server/src/tools/`)

MCP-specific adapters that bridge shared tools:

```
packages/mcp-server/src/tools/
├── index.ts              # Registry factory, exports all tools
│
│   MIGRATED (use shared tools via adapter):
├── dice.ts               # → @rpg-mcp/tools/dice
├── sessions.ts           # → @rpg-mcp/tools/sessions
├── worldpack.ts          # → @rpg-mcp/tools/worldpack
├── characters.ts         # → @rpg-mcp/tools/characters
├── time.ts               # → @rpg-mcp/tools/time
├── notes.ts              # → @rpg-mcp/tools/notes
│
│   LEGACY (not yet migrated, define JSON Schema manually):
├── combat.ts
├── players.ts
├── turns.ts
├── clocks.ts
├── leads.ts
├── relationships.ts
├── gm-guidance.ts
├── scene-framing.ts
├── encounters.ts
├── investigation.ts
├── portable-clues.ts
├── engagement.ts
├── generation/
├── expansion/
└── worldpack/            # Additional world pack tools
```

Migrated tools use the adapter pattern:

```typescript
// packages/mcp-server/src/tools/dice.ts
import { diceTools as sharedDiceTools, toMCPTools, createMCPContext } from "@rpg-mcp/tools";

export const diceTools: MCPToolEntry[] = toMCPTools(
  sharedDiceTools,
  createMCPContext({ sessions, worldPacks, getRules })
);
```

Legacy tools still define JSON Schema manually:

```typescript
// packages/mcp-server/src/tools/combat.ts (legacy - not yet migrated)
export const startCombatTool: MCPToolEntry = {
  name: "start_combat",
  description: "...",
  inputSchema: { /* manual JSON Schema - must sync with Zod */ },
  handler: async (args) => { ... },
};
```

### Registry Pattern

```typescript
// packages/mcp-server/src/tools/index.ts
import { diceTools } from "./dice.js";       // Migrated (shared)
import { characterTools } from "./characters.js";  // Legacy

export function createToolRegistry(): MCPToolRegistry {
  const registry = new Map();
  for (const tool of [...diceTools, ...characterTools]) {
    registry.set(tool.name, tool);
  }
  return registry;
}
```

---

## Testing Patterns

### Pure Function Tests

```typescript
describe("rollDice", () => {
  it("is deterministic with same seed", () => {
    const rng1 = createRNG(42);
    const rng2 = createRNG(42);

    expect(rollDice("2d6", rng1)).toEqual(rollDice("2d6", rng2));
  });
});
```

### Tool Handler Tests

```typescript
describe("create_character", () => {
  beforeEach(() => sessionManager.clearCache());
  afterEach(() => deleteSession("test"));

  it("creates character in session", async () => {
    await sessionManager.getOrCreate("test", "Test");

    const result = await createCharacterTool.handler({
      sessionId: "test",
      id: "hero",
      name: "Hero",
    });

    expect(result.character.name).toBe("Hero");

    const session = await sessionManager.get("test");
    expect(session.characters["hero"]).toBeDefined();
  });
});
```

### Integration Tests

Use MCP Inspector or create a test client:

```typescript
import { Client } from "@modelcontextprotocol/sdk/client/index.js";

describe("MCP Integration", () => {
  let client: Client;

  beforeAll(async () => {
    client = new Client({ name: "test", version: "1.0" });
    // Connect to server...
  });

  it("lists tools", async () => {
    const tools = await client.listTools();
    expect(tools.tools.map(t => t.name)).toContain("roll_dice");
  });
});
```

---

## LangGraph Agent Pattern

The `@rpg-mcp/agents` package provides a LangGraph-based deep agent for web frontends.

### Agent Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    System Prompt Stack                       │
├─────────────────────────────────────────────────────────────┤
│  Base: deep-agent/system.md (~260 lines)                    │
│    + Phase prompt (session-selection, gameplay, etc.)       │
│    + Tone guidance (dark, heroic, comedy, mystery, horror)  │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│              Coordinator Agent (claude-sonnet-4-5)          │
│  Tools: load_session, load_world_summary, roll_dice,        │
│         roll_test, get_character, create_character,         │
│         update_character, list_characters, get_time,        │
│         advance_time, add_note, search_notes,               │
│         quick_research, batch_lookup (deterministic)        │
├─────────────────────────────────────────────────────────────┤
│              Subagents          │  Deterministic Lookup     │
│  ┌─────────────┐  ┌───────────┐ │  ┌─────────────────────┐  │
│  │deep-roleplay│  │ ai-player │ │  │ quick_research      │  │
│  │  (sonnet)   │  │ (sonnet)  │ │  │ batch_lookup        │  │
│  └─────────────┘  └───────────┘ │  │ (no LLM, ~5ms)      │  │
│                                 │  └─────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

### Phase Detection

The agent detects game phase from session state:

```typescript
type GamePhase = "session-selection" | "world-creation" | "character-creation" | "gameplay";

function detectGamePhase(session, worldPackId): GamePhase {
  if (!session) return "session-selection";
  if (!worldPackId) return "world-creation";
  if (Object.keys(session.characters).length === 0) return "character-creation";
  return "gameplay";
}
```

### Dynamic Prompt Composition

Prompts are composed at agent creation time:

```typescript
async function loadSystemPrompt(sessionId, worldPackId, phase, tone): Promise<string> {
  // Load base prompt
  let prompt = compileTemplate(baseTemplate, { SESSION_ID, WORLD_PACK_ID });

  // Inject phase-specific guidance
  if (phase) {
    const phasePrompt = await loadPhasePrompt(phase);
    if (phasePrompt) prompt += "\n\n---\n\n" + phasePrompt;
  }

  // Inject tone vocabulary
  if (tone) {
    const toneGuidance = await loadToneGuidance(tone);
    if (toneGuidance) prompt += "\n\n---\n\n" + toneGuidance;
  }

  return prompt;
}
```

### StateGraph Structure

```typescript
const workflow = new StateGraph(RPGAgentStateAnnotation)
  .addNode("initialize", initializeNode)   // Load session, detect phase
  .addNode("rpg_agent", rpgAgentNode)       // Invoke deep agent
  .addNode("wait_for_input", waitNode)      // Human-in-the-loop

  .addConditionalEdges(START, routeFromStart)
  .addEdge("initialize", "rpg_agent")
  .addConditionalEdges("rpg_agent", shouldContinue);
```

### Tool Filtering for Subagents

Subagents receive filtered tool subsets:

```typescript
const COORDINATOR_TOOLS = [
  "load_session", "load_world_summary",
  "roll_dice", "roll_test",
  "get_character", "create_character", "update_character", "list_characters",
  "get_time", "advance_time",
  "add_note", "search_notes",
  // Deterministic research (no LLM calls, ~5ms per lookup)
  "quick_research", "batch_lookup",
] as const;

// Filter shared tools by name
const coordinatorTools = filterToolsByName(allSharedTools, COORDINATOR_TOOLS);
```
