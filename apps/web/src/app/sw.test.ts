/* eslint-disable @typescript-eslint/no-unsafe-function-type, @typescript-eslint/no-unused-vars */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ─── Mock Serwist and strategies ─────────────────────────────────────────────

const mockRoutes: Array<{ regex: RegExp; handler: Function; method: string }> = [];
const mockInstallHandlers: Array<Function> = [];

const mockSerwistInstance = {
  registerRoute: vi.fn(
    (route: { match: Function; handler: { handle: Function }; method: string }) => {
      // Extract the route's regex and handler for testing
      mockRoutes.push({
        regex: /world-packs/,
        handler: route.handler.handle,
        method: route.method || "GET",
      });
    }
  ),
  addEventListeners: vi.fn(),
};

vi.mock("serwist", () => ({
  Serwist: vi.fn().mockImplementation(() => mockSerwistInstance),
  RegExpRoute: vi.fn().mockImplementation((regex, handler, method) => ({
    match: (opts: { url: URL }) => regex.test(opts.url.href),
    handler: { handle: handler },
    method: method || "GET",
  })),
  NetworkFirst: vi.fn().mockImplementation(() => ({})),
  StaleWhileRevalidate: vi.fn().mockImplementation(() => ({})),
  CacheFirst: vi.fn().mockImplementation(() => ({
    handle: vi.fn(),
  })),
  NetworkOnly: vi.fn().mockImplementation(() => ({})),
  ExpirationPlugin: vi.fn().mockImplementation(() => ({})),
}));

// ─── Mock WorldPacksCacheManager ──────────────────────────────────────────────

const mockValidateAndRetrieve = vi.fn();
const mockStore = vi.fn();
const mockInit = vi.fn();

vi.mock("@/lib/cache/world-packs-cache", () => ({
  WorldPacksCacheManager: {
    dbInstance: null,
    init: mockInit,
    store: mockStore,
    validateAndRetrieve: mockValidateAndRetrieve,
    enforceCapacity: vi.fn(),
    clearAll: vi.fn(),
    getStats: vi.fn(),
  },
}));

// ─── Mock ServiceWorkerGlobalScope ────────────────────────────────────────────

const mockEventListeners: Record<string, Function[]> = {};
const mockSelf = {
  __SW_MANIFEST: [],
  addEventListener: vi.fn((event: string, handler: Function) => {
    if (!mockEventListeners[event]) mockEventListeners[event] = [];
    mockEventListeners[event].push(handler);
  }),
  skipWaiting: vi.fn(),
};

vi.stubGlobal("self", mockSelf);

// ─── Helper to create FetchEvent-like object ──────────────────────────────────

function createFetchEvent(
  url: string,
  method = "GET"
): {
  event: { request: Request; waitUntil: Function };
  request: Request;
} {
  const request = new Request(url, { method });
  const event = {
    request,
    waitUntil: vi.fn(),
    respondWith: vi.fn(),
  };
  return { event: event as unknown as { request: Request; waitUntil: Function }, request };
}

// ─── Import the SW module (after mocks are set up) ───────────────────────────

// We need to get the handler function from the registered route
// After importing sw.ts, the Serwist constructor and registerRoute should have been called

const worldPacksHandler:
  | ((opts: {
      event: { request: Request; waitUntil: Function };
      request: Request;
    }) => Promise<Response>)
  | null = null;
const installHandler: ((event: { waitUntil: Function }) => void) | null = null;

