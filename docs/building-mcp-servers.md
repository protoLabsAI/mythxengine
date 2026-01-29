# Building MCP Servers

A comprehensive guide to creating Model Context Protocol (MCP) servers for use with Claude and other MCP-compatible clients.

## Table of Contents

1. [Overview](#overview)
2. [Project Setup](#project-setup)
3. [Server Architecture](#server-architecture)
4. [Creating Tools](#creating-tools)
5. [State Management](#state-management)
6. [Resources](#resources)
7. [Testing](#testing)
8. [Client Configuration](#client-configuration)
9. [Best Practices](#best-practices)

---

## Overview

### What is MCP?

The Model Context Protocol (MCP) is a standardized protocol for AI assistants to interact with external tools and data sources. An MCP server exposes:

- **Tools** - Functions the AI can call (e.g., `roll_dice`, `create_character`)
- **Resources** - Data the AI can read (e.g., `rpg://session/abc123`)
- **Prompts** - Pre-defined prompt templates (optional)

### How It Works

```
┌─────────────┐         stdio/SSE         ┌─────────────┐
│   Claude    │ ◄──────────────────────► │  MCP Server │
│  (Client)   │    JSON-RPC messages      │  (Your App) │
└─────────────┘                           └─────────────┘
```

1. Client discovers available tools via `tools/list`
2. Client calls tools via `tools/call` with JSON arguments
3. Server executes logic and returns results
4. All communication is JSON-RPC over stdio (or SSE for web)

### Key Dependencies

```json
{
  "@modelcontextprotocol/sdk": "^1.0.0",
  "zod": "^3.23.0"
}
```

---

## Project Setup

### Recommended Structure

For non-trivial servers, use a monorepo to separate concerns:

```
my-mcp-server/
├── packages/
│   ├── types/           # Shared type definitions
│   │   ├── src/
│   │   │   └── index.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── engine/          # Pure business logic (no I/O)
│   │   ├── src/
│   │   │   └── index.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── mcp-server/      # MCP server (tools, resources, state)
│       ├── src/
│       │   ├── index.ts
│       │   ├── server.ts
│       │   ├── tools/
│       │   ├── resources/
│       │   └── state/
│       ├── package.json
│       └── tsconfig.json
│
├── package.json         # Workspace root
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── turbo.json           # Build orchestration
```

### Root Configuration

**package.json**
```json
{
  "name": "my-mcp-server",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "turbo build",
    "test": "turbo test",
    "clean": "turbo clean"
  },
  "devDependencies": {
    "turbo": "^2.0.0",
    "typescript": "^5.4.0"
  }
}
```

**pnpm-workspace.yaml**
```yaml
packages:
  - "packages/*"
```

**tsconfig.base.json**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "composite": true
  }
}
```

**turbo.json**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "test": {
      "dependsOn": ["build"]
    },
    "clean": {
      "cache": false
    }
  }
}
```

### Package Configuration

Each package needs its own `package.json`:

**packages/mcp-server/package.json**
```json
{
  "name": "@my-app/mcp-server",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "scripts": {
    "build": "tsc",
    "clean": "rm -rf dist"
  },
  "dependencies": {
    "@modelcontextprotocol/sdk": "^1.0.0",
    "@my-app/types": "workspace:*",
    "@my-app/engine": "workspace:*",
    "zod": "^3.23.0"
  }
}
```

---

## Server Architecture

### Server Factory Pattern

Create a reusable server factory for consistent setup:

**server.ts**
```typescript
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

// Tool registry type
export interface MCPToolEntry {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: (args: unknown) => Promise<unknown>;
}

export type MCPToolRegistry = Map<string, MCPToolEntry>;

// Resource handler type
export interface ResourceHandler {
  list: () => Promise<Array<{ uri: string; name: string; mimeType?: string }>>;
  read: (uri: string) => Promise<{ text: string } | { blob: string }>;
}

// Server configuration
export interface MCPServerConfig {
  name: string;
  version: string;
}

export interface MCPServerOptions {
  tools: MCPToolRegistry;
  resources?: ResourceHandler;
  onError?: (error: Error, toolName: string) => { message: string; isError: boolean };
}

/**
 * Create an MCP server with the given configuration
 */
export function createMCPServer(
  config: MCPServerConfig,
  options: MCPServerOptions
): Server {
  const server = new Server(
    { name: config.name, version: config.version },
    { capabilities: { tools: {}, resources: {} } }
  );

  // List tools handler
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: Array.from(options.tools.values()).map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    })),
  }));

  // Call tool handler
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const toolName = request.params.name;
    const tool = options.tools.get(toolName);

    if (!tool) {
      return {
        content: [{ type: "text", text: `Unknown tool: ${toolName}` }],
        isError: true,
      };
    }

    try {
      const result = await tool.handler(request.params.arguments);

      // If result already has content field, return as-is
      if (result && typeof result === "object" && "content" in result) {
        return result;
      }

      // Otherwise wrap in standard format
      return {
        content: [
          {
            type: "text",
            text: typeof result === "string" ? result : JSON.stringify(result, null, 2),
          },
        ],
      };
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      const errorResponse = options.onError?.(err, toolName) ?? {
        message: err.message,
        isError: true,
      };

      return {
        content: [{ type: "text", text: errorResponse.message }],
        isError: errorResponse.isError,
      };
    }
  });

  // Resource handlers (if provided)
  if (options.resources) {
    server.setRequestHandler(ListResourcesRequestSchema, async () => ({
      resources: await options.resources!.list(),
    }));

    server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
      const content = await options.resources!.read(request.params.uri);
      return {
        contents: [
          {
            uri: request.params.uri,
            mimeType: "text" in content ? "application/json" : "application/octet-stream",
            ...content,
          },
        ],
      };
    });
  }

  return server;
}

/**
 * Start the MCP server on stdio transport
 */
export async function startMCPServer(server: Server, name: string): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`${name} MCP Server running on stdio`);
}
```

### Entry Point

**index.ts**
```typescript
#!/usr/bin/env node
import { createMCPServer, startMCPServer } from "./server.js";
import { createToolRegistry } from "./tools/index.js";
import { createResourceHandler } from "./resources/index.js";

const SERVER_NAME = "my-mcp-server";
const SERVER_VERSION = "0.1.0";

async function main() {
  const tools = createToolRegistry();
  const resources = createResourceHandler();

  const server = createMCPServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { tools, resources }
  );

  await startMCPServer(server, SERVER_NAME);
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
```

---

## Creating Tools

### Tool Structure

Each tool needs:
1. **Name** - Unique identifier (snake_case)
2. **Description** - What the tool does (shown to AI)
3. **Input Schema** - JSON Schema for arguments
4. **Handler** - Async function that executes the tool

### Basic Tool Example

```typescript
import { z } from "zod";
import type { MCPToolEntry } from "../server.js";

// 1. Define input schema with Zod (for validation)
const GreetInput = z.object({
  name: z.string().min(1),
  formal: z.boolean().optional().default(false),
});

// 2. Create the tool entry
export const greetTool: MCPToolEntry = {
  name: "greet",
  description: "Generate a greeting for someone",

  // 3. JSON Schema for MCP (mirrors Zod schema)
  inputSchema: {
    type: "object",
    properties: {
      name: { type: "string", description: "Name to greet" },
      formal: { type: "boolean", description: "Use formal greeting" },
    },
    required: ["name"],
  },

  // 4. Handler function
  handler: async (args: unknown) => {
    const input = GreetInput.parse(args); // Validate with Zod

    const greeting = input.formal
      ? `Good day, ${input.name}. How may I assist you?`
      : `Hey ${input.name}!`;

    return { greeting };
  },
};
```

### Tool with State Access

```typescript
import { z } from "zod";
import type { MCPToolEntry } from "../server.js";
import { sessionManager } from "../state/manager.js";

const CreateItemInput = z.object({
  sessionId: z.string(),
  name: z.string(),
  description: z.string(),
});

export const createItemTool: MCPToolEntry = {
  name: "create_item",
  description: "Create an item in the session",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      name: { type: "string", description: "Item name" },
      description: { type: "string", description: "Item description" },
    },
    required: ["sessionId", "name", "description"],
  },
  handler: async (args: unknown) => {
    const input = CreateItemInput.parse(args);

    // Load session
    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Create item
    const item = {
      id: crypto.randomUUID(),
      name: input.name,
      description: input.description,
      createdAt: new Date().toISOString(),
    };

    session.items[item.id] = item;
    await sessionManager.save(session);

    return { message: "Item created", item };
  },
};
```

### Tool Registry

Organize tools by domain and create a registry:

**tools/index.ts**
```typescript
import type { MCPToolRegistry } from "../server.js";
import { diceTools } from "./dice.js";
import { characterTools } from "./characters.js";
import { sessionTools } from "./sessions.js";
import { combatTools } from "./combat.js";

export function createToolRegistry(): MCPToolRegistry {
  const registry: MCPToolRegistry = new Map();

  // Register all tools
  const allTools = [
    ...diceTools,
    ...characterTools,
    ...sessionTools,
    ...combatTools,
  ];

  for (const tool of allTools) {
    if (registry.has(tool.name)) {
      throw new Error(`Duplicate tool name: ${tool.name}`);
    }
    registry.set(tool.name, tool);
  }

  return registry;
}
```

### Input Schema Best Practices

```typescript
// Good: Clear descriptions, appropriate types
inputSchema: {
  type: "object",
  properties: {
    characterId: {
      type: "string",
      description: "Unique character identifier"
    },
    damage: {
      type: "number",
      minimum: 0,
      description: "Amount of damage to apply"
    },
    damageType: {
      type: "string",
      enum: ["physical", "magical", "fire", "ice"],
      description: "Type of damage"
    },
    ignoreArmor: {
      type: "boolean",
      description: "Whether to bypass armor (default: false)"
    }
  },
  required: ["characterId", "damage"]
}
```

---

## State Management

### File-Based Persistence

Simple and effective for most use cases:

**state/manager.ts**
```typescript
import { readFile, writeFile, mkdir, rm, readdir } from "fs/promises";
import { join } from "path";

const DATA_DIR = process.env.DATA_DIR || join(process.cwd(), "data");

export interface SessionState {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  // ... your domain data
}

function getPath(sessionId: string): string {
  return join(DATA_DIR, `${sessionId}.json`);
}

export async function loadSession(id: string): Promise<SessionState | null> {
  try {
    const content = await readFile(getPath(id), "utf-8");
    return JSON.parse(content);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export async function saveSession(state: SessionState): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  const updated = { ...state, updatedAt: new Date().toISOString() };
  await writeFile(getPath(state.id), JSON.stringify(updated, null, 2));
}

export async function deleteSession(id: string): Promise<void> {
  try {
    await rm(getPath(id), { force: true });
  } catch {
    // Ignore errors
  }
}

export async function listSessions(): Promise<string[]> {
  try {
    await mkdir(DATA_DIR, { recursive: true });
    const files = await readdir(DATA_DIR);
    return files.filter((f) => f.endsWith(".json")).map((f) => f.replace(".json", ""));
  } catch {
    return [];
  }
}
```

### Session Manager Class

For caching and convenience:

```typescript
export class SessionManager {
  private cache = new Map<string, SessionState>();

  async get(id: string): Promise<SessionState | null> {
    const cached = this.cache.get(id);
    if (cached) return cached;

    const session = await loadSession(id);
    if (session) this.cache.set(id, session);
    return session;
  }

  async save(state: SessionState): Promise<void> {
    await saveSession(state);
    this.cache.set(state.id, state);
  }

  async delete(id: string): Promise<void> {
    await deleteSession(id);
    this.cache.delete(id);
  }

  clearCache(): void {
    this.cache.clear();
  }
}

export const sessionManager = new SessionManager();
```

### Deterministic RNG

For games or simulations, use seeded RNG for reproducibility:

```typescript
// Mulberry32 - fast, good quality 32-bit PRNG
export function mulberry32(seed: number): () => number {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface RNG {
  random(): number;           // 0-1
  integer(min: number, max: number): number;
  getState(): number;
}

export function createRNG(seed: number): RNG {
  let state = seed;
  const next = mulberry32(state);

  return {
    random() {
      state = (state + 0x6d2b79f5) | 0;
      return next();
    },
    integer(min, max) {
      return Math.floor(this.random() * (max - min + 1)) + min;
    },
    getState() {
      return state;
    },
  };
}
```

---

## Resources

Resources let the AI read data without calling tools:

**resources/index.ts**
```typescript
import type { ResourceHandler } from "../server.js";
import { sessionManager, listSessions } from "../state/manager.js";

export function createResourceHandler(): ResourceHandler {
  return {
    async list() {
      const sessions = await listSessions();

      return [
        // Static resource
        {
          uri: "myapp://help",
          name: "Help Documentation",
          mimeType: "text/plain",
        },
        // Dynamic resources
        ...sessions.map((id) => ({
          uri: `myapp://session/${id}`,
          name: `Session: ${id}`,
          mimeType: "application/json",
        })),
      ];
    },

    async read(uri: string) {
      // Parse URI
      const url = new URL(uri);

      if (url.pathname === "/help") {
        return { text: "Welcome to MyApp! Use create_session to get started." };
      }

      const sessionMatch = url.pathname.match(/^\/session\/([^/]+)$/);
      if (sessionMatch) {
        const session = await sessionManager.get(sessionMatch[1]);
        if (!session) {
          throw new Error(`Session not found: ${sessionMatch[1]}`);
        }
        return { text: JSON.stringify(session, null, 2) };
      }

      throw new Error(`Unknown resource: ${uri}`);
    },
  };
}
```

---

## Testing

### Unit Testing Tools

Use Vitest for fast, modern testing:

**tools/__tests__/greet.test.ts**
```typescript
import { describe, it, expect } from "vitest";
import { greetTool } from "../greet.js";

