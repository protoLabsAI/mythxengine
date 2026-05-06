/**
 * @vitest-environment node
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { POST } from "../route";

const mockFetch = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  mockFetch.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function postRequest(body: unknown): Request {
  return new Request("http://localhost/api/config/llm/health", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/config/llm/health", () => {
  it("returns status: ok with latency on a successful upstream ping", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ data: [{ id: "claude-opus-4-7" }] }));
    const res = await POST(postRequest({ kind: "anthropic", apiKey: "sk-x" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.error).toBeUndefined();
    expect(typeof body.latency).toBe("number");
    expect(body.latency).toBeGreaterThanOrEqual(0);
    expect(typeof body.lastCheck).toBe("string");
    // ISO-8601 sanity check
    expect(new Date(body.lastCheck).toISOString()).toBe(body.lastCheck);
  });

  it("returns status: fail with upstream message on 401", async () => {
    mockFetch.mockResolvedValueOnce(new Response("unauthorized", { status: 401 }));
    const res = await POST(postRequest({ kind: "anthropic", apiKey: "bad" }));
    // 200 even though the connection is unhealthy — failure is in the body.
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("fail");
    expect(body.error).toMatch(/401/);
    expect(typeof body.latency).toBe("number");
  });

  it("returns status: fail with timeout message on AbortError", async () => {
    mockFetch.mockImplementationOnce(() => {
      const err = new Error("aborted");
      err.name = "TimeoutError";
      throw err;
    });
    const res = await POST(
      postRequest({ kind: "anthropic", apiKey: "sk-slow", baseUrl: "https://slow.example" })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("fail");
    expect(body.error).toMatch(/[Tt]imed out/);
  });

  it("rejects an invalid request body with 400", async () => {
    const res = await POST(postRequest({ kind: "not-a-real-kind" }));
    expect(res.status).toBe(400);
  });

  it("rejects malformed JSON with 400", async () => {
    const res = await POST(
      new Request("http://localhost/api/config/llm/health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{not json",
      })
    );
    expect(res.status).toBe(400);
  });

  it("succeeds for openai-compatible after /v1 retry", async () => {
    mockFetch
      .mockResolvedValueOnce(new Response("not found", { status: 404 }))
      .mockResolvedValueOnce(jsonResponse({ data: [{ id: "llama-3.3-70b" }] }));
    const res = await POST(
      postRequest({
        kind: "openai-compatible",
        baseUrl: "https://gateway.example",
        apiKey: "sk-gw",
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
  });
});
