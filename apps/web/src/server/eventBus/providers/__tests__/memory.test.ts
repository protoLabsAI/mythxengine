/**
 * Direct tests for MemoryEventBusProvider — the event bus the web app uses
 * in dev and whenever REDIS_URL is unset (eventBus/index.ts).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryEventBusProvider } from "../memory";
import { createEvent, type BusEvent } from "../../types";

interface TestPayload {
  n: number;
}

function makeEvent(channel: string, n = 1): BusEvent<TestPayload> {
  return createEvent<TestPayload>("TEST_EVENT", channel, { n }, { type: "system" });
}

describe("MemoryEventBusProvider", () => {
  let bus: MemoryEventBusProvider;

  beforeEach(() => {
    bus = new MemoryEventBusProvider();
    // The provider logs on close and warns when used after close; keep test output clean.
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(async () => {
    await bus.close();
    vi.restoreAllMocks();
  });

  describe("subscribe + publish", () => {
    it("dispatches a published event to the channel's handler", () => {
      const received: BusEvent<TestPayload>[] = [];
      bus.subscribe<TestPayload>("session:a:chat", (event) => {
        received.push(event);
      });

      const event = makeEvent("session:a:chat", 7);
      bus.publish("session:a:chat", event);

      expect(received).toEqual([event]);
      expect(received[0]?.payload.n).toBe(7);
    });

    it("does not dispatch to handlers on other channels", () => {
      const handler = vi.fn();
      bus.subscribe("session:a:chat", handler);

      bus.publish("session:b:chat", makeEvent("session:b:chat"));

      expect(handler).not.toHaveBeenCalled();
    });

    it("tracks subscriber counts and active channels", () => {
      bus.subscribe("session:a:chat", () => {});
      bus.subscribe("session:a:chat", () => {});
      bus.subscribe("session:a:state", () => {});

      expect(bus.getSubscriberCount("session:a:chat")).toBe(2);
      expect(bus.getSubscriberCount("session:a:state")).toBe(1);
      expect(bus.getSubscriberCount("session:none")).toBe(0);
      expect(bus.getActiveChannels().sort()).toEqual(["session:a:chat", "session:a:state"]);
    });

    it("keeps dispatching to other handlers when one throws or rejects", async () => {
      const after = vi.fn();
      bus.subscribe("ch", () => {
        throw new Error("sync boom");
      });
      bus.subscribe("ch", () => Promise.reject(new Error("async boom")));
      bus.subscribe("ch", after);

      expect(() => bus.publish("ch", makeEvent("ch"))).not.toThrow();
      expect(after).toHaveBeenCalledTimes(1);

      // Let the rejected promise's catch run so it doesn't surface as unhandled.
      await Promise.resolve();
      expect(console.error).toHaveBeenCalledTimes(2);
    });
  });

  describe("unsubscribe", () => {
    it("removes the handler so later publishes skip it", () => {
      const handler = vi.fn();
      const unsubscribe = bus.subscribe("ch", handler);

      bus.publish("ch", makeEvent("ch", 1));
      unsubscribe();
      bus.publish("ch", makeEvent("ch", 2));

      expect(handler).toHaveBeenCalledTimes(1);
      expect(bus.getSubscriberCount("ch")).toBe(0);
      expect(bus.getActiveChannels()).not.toContain("ch");
    });

    it("only removes its own handler", () => {
      const kept = vi.fn();
      const removed = vi.fn();
      bus.subscribe("ch", kept);
      const unsubscribe = bus.subscribe("ch", removed);

      unsubscribe();
      bus.publish("ch", makeEvent("ch"));

      expect(kept).toHaveBeenCalledTimes(1);
      expect(removed).not.toHaveBeenCalled();
      expect(bus.getSubscriberCount("ch")).toBe(1);
    });

    it("removes a pattern handler", () => {
      const handler = vi.fn();
      const unsubscribe = bus.psubscribe("session:*:chat", handler);

      unsubscribe();
      bus.publish("session:a:chat", makeEvent("session:a:chat"));

      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe("psubscribe", () => {
    it("receives matching channels and skips non-matching ones for a single-segment wildcard", () => {
      const channels: string[] = [];
      bus.psubscribe<TestPayload>("session:*:chat", (channel) => {
        channels.push(channel);
      });

      bus.publish("session:a:chat", makeEvent("session:a:chat"));
      bus.publish("session:b:chat", makeEvent("session:b:chat"));
      bus.publish("session:a:state", makeEvent("session:a:state"));
      // `*` does not cross a `:` segment boundary.
      bus.publish("session:a:b:chat", makeEvent("session:a:b:chat"));
      bus.publish("world:a:chat", makeEvent("world:a:chat"));

      expect(channels).toEqual(["session:a:chat", "session:b:chat"]);
    });

    it("passes the channel and the event to the pattern handler", () => {
      const handler = vi.fn();
      bus.psubscribe("imagegen:*:progress", handler);

      const event = makeEvent("imagegen:req-1:progress", 3);
      bus.publish("imagegen:req-1:progress", event);

      expect(handler).toHaveBeenCalledWith("imagegen:req-1:progress", event);
    });

    it("lets `**` match across segment boundaries", () => {
      const channels: string[] = [];
      bus.psubscribe("session:**", (channel) => {
        channels.push(channel);
      });

      bus.publish("session:a:chat", makeEvent("session:a:chat"));
      bus.publish("session:a:b:c", makeEvent("session:a:b:c"));
      bus.publish("global:errors", makeEvent("global:errors"));

      expect(channels).toEqual(["session:a:chat", "session:a:b:c"]);
    });

    it("treats regex metacharacters in the pattern literally", () => {
      const handler = vi.fn();
      bus.psubscribe("a.b:*", handler);

      bus.publish("axb:1", makeEvent("axb:1"));
      bus.publish("a.b:1", makeEvent("a.b:1"));

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith("a.b:1", expect.anything());
    });
  });

  describe("dispatch order", () => {
    it("runs direct handlers in subscription order, then pattern handlers in subscription order", () => {
      const order: string[] = [];
      bus.psubscribe("ch:*", () => {
        order.push("pattern-1");
      });
      bus.subscribe("ch:x", () => {
        order.push("direct-1");
      });
      bus.psubscribe("ch:**", () => {
        order.push("pattern-2");
      });
      bus.subscribe("ch:x", () => {
        order.push("direct-2");
      });
      bus.subscribe("ch:x", () => {
        order.push("direct-3");
      });

      bus.publish("ch:x", makeEvent("ch:x"));

      expect(order).toEqual(["direct-1", "direct-2", "direct-3", "pattern-1", "pattern-2"]);
    });

    it("dispatches each published event fully before the next, in publish order", () => {
      const seen: Array<[string, number]> = [];
      bus.subscribe<TestPayload>("ch", (event) => {
        seen.push(["h1", event.payload.n]);
      });
      bus.subscribe<TestPayload>("ch", (event) => {
        seen.push(["h2", event.payload.n]);
      });

      bus.publish("ch", makeEvent("ch", 1));
      bus.publish("ch", makeEvent("ch", 2));

      expect(seen).toEqual([
        ["h1", 1],
        ["h2", 1],
        ["h1", 2],
        ["h2", 2],
      ]);
    });
  });

  describe("publishAndWait", () => {
    it("resolves after the channel's handlers have run", async () => {
      const ran: string[] = [];
      bus.subscribe("ch", () => {
        ran.push("h1");
      });
      bus.subscribe("ch", () => {
        ran.push("h2");
      });
      bus.psubscribe("c*", () => {
        ran.push("pattern");
      });

      const promise = bus.publishAndWait("ch", makeEvent("ch"));
      // Handlers are dispatched synchronously inside publishAndWait.
      expect(ran).toEqual(["h1", "h2", "pattern"]);

      await expect(promise).resolves.toBeUndefined();
      expect(bus.getDebugInfo().pendingAckCount).toBe(0);
    });

    it("rejects when the channel has no direct subscribers", async () => {
      const patternHandler = vi.fn();
      bus.psubscribe("ch*", patternHandler);

      await expect(bus.publishAndWait("ch", makeEvent("ch"))).rejects.toThrow(
        "No subscribers on channel ch",
      );
      expect(patternHandler).not.toHaveBeenCalled();
    });
  });

  describe("close", () => {
    it("stops delivery to existing subscribers and clears subscriptions", async () => {
      const handler = vi.fn();
      const patternHandler = vi.fn();
      bus.subscribe("session:a:chat", handler);
      bus.psubscribe("session:*:chat", patternHandler);

      await bus.close();
      bus.publish("session:a:chat", makeEvent("session:a:chat"));

      expect(handler).not.toHaveBeenCalled();
      expect(patternHandler).not.toHaveBeenCalled();
      expect(bus.getActiveChannels()).toEqual([]);
      expect(bus.getSubscriberCount("session:a:chat")).toBe(0);
      expect(bus.getDebugInfo()).toMatchObject({
        channelCount: 0,
        patternCount: 0,
        pendingAckCount: 0,
      });
    });

    it("refuses new subscriptions after close", async () => {
      await bus.close();

      const handler = vi.fn();
      const patternHandler = vi.fn();
      const unsubscribe = bus.subscribe("ch", handler);
      const punsubscribe = bus.psubscribe("c*", patternHandler);
      bus.publish("ch", makeEvent("ch"));

      expect(handler).not.toHaveBeenCalled();
      expect(patternHandler).not.toHaveBeenCalled();
      expect(bus.getSubscriberCount("ch")).toBe(0);
      expect(() => {
        unsubscribe();
        punsubscribe();
      }).not.toThrow();
    });

    it("rejects publishAndWait after close", async () => {
      bus.subscribe("ch", () => {});
      await bus.close();

      await expect(bus.publishAndWait("ch", makeEvent("ch"))).rejects.toThrow(
        "Cannot publishAndWait - provider is closed",
      );
    });
  });
});