describe("greet tool", () => {
  it("generates informal greeting by default", async () => {
    const result = await greetTool.handler({ name: "Alice" });
    expect(result).toEqual({ greeting: "Hey Alice!" });
  });

  it("generates formal greeting when requested", async () => {
    const result = await greetTool.handler({ name: "Alice", formal: true });
    expect(result).toEqual({
      greeting: "Good day, Alice. How may I assist you?",
    });
  });

  it("throws on missing name", async () => {
    await expect(greetTool.handler({})).rejects.toThrow();
  });
});
```

### Testing with State

```typescript
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createItemTool } from "../items.js";
import { sessionManager } from "../../state/manager.js";
import { deleteSession } from "../../state/manager.js";

describe("create_item tool", () => {
  const testSessionId = "test-session";

  beforeEach(async () => {
    await sessionManager.getOrCreate(testSessionId, "Test");
  });

  afterEach(async () => {
    await deleteSession(testSessionId);
    sessionManager.clearCache();
  });

  it("creates an item in the session", async () => {
    const result = await createItemTool.handler({
      sessionId: testSessionId,
      name: "Magic Sword",
      description: "A glowing blade",
    });

    expect(result.message).toBe("Item created");
    expect(result.item.name).toBe("Magic Sword");

    // Verify persistence
    const session = await sessionManager.get(testSessionId);
    expect(Object.values(session!.items)).toHaveLength(1);
  });
});
```

### Integration Testing with MCP Inspector

The [MCP Inspector](https://github.com/modelcontextprotocol/inspector) lets you test servers interactively:

```bash
npx @modelcontextprotocol/inspector node ./dist/index.js
```

---

## Client Configuration

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "my-server": {
      "command": "node",
      "args": ["/absolute/path/to/dist/index.js"],
      "env": {
        "DATA_DIR": "/path/to/data"
      }
    }
  }
}
```

