/**
 * Request-body validation + the `data` record field for POST /api/push/send.
 *
 * Covers the zod-4 migration change (#876 F6): `data` moved from the
 * one-argument `z.record(z.unknown())` to `z.record(z.string(), z.unknown())`,
 * which is the string-keyed record on both zod 3.25 and zod 4. The tests
 * confirm a well-formed `data` object is still accepted and a non-object
 * `data` is still rejected with the `details: issues` 400 shape.
 *
 * The "delivery" block (#925) covers the send loop: `sendNotification` is
 * stubbed, subscriptions are seeded into the temp SQLite store, and the
 * tests assert the retry-with-500ms-backoff, 410/404 expiry cleanup and the
 * returned `{ sent, failed }` counts against the store's real state.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import webpush from "web-push";
import type { PushSubscriptionRow } from "@mythxengine/storage";

let tmpDir: string;
const API_KEY = "test-push-key";

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-push-send-"));
  const keys = webpush.generateVAPIDKeys();
  vi.stubEnv("MYTHX_DB_PATH", join(tmpDir, "test.db"));
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  vi.stubEnv("PUSH_API_KEY", API_KEY);
  vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", keys.publicKey);
  vi.stubEnv("VAPID_PRIVATE_KEY", keys.privateKey);
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  const { closeSqliteConnections } = await import("@mythxengine/storage");
  closeSqliteConnections();
  rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function send(body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  const { POST } = await import("../route");
  return POST(
    new Request("http://t/api/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );
}

describe("POST /api/push/send", () => {
  it("401 without the API key", async () => {
    const res = await send({ userId: "u1", title: "Hi", body: "There" });
    expect(res.status).toBe(401);
  });

  it("400 with the issues list when a required field is missing", async () => {
    const res = await send({ userId: "u1", body: "There" }, { "x-api-key": API_KEY });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Invalid request body");
    expect(Array.isArray(json.details)).toBe(true);
    expect(json.details.length).toBeGreaterThan(0);
  });

  it("400 when `data` is not a record object", async () => {
    const res = await send(
      { userId: "u1", title: "Hi", body: "There", data: "not-a-record" },
      { "x-api-key": API_KEY }
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("Invalid request body");
    expect(Array.isArray(json.details)).toBe(true);
    expect(json.details.length).toBeGreaterThan(0);
  });

  it("accepts a well-formed `data` record and returns the no-subscriptions result", async () => {
    const res = await send(
      {
        userId: "u1",
        title: "Hi",
        body: "There",
        data: { url: "/frame/abc", count: 3, nested: { alarm: true } },
      },
      { "x-api-key": API_KEY }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ message: "No active subscriptions found", sent: 0, failed: 0 });
  });

  describe("VAPID configuration", () => {
    const validBody = { userId: "u1", title: "Hi", body: "There" };

    it("calls setVapidDetails exactly once across two valid requests", async () => {
      const { POST } = await import("../route");
      const { default: wp } = await import("web-push");
      const spy = vi.spyOn(wp, "setVapidDetails");
      const makeReq = () =>
        new Request("http://t/api/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
          body: JSON.stringify(validBody),
        });

      const first = await POST(makeReq());
      const second = await POST(makeReq());

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it("500s while VAPID env is missing, then configures once when it is set", async () => {
      const { POST } = await import("../route");
      const { default: wp } = await import("web-push");
      const spy = vi.spyOn(wp, "setVapidDetails");
      const makeReq = () =>
        new Request("http://t/api/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
          body: JSON.stringify(validBody),
        });

      const keys = wp.generateVAPIDKeys();
      vi.stubEnv("VAPID_PRIVATE_KEY", "");
      const missing = await POST(makeReq());
      expect(missing.status).toBe(500);
      expect(await missing.json()).toEqual({ error: "Internal server error" });
      expect(spy).not.toHaveBeenCalled();

      vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", keys.publicKey);
      vi.stubEnv("VAPID_PRIVATE_KEY", keys.privateKey);
      const configured = await POST(makeReq());
      expect(configured.status).toBe(200);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith("mailto:test@example.com", keys.publicKey, keys.privateKey);

      const again = await POST(makeReq());
      expect(again.status).toBe(200);
      expect(spy).toHaveBeenCalledTimes(1);
    });
  });

  describe("delivery", () => {
    const USER = "u-deliver";
    const validBody = { userId: USER, title: "Hi", body: "There", tag: "t1" };

    async function seed(endpoints: string[]): Promise<void> {
      const { getDb, createPushSubscription } = await import("@mythxengine/storage");
      const { DB_PATH } = await import("@/lib/data-paths");
      const db = getDb(DB_PATH);
      for (const endpoint of endpoints) {
        createPushSubscription(db, {
          userId: USER,
          endpoint,
          endpointHash: `hash:${endpoint}`,
          authKey: `auth:${endpoint}`,
          p256dhKey: `p256dh:${endpoint}`,
        });
      }
    }

    async function storedEndpoints(): Promise<string[]> {
      const { getDb, findPushSubscriptionsByUser } = await import("@mythxengine/storage");
      const { DB_PATH } = await import("@/lib/data-paths");
      return findPushSubscriptionsByUser(getDb(DB_PATH), USER)
        .map((row: PushSubscriptionRow) => row.endpoint)
        .sort();
    }

    async function stubSend() {
      const { default: wp } = await import("web-push");
      return { wp, spy: vi.spyOn(wp, "sendNotification") };
    }

    function ok(): webpush.SendResult {
      return { statusCode: 201, body: "", headers: {} };
    }

    function pushError(statusCode: number, endpoint: string): webpush.WebPushError {
      return new webpush.WebPushError(`push failed ${statusCode}`, statusCode, {}, "", endpoint);
    }

    function deliveredEndpoints(spy: {
      mock: { calls: [webpush.PushSubscription, ...unknown[]][] };
    }) {
      return spy.mock.calls.map(([sub]) => sub.endpoint);
    }

    /** Drives fake timers forward until the route's response settles. */
    async function sendWithFakeBackoff(): Promise<Response> {
      const { POST } = await import("../route");
      vi.useFakeTimers({ toFake: ["setTimeout"] });
      let settled = false;
      const pending = POST(
        new Request("http://t/api/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
          body: JSON.stringify(validBody),
        })
      ).finally(() => {
        settled = true;
      });
      for (let i = 0; i < 100 && !settled; i++) await vi.advanceTimersByTimeAsync(100);
      return pending;
    }

    afterEach(() => {
      vi.useRealTimers();
    });

    it("sends once per subscription with the payload, keys and TTL, and counts it sent", async () => {
      await seed(["https://push.example/a"]);
      const { spy } = await stubSend();
      spy.mockResolvedValue(ok());

      const res = await send(validBody, { "x-api-key": API_KEY });

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ sent: 1, failed: 0 });
      expect(spy).toHaveBeenCalledTimes(1);
      const [subscription, payload, options] = spy.mock.calls[0];
      expect(subscription).toEqual({
        endpoint: "https://push.example/a",
        keys: { auth: "auth:https://push.example/a", p256dh: "p256dh:https://push.example/a" },
      });
      expect(JSON.parse(String(payload))).toEqual({
        title: "Hi",
        body: "There",
        tag: "t1",
        data: {},
      });
      expect(options).toEqual({ TTL: 86400 });
      expect(await storedEndpoints()).toEqual(["https://push.example/a"]);
    });

    it("retries a transient failure once after a 500 ms backoff and counts it sent", async () => {
      await seed(["https://push.example/a"]);
      const { POST } = await import("../route");
      const { spy } = await stubSend();
      let firstAttemptFailed!: () => void;
      const firstFailure = new Promise<void>((resolve) => {
        firstAttemptFailed = resolve;
      });
      spy
        .mockImplementationOnce(async () => {
          firstAttemptFailed();
          throw pushError(500, "https://push.example/a");
        })
        .mockResolvedValueOnce(ok());

      vi.useFakeTimers({ toFake: ["setTimeout"] });
      const pending = POST(
        new Request("http://t/api/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
          body: JSON.stringify(validBody),
        })
      );

      await firstFailure;
      // The backoff timer is scheduled a few microtasks after the rejection.
      for (let i = 0; i < 50 && vi.getTimerCount() === 0; i++) await Promise.resolve();
      expect(vi.getTimerCount()).toBe(1);
      await vi.advanceTimersByTimeAsync(499);
      expect(spy).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);

      const res = await pending;
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ sent: 1, failed: 0 });
      expect(spy).toHaveBeenCalledTimes(2);
      expect(deliveredEndpoints(spy)).toEqual(["https://push.example/a", "https://push.example/a"]);
      expect(await storedEndpoints()).toEqual(["https://push.example/a"]);
    });

    it.each([410, 404])(
      "deletes the subscription on a %i without retrying and counts it failed",
      async (statusCode) => {
        await seed(["https://push.example/gone", "https://push.example/live"]);
        const { spy } = await stubSend();
        spy.mockImplementation(async (sub: webpush.PushSubscription) => {
          if (sub.endpoint === "https://push.example/gone") {
            throw pushError(statusCode, sub.endpoint);
          }
          return ok();
        });

        const res = await send(validBody, { "x-api-key": API_KEY });

        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ sent: 1, failed: 1 });
        expect(deliveredEndpoints(spy).sort()).toEqual([
          "https://push.example/gone",
          "https://push.example/live",
        ]);
        expect(await storedEndpoints()).toEqual(["https://push.example/live"]);
      }
    );

    it("counts a non-expiry failure as failed after two attempts and keeps the subscription", async () => {
      await seed(["https://push.example/flaky"]);
      const { spy } = await stubSend();
      spy.mockRejectedValue(pushError(503, "https://push.example/flaky"));

      const res = await sendWithFakeBackoff();

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ sent: 0, failed: 1 });
      expect(spy).toHaveBeenCalledTimes(2);
      expect(await storedEndpoints()).toEqual(["https://push.example/flaky"]);
    });

    it("returns sent/failed counts across a mix of success, expiry and failure", async () => {
      await seed([
        "https://push.example/ok-1",
        "https://push.example/ok-2",
        "https://push.example/gone-410",
        "https://push.example/gone-404",
        "https://push.example/down",
      ]);
      const { spy } = await stubSend();
      spy.mockImplementation(async (sub: webpush.PushSubscription) => {
        if (sub.endpoint.endsWith("gone-410")) throw pushError(410, sub.endpoint);
        if (sub.endpoint.endsWith("gone-404")) throw pushError(404, sub.endpoint);
        if (sub.endpoint.endsWith("down")) throw pushError(500, sub.endpoint);
        return ok();
      });

      const res = await sendWithFakeBackoff();

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ sent: 2, failed: 3 });
      // 2 successes + 2 expiries (no retry) + 2 attempts on the 500 = 6 calls.
      expect(spy).toHaveBeenCalledTimes(6);
      expect(await storedEndpoints()).toEqual([
        "https://push.example/down",
        "https://push.example/ok-1",
        "https://push.example/ok-2",
      ]);
    });
  });
});