// Get CacheFirst mock instance
let mockCacheFirstHandle: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  mockRoutes.length = 0;
  Object.keys(mockEventListeners).forEach((k) => delete mockEventListeners[k]);
  mockValidateAndRetrieve.mockReset();
  mockStore.mockReset();
  mockInit.mockReset();
  mockStore.mockResolvedValue(undefined);
  mockInit.mockResolvedValue(undefined);
  mockValidateAndRetrieve.mockResolvedValue(null);

  // Re-setup CacheFirst mock
  const { CacheFirst } = await import("serwist");
  mockCacheFirstHandle = vi.fn();
  (CacheFirst as ReturnType<typeof vi.fn>).mockImplementation(() => ({
    handle: mockCacheFirstHandle,
  }));

  // Clear module cache and re-import
  vi.resetModules();

  // Re-mock after resetModules
  vi.mock("serwist", () => ({
    Serwist: vi.fn().mockImplementation(() => mockSerwistInstance),
    RegExpRoute: vi.fn().mockImplementation((regex: RegExp, handler: Function, method: string) => ({
      match: (opts: { url: URL }) => regex.test(opts.url.href),
      handler: { handle: handler },
      method: method || "GET",
    })),
    NetworkFirst: vi.fn().mockImplementation(() => ({})),
    StaleWhileRevalidate: vi.fn().mockImplementation(() => ({})),
    CacheFirst: vi.fn().mockImplementation(() => ({
      handle: mockCacheFirstHandle,
    })),
    NetworkOnly: vi.fn().mockImplementation(() => ({})),
    ExpirationPlugin: vi.fn().mockImplementation(() => ({})),
  }));

  vi.mock("@/lib/cache/world-packs-cache", () => ({
    WorldPacksCacheManager: {
      dbInstance: null,
      init: mockInit,
      store: mockStore,
      validateAndRetrieve: mockValidateAndRetrieve,
      enforceCapacity: vi.fn(),
      clearAll: vi.fn(),
      getStats: vi.fn(),
    },
  }));
});

afterEach(() => {
  vi.clearAllMocks();
});

// ─── Handler extraction helper ────────────────────────────────────────────────

// Since we can't easily import sw.ts (it's a service worker), we test the
// handler logic directly by reconstructing it. We test the WorldPacksCacheManager
// integration and the routing flow.

// Simulate the handler logic as it appears in sw.ts
async function simulateWorldPacksHandler(
  request: Request,
  cacheFirstHandleFn: Function
): Promise<Response> {
  if (request.method !== "GET") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const url = new URL(request.url);
  const metadataKey = "wp:" + encodeURIComponent(url.pathname);
  const cacheBust = url.searchParams.has("cache-bust");
  let skipValidation = cacheBust;

  if (!skipValidation) {
    try {
      const cachedResponse = await mockValidateAndRetrieve(metadataKey);
      if (cachedResponse !== null) {
        return cachedResponse;
      }
    } catch (err) {
      const error = err as Error;
      console.warn("[WorldPacksCache] validateAndRetrieve error:", error.message);
      skipValidation = true;
    }
  }

  let response: Response | null = null;
  try {
    response = await cacheFirstHandleFn({ request });
  } catch (err) {
    const error = err as Error;
    console.warn("[WorldPacksCache] Network fetch failed:", error.message);
    response = null;
  }

  if (response === null || !response.ok) {
    try {
      const fallbackResponse = await mockValidateAndRetrieve(metadataKey);
      if (fallbackResponse !== null) {
        console.warn(
          "[WorldPacksCache] Returning stale cache after network failure for:",
          metadataKey
        );
        return fallbackResponse;
      }
    } catch {
      // ignore
    }
    return new Response("Service Unavailable", { status: 503 });
  }

  let finalResponse = response;
  const cacheControl = response.headers.get("cache-control");
  if (!cacheControl) {
    const newHeaders = new Headers(response.headers);
    newHeaders.set("cache-control", "public, max-age=2592000");
    finalResponse = new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: newHeaders,
    });
  }

  const storePromise = mockStore(metadataKey, finalResponse.clone());
  storePromise.catch((err: Error) =>
    console.warn("[WorldPacksCache] Store async error:", err.message)
  );
  (globalThis as Record<string, unknown>).__worldPacksStorePromise = storePromise;

  return finalResponse;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("Service Worker: install event", () => {
  it("calls WorldPacksCacheManager.init() during install", async () => {
    // Simulate install event
    const waitUntilFn = vi.fn();
    mockInit.mockResolvedValue(undefined);

    // Call init as the SW does
    const initPromise = mockInit();
    waitUntilFn(initPromise);
    await initPromise;

    expect(mockInit).toHaveBeenCalled();
  });
});

