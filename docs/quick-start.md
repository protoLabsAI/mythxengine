# Quick Start

Get an MCP server running in 10 minutes.

## 1. Create Project

```bash
mkdir my-mcp-server && cd my-mcp-server
pnpm init
```

## 2. Install Dependencies

```bash
pnpm add @modelcontextprotocol/sdk zod
pnpm add -D typescript @types/node
```

## 3. Configure TypeScript

**tsconfig.json**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "dist",
    "declaration": true,
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true
  },
  "include": ["src"]
}
```

**package.json** (add these fields)
```json
{
  "type": "module",
  "main": "dist/index.js",
  "scripts": {
    "build": "tsc",
    "start": "node dist/index.js"
  }
}
```

## 4. Create Server

**src/index.ts**
```typescript
#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

// Create server
const server = new Server(
  { name: "my-mcp-server", version: "0.1.0" },
  { capabilities: { tools: {} } }
);

// Define a tool
const RollInput = z.object({
  sides: z.number().min(2).max(100).default(20),
  count: z.number().min(1).max(10).default(1),
});

// List tools
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "roll",
      description: "Roll dice",
      inputSchema: {
        type: "object",
        properties: {
          sides: { type: "number", description: "Number of sides (default: 20)" },
          count: { type: "number", description: "Number of dice (default: 1)" },
        },
      },
    },
  ],
}));

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name === "roll") {
    const { sides, count } = RollInput.parse(request.params.arguments);
    const rolls = Array.from({ length: count }, () =>
      Math.floor(Math.random() * sides) + 1
    );
    const total = rolls.reduce((a, b) => a + b, 0);

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ rolls, total }, null, 2),
        },
      ],
    };
  }

  return {
    content: [{ type: "text", text: `Unknown tool: ${request.params.name}` }],
    isError: true,
  };
});

// Start server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("MCP Server running on stdio");
}

main().catch(console.error);
```

## 5. Build and Test

```bash
pnpm build
```

Test with MCP Inspector:
```bash
npx @modelcontextprotocol/inspector node ./dist/index.js
```

## 6. Add to Claude

**Claude Code CLI:**
```bash
claude mcp add my-server node /path/to/my-mcp-server/dist/index.js
```

**Claude Desktop** (add to config):
```json
{
  "mcpServers": {
    "my-server": {
      "command": "node",
      "args": ["/path/to/my-mcp-server/dist/index.js"]
    }
  }
}
```

## 7. Use It

```
You: Roll 3d6
Claude: [calls roll tool with sides=6, count=3]
Result: { "rolls": [4, 2, 6], "total": 12 }
```

---

## Next Steps

- Add more tools (see `building-mcp-servers.md`)
- Add state persistence
- Add resources
- Split into packages for larger projects
- Add tests

See the full documentation for advanced patterns.
