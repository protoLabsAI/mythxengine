/**
 * POST /frame/turn when the model credential is missing (KJ playtest,
 * 2026-11-30): a turn that throws an `auth-required` failure before any tool
 * call was recorded cannot have committed engine effects, so it settles as a
 * plain `failed` request with no recovery hold, and the route answers with
 * the provider-failure 503. The same failure after a recorded tool call, or
 * after the onSessionStart hook committed its lifecycle flag, still settles
 * as `recovery_required` behind a session hold.
 *
 * Real SQLite and the real request ledger; only runFrameTurn is scripted.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { z } from "zod";
import { LoadAPIKeyError } from "ai";
import { createEmptySession } from "@mythxengine/types";
import { closeSqliteConnections, getDb } from "@mythxengine/storage";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";
import type { DispatchableSharedTool } from "@/lib/guarded-tool-dispatch";
import type { HostGMTurnToolExecutor } from "@/server/gm-turn/host-turn";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-frame-auth-failure-"));
  return { directory, dbPath: join(directory, "fixture.db"), runFrameTurn: vi.fn() };
});

vi.mock("@/lib/data-paths", () => ({ DATA_DIR: fixture.directory, DB_PATH: fixture.dbPath }));
vi.mock("@/server/frames/executor", () => ({ runFrameTurn: fixture.runFrameTurn }));
vi.mock("@/server/frames/schedule-memory", () => ({ scheduleFrameMemory: vi.fn() }));

const { getSessionManager, getFrameTurnRequestManager } = await import("@/lib/sqlite-tool-context");
const { POST: postTurn } = await import("../route");

const fixtureTool: DispatchableSharedTool = {
  name: "roll_dice",
  description: "Fixture roll",
  inputSchema: z.object({ expression: z.string() }),
  handler: async () => ({ total: 4 }),
};

/** A missing key as the AI SDK reports it (AI_LoadAPIKeyError). */
const missingKey = () =>
  new LoadAPIKeyError({ message: "OpenAI API key is missing. Pass it using the 'apiKey' option." });

type TurnOptions = { executeTool: HostGMTurnToolExecutor };

let sessionId: string;
let counter = 0;
beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  sessionId = `auth-failure-${++counter}`;
  await getSessionManager().create(createEmptySession(sessionId, "Auth failure fixture"));
});
afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

async function turn(requestId: string): Promise<Response> {
  const token = await issueSessionToken({
    sessionId,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  return postTurn(
    new Request(`http://localhost/api/sessions/${sessionId}/frame/turn`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: `${SESSION_COOKIE_NAME}=${token}` },
      body: JSON.stringify({ requestId, text: "Look around", expectedTurn: 0 }),
    }),
    { params: Promise.resolve({ sessionId }) }
  );
}

function requestRow(requestId: string) {
  return getDb(fixture.dbPath)
    .prepare(
      "SELECT status, error_code, effects_may_have_committed FROM frame_turn_requests WHERE request_id = ?"
    )
    .get(requestId) as { status: string; error_code: string; effects_may_have_committed: number };
}

function toolRows(requestId: string): number {
  const { n } = getDb(fixture.dbPath)
    .prepare("SELECT COUNT(*) AS n FROM frame_turn_tool_calls WHERE request_id = ?")
    .get(requestId) as { n: number };
  return n;
}

