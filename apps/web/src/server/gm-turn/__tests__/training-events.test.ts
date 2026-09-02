/**
 * Training-turn marker tests.
 *
 * The contract that matters downstream: every turn opens with a
 * CHAT_TURN_STARTED carrying `meta.causedBy`, stamps `ctx.currentTurnId`
 * so tool-emitted events group under the same id, and closes exactly
 * once. A turn that skips the open produces `turn_id = NULL` rows the
 * export pipeline cannot group — which is what the frame path was doing.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const publish = vi.fn();
/**
 * Swappable so one test can make the bus itself unavailable — the real
 * failure mode the emitter guards against. Throwing from `publish`
 * instead leaves a recorded throw on the shared mock that vitest reports
 * as an unhandled error even when the code under test swallows it.
 */
let busImpl: () => { publish: typeof publish } = () => ({ publish });
vi.mock("../../eventBus", () => ({ getEventBus: () => busImpl() }));

const { startTrainingTurn } = await import("../training-events");

beforeEach(() => {
  publish.mockReset();
  busImpl = () => ({ publish });
});

function open(ctx: Record<string, unknown> = {}) {
  return startTrainingTurn(ctx as never, {
    sessionId: "s1",
    systemPrompt: "you are the GM",
    transport: "frame",
    worldPackId: "pack",
    activeActNumber: 2,
    messageCount: 4,
  });
}

describe("startTrainingTurn", () => {
  it("stamps currentTurnId so tool events group under the same turn", () => {
    const ctx: Record<string, unknown> = {};
    const handle = open(ctx);
    expect(ctx.currentTurnId).toBe(handle.turnId);
  });

  it("emits a started marker with the grouping key the sink reads", () => {
    const handle = open();

    expect(publish).toHaveBeenCalledTimes(1);
    const [channel, event] = publish.mock.calls[0];
    expect(channel).toContain("s1");
    // `meta.causedBy` is what populates gameplay_events.turn_id.
    expect(event.meta).toEqual({ causedBy: handle.turnId });
    expect(event.payload).toMatchObject({
      turnId: handle.turnId,
      transport: "frame",
      worldPackId: "pack",
      activeActNumber: 2,
      messageCount: 4,
    });
    expect(event.payload.systemPromptHash).toMatch(/^sha256:[0-9a-f]{16}$/);
  });

  it("hashes the system prompt so a prompt change partitions the dataset", () => {
    const a = startTrainingTurn({} as never, {
      sessionId: "s1",
      systemPrompt: "prompt A",
      transport: "frame",
    });
    const hashA = publish.mock.calls[0][1].payload.systemPromptHash;
    publish.mockReset();

    startTrainingTurn({} as never, {
      sessionId: "s1",
      systemPrompt: "prompt B",
      transport: "frame",
    });
    const hashB = publish.mock.calls[0][1].payload.systemPromptHash;

    expect(hashA).not.toBe(hashB);
    expect(a.turnId).toBeTruthy();
  });

  it("pairs the close with the open", () => {
    const handle = open();
    publish.mockReset();

    handle.finish({ outcome: "ok", finishReason: "stop", stepCount: 3, toolsUsed: ["roll_test"] });

    const event = publish.mock.calls[0][1];
    expect(event.meta).toEqual({ causedBy: handle.turnId });
    expect(event.payload).toMatchObject({
      turnId: handle.turnId,
      outcome: "ok",
      finishReason: "stop",
      stepCount: 3,
      toolsUsed: ["roll_test"],
    });
  });

  it("closes at most once, so success and catch can both call it", () => {
    const handle = open();
    publish.mockReset();

    handle.finish({ outcome: "ok" });
    handle.finish({ outcome: "error" });

    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish.mock.calls[0][1].payload.outcome).toBe("ok");
  });

  it("never lets a bus failure reach the caller — a turn must not fail on telemetry", () => {
    busImpl = () => {
      throw new Error("bus down");
    };

    const ctx: Record<string, unknown> = {};
    const handle = open(ctx);

    // The id is still stamped, so in-turn tool events stay correlated
    // even when the marker itself never made it out.
    expect(ctx.currentTurnId).toBe(handle.turnId);
    expect(publish).not.toHaveBeenCalled();

    // And the close is equally survivable.
    handle.finish({ outcome: "ok" });
    expect(publish).not.toHaveBeenCalled();
  });
});
