import { describe, expect, it } from "vitest";
import type { BusEvent } from "../../eventBus";
import {
  ImageGenServiceCorrelation,
  isImageGenClientCommand,
  isImageGenEventForSession,
} from "../ws-routing";

function event(sessionId?: string): BusEvent {
  return {
    id: "event-1",
    type: "IMAGEGEN_PROGRESS",
    channel: "imagegen:shared-id:progress",
    timestamp: 1,
    source: { type: "server" },
    sessionId,
    payload: { requestId: "shared-id" },
  };
}

describe("image generation WebSocket routing", () => {
  it.each(["IMAGEGEN_REQUEST", "IMAGEGEN_CANCEL", "IMAGEGEN_STATUS"])(
    "accepts the %s command only on the image request channel",
    (type) => {
      expect(isImageGenClientCommand(type, "imagegen:requests")).toBe(true);
      expect(isImageGenClientCommand(type, "session:other:chat")).toBe(false);
    }
  );

  it("rejects unrelated commands on the global image request channel", () => {
    expect(isImageGenClientCommand("CHAT_MESSAGE", "imagegen:requests")).toBe(false);
  });

  it("forwards progress only to the owning session even when request IDs collide", () => {
    expect(isImageGenEventForSession(event("session-a"), "session-a")).toBe(true);
    expect(isImageGenEventForSession(event("session-a"), "session-b")).toBe(false);
    expect(isImageGenEventForSession(event(), "session-a")).toBe(false);
  });

  it("round-trips colliding client IDs through distinct sidecar IDs and restores owners", () => {
    const ids = ["11111111-0000-4000-8000-000000000001", "22222222-0000-4000-8000-000000000002"];
    const correlation = new ImageGenServiceCorrelation(() => ids.shift()!);
    const request = (sessionId: string): BusEvent => ({
      ...event(sessionId),
      type: "IMAGEGEN_REQUEST",
      channel: "imagegen:requests",
      payload: { requestId: "shared-id", prompt: "lantern" },
    });
    const serviceA = correlation.toService(request("session-a"));
    const serviceB = correlation.toService(request("session-b"));

    expect(serviceA?.payload).toMatchObject({
      requestId: "11111111-0000-4000-8000-000000000001",
      sessionId: "session-a",
    });
    expect(serviceB?.payload).toMatchObject({
      requestId: "22222222-0000-4000-8000-000000000002",
      sessionId: "session-b",
    });
    expect((serviceA?.payload as { requestId: string }).requestId.slice(0, 8)).not.toBe(
      (serviceB?.payload as { requestId: string }).requestId.slice(0, 8)
    );
    expect(
      correlation.toService({
        ...request("session-b"),
        type: "IMAGEGEN_CANCEL",
      })?.payload
    ).toMatchObject({
      requestId: "22222222-0000-4000-8000-000000000002",
      sessionId: "session-b",
    });

    const completeA = correlation.fromService({
      ...event(),
      type: "IMAGEGEN_COMPLETE",
      channel: "imagegen:11111111-0000-4000-8000-000000000001:progress",
      payload: { requestId: "11111111-0000-4000-8000-000000000001", imageUrl: "/a.png" },
    });
    const completeB = correlation.fromService({
      ...event(),
      type: "IMAGEGEN_COMPLETE",
      channel: "imagegen:22222222-0000-4000-8000-000000000002:progress",
      payload: { requestId: "22222222-0000-4000-8000-000000000002", imageUrl: "/b.png" },
    });

    expect(completeA).toMatchObject({
      sessionId: "session-a",
      channel: "imagegen:shared-id:progress",
      payload: { requestId: "shared-id", imageUrl: "/a.png" },
    });
    expect(completeB).toMatchObject({
      sessionId: "session-b",
      channel: "imagegen:shared-id:progress",
      payload: { requestId: "shared-id", imageUrl: "/b.png" },
    });
  });

  it("replaces forged sidecar storage ownership with the authoritative session", () => {
    const correlation = new ImageGenServiceCorrelation(
      () => "12345678-0000-4000-8000-000000000042"
    );
    const serviceEvent = correlation.toService({
      ...event("session-a"),
      type: "IMAGEGEN_REQUEST",
      channel: "imagegen:requests",
      payload: {
        requestId: "client-1",
        sessionId: "forged-session",
        worldPackId: "forged-world",
        entityId: "npc-1",
      },
    });

    expect(serviceEvent?.payload).toMatchObject({
      requestId: "12345678-0000-4000-8000-000000000042",
      sessionId: "session-a",
    });
    expect((serviceEvent?.payload as { worldPackId?: string }).worldPackId).toBeUndefined();
  });

  it("drops uncorrelated sidecar replies and clears terminal correlations", () => {
    const correlation = new ImageGenServiceCorrelation(() => "service-1");
    const request = {
      ...event("session-a"),
      type: "IMAGEGEN_REQUEST",
      channel: "imagegen:requests",
      payload: { requestId: "client-1" },
    };
    correlation.toService(request);
    const reply = {
      ...event(),
      type: "IMAGEGEN_ERROR",
      payload: { requestId: "service-1", code: "GPU_ERROR" },
    };

    expect(correlation.fromService(reply)?.sessionId).toBe("session-a");
    expect(correlation.fromService(reply)).toBeNull();
    expect(
      correlation.fromService({ ...reply, payload: { requestId: "unknown-service-job" } })
    ).toBeNull();
  });
});