describe("POST /frame/turn on a missing model credential", () => {
  it("settles as a plain failure with no recovery hold when no tool ran", async () => {
    fixture.runFrameTurn.mockRejectedValueOnce(missingKey());
    const requestId = randomUUID();

    const response = await turn(requestId);

    expect(response.status).toBe(503);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.code).not.toBe("FRAME_RECOVERY_REQUIRED");
    expect(body.recoveryRequired).toBeUndefined();
    expect(body.providerFailure).toEqual({ kind: "auth", diagnostic: "auth-required" });
    expect(toolRows(requestId)).toBe(0);
    expect(requestRow(requestId)).toEqual({
      status: "failed",
      error_code: "TURN_FAILED",
      effects_may_have_committed: 0,
    });
    expect(await getFrameTurnRequestManager().inspectSessionRecovery(sessionId)).toBeNull();

    // The session is free: the next turn runs.
    fixture.runFrameTurn.mockRejectedValueOnce(missingKey());
    expect((await turn(randomUUID())).status).toBe(503);
    expect(fixture.runFrameTurn).toHaveBeenCalledTimes(2);
  });

  it("treats the resolver's own no-credential error the same way", async () => {
    fixture.runFrameTurn.mockRejectedValueOnce(
      new Error(
        '[ai-provider] No API key for openai-compatible provider on role "orchestrator" (source: legacy-config).'
      )
    );
    const requestId = randomUUID();

    const response = await turn(requestId);

    expect(response.status).toBe(503);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.providerFailure).toEqual({ kind: "auth", diagnostic: "auth-required" });
    expect(requestRow(requestId).status).toBe("failed");
    expect(await getFrameTurnRequestManager().inspectSessionRecovery(sessionId)).toBeNull();
  });

  it("still requires recovery when a tool call was recorded before the failure", async () => {
    fixture.runFrameTurn.mockImplementationOnce(
      async (_sessionId: string, _input: unknown, options: TurnOptions) => {
        await options.executeTool({
          toolCallId: "tool-1",
          tool: fixtureTool,
          input: { expression: "1d6" },
          execute: async () => ({ total: 4 }),
        });
        throw missingKey();
      }
    );
    const requestId = randomUUID();

    const response = await turn(requestId);

    expect(response.status).toBe(500);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.code).toBe("FRAME_RECOVERY_REQUIRED");
    expect(body.recoveryRequired).toBe(true);
    expect(toolRows(requestId)).toBe(1);
    expect(requestRow(requestId)).toEqual({
      status: "recovery_required",
      error_code: "TURN_FAILED",
      effects_may_have_committed: 1,
    });
    const hold = await getFrameTurnRequestManager().inspectSessionRecovery(sessionId);
    expect(hold?.operationId).toBe(requestId);
  });

  it("still requires recovery when the onSessionStart hook committed before the failure", async () => {
    // The hook's lifecycle flag is a write outside the tool ledger that a
    // retry would skip, losing the opening framing: hold for review.
    fixture.runFrameTurn.mockImplementationOnce(async (id: string) => {
      await getSessionManager().mutate(id, (state) => {
        state.worldState = {
          ...(state.worldState ?? {}),
          lifecycle: { onSessionStart: { completedAt: "2026-11-30T00:00:00.000Z" } },
        };
      });
      throw missingKey();
    });
    const requestId = randomUUID();

    const response = await turn(requestId);

    expect(response.status).toBe(500);
    expect(((await response.json()) as Record<string, unknown>).code).toBe(
      "FRAME_RECOVERY_REQUIRED"
    );
    expect(toolRows(requestId)).toBe(0);
    expect(requestRow(requestId)).toEqual({
      status: "recovery_required",
      error_code: "TURN_FAILED",
      effects_may_have_committed: 1,
    });
    expect(await getFrameTurnRequestManager().inspectSessionRecovery(sessionId)).not.toBeNull();
  });

  it("still requires recovery for a non-credential failure with no tool call", async () => {
    fixture.runFrameTurn.mockRejectedValueOnce(new Error("model stream broke"));
    const requestId = randomUUID();

    const response = await turn(requestId);

    expect(response.status).toBe(500);
    expect(((await response.json()) as Record<string, unknown>).code).toBe(
      "FRAME_RECOVERY_REQUIRED"
    );
    expect(requestRow(requestId).status).toBe("recovery_required");
    expect(await getFrameTurnRequestManager().inspectSessionRecovery(sessionId)).not.toBeNull();
  });
});