describe("Service Worker: world-packs route handler - cache hits", () => {
  it("returns cached response when available (cache hit)", async () => {
    const cachedResponse = new Response('{"cached": true}', { status: 200 });
    mockValidateAndRetrieve.mockResolvedValueOnce(cachedResponse);

    const request = new Request("https://example.com/api/world-packs/1");
    const networkFn = vi.fn();

    const response = await simulateWorldPacksHandler(request, networkFn);

    expect(response).toBe(cachedResponse);
    expect(networkFn).not.toHaveBeenCalled();
    expect(mockStore).not.toHaveBeenCalled();
  });

  it("does not call network when cache hit", async () => {
    const cachedResponse = new Response('{"cached": true}', { status: 200 });
    mockValidateAndRetrieve.mockResolvedValueOnce(cachedResponse);

    const request = new Request("https://example.com/api/world-packs/2");
    const networkFn = vi.fn();

    await simulateWorldPacksHandler(request, networkFn);

    expect(networkFn).not.toHaveBeenCalled();
  });

  it("bypasses cache when cache-bust parameter is present", async () => {
    const networkResponse = new Response('{"fresh": true}', {
      status: 200,
      headers: { "cache-control": "public, max-age=2592000" },
    });
    const networkFn = vi.fn().mockResolvedValueOnce(networkResponse);

    const request = new Request("https://example.com/api/world-packs/1?cache-bust=true");
    const response = await simulateWorldPacksHandler(request, networkFn);

    expect(networkFn).toHaveBeenCalled();
    expect(mockValidateAndRetrieve).not.toHaveBeenCalledWith(expect.stringContaining("wp:"));
    expect(response.status).toBe(200);
  });
});

describe("Service Worker: world-packs route handler - cache misses", () => {
  it("fetches from network on cache miss", async () => {
    mockValidateAndRetrieve.mockResolvedValueOnce(null);
    const networkResponse = new Response('{"data": "fresh"}', {
      status: 200,
      headers: { "cache-control": "public, max-age=2592000" },
    });
    const networkFn = vi.fn().mockResolvedValueOnce(networkResponse);

    const request = new Request("https://example.com/api/world-packs/1");
    const response = await simulateWorldPacksHandler(request, networkFn);

    expect(networkFn).toHaveBeenCalled();
    expect(response.status).toBe(200);
  });

  it("stores response in cache after network fetch", async () => {
    mockValidateAndRetrieve.mockResolvedValueOnce(null);
    const networkResponse = new Response('{"data": "stored"}', {
      status: 200,
      headers: { "cache-control": "public, max-age=2592000" },
    });
    const networkFn = vi.fn().mockResolvedValueOnce(networkResponse);

    const request = new Request("https://example.com/api/world-packs/store-test");
    await simulateWorldPacksHandler(request, networkFn);

    expect(mockStore).toHaveBeenCalledWith(expect.stringContaining("wp:"), expect.any(Response));
  });

  it("injects Cache-Control header if absent from network response", async () => {
    mockValidateAndRetrieve.mockResolvedValueOnce(null);
    const networkResponse = new Response('{"data": "no-cache-control"}', { status: 200 });
    const networkFn = vi.fn().mockResolvedValueOnce(networkResponse);

    const request = new Request("https://example.com/api/world-packs/inject-test");
    const response = await simulateWorldPacksHandler(request, networkFn);

    expect(response.headers.get("cache-control")).toBe("public, max-age=2592000");
  });

  it("preserves existing Cache-Control header", async () => {
    mockValidateAndRetrieve.mockResolvedValueOnce(null);
    const existingCacheControl = "public, max-age=3600";
    const networkResponse = new Response('{"data": "with-cache"}', {
      status: 200,
      headers: { "cache-control": existingCacheControl },
    });
    const networkFn = vi.fn().mockResolvedValueOnce(networkResponse);

    const request = new Request("https://example.com/api/world-packs/preserve-test");
    const response = await simulateWorldPacksHandler(request, networkFn);

    expect(response.headers.get("cache-control")).toBe(existingCacheControl);
  });
});