### Claude Code CLI

```bash
claude mcp add my-server node /absolute/path/to/dist/index.js
```

### Environment Variables

Pass configuration via env:

```json
{
  "mcpServers": {
    "my-server": {
      "command": "node",
      "args": ["./dist/index.js"],
      "env": {
        "DATA_DIR": "./data",
        "LOG_LEVEL": "debug",
        "API_KEY": "secret"
      }
    }
  }
}
```

---

## Best Practices

### Tool Design

1. **Single Responsibility** - Each tool does one thing well
2. **Clear Naming** - Use `verb_noun` format: `create_character`, `roll_dice`
3. **Descriptive Schemas** - The AI reads descriptions to understand usage
4. **Graceful Errors** - Return helpful error messages, not stack traces
5. **Idempotency** - Where possible, make operations safe to retry

### Error Handling

```typescript
handler: async (args: unknown) => {
  const input = InputSchema.safeParse(args);
  if (!input.success) {
    throw new Error(`Invalid input: ${input.error.message}`);
  }

  const session = await sessionManager.get(input.data.sessionId);
  if (!session) {
    throw new Error(`Session not found: ${input.data.sessionId}`);
  }

  // ... rest of handler
}
```

### Logging

Use stderr for logs (stdout is reserved for MCP protocol):

