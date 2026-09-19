/**
 * POST /api/tools/execute: a tool that mutates the session and then throws
 * leaves no trace (#828).
 *
 * Session managers hand every caller the same live session object, so a
 * change made before a throw would otherwise stay cached for the next save.
 * Storage is a real SQLite file in a temp directory this test owns; the
 * failing tool is a fixture added to the shared tool list.
 */

import { afterAll, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";
import { NextRequest } from "next/server";
import { createEmptySession, type ToolContext } from "@mythxengine/types";
import { closeSqliteConnections } from "@mythxengine/storage";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-tools-execute-"));
  return { directory, dbPath: join(directory, "fixture.db") };
});

vi.mock("@/lib/data-paths", () => ({ DATA_DIR: fixture.directory, DB_PATH: fixture.dbPath }));
vi.mock("@mythxengine/tools", async (original) => {
  const actual = await original<typeof import("@mythxengine/tools")>();
  const { z } = await import("zod");
  const failsAfterMutating = {
    name: "fails_after_mutating",
    description: "fixture",
    inputSchema: z.object({ sessionId: z.string() }),
    handler: async ({ sessionId }: { sessionId: string }, ctx: ToolContext) => {
      const session = await ctx.sessions.get(sessionId);
      session!.flags.push("phantom");
      throw new Error("failed after mutating");
    },
  };
  return { ...actual, allSharedTools: [...actual.allSharedTools, failsAfterMutating] };
});

const { getSessionManager } = await import("@/lib/sqlite-tool-context");
const { POST } = await import("../route");

afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

it("drops the session's cached snapshot when the tool throws", async () => {
  await getSessionManager().create(createEmptySession("s1", "s1"));

  const response = await POST(
    new NextRequest("http://localhost/api/tools/execute", {
      method: "POST",
      body: JSON.stringify({
        sessionId: "s1",
        toolName: "fails_after_mutating",
        params: { sessionId: "s1" },
      }),
    })
  );

  expect(response.status).toBe(500);
  expect((await getSessionManager().get("s1"))!.flags).not.toContain("phantom");
});

it("refuses a malformed body with 400, not 500", async () => {
  const response = await POST(
    new NextRequest("http://localhost/api/tools/execute", { method: "POST", body: "{not json" })
  );

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "Invalid JSON body" });
});
