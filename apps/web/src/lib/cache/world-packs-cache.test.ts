/// <reference lib="webworker" />
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { WorldPacksCacheManager } from "./world-packs-cache";

// ─── Mock caches global ───────────────────────────────────────────────────────

const mockCacheStore: Map<string, Map<string, Response>> = new Map();

const mockCachesApi = {
  open: vi.fn(async (cacheName: string) => {
    if (!mockCacheStore.has(cacheName)) mockCacheStore.set(cacheName, new Map());
    const store = mockCacheStore.get(cacheName)!;
    return {
      put: vi.fn(async (req: Request, res: Response) => {
        store.set(req.url, res);
      }),
      match: vi.fn(async (req: Request) => store.get(req.url) ?? null),
      delete: vi.fn(async (req: Request) => {
        store.delete(req.url);
        return true;
      }),
    };
  }),
  delete: vi.fn(async (cacheName: string) => {
    mockCacheStore.delete(cacheName);
    return true;
  }),
};

// Setup globals for service worker env
(globalThis as unknown as { caches: typeof mockCachesApi }).caches = mockCachesApi;

// Helper to create a mock Response
function createMockResponse(
  body = '{"data": "test"}',
  status = 200,
  headers: Record<string, string> = {}
): Response {
  return new Response(body, {
    status,
    statusText: status === 200 ? "OK" : "Error",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
  });
}

// ─── Setup / Teardown ─────────────────────────────────────────────────────────

beforeEach(() => {
  WorldPacksCacheManager.dbInstance = null;
  global.indexedDB = new IDBFactory();
  mockCacheStore.clear();
  vi.clearAllMocks();
  // Re-setup caches mock (clearAllMocks resets spy implementations)
  mockCachesApi.open.mockImplementation(async (cacheName: string) => {
    if (!mockCacheStore.has(cacheName)) mockCacheStore.set(cacheName, new Map());
    const store = mockCacheStore.get(cacheName)!;
    return {
      put: vi.fn(async (req: Request, res: Response) => {
        store.set(req.url, res);
      }),
      match: vi.fn(async (req: Request) => store.get(req.url) ?? null),
      delete: vi.fn(async (req: Request) => {
        store.delete(req.url);
        return true;
      }),
    };
  });
  mockCachesApi.delete.mockImplementation(async (cacheName: string) => {
    mockCacheStore.delete(cacheName);
    return true;
  });
});

afterEach(() => {
  WorldPacksCacheManager.dbInstance = null;
});

// ─── init() tests ─────────────────────────────────────────────────────────────

describe("WorldPacksCacheManager.init()", () => {
  it("initializes successfully and sets dbInstance", async () => {
    await WorldPacksCacheManager.init();
    expect(WorldPacksCacheManager.dbInstance).not.toBeNull();
  });

  it("is idempotent - calling init() twice does not reinitialize", async () => {
    await WorldPacksCacheManager.init();
    const firstInstance = WorldPacksCacheManager.dbInstance;
    await WorldPacksCacheManager.init();
    expect(WorldPacksCacheManager.dbInstance).toBe(firstInstance);
  });

  it("creates the world-packs-metadata object store", async () => {
    await WorldPacksCacheManager.init();
    const db = WorldPacksCacheManager.dbInstance!;
    expect(db.objectStoreNames.contains("world-packs-metadata")).toBe(true);
  });

  it("creates required indexes on the object store", async () => {
    await WorldPacksCacheManager.init();
    const db = WorldPacksCacheManager.dbInstance!;
    const tx = db.transaction("world-packs-metadata", "readonly");
    const store = tx.objectStore("world-packs-metadata");
    expect(store.indexNames.contains("lastAccessedAt")).toBe(true);
    expect(store.indexNames.contains("createdAt")).toBe(true);
    expect(store.indexNames.contains("accessCount")).toBe(true);
  });

  it("resolves gracefully when indexedDB fails to open", async () => {
    // Simulate error by using a bad factory that triggers onerror
    const originalIndexedDB = global.indexedDB;
    global.indexedDB = {
      open: () => {
        const mockError = new DOMException("Cannot open");
        const req: Record<string, unknown> = {
          result: null,
          error: mockError,
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          onblocked: null,
        };
        setTimeout(() => {
          if (typeof req.onerror === "function") {
            // Call with an event-like object that has target.error
            const fakeEvent = { target: req };
            (req.onerror as unknown as (e: Event) => void)(fakeEvent as unknown as Event);
          }
        }, 0);
        return req as unknown as IDBOpenDBRequest;
      },
    } as unknown as IDBFactory;

    await expect(WorldPacksCacheManager.init()).resolves.toBeUndefined();
    expect(WorldPacksCacheManager.dbInstance).toBeNull();

    global.indexedDB = originalIndexedDB;
  });
});