```typescript
console.error("[INFO] Processing request...");
console.error("[ERROR] Failed to load session:", error.message);
```

### Security

1. **Validate All Input** - Use Zod or similar
2. **Sanitize File Paths** - Prevent directory traversal
3. **Limit Resource Access** - Don't expose sensitive files
4. **Rate Limiting** - Consider for expensive operations

### Performance

1. **Cache Aggressively** - Sessions, computed data
2. **Lazy Loading** - Don't load everything at startup
3. **Batch Operations** - Provide bulk tools when useful
4. **Async Everything** - Never block the event loop

### Monorepo Benefits

Separating into packages provides:

- **Testability** - Engine logic tested without I/O
- **Reusability** - Types/engine usable in other contexts
- **Maintainability** - Clear boundaries and dependencies
- **Build Caching** - Turbo caches unchanged packages

---

## Quick Start Checklist

1. [ ] Initialize pnpm workspace
2. [ ] Create `types`, `engine`, `mcp-server` packages
3. [ ] Set up TypeScript with proper module resolution
4. [ ] Create server factory with tool registry
5. [ ] Implement tools with Zod validation
6. [ ] Add file-based state persistence
7. [ ] Write tests for critical paths
8. [ ] Build and test with MCP Inspector
9. [ ] Configure in Claude Desktop/CLI
10. [ ] Document tools and usage

---

## Further Reading

- [MCP Specification](https://spec.modelcontextprotocol.io/)
- [MCP SDK Documentation](https://github.com/modelcontextprotocol/sdk)
- [MCP Inspector](https://github.com/modelcontextprotocol/inspector)
- [Zod Documentation](https://zod.dev/)
- [Turborepo Guide](https://turbo.build/repo/docs)
