/**
 * How the MCP server sends a tool's result (#817)
 *
 * A result that is already an MCP result (an array of content blocks)
 * passes through; anything else is data, sent as JSON text, even when it
 * has a top-level `content` field of its own. personalize_content's is a
 * string, and passing it through made every MCP client fail with -32602.
 * Calls go through a real server and SDK client over the in-memory
 * transport, so a result the SDK would reject fails here.
 */

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { MCPToolEntry, MCPToolRegistry } from "@mythxengine/types";

// The state managers open the SQLite database at import time, so the
// data dir must point somewhere disposable before they load.
process.env.RPG_MCP_DATA_DIR = mkdtempSync(join(tmpdir(), "mythx-server-results-test-"));

let clients: Client[] = [];

async function connect(tools: MCPToolRegistry): Promise<Client> {
  const { createMCPServer } = await import("../server.js");
  const server = createMCPServer({ name: "server-results-test", version: "0" }, { tools });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "server-results-test-client", version: "0" });
  await client.connect(clientSide);
  clients.push(client);
  return client;
}

async function textOf(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const content = result.content as Array<{ type: string; text: string }>;
  expect(result.isError, content[0]?.text).toBeFalsy();
  return content[0].text;
}

function tool(name: string, result: unknown): MCPToolEntry {
  return {
    name,
    description: name,
    inputSchema: { type: "object", properties: {} },
    handler: async () => result,
  };
}

afterEach(async () => {
  await Promise.all(clients.map((client) => client.close()));
  clients = [];
});

describe("MCP server tool results", () => {
  it("passes an MCP result (content blocks) through as it is", async () => {
    const blocks = { content: [{ type: "text", text: "already formatted" }] };
    const client = await connect(new Map([["formatted", tool("formatted", blocks)]]));

    expect(await textOf(client, "formatted")).toBe("already formatted");
  });

  it("sends a result with a non-array `content` field as JSON data", async () => {
    const data = { content: "a string field", other: 1 };
    const client = await connect(new Map([["data", tool("data", data)]]));

    expect(JSON.parse(await textOf(client, "data"))).toEqual(data);
  });

  describe("personalize_content", () => {
    let client: Client;

    beforeAll(async () => {
      const { importBundledPacks } = await import("../state/bundled-packs.js");
      const [packId] = (await importBundledPacks()).imported;
      const { createToolRegistry } = await import("../tools/index.js");
      client = await connect(createToolRegistry());
      await textOf(client, "create_session", {
        sessionId: "personalize",
        name: "Personalize",
        worldPackId: packId,
      });
      await textOf(client, "create_character", {
        sessionId: "personalize",
        id: "hero",
        name: "Hero",
      });
    }, 60_000);

    it("reaches the client", async () => {
      const text = await textOf(client, "personalize_content", {
        sessionId: "personalize",
        content: "A sealed letter arrives",
        characterId: "hero",
      });

      expect(JSON.parse(text)).toHaveProperty("content");
    });
  });
});