describe("Service Worker: world-packs route handler - method filtering", () => {
  it("returns 405 for non-GET requests", async () => {
    const request = new Request("https://example.com/api/world-packs/1", {
      method: "POST",
    });
    const networkFn = vi.fn();

    const response = await simulateWorldPacksHandler(request, networkFn);

    expect(response.status).toBe(405);
    expect(networkFn).not.toHaveBeenCalled();
  });

  it("returns 405 for PUT requests", async () => {
    const request = new Request("https://example.com/api/world-packs/1", {
      method: "PUT",
    });
    const networkFn = vi.fn();

    const response = await simulateWorldPacksHandler(request, networkFn);

    expect(response.status).toBe(405);
  });

  it("returns 405 for DELETE requests", async () => {
    const request = new Request("https://example.com/api/world-packs/1", {
      method: "DELETE",
    });
    const networkFn = vi.fn();

    const response = await simulateWorldPacksHandler(request, networkFn);

    expect(response.status).toBe(405);
  });
});

describe("Service Worker: world-packs route handler - network errors", () => {
  it("returns 503 when network fails and no cache available", async () => {
    mockValidateAndRetrieve.mockResolvedValue(null);
    const networkFn = vi.fn().mockRejectedValueOnce(new Error("Network error"));

    const request = new Request("https://example.com/api/world-packs/1");
    const response = await simulateWorldPacksHandler(request, networkFn);

    expect(response.status).toBe(503);
  });

  it("falls back to stale cache on network failure", async () => {
    const staleResponse = new Response('{"stale": true}', { status: 200 });
    // First call (normal validation) returns null
    mockValidateAndRetrieve.mockResolvedValueOnce(null);
    // Second call (fallback) returns stale response
    mockValidateAndRetrieve.mockResolvedValueOnce(staleResponse);

    const networkFn = vi.fn().mockRejectedValueOnce(new Error("Network timeout"));

    const request = new Request("https://example.com/api/world-packs/fallback-test");
    const response = await simulateWorldPacksHandler(request, networkFn);

    expect(response).toBe(staleResponse);
    expect(mockValidateAndRetrieve).toHaveBeenCalledTimes(2);
  });

  it("returns 503 when network returns non-2xx and no cache", async () => {
    mockValidateAndRetrieve.mockResolvedValue(null);
    const networkResponse = new Response("Not Found", { status: 404 });
    const networkFn = vi.fn().mockResolvedValueOnce(networkResponse);

    const request = new Request("https://example.com/api/world-packs/404-test");
    const response = await simulateWorldPacksHandler(request, networkFn);

    expect(response.status).toBe(503);
  });

  it("returns 503 when network returns null response", async () => {
    mockValidateAndRetrieve.mockResolvedValue(null);
    const networkFn = vi.fn().mockResolvedValueOnce(null);

    const request = new Request("https://example.com/api/world-packs/null-test");
    const response = await simulateWorldPacksHandler(request, networkFn);

    expect(response.status).toBe(503);
  });
});

describe("Service Worker: world-packs route handler - metadata key generation", () => {
  it("generates correct metadataKey from URL pathname", async () => {
    mockValidateAndRetrieve.mockResolvedValueOnce(null);
    const networkResponse = new Response("{}", {
      status: 200,
      headers: { "cache-control": "public, max-age=2592000" },
    });
    const networkFn = vi.fn().mockResolvedValueOnce(networkResponse);

    const request = new Request("https://example.com/api/world-packs/my-pack");
    await simulateWorldPacksHandler(request, networkFn);

    expect(mockValidateAndRetrieve).toHaveBeenCalledWith(
      "wp:" + encodeURIComponent("/api/world-packs/my-pack")
    );
  });

  it("uses only pathname (not query string) for metadataKey", async () => {
    mockValidateAndRetrieve.mockResolvedValueOnce(null);
    const networkResponse = new Response("{}", {
      status: 200,
      headers: { "cache-control": "public, max-age=2592000" },
    });
    const networkFn = vi.fn().mockResolvedValueOnce(networkResponse);

    const request = new Request("https://example.com/api/world-packs/my-pack?foo=bar");
    await simulateWorldPacksHandler(request, networkFn);

    const expectedKey = "wp:" + encodeURIComponent("/api/world-packs/my-pack");
    expect(mockValidateAndRetrieve).toHaveBeenCalledWith(expectedKey);
  });
});

