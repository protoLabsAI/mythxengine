import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDatabaseAdapter } from "../db-adapter";
import type { AdapterContext } from "../types";
import {
  type BusEvent,
  type EventBusProvider,
  type PatternHandler,
  matchesPattern,
} from "../../types";

/**
 * Minimal in-memory bus: records pattern subscriptions and replays an
 * emitted event to every matching handler, mirroring the MemoryProvider's
 * PSUBSCRIBE emulation (`matchesPattern`). Only `psubscribe` is exercised
 * by the adapter's setup; the rest satisfy the interface.
 */
function fakeBus(): { bus: EventBusProvider; emit: (channel: string, event: BusEvent) => Promise<void> } {
  const handlers: Array<{ pattern: string; handler: PatternHandler }> = [];
  const bus: EventBusProvider = {
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn((pattern: string, handler: PatternHandler) => {
      handlers.push({ pattern, handler });
      return () => {};
    }),
    publish: vi.fn(),
    publishAndWait: vi.fn(async () => {}),
    getSubscriberCount: vi.fn(() => 0),
    getActiveChannels: vi.fn(() => []),
    close: vi.fn(async () => {}),
  };
  async function emit(channel: string, event: BusEvent): Promise<void> {
    for (const { pattern, handler } of handlers) {
      if (matchesPattern(pattern, channel)) await handler(channel, event);
    }
  }
  return { bus, emit };
}

function stateEvent(payload: unknown): BusEvent {
  return {
    id: "evt-1",
    type: "STATE_UPDATE",
    channel: "session:abc:state",
    timestamp: 1_700_000_000_000,
    source: { type: "server" },
    payload,
  };
}

describe("database adapter — StateUpdateSchema (two-argument z.record)", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function setup() {
    const update = vi.fn().mockResolvedValue(undefined);
    const create = vi.fn().mockResolvedValue(undefined);
    const getPayload = vi.fn().mockResolvedValue({ update, create });
    const adapter = createDatabaseAdapter({ getPayload, persistChat: false, enableEventLog: false });
    const { bus, emit } = fakeBus();
    const context: AdapterContext = { publish: vi.fn() };
    adapter.setup(bus, context);
    return { update, create, emit };
  }

  it("persists a record-shaped state payload to the sessions collection", async () => {
    const { update, emit } = setup();
    await emit("session:abc:state", stateEvent({ hp: 7, location: "blackwater-wharf" }));
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: "sessions",
        where: { sessionId: { equals: "abc" } },
        data: expect.objectContaining({ state: { hp: 7, location: "blackwater-wharf" } }),
      })
    );
  });

  it("rejects a non-record state payload without persisting", async () => {
    const { update, emit } = setup();
    await emit("session:abc:state", stateEvent("not-a-record"));
    expect(update).not.toHaveBeenCalled();
  });
});
