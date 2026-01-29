# Architecture Patterns

Design patterns and architectural decisions used in this MCP server.

## Package Dependency Graph

```
@rpg-mcp/types          Zero external deps (only zod for schemas)
     ↑
@rpg-mcp/engine         Pure logic, depends only on types
     ↑
@rpg-mcp/mcp-server     I/O layer: MCP protocol, file system, state
```

This layering ensures:
- Types are reusable everywhere
- Engine is fully testable without mocks
- Server is the only place with side effects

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

## Tool Contract Pattern

Every tool follows a consistent structure:

```typescript
interface MCPToolEntry {
  name: string;                              // Unique identifier
  description: string;                       // Shown to AI
  inputSchema: Record<string, unknown>;      // JSON Schema
  handler: (args: unknown) => Promise<unknown>;
}
```

### Input Validation

Use Zod for runtime validation:

```typescript
const InputSchema = z.object({
  sessionId: z.string().min(1),
  characterId: z.string().min(1),
  damage: z.number().min(0),
});

handler: async (args: unknown) => {
  const input = InputSchema.parse(args);  // Throws on invalid
  // ... use input.sessionId, input.characterId, input.damage
}
```

### Why Both Zod and JSON Schema?

- **JSON Schema** - MCP protocol requirement, shown to AI
- **Zod** - Runtime validation, type inference, better errors

Keep them in sync manually (or use `zod-to-json-schema` for automation).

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

Group tools by domain:

```
tools/
├── index.ts              # Registry factory, exports all tools
├── dice.ts               # roll_dice, roll_test
├── characters.ts         # Character CRUD
├── sessions.ts           # Session management
├── combat.ts             # Combat tracker
├── time.ts               # Game time, deadlines
├── players.ts            # Multi-player support
├── turns.ts              # Turn coordination
├── clocks.ts             # Situation clocks
├── leads.ts              # Lead/clue discovery
├── relationships.ts      # NPC relationships
├── gm-guidance.ts        # Contextual GM advice
├── scene-framing.ts      # Scene pacing
├── encounters.ts         # Encounter generation
├── investigation.ts      # Mystery tracking
├── portable-clues.ts     # Flexible clues
├── engagement.ts         # Engagement hooks
├── generation/           # World generation tools
│   ├── index.ts
│   ├── world-seed.ts
│   ├── archetypes.ts
│   └── ...
├── expansion/            # World expansion tools
│   ├── index.ts
│   └── ...
└── worldpack/            # World pack management
    ├── index.ts
    ├── assemble.ts
    ├── validate.ts
    ├── export.ts
    ├── manage.ts
    ├── summary.ts        # Compact reference (~15KB)
    └── lookup.ts         # On-demand entity details
```

Each file exports:
1. Individual tool entries (for testing)
2. Array of all tools (for registration)

```typescript
// characters.ts
export const createCharacterTool: MCPToolEntry = { ... };
export const getCharacterTool: MCPToolEntry = { ... };
export const updateCharacterTool: MCPToolEntry = { ... };

export const characterTools = [
  createCharacterTool,
  getCharacterTool,
  updateCharacterTool,
];
```

```typescript
// index.ts
import { characterTools } from "./characters.js";
import { combatTools } from "./combat.js";

export function createToolRegistry(): MCPToolRegistry {
  const registry = new Map();

  for (const tool of [...characterTools, ...combatTools]) {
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