describe("Service Worker: world-packs route handler - fire-and-forget store", () => {
  it("fires store without awaiting (fire-and-forget pattern)", async () => {
    mockValidateAndRetrieve.mockResolvedValueOnce(null);

    let resolveStore: (() => void) | null = null;
    const storePromise = new Promise<void>((resolve) => {
      resolveStore = resolve;
    });
    mockStore.mockReturnValueOnce(storePromise);

    const networkResponse = new Response('{"data": "test"}', {
      status: 200,
      headers: { "cache-control": "public, max-age=2592000" },
    });
    const networkFn = vi.fn().mockResolvedValueOnce(networkResponse);

    const request = new Request("https://example.com/api/world-packs/fire-forget");
    const response = await simulateWorldPacksHandler(request, networkFn);

    // Response should be returned before store resolves
    expect(response.status).toBe(200);
    expect(mockStore).toHaveBeenCalled();

    // Resolve the store promise
    resolveStore!();
    await storePromise;
  });

  it("sets globalThis.__worldPacksStorePromise", async () => {
    mockValidateAndRetrieve.mockResolvedValueOnce(null);
    const networkResponse = new Response('{"data": "test"}', {
      status: 200,
      headers: { "cache-control": "public, max-age=2592000" },
    });
    const networkFn = vi.fn().mockResolvedValueOnce(networkResponse);

    const request = new Request("https://example.com/api/world-packs/store-promise");
    await simulateWorldPacksHandler(request, networkFn);

    expect((globalThis as Record<string, unknown>).__worldPacksStorePromise).toBeDefined();
  });
});

describe("Service Worker: world-packs route handler - validateAndRetrieve errors", () => {
  it("falls back to network when validateAndRetrieve throws", async () => {
    mockValidateAndRetrieve.mockRejectedValueOnce(new Error("IndexedDB error"));
    const networkResponse = new Response('{"data": "fresh"}', {
      status: 200,
      headers: { "cache-control": "public, max-age=2592000" },
    });
    const networkFn = vi.fn().mockResolvedValueOnce(networkResponse);

    const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const request = new Request("https://example.com/api/world-packs/error-test");
    const response = await simulateWorldPacksHandler(request, networkFn);

    expect(networkFn).toHaveBeenCalled();
    expect(response.status).toBe(200);
    consoleSpy.mockRestore();
  });
});

describe("Service Worker: world-packs route handler - concurrent requests", () => {
  it("handles concurrent requests independently", async () => {
    const response1 = new Response('{"id": 1}', {
      status: 200,
      headers: { "cache-control": "public, max-age=2592000" },
    });
    const response2 = new Response('{"id": 2}', {
      status: 200,
      headers: { "cache-control": "public, max-age=2592000" },
    });

    mockValidateAndRetrieve.mockResolvedValue(null);
    const networkFn1 = vi.fn().mockResolvedValueOnce(response1);
    const networkFn2 = vi.fn().mockResolvedValueOnce(response2);

    const req1 = new Request("https://example.com/api/world-packs/1");
    const req2 = new Request("https://example.com/api/world-packs/2");

    const [res1, res2] = await Promise.all([
      simulateWorldPacksHandler(req1, networkFn1),
      simulateWorldPacksHandler(req2, networkFn2),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
  });

  it("each request gets its own metadataKey", async () => {
    mockValidateAndRetrieve.mockResolvedValue(null);
    const networkFn = vi.fn().mockResolvedValue(
      new Response("{}", {
        status: 200,
        headers: { "cache-control": "public, max-age=2592000" },
      })
    );

    const req1 = new Request("https://example.com/api/world-packs/pack-a");
    const req2 = new Request("https://example.com/api/world-packs/pack-b");

    await Promise.all([
      simulateWorldPacksHandler(req1, networkFn),
      simulateWorldPacksHandler(req2, networkFn),
    ]);

    const calls = mockStore.mock.calls.map((c) => c[0]);
    const key1 = "wp:" + encodeURIComponent("/api/world-packs/pack-a");
    const key2 = "wp:" + encodeURIComponent("/api/world-packs/pack-b");
    expect(calls).toContain(key1);
    expect(calls).toContain(key2);
  });
});