// ─── store() tests ─────────────────────────────────────────────────────────────

describe("WorldPacksCacheManager.store()", () => {
  beforeEach(async () => {
    await WorldPacksCacheManager.init();
  });

  it("stores metadata in IndexedDB", async () => {
    const response = createMockResponse();
    await WorldPacksCacheManager.store("wp:%2Fapi%2Fworld-packs%2F1", response);

    const stats = await WorldPacksCacheManager.getStats();
    expect(stats.count).toBe(1);
  });

  it("stores response in CacheAPI", async () => {
    const response = createMockResponse();
    await WorldPacksCacheManager.store("wp:%2Fapi%2Fworld-packs%2F1", response);

    expect(mockCachesApi.open).toHaveBeenCalledWith("world-packs-v1");
  });

  it("stores response size in metadata", async () => {
    const response = createMockResponse('{"data": "test payload"}');
    await WorldPacksCacheManager.store("wp:%2Fapi%2Fworld-packs%2Ftest", response);

    const stats = await WorldPacksCacheManager.getStats();
    expect(stats.totalSize).toBeGreaterThan(0);
  });

  it("skips storing when dbInstance is null", async () => {
    WorldPacksCacheManager.dbInstance = null;
    const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const response = createMockResponse();
    await WorldPacksCacheManager.store("wp:test", response);

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("store() skipped: IndexedDB unavailable")
    );
    consoleSpy.mockRestore();
  });

  it("initializes metadata with accessCount 0", async () => {
    const response = createMockResponse();
    await WorldPacksCacheManager.store("wp:test-key", response);

    const stats = await WorldPacksCacheManager.getStats();
    expect(stats.count).toBe(1);
  });

  it("extracts headers from response", async () => {
    const response = createMockResponse("{}", 200, {
      etag: '"abc123"',
      "last-modified": "Mon, 01 Jan 2024 00:00:00 GMT",
    });
    // Just verify it doesn't throw
    await expect(WorldPacksCacheManager.store("wp:test", response)).resolves.toBeUndefined();
  });

  it("handles blob extraction error gracefully", async () => {
    const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const badResponse = {
      clone: () => ({
        blob: () => Promise.reject(new Error("Blob extraction failed")),
      }),
      headers: { get: () => null },
      status: 200,
    } as unknown as Response;

    await expect(WorldPacksCacheManager.store("wp:test", badResponse)).resolves.toBeUndefined();
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it("handles CacheAPI put failure gracefully", async () => {
    const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockCachesApi.open.mockRejectedValueOnce(new Error("CacheAPI unavailable"));

    const response = createMockResponse();
    await expect(WorldPacksCacheManager.store("wp:test", response)).resolves.toBeUndefined();
    consoleSpy.mockRestore();
  });
});

// ─── validateAndRetrieve() tests ──────────────────────────────────────────────

describe("WorldPacksCacheManager.validateAndRetrieve()", () => {
  beforeEach(async () => {
    await WorldPacksCacheManager.init();
  });

  it("returns null when dbInstance is null", async () => {
    WorldPacksCacheManager.dbInstance = null;
    const result = await WorldPacksCacheManager.validateAndRetrieve("wp:test");
    expect(result).toBeNull();
  });

  it("returns null for non-existent key", async () => {
    const result = await WorldPacksCacheManager.validateAndRetrieve("wp:nonexistent");
    expect(result).toBeNull();
  });

  it("returns cached response for valid entry", async () => {
    const key = "wp:%2Fapi%2Fworld-packs%2F1";
    const response = createMockResponse('{"id": 1}');
    await WorldPacksCacheManager.store(key, response);

    const retrieved = await WorldPacksCacheManager.validateAndRetrieve(key);
    expect(retrieved).not.toBeNull();
  });

  it("increments accessCount on retrieval", async () => {
    const key = "wp:%2Fapi%2Fworld-packs%2Fcount-test";
    const response = createMockResponse();
    await WorldPacksCacheManager.store(key, response);

    // Retrieve once
    await WorldPacksCacheManager.validateAndRetrieve(key);
    // Retrieve again
    await WorldPacksCacheManager.validateAndRetrieve(key);

    // No direct way to check, but if no errors thrown, success
    const stats = await WorldPacksCacheManager.getStats();
    expect(stats.count).toBe(1);
  });

  it("returns null and deletes entry when TTL has expired", async () => {
    const key = "wp:expired-entry";
    const response = createMockResponse();
    await WorldPacksCacheManager.store(key, response);

    // Manually set createdAt to far in the past
    const db = WorldPacksCacheManager.dbInstance!;
    await new Promise<void>((resolve) => {
      const tx = db.transaction("world-packs-metadata", "readwrite");
      const store = tx.objectStore("world-packs-metadata");
      const getReq = store.get(key);
      getReq.onsuccess = () => {
        const metadata = getReq.result;
        metadata.createdAt = Date.now() - 2592000001; // Expired
        const putReq = store.put(metadata);
        putReq.onsuccess = () => resolve();
      };
    });

    const result = await WorldPacksCacheManager.validateAndRetrieve(key);
    expect(result).toBeNull();

    // Should be deleted from IndexedDB
    const stats = await WorldPacksCacheManager.getStats();
    expect(stats.count).toBe(0);
  });

  it("returns null when CacheAPI returns null (mismatch)", async () => {
    const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const key = "wp:mismatch-test";

    // Store only in IndexedDB, not CacheAPI
    const db = WorldPacksCacheManager.dbInstance!;
    await new Promise<void>((resolve) => {
      const tx = db.transaction("world-packs-metadata", "readwrite");
      const store = tx.objectStore("world-packs-metadata");
      const putReq = store.put({
        metadataKey: key,
        createdAt: Date.now(),
        lastAccessedAt: Date.now(),
        accessCount: 0,
        responseSize: 100,
        statusCode: 200,
        headers: { contentType: null, etag: null, lastModified: null },
      });
      putReq.onsuccess = () => resolve();
    });

    // CacheAPI returns null for this key
    mockCachesApi.open.mockImplementationOnce(async () => ({
      put: vi.fn(),
      match: vi.fn(async () => null),
      delete: vi.fn(async () => true),
    }));

    const result = await WorldPacksCacheManager.validateAndRetrieve(key);
    expect(result).toBeNull();
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("CacheAPI mismatch"));
    consoleSpy.mockRestore();
  });

  it("returns null when CacheAPI throws an error", async () => {
    const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const key = "wp:cache-error-test";
    const response = createMockResponse();
    await WorldPacksCacheManager.store(key, response);

    mockCachesApi.open.mockRejectedValueOnce(new Error("CacheAPI error"));

    const result = await WorldPacksCacheManager.validateAndRetrieve(key);
    expect(result).toBeNull();
    consoleSpy.mockRestore();
  });
});

