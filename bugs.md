# Bugs & Technical Debt

## Open

### Duplicated Zod/JSON Schema in MCP Tools
**Location:** `packages/mcp-server/src/tools/*.ts`

**Issue:** Each MCP tool defines both a Zod schema for runtime validation AND a separate JSON schema for the `inputSchema` property. These are manually kept in sync, which is error-prone.

**Example:**
```typescript
// Zod schema
const RollCustomTestInput = z.object({
  sessionId: z.string().describe("Session ID"),
  testId: z.string().describe("Custom test ID"),
});

// Duplicated JSON schema
inputSchema: {
  type: "object",
  properties: {
    sessionId: { type: "string", description: "Session ID" },
    testId: { type: "string", description: "Custom test ID" },
  },
  required: ["sessionId", "testId"],
}
```

**Fix:** Use `zod-to-json-schema` to generate JSON schema from Zod schema automatically. Create a helper like:
```typescript
import { zodToJsonSchema } from "zod-to-json-schema";

function createTool(name: string, description: string, schema: z.ZodType, handler: Function): MCPToolEntry {
  return {
    name,
    description,
    inputSchema: zodToJsonSchema(schema),
    handler,
  };
}
```

**Priority:** Low - works correctly, just maintenance burden

---

## Resolved

*(None yet)*
