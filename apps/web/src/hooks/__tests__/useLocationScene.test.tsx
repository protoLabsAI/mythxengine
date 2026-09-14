/**
 * Tests for useLocationScene.
 *
 * Verifies:
 *   - Returns empty + idle when worldPackId or locationId is null
 *   - Fetches /api/worlds/<id>/entities?type=locations and plucks the
 *     entity by id, distilling its scene fields
 *   - Empty result when location id is present in state but missing from
 *     the pack (stale id or pre-hydrated session)
 *   - Refetches when worldPackId or locationId changes; the stale
 *     response from a prior pair must not overwrite the current one
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { useLocationScene } from "../useLocationScene";

interface FetchHandler {
  (url: string): Promise<Response>;
}

function setupFetch(handler: FetchHandler) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request) => {
      const u = typeof url === "string" ? url : url.toString();
      return handler(u);
    })
  );
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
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

describe("useLocationScene", () => {
  it("returns idle empty state when worldPackId is null", () => {
    setupFetch(async () => jsonResponse({ entities: {} }));
    const { result } = renderHook(() => useLocationScene(null, "harbor-district"));
    expect(result.current.scene.imageUrl).toBeNull();
    expect(result.current.scene.name).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("returns idle empty state when locationId is null", () => {
    setupFetch(async () => jsonResponse({ entities: {} }));
    const { result } = renderHook(() => useLocationScene("world-1", null));
    expect(result.current.scene.imageUrl).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("fetches the locations bucket and distills the matching entity", async () => {
    setupFetch(async (url) => {
      expect(url).toContain("/api/worlds/world-1/entities?type=locations");
      return jsonResponse({
        entities: {
          "harbor-district": {
            id: "harbor-district",
            name: "Harbor District",
            description: "A bustling waterfront.",
            atmosphere: "Salt spray and creaking timber.",
            connections: ["old-town", "the-docks"],
            images: {
              scene: {
                url: "/api/media/world/world-1/location_harbor-district_scene_42.png",
                alt: "Harbor District",
              },
            },
          },
          "old-town": { id: "old-town", name: "Old Town" },
        },
      });
    });

    const { result } = renderHook(() => useLocationScene("world-1", "harbor-district"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.scene.name).toBe("Harbor District");
    expect(result.current.scene.imageUrl).toBe(
      "/api/media/world/world-1/location_harbor-district_scene_42.png"
    );
    expect(result.current.scene.description).toBe("A bustling waterfront.");
    expect(result.current.scene.atmosphere).toBe("Salt spray and creaking timber.");
    expect(result.current.scene.connections).toEqual(["old-town", "the-docks"]);
  });

  it("uses the canonical scene role fallback order", async () => {
    setupFetch(async () =>
      jsonResponse({
        entities: {
          harbor: {
            id: "harbor",
            name: "Harbor",
            images: {
              banner: { url: "/harbor-banner.png", alt: "Harbor banner" },
              portrait: { url: "/harbor-portrait.png", alt: "Harbor portrait" },
            },
          },
        },
      })
    );

    const { result } = renderHook(() => useLocationScene("world-1", "harbor"));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.scene.imageUrl).toBe("/harbor-banner.png");
  });

  it("returns empty when location id is missing from the pack (stale id)", async () => {
    setupFetch(async () =>
      jsonResponse({ entities: { "harbor-district": { id: "harbor-district" } } })
    );
    const { result } = renderHook(() => useLocationScene("world-1", "ghost-town"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.scene.imageUrl).toBeNull();
    expect(result.current.scene.name).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("refetches and ignores stale responses when locationId changes mid-flight", async () => {
    let firstResolver: ((value: Response) => void) | null = null;
    let callCount = 0;

    setupFetch((url) => {
      callCount += 1;
      // Both calls hit the same locations list endpoint; the hook's
      // request-token guard is what keeps responses from racing.
      expect(url).toContain("/entities?type=locations");
      if (callCount === 1) {
        // First call — pause it so we can race a second call's response
        // in front of it.
        return new Promise<Response>((resolve) => {
          firstResolver = resolve;
        });
      }
      // Second call — resolves immediately with the new location.
      return Promise.resolve(
        jsonResponse({
          entities: {
            "old-town": { id: "old-town", name: "Old Town" },
          },
        })
      );
    });

    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useLocationScene("world-1", id),
      { initialProps: { id: "harbor-district" } }
    );

    // Switch ids before the first fetch resolves
    rerender({ id: "old-town" });

    // Wait for the second (current) fetch to land
    await waitFor(() => {
      expect(result.current.scene.name).toBe("Old Town");
    });

    // Now resolve the stale first request — its response should NOT
    // overwrite the current state.
    await act(async () => {
      firstResolver?.(
        jsonResponse({
          entities: {
            "harbor-district": { id: "harbor-district", name: "Harbor District" },
          },
        })
      );
      // Yield so the resolved promise's then-handlers get a chance to run.
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(result.current.scene.name).toBe("Old Town");
  });

  it("ignores a stale response when locationId transitions to null mid-flight", async () => {
    // Defense against the bug where the null-input early-return path
    // didn't bump requestToken — a fetch in flight from a prior
    // (worldId, locationId) pair could land late and resurrect a
    // stale scene after the consumer cleared the location.
    let resolveFetch: ((value: Response) => void) | null = null;
    setupFetch(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );

    const { result, rerender } = renderHook(
      ({ id }: { id: string | null }) => useLocationScene("world-1", id),
      { initialProps: { id: "harbor-district" as string | null } }
    );

    expect(result.current.loading).toBe(true);

    // Clear the location while the fetch is still in flight.
    rerender({ id: null });
    expect(result.current.scene.imageUrl).toBeNull();
    expect(result.current.loading).toBe(false);

    // Late response from the stale fetch — must NOT resurrect the
    // scene now that the inputs say "no location".
    type Resolver = (value: Response) => void;
    (resolveFetch as Resolver | null)?.(
      jsonResponse({
        entities: {
          "harbor-district": { id: "harbor-district", name: "Harbor District" },
        },
      })
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current.scene.name).toBeNull();
    expect(result.current.scene.imageUrl).toBeNull();
  });

  it("surfaces fetch errors", async () => {
    setupFetch(async () => jsonResponse({ error: "World not found" }, 404));
    const { result } = renderHook(() => useLocationScene("nope", "anywhere"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toMatch(/not found/i);
    expect(result.current.scene.imageUrl).toBeNull();
  });
});
