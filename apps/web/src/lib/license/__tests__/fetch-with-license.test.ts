/**
 * Tests for fetchWithLicense — attaches X-MythX-License header from
 * the activated storage adapter and fires a custom event on 402 so a
 * global listener can surface the upsell modal centrally.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { MemoryLicenseStorage } from "@mythxengine/license-kit/storage";
import {
  fetchWithLicense,
  LICENSE_PAYMENT_REQUIRED_EVENT,
  type LicensePaymentRequiredEvent,
} from "../fetch-with-license";
import { __setLicenseStorageForTests } from "../client";

let storage: MemoryLicenseStorage;
let fetchSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  storage = new MemoryLicenseStorage();
  __setLicenseStorageForTests(storage);
  fetchSpy = vi.spyOn(globalThis, "fetch");
});

afterEach(() => {
  __setLicenseStorageForTests(null);
  vi.restoreAllMocks();
});

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
  });
}

describe("fetchWithLicense — header attachment", () => {
  it("attaches X-MythX-License when a token is in storage", async () => {
    await storage.write("v1.test-token-payload.test-sig");
    fetchSpy.mockResolvedValue(jsonResponse({ ok: true }));

    await fetchWithLicense("/api/anything");

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0];
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("X-MythX-License")).toBe("v1.test-token-payload.test-sig");
  });

  it("sends no license header when storage is empty (demo path)", async () => {
    fetchSpy.mockResolvedValue(jsonResponse({ ok: true }));

    await fetchWithLicense("/api/anything");

    const [, init] = fetchSpy.mock.calls[0];
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("X-MythX-License")).toBeNull();
  });

  it("preserves caller-provided headers alongside the license header", async () => {
    await storage.write("v1.token");
    fetchSpy.mockResolvedValue(jsonResponse({ ok: true }));

    await fetchWithLicense("/api/anything", {
      method: "POST",
      headers: { "content-type": "application/json", "x-trace-id": "abc" },
    });

    const [, init] = fetchSpy.mock.calls[0];
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("x-trace-id")).toBe("abc");
    expect(headers.get("X-MythX-License")).toBe("v1.token");
  });

  it("does not crash when storage.read throws (locked keychain)", async () => {
    vi.spyOn(storage, "read").mockRejectedValue(new Error("locked"));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    fetchSpy.mockResolvedValue(jsonResponse({ ok: true }));

    const res = await fetchWithLicense("/api/anything");
    expect(res.ok).toBe(true);
    const [, init] = fetchSpy.mock.calls[0];
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("X-MythX-License")).toBeNull();
  });

  it("preserves headers from a Request object input", async () => {
    await storage.write("v1.token");
    fetchSpy.mockResolvedValue(jsonResponse({ ok: true }));

    const req = new Request("http://localhost/api/anything", {
      method: "POST",
      headers: { "x-custom": "preserved", "content-type": "application/json" },
    });
    await fetchWithLicense(req);

    const [, init] = fetchSpy.mock.calls[0];
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("x-custom")).toBe("preserved");
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("X-MythX-License")).toBe("v1.token");
  });

  it("forwards method, body, and other init options unchanged", async () => {
    fetchSpy.mockResolvedValue(jsonResponse({ ok: true }));

    await fetchWithLicense("/api/x", {
      method: "PATCH",
      body: '{"a":1}',
      credentials: "include",
    });

    const [input, init] = fetchSpy.mock.calls[0];
    expect(input).toBe("/api/x");
    expect((init as RequestInit).method).toBe("PATCH");
    expect((init as RequestInit).body).toBe('{"a":1}');
    expect((init as RequestInit).credentials).toBe("include");
  });
});

describe("fetchWithLicense — 402 event dispatch", () => {
  it("fires LICENSE_PAYMENT_REQUIRED_EVENT with gate + reason on 402", async () => {
    fetchSpy.mockResolvedValue(
      jsonResponse(
        {
          error: "payment_required",
          gate: "generate_new_world",
          reason: "missing_license",
          upgrade: { url: "https://mythxengine.com/pricing" },
        },
        { status: 402 }
      )
    );

    const fired: LicensePaymentRequiredEvent[] = [];
    const listener = (e: Event) => fired.push(e as LicensePaymentRequiredEvent);
    window.addEventListener(LICENSE_PAYMENT_REQUIRED_EVENT, listener);

    try {
      await fetchWithLicense("/api/generate/world");
    } finally {
      window.removeEventListener(LICENSE_PAYMENT_REQUIRED_EVENT, listener);
    }

    expect(fired).toHaveLength(1);
    expect(fired[0].detail.gate).toBe("generate_new_world");
    expect(fired[0].detail.reason).toBe("missing_license");
  });

  it("fires the event with empty detail when 402 body is non-JSON", async () => {
    fetchSpy.mockResolvedValue(new Response("<html>402 from a proxy</html>", { status: 402 }));

    const fired: LicensePaymentRequiredEvent[] = [];
    const listener = (e: Event) => fired.push(e as LicensePaymentRequiredEvent);
    window.addEventListener(LICENSE_PAYMENT_REQUIRED_EVENT, listener);

    try {
      await fetchWithLicense("/api/x");
    } finally {
      window.removeEventListener(LICENSE_PAYMENT_REQUIRED_EVENT, listener);
    }

    expect(fired).toHaveLength(1);
    expect(fired[0].detail.gate).toBeUndefined();
    expect(fired[0].detail.reason).toBeUndefined();
  });

  it("does NOT fire the event for non-402 responses", async () => {
    fetchSpy.mockResolvedValue(jsonResponse({ ok: true }));

    const fired: Event[] = [];
    const listener = (e: Event) => fired.push(e);
    window.addEventListener(LICENSE_PAYMENT_REQUIRED_EVENT, listener);

    try {
      await fetchWithLicense("/api/x");
    } finally {
      window.removeEventListener(LICENSE_PAYMENT_REQUIRED_EVENT, listener);
    }

    expect(fired).toHaveLength(0);
  });

  it("returns the original Response (not the cloned body) so callers can read it normally", async () => {
    fetchSpy.mockResolvedValue(
      jsonResponse(
        { error: "payment_required", gate: "image_generation", reason: "missing_license" },
        { status: 402 }
      )
    );

    const res = await fetchWithLicense("/api/x");
    // The clone() inside the wrapper consumed one branch, but the
    // returned response should still be readable for the caller.
    expect(res.bodyUsed).toBe(false);
    const body = await res.json();
    expect(body.gate).toBe("image_generation");
  });
});
