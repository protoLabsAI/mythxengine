/**
 * Tests for useEntitySchema.
 *
 * Verifies:
 *   - Returns empty + idle when worldId or entityType is null
 *   - Fetches /api/worlds/<id>/schema/<type>, reads the inlined top-level
 *     properties/required, marks required fields, normalizes shape
 *   - Appends the ?v= response-version param so a stale cache can't answer
 *   - Caches results across hook instances (no duplicate fetches)
 *   - Coalesces parallel in-flight fetches for the same key
 *   - Surfaces fetch errors
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import {
  useEntitySchema,
  __clearEntitySchemaCache,
  SCHEMA_RESPONSE_VERSION,
} from "../useEntitySchema";

function setupFetch(handler: (url: string) => Response | Promise<Response>): {
  calls: { url: string }[];
} {
  const calls: { url: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request) => {
      const u = typeof url === "string" ? url : url.toString();
      calls.push({ url: u });
      return handler(u);
    })
  );
  return { calls };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  __clearEntitySchemaCache();
  if (typeof window !== "undefined" && !window.matchMedia) {
    window.matchMedia = (() =>
      ({
        matches: false,
        media: "",
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as unknown as typeof window.matchMedia;
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("useEntitySchema", () => {
  it("returns idle empty state when worldId is null", () => {
    setupFetch(() => jsonResponse({ entityType: "npcs", schema: {} }));
    const { result } = renderHook(() => useEntitySchema(null, "npcs"));
    expect(result.current.schema.properties).toEqual({});
    expect(result.current.schema.required).toEqual([]);
    expect(result.current.loading).toBe(false);
  });

  it("returns idle empty state when entityType is null", () => {
    setupFetch(() => jsonResponse({ entityType: "npcs", schema: {} }));
    const { result } = renderHook(() => useEntitySchema("world-1", null));
    expect(result.current.loading).toBe(false);
  });

  it("reads top-level properties/required and marks required fields", async () => {
    setupFetch(() =>
      jsonResponse({
        entityType: "npcs",
        schema: {
          type: "object",
          properties: {
            name: { type: "string", description: "Display name" },
            attitude: { type: "string", enum: ["friendly", "neutral", "hostile"] },
            age: { type: "number", minimum: 0 },
          },
          required: ["name", "attitude"],
        },
      })
    );

    const { result } = renderHook(() => useEntitySchema("world-1", "npcs"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.schema.required).toEqual(["name", "attitude"]);
    expect(result.current.schema.properties.name.required).toBe(true);
    expect(result.current.schema.properties.name.description).toBe("Display name");
    expect(result.current.schema.properties.attitude.enum).toEqual([
      "friendly",
      "neutral",
      "hostile",
    ]);
    expect(result.current.schema.properties.age.required).toBe(false);
    expect(result.current.schema.properties.age.minimum).toBe(0);
  });

  it("appends the response-version param so a stale cache entry can't answer", async () => {
    // The route serves `immutable` Cache-Control; the `?v=` param is what
    // keeps that safe. A browser/CDN entry cached under an older shape
    // sits at a different URL and can never answer the current request.
    const { calls } = setupFetch(() =>
      jsonResponse({
        entityType: "npcs",
        schema: { type: "object", properties: { name: { type: "string" } } },
      })
    );

    const { result } = renderHook(() => useEntitySchema("world-1", "npcs"));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(calls.length).toBe(1);
    expect(calls[0].url).toContain(`?v=${SCHEMA_RESPONSE_VERSION}`);
  });

  it("yields an empty schema for a payload with no top-level properties", async () => {
    // The adapter inlines everything, so the route never emits the legacy
    // `{ $ref, definitions }` wrapper. A payload that carries only a
    // `definitions` block (and no top-level `properties`) is not read — the
    // hook surfaces an empty schema rather than deref-ing it.
    setupFetch(() =>
      jsonResponse({
        entityType: "npcs",
        schema: {
          $ref: "#/definitions/npcs",
          definitions: { npcs: { properties: { name: { type: "string" } }, required: ["name"] } },
        },
      })
    );

    const { result } = renderHook(() => useEntitySchema("world-1", "npcs"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.schema.properties).toEqual({});
    expect(result.current.schema.required).toEqual([]);
  });

  it("caches across hook instances — second mount fires no fetch", async () => {
    const { calls } = setupFetch(() =>
      jsonResponse({
        entityType: "npcs",
        schema: { type: "object", properties: { name: { type: "string" } } },
      })
    );

    const { result: r1, unmount: u1 } = renderHook(() => useEntitySchema("world-1", "npcs"));
    await waitFor(() => expect(r1.current.loading).toBe(false));
    expect(calls.length).toBe(1);
    u1();

    const { result: r2 } = renderHook(() => useEntitySchema("world-1", "npcs"));
    // Cached — no loading state, no second fetch.
    expect(r2.current.loading).toBe(false);
    expect(r2.current.schema.properties.name).toBeDefined();
    expect(calls.length).toBe(1);
  });

  it("coalesces parallel fetches for the same key", async () => {
    type Resolver = (value: Response) => void;
    let resolveFetch: Resolver | null = null;
    const { calls } = setupFetch(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );

    const { result: r1 } = renderHook(() => useEntitySchema("world-1", "npcs"));
    const { result: r2 } = renderHook(() => useEntitySchema("world-1", "npcs"));

    expect(r1.current.loading).toBe(true);
    expect(r2.current.loading).toBe(true);

    // TS narrowing across the renderHook calls loses the resolver
    // assignment; cast back through Resolver to call.
    (resolveFetch as Resolver | null)?.(
      jsonResponse({
        entityType: "npcs",
        schema: { type: "object", properties: { name: { type: "string" } } },
      })
    );

    await waitFor(() => {
      expect(r1.current.loading).toBe(false);
      expect(r2.current.loading).toBe(false);
    });

    // Single network call shared by both hooks
    expect(calls.length).toBe(1);
  });

  it("ignores stale in-flight responses across rerenders (token guard)", async () => {
    // Defense against the bug where rerendering with different inputs
    // before a fetch resolved could let the late stale response
    // overwrite the current state. The fix bumps requestToken on
    // every effect run (including null-input + cache-hit early
    // returns), so this exercises the rerender path.
    type Resolver = (value: Response) => void;
    let resolveFirst: Resolver | null = null;
    let callCount = 0;
    setupFetch((url) => {
      callCount += 1;
      if (callCount === 1) {
        // First request — pause it so the rerender can land before
        // it resolves.
        expect(url).toContain("/schema/npcs");
        return new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        });
      }
      // Second request resolves immediately.
      expect(url).toContain("/schema/items");
      return Promise.resolve(
        jsonResponse({
          entityType: "items",
          schema: { type: "object", properties: { name: { type: "string" } } },
        })
      );
    });

    const { result, rerender } = renderHook(
      ({ type }: { type: string }) => useEntitySchema("world-1", type),
      { initialProps: { type: "npcs" } }
    );
    expect(result.current.loading).toBe(true);

    // Rerender to a different type while the first fetch is still in flight.
    rerender({ type: "items" });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    // Current state reflects the SECOND request.
    expect(result.current.schema.properties.name).toBeDefined();

    // Now resolve the stale first request — it must NOT overwrite
    // the current schema.
    (resolveFirst as Resolver | null)?.(
      jsonResponse({
        entityType: "npcs",
        schema: { type: "object", properties: { attitude: { type: "string", enum: ["x"] } } },
      })
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current.schema.properties.attitude).toBeUndefined();
    expect(result.current.schema.properties.name).toBeDefined();
  });

  it("surfaces fetch errors", async () => {
    setupFetch(() => jsonResponse({ error: "Invalid type" }, 400));
    const { result } = renderHook(() => useEntitySchema("world-1", "kobolds"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toMatch(/Invalid type/);
    expect(result.current.schema.properties).toEqual({});
  });
});
