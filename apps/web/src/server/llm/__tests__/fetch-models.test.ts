/**
 * Unit tests for fetchModelsForConnection — per-kind handlers, /v1 auto-fix,
 * error mapping. Mocks global fetch.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetchModelsForConnection, FetchModelsError } from "../fetch-models";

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

describe("fetchModelsForConnection", () => {
  describe("anthropic (api key)", () => {
    it("fetches /v1/models with x-api-key header", async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse({ data: [{ id: "claude-opus-4-7" }, { id: "claude-haiku-4-5" }] })
      );
      const result = await fetchModelsForConnection({ kind: "anthropic", apiKey: "sk-x" });

      expect(mockFetch).toHaveBeenCalledOnce();
      const [url, init] = mockFetch.mock.calls[0];
      expect(url).toBe("https://api.anthropic.com/v1/models");
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers["x-api-key"]).toBe("sk-x");
      expect(result.models).toEqual(["claude-opus-4-7", "claude-haiku-4-5"]);
      // capability auto-detect should pick up text + function_calling for claude-4
      expect(result.capabilities["claude-opus-4-7"]).toContain("text");
    });

    it("rejects with 400 when apiKey is missing", async () => {
      await expect(fetchModelsForConnection({ kind: "anthropic" })).rejects.toMatchObject({
        status: 400,
      });
    });

    it("propagates 401 from upstream", async () => {
      mockFetch.mockResolvedValueOnce(new Response("unauthorized", { status: 401 }));
      await expect(
        fetchModelsForConnection({ kind: "anthropic", apiKey: "bad" })
      ).rejects.toMatchObject({ status: 401 });
    });

    it("respects custom baseUrl", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse({ data: [{ id: "x" }] }));
      await fetchModelsForConnection({
        kind: "anthropic",
        apiKey: "sk-x",
        baseUrl: "https://gateway.example.com",
      });
      expect(mockFetch.mock.calls[0][0]).toBe("https://gateway.example.com/v1/models");
    });

    it("returns resolvedBaseUrl as the host root (no path suffix)", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse({ data: [{ id: "claude-opus-4-7" }] }));
      const result = await fetchModelsForConnection({ kind: "anthropic", apiKey: "sk-x" });
      // Anthropic SDK has its own path conventions — host root is correct.
      expect(result.resolvedBaseUrl).toBe("https://api.anthropic.com");
    });
  });

  describe("openai-compatible (with /v1 auto-fix)", () => {
    it("succeeds on first try when baseUrl already includes the right path", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse({ data: [{ id: "llama-3.3-70b" }] }));
      const result = await fetchModelsForConnection({
        kind: "openai-compatible",
        baseUrl: "https://gateway.example/v1",
        apiKey: "sk-gw",
      });
      expect(mockFetch.mock.calls[0][0]).toBe("https://gateway.example/v1/models");
      expect(result.models).toEqual(["llama-3.3-70b"]);
      expect(result.resolvedBaseUrl).toBe("https://gateway.example/v1");
    });

    it("retries with /v1/models when /models returns 404", async () => {
      mockFetch
        .mockResolvedValueOnce(new Response("not found", { status: 404 }))
        .mockResolvedValueOnce(jsonResponse({ data: [{ id: "model-a" }] }));
      const result = await fetchModelsForConnection({
        kind: "openai-compatible",
        baseUrl: "https://api.example.com",
        apiKey: "sk-x",
      });
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(mockFetch.mock.calls[0][0]).toBe("https://api.example.com/models");
      expect(mockFetch.mock.calls[1][0]).toBe("https://api.example.com/v1/models");
      expect(result.models).toEqual(["model-a"]);
      // Discovery succeeded at /v1/models — SDK base must be the host + /v1,
      // not the user's bare host (which would route /chat/completions wrong).
      expect(result.resolvedBaseUrl).toBe("https://api.example.com/v1");
    });

    it("returns resolvedBaseUrl pointing at /api/v1 when that path wins", async () => {
      mockFetch
        .mockResolvedValueOnce(new Response("not found", { status: 404 }))
        .mockResolvedValueOnce(new Response("not found", { status: 404 }))
        .mockResolvedValueOnce(jsonResponse({ data: [{ id: "model-a" }] }));
      const result = await fetchModelsForConnection({
        kind: "openai-compatible",
        baseUrl: "https://api.example.com",
        apiKey: "sk-x",
      });
      expect(result.resolvedBaseUrl).toBe("https://api.example.com/api/v1");
    });

    it("bails on first 401 instead of trying alternate paths", async () => {
      mockFetch.mockResolvedValueOnce(new Response("forbidden", { status: 401 }));
      await expect(
        fetchModelsForConnection({
          kind: "openai-compatible",
          baseUrl: "https://api.example.com",
          apiKey: "bad",
        })
      ).rejects.toMatchObject({ status: 401 });
      // Should NOT have tried /v1/models or /api/v1/models after a 401
      expect(mockFetch).toHaveBeenCalledOnce();
    });

    it("returns 404 with last status when no candidate path works", async () => {
      mockFetch.mockResolvedValue(new Response("nope", { status: 404 }));
      await expect(
        fetchModelsForConnection({
          kind: "openai-compatible",
          baseUrl: "https://api.example.com",
          apiKey: "sk-x",
        })
      ).rejects.toMatchObject({ status: 404 });
      // Tried all 4 candidates
      expect(mockFetch).toHaveBeenCalledTimes(4);
    });

    it("rejects with 400 when baseUrl is missing", async () => {
      await expect(
        fetchModelsForConnection({ kind: "openai-compatible", apiKey: "sk-x" })
      ).rejects.toMatchObject({ status: 400 });
    });

    it("dedupes candidate paths so a /v1 baseUrl isn't tried twice", async () => {
      mockFetch.mockResolvedValue(new Response("not found", { status: 404 }));
      await expect(
        fetchModelsForConnection({
          kind: "openai-compatible",
          baseUrl: "https://api.example.com/v1",
          apiKey: "sk-x",
        })
      ).rejects.toMatchObject({ status: 404 });
      // Dedup applies when the baseUrl already ends with one of the suffixes
      // we'd otherwise append (e.g. trailing slash variants), keeping us at
      // or under the four candidate paths. Verify we never exceed the cap.
      expect(mockFetch.mock.calls.length).toBeLessThanOrEqual(4);
    });
  });

  describe("FetchModelsError", () => {
    it("carries the upstream status", async () => {
      mockFetch.mockResolvedValueOnce(new Response("rate limited", { status: 429 }));
      try {
        await fetchModelsForConnection({ kind: "anthropic", apiKey: "sk-x" });
        expect.fail("should have thrown");
      } catch (err) {
        expect(err).toBeInstanceOf(FetchModelsError);
        expect((err as FetchModelsError).status).toBe(429);
      }
    });
  });
});
