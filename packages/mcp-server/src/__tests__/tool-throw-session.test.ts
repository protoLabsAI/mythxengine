/**
 * A tool that mutates the session and then throws leaves no trace (#828)
 *
 * Session managers hand every caller in a process the same live session
 * object. A tool that changed it and then threw before saving used to
 * leave those changes in the cache, where the next save by any tool wrote
 * them. The adapters now discard the session's snapshot on a throw: the
 * cache entry goes, and so does the read token of every copy already
 * handed out, so a tool running concurrently that holds the same object
 * cannot save the failed tool's changes either (#832).
 * Runs a real SQLite session store behind the MCP adapter.
 */

import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  createEmptySession,
  defineSharedTool,
  StaleSessionError,
  type ToolContext,
} from "@mythxengine/types";
import { createDatabase, initializeSchema, SqliteSessionManager } from "@mythxengine/storage";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { toMCPTool } from "@mythxengine/tools";
import { withSnapshotDrop } from "../tools/snapshot-drop.js";

function setup() {
  const db = createDatabase(":memory:");
  initializeSchema(db);
  const sessions = new SqliteSessionManager(db);
  const ctx = {
    sessions,
    worldPacks: {},
    getRules: async () => getDefaultRulesContext(),
    eventBus: { publish: () => {}, subscribe: () => () => {}, psubscribe: () => () => {} },
  } as unknown as ToolContext;
  return { db, sessions, ctx };
}

const input = z.object({ sessionId: z.string() });

/** Mutates the live session (RNG cursor, a flag), then fails before saving. */
const failsAfterMutating = defineSharedTool({
  name: "fails_after_mutating",
  description: "fixture",
  inputSchema: input,
  handler: async ({ sessionId }, ctx) => {
    const session = await ctx.sessions.get(sessionId);
    session!.rng.cursor += 5;
    session!.flags.push("phantom");
    throw new Error("failed after mutating");
  },
});

/** A well-behaved tool: read, change something, save. */
const setsLocation = defineSharedTool({
  name: "sets_location",
  description: "fixture",
  inputSchema: input,
  handler: async ({ sessionId }, ctx) => {
    const session = await ctx.sessions.get(sessionId);
    session!.currentLocationId = "harbor";
    await ctx.sessions.save(session!);
    return { ok: true };
  },
});

describe("a tool that mutates the session and then throws", () => {
  it("leaves nothing behind for the next reader or the next save", async () => {
    const { db, sessions, ctx } = setup();
    await sessions.create(createEmptySession("s1", "s1"));
    const before = structuredClone(await sessions.get("s1"));

    await expect(toMCPTool(failsAfterMutating, ctx).handler({ sessionId: "s1" })).rejects.toThrow(
      "failed after mutating"
    );

    const after = await sessions.get("s1");
    expect(after!.flags).toEqual(before!.flags);
    expect(after!.rng.cursor).toBe(before!.rng.cursor);

    await toMCPTool(setsLocation, ctx).handler({ sessionId: "s1" });
    const stored = JSON.parse(
      (db.prepare("SELECT state FROM sessions WHERE id = ?").get("s1") as { state: string }).state
    );
    expect(stored.currentLocationId).toBe("harbor");
    expect(stored.flags).not.toContain("phantom");
    expect(stored.rng.cursor).toBe(before!.rng.cursor);
    db.close();
  });
});

describe("a tool running concurrently with one that mutates and throws (#832)", () => {
  it("cannot save the failed tool's half-applied change", async () => {
    const { db, sessions, ctx } = setup();
    await sessions.create(createEmptySession("s1", "s1"));
    const before = structuredClone(await sessions.get("s1"));

    // B reads the shared live session, then waits (a model call, I/O)
    // while A mutates that same object and throws.
    let markRead!: () => void;
    let resume!: () => void;
    const hasRead = new Promise<void>((done) => (markRead = done));
    const paused = new Promise<void>((done) => (resume = done));
    const readsThenWaits = defineSharedTool({
      name: "reads_then_waits",
      description: "fixture",
      inputSchema: input,
      handler: async ({ sessionId }, toolCtx) => {
        const session = await toolCtx.sessions.get(sessionId);
        markRead();
        await paused;
        session!.currentLocationId = "harbor";
        await toolCtx.sessions.save(session!);
        return { ok: true };
      },
    });

    const toolB = toMCPTool(readsThenWaits, ctx).handler({ sessionId: "s1" });
    await hasRead;
    await expect(toMCPTool(failsAfterMutating, ctx).handler({ sessionId: "s1" })).rejects.toThrow(
      "failed after mutating"
    );
    resume();

    // B's read token was revoked with A's snapshot: a retryable refusal,
    // not a silent write of A's phantom change.
    await expect(toolB).rejects.toBeInstanceOf(StaleSessionError);
    const stored = JSON.parse(
      (db.prepare("SELECT state FROM sessions WHERE id = ?").get("s1") as { state: string }).state
    );
    expect(stored.flags).not.toContain("phantom");
    expect(stored.rng.cursor).toBe(before!.rng.cursor);
    expect(stored.currentLocationId).toBe(before!.currentLocationId);

    // Retrying B starts from storage and commits cleanly.
    await toMCPTool(setsLocation, ctx).handler({ sessionId: "s1" });
    const retried = await sessions.get("s1");
    expect(retried!.currentLocationId).toBe("harbor");
    expect(retried!.flags).not.toContain("phantom");
    db.close();
  });
});

describe("a legacy MCP tool that mutates the session and then throws", () => {
  it("leaves nothing behind for the next reader", async () => {
    const { db, sessions } = setup();
    await sessions.create(createEmptySession("s1", "s1"));
    const before = structuredClone(await sessions.get("s1"));

    // Legacy tools take raw args and reach the session manager directly
    const legacy = withSnapshotDrop(
      {
        name: "legacy_fails_after_mutating",
        description: "fixture",
        inputSchema: {},
        handler: async (args) => {
          const session = await sessions.get((args as { sessionId: string }).sessionId);
          session!.flags.push("phantom");
          throw new Error("failed after mutating");
        },
      },
      sessions
    );

    await expect(legacy.handler({ sessionId: "s1" })).rejects.toThrow("failed after mutating");
    expect((await sessions.get("s1"))!.flags).toEqual(before!.flags);
    db.close();
  });
});