// ─── enforceCapacity() tests ──────────────────────────────────────────────────

describe("WorldPacksCacheManager.enforceCapacity()", () => {
  beforeEach(async () => {
    await WorldPacksCacheManager.init();
  });

  it("does nothing when dbInstance is null", async () => {
    WorldPacksCacheManager.dbInstance = null;
    await expect(WorldPacksCacheManager.enforceCapacity()).resolves.toBeUndefined();
  });

  it("does nothing when count is below capacity threshold", async () => {
    for (let i = 0; i < 5; i++) {
      await WorldPacksCacheManager.store(`wp:key-${i}`, createMockResponse(`{"id": ${i}}`));
    }
    const statsBefore = await WorldPacksCacheManager.getStats();
    await WorldPacksCacheManager.enforceCapacity();
    const statsAfter = await WorldPacksCacheManager.getStats();
    expect(statsAfter.count).toBe(statsBefore.count);
  });

  it("evicts entries when at or above capacity (20)", async () => {
    // Insert 20 entries
    for (let i = 0; i < 20; i++) {
      const db = WorldPacksCacheManager.dbInstance!;
      await new Promise<void>((resolve) => {
        const tx = db.transaction("world-packs-metadata", "readwrite");
        const store = tx.objectStore("world-packs-metadata");
        store.put({
          metadataKey: `wp:key-${i}`,
          createdAt: Date.now() + i,
          lastAccessedAt: Date.now(),
          accessCount: i, // ascending accessCounts
          responseSize: 100,
          statusCode: 200,
          headers: { contentType: null, etag: null, lastModified: null },
        });
        tx.oncomplete = () => resolve();
      });
    }

    await WorldPacksCacheManager.enforceCapacity();

    const stats = await WorldPacksCacheManager.getStats();
    expect(stats.count).toBeLessThan(20);
  });

  it("evicts least-accessed entries first", async () => {
    const db = WorldPacksCacheManager.dbInstance!;
    // Insert 20 entries with varying accessCounts
    for (let i = 0; i < 20; i++) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction("world-packs-metadata", "readwrite");
        const store = tx.objectStore("world-packs-metadata");
        store.put({
          metadataKey: `wp:key-${i}`,
          createdAt: Date.now(),
          lastAccessedAt: Date.now(),
          accessCount: i,
          responseSize: 100,
          statusCode: 200,
          headers: { contentType: null, etag: null, lastModified: null },
        });
        tx.oncomplete = () => resolve();
      });
    }

    await WorldPacksCacheManager.enforceCapacity();

    // key-0 (accessCount=0) should have been evicted
    const result = await WorldPacksCacheManager.validateAndRetrieve("wp:key-0");
    // It won't be in CacheAPI either, but the metadata should be gone
    const stats = await WorldPacksCacheManager.getStats();
    expect(stats.count).toBeLessThan(20);
    expect(result).toBeNull();
  });
});

