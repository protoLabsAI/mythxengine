/**
 * Tests for useEntitySchema.
 *
 * Verifies:
 *   - Returns empty + idle when worldId or entityType is null
 *   - Fetches /api/worlds/<id>/schema/<type>, dereferences definitions,
 *     marks required fields, normalizes shape
 *   - Caches results across hook instances (no duplicate fetches)
 *   - Coalesces parallel in-flight fetches for the same key
 *   - Surfaces fetch errors
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useEntitySchema, __clearEntitySchemaCache } from "../useEntitySchema";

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

  it("dereferences definitions[entityType] and marks required fields", async () => {
    setupFetch(() =>
      jsonResponse({
        entityType: "npcs",
        schema: {
          $ref: "#/definitions/npcs",
          definitions: {
            npcs: {
              type: "object",
              properties: {
                name: { type: "string", description: "Display name" },
                attitude: { type: "string", enum: ["friendly", "neutral", "hostile"] },
                age: { type: "number", minimum: 0 },
              },
              required: ["name", "attitude"],
            },
          },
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

  it("falls back to root properties when no definitions wrapper is present", async () => {
    setupFetch(() =>
      jsonResponse({
        entityType: "items",
        schema: {
          type: "object",
          properties: {
            name: { type: "string" },
          },
          required: ["name"],
        },
      })
    );

    const { result } = renderHook(() => useEntitySchema("world-1", "items"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.schema.properties.name.required).toBe(true);
  });

  it("caches across hook instances — second mount fires no fetch", async () => {
    const { calls } = setupFetch(() =>
      jsonResponse({
        entityType: "npcs",
        schema: { definitions: { npcs: { properties: { name: { type: "string" } } } } },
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
        schema: { definitions: { npcs: { properties: { name: { type: "string" } } } } },
      })
    );

    await waitFor(() => {
      expect(r1.current.loading).toBe(false);
      expect(r2.current.loading).toBe(false);
    });

    // Single network call shared by both hooks
    expect(calls.length).toBe(1);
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
