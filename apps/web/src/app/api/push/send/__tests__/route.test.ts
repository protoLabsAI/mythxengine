/**
 * Request-body validation + the `data` record field for POST /api/push/send.
 *
 * Covers the zod-4 migration change (#876 F6): `data` moved from the
 * one-argument `z.record(z.unknown())` to `z.record(z.string(), z.unknown())`,
 * which is the string-keyed record on both zod 3.25 and zod 4. The tests
 * confirm a well-formed `data` object is still accepted and a non-object
 * `data` is still rejected with the `details: issues` 400 shape.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import webpush from "web-push";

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
});