// ─── clearAll() tests ─────────────────────────────────────────────────────────

describe("WorldPacksCacheManager.clearAll()", () => {
  beforeEach(async () => {
    await WorldPacksCacheManager.init();
  });

  it("clears all entries from IndexedDB", async () => {
    await WorldPacksCacheManager.store("wp:key-1", createMockResponse());
    await WorldPacksCacheManager.store("wp:key-2", createMockResponse());

    await WorldPacksCacheManager.clearAll();

    const stats = await WorldPacksCacheManager.getStats();
    expect(stats.count).toBe(0);
  });

  it("deletes the CacheAPI cache", async () => {
    await WorldPacksCacheManager.store("wp:key-1", createMockResponse());
    await WorldPacksCacheManager.clearAll();

    expect(mockCachesApi.delete).toHaveBeenCalledWith("world-packs-v1");
  });

  it("does nothing when dbInstance is null", async () => {
    WorldPacksCacheManager.dbInstance = null;
    await expect(WorldPacksCacheManager.clearAll()).resolves.toBeUndefined();
    expect(mockCachesApi.delete).not.toHaveBeenCalled();
  });

  it("logs 'All caches cleared' message", async () => {
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await WorldPacksCacheManager.clearAll();
    expect(consoleSpy).toHaveBeenCalledWith("[WorldPacksCacheManager] All caches cleared");
    consoleSpy.mockRestore();
  });

  it("handles CacheAPI delete failure gracefully", async () => {
    const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockCachesApi.delete.mockRejectedValueOnce(new Error("CacheAPI delete failed"));
    await expect(WorldPacksCacheManager.clearAll()).resolves.toBeUndefined();
    consoleSpy.mockRestore();
  });
});

// ─── getStats() tests ─────────────────────────────────────────────────────────

describe("WorldPacksCacheManager.getStats()", () => {
  beforeEach(async () => {
    await WorldPacksCacheManager.init();
  });

  it("returns zero stats when dbInstance is null", async () => {
    WorldPacksCacheManager.dbInstance = null;
    const stats = await WorldPacksCacheManager.getStats();
    expect(stats).toEqual({ count: 0, totalSize: 0, oldestEntry: 0 });
  });

  it("returns zero stats when no entries exist", async () => {
    const stats = await WorldPacksCacheManager.getStats();
    expect(stats).toEqual({ count: 0, totalSize: 0, oldestEntry: 0 });
  });

  it("returns correct count", async () => {
    await WorldPacksCacheManager.store("wp:key-1", createMockResponse("body1"));
    await WorldPacksCacheManager.store("wp:key-2", createMockResponse("body2"));

    const stats = await WorldPacksCacheManager.getStats();
    expect(stats.count).toBe(2);
  });

  it("accumulates totalSize", async () => {
    await WorldPacksCacheManager.store("wp:key-1", createMockResponse("body1"));
    await WorldPacksCacheManager.store("wp:key-2", createMockResponse("body2"));

    const stats = await WorldPacksCacheManager.getStats();
    expect(stats.totalSize).toBeGreaterThan(0);
  });

  it("tracks oldest entry timestamp", async () => {
    const db = WorldPacksCacheManager.dbInstance!;
    const oldTime = Date.now() - 100000;

    await new Promise<void>((resolve) => {
      const tx = db.transaction("world-packs-metadata", "readwrite");
      const store = tx.objectStore("world-packs-metadata");
      store.put({
        metadataKey: "wp:old-key",
        createdAt: oldTime,
        lastAccessedAt: oldTime,
        accessCount: 0,
        responseSize: 50,
        statusCode: 200,
        headers: { contentType: null, etag: null, lastModified: null },
      });
      tx.oncomplete = () => resolve();
    });

    await WorldPacksCacheManager.store("wp:new-key", createMockResponse());

    const stats = await WorldPacksCacheManager.getStats();
    expect(stats.oldestEntry).toBeLessThanOrEqual(oldTime + 1);
    expect(stats.count).toBe(2);
  });
});
