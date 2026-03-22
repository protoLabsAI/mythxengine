/// <reference lib="webworker" />

const DB_NAME = "world-packs-db";
const DB_VERSION = 1;
const STORE_NAME = "world-packs-metadata";
const CACHE_NAME = "world-packs-v1";
const TTL_MS = 2592000000; // 30 days
const MAX_CAPACITY = 20;

interface WorldPackMetadata {
  metadataKey: string;
  createdAt: number;
  lastAccessedAt: number;
  accessCount: number;
  responseSize: number;
  statusCode: number;
  headers: {
    contentType: string | null;
    etag: string | null;
    lastModified: string | null;
  };
}

export class WorldPacksCacheManager {
  static dbInstance: IDBDatabase | null = null;

  static init(): Promise<void> {
    if (WorldPacksCacheManager.dbInstance !== null) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "metadataKey" });
          store.createIndex("lastAccessedAt", "lastAccessedAt", { unique: false });
          store.createIndex("createdAt", "createdAt", { unique: false });
          store.createIndex("accessCount", "accessCount", { unique: false });
        }
      };

      request.onsuccess = (event) => {
        WorldPacksCacheManager.dbInstance = (event.target as IDBOpenDBRequest).result;
        console.log("[WorldPacksCacheManager] IndexedDB initialized");
        resolve();
      };

      request.onerror = (event) => {
        const error = (event.target as IDBOpenDBRequest).error;
        console.error(
          `[WorldPacksCacheManager] init() failed: ${error?.message ?? "unknown error"}`
        );
        WorldPacksCacheManager.dbInstance = null;
        resolve();
      };
    });
  }

  static async store(metadataKey: string, response: Response): Promise<void> {
    if (WorldPacksCacheManager.dbInstance === null) {
      console.warn("[WorldPacksCacheManager] store() skipped: IndexedDB unavailable");
      return;
    }

    let responseSize = 0;
    try {
      const clonedForBlob = response.clone();
      const blob = await clonedForBlob.blob();
      responseSize = blob.size;
    } catch (err) {
      const error = err as Error;
      console.warn(`[WorldPacksCacheManager] store() blob extraction failed: ${error.message}`);
      return;
    }

    const contentType = response.headers.get("content-type");
    const etag = response.headers.get("etag");
    const lastModified = response.headers.get("last-modified");

    const metadata: WorldPackMetadata = {
      metadataKey,
      createdAt: Date.now(),
      lastAccessedAt: Date.now(),
      accessCount: 0,
      responseSize,
      statusCode: response.status,
      headers: {
        contentType,
        etag,
        lastModified,
      },
    };

    await new Promise<void>((resolve) => {
      try {
        const tx = WorldPacksCacheManager.dbInstance!.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const putRequest = store.put(metadata);
        putRequest.onsuccess = () => resolve();
        putRequest.onerror = (event) => {
          const error = (event.target as IDBRequest).error;
          console.warn(
            `[WorldPacksCacheManager] store() IndexedDB put failed: ${error?.message ?? "unknown error"}`
          );
          resolve();
        };
        tx.onerror = (event) => {
          const error = (event.target as IDBTransaction).error;
          console.warn(
            `[WorldPacksCacheManager] store() transaction failed: ${error?.message ?? "unknown error"}`
          );
          resolve();
        };
      } catch (err) {
        const error = err as Error;
        console.warn(
          `[WorldPacksCacheManager] store() IndexedDB operation failed: ${error.message}`
        );
        resolve();
      }
    });

    try {
      WorldPacksCacheManager.enforceCapacity();
    } catch {
      // fire-and-forget, ignore errors
    }

    try {
      const cacheInstance = await caches.open(CACHE_NAME);
      await cacheInstance.put(new Request(metadataKey, { method: "GET" }), response.clone());
    } catch (err) {
      const error = err as Error;
      console.warn(`[WorldPacksCacheManager] store() CacheAPI put failed: ${error.message}`);
    }
  }

  static async validateAndRetrieve(metadataKey: string): Promise<Response | null> {
    if (WorldPacksCacheManager.dbInstance === null) {
      return null;
    }

    let metadata: WorldPackMetadata | undefined;
    try {
      metadata = await new Promise<WorldPackMetadata | undefined>((resolve) => {
        try {
          const tx = WorldPacksCacheManager.dbInstance!.transaction(STORE_NAME, "readonly");
          const store = tx.objectStore(STORE_NAME);
          const getRequest = store.get(metadataKey);
          getRequest.onsuccess = (event) => {
            resolve((event.target as IDBRequest).result as WorldPackMetadata | undefined);
          };
          getRequest.onerror = (event) => {
            const error = (event.target as IDBRequest).error;
            console.warn(
              `[WorldPacksCacheManager] validateAndRetrieve() get failed: ${error?.message ?? "unknown error"}`
            );
            resolve(undefined);
          };
        } catch (err) {
          const error = err as Error;
          console.warn(
            `[WorldPacksCacheManager] validateAndRetrieve() transaction failed: ${error.message}`
          );
          resolve(undefined);
        }
      });
    } catch (err) {
      const error = err as Error;
      console.warn(`[WorldPacksCacheManager] validateAndRetrieve() failed: ${error.message}`);
      return null;
    }

    if (metadata === undefined) {
      return null;
    }

    const ageMs = Date.now() - metadata.createdAt;
    if (ageMs > TTL_MS) {
      // Delete stale entry from both layers
      try {
        const tx = WorldPacksCacheManager.dbInstance!.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        store.delete(metadataKey);
      } catch {
        // ignore
      }
      try {
        const cacheInstance = await caches.open(CACHE_NAME);
        await cacheInstance.delete(new Request(metadataKey, { method: "GET" }));
      } catch {
        // ignore
      }
      return null;
    }

    // Update access metadata
    metadata.accessCount++;
    metadata.lastAccessedAt = Date.now();
    try {
      await new Promise<void>((resolve) => {
        try {
          const tx = WorldPacksCacheManager.dbInstance!.transaction(STORE_NAME, "readwrite");
          const store = tx.objectStore(STORE_NAME);
          const putRequest = store.put(metadata);
          putRequest.onsuccess = () => resolve();
          putRequest.onerror = (event) => {
            const error = (event.target as IDBRequest).error;
            console.warn(
              `[WorldPacksCacheManager] validateAndRetrieve() update failed: ${error?.message ?? "unknown error"}`
            );
            resolve();
          };
          tx.onerror = () => resolve();
        } catch (err) {
          const error = err as Error;
          console.warn(
            `[WorldPacksCacheManager] validateAndRetrieve() update transaction failed: ${error.message}`
          );
          resolve();
        }
      });
    } catch {
      // continue even if update fails
    }

    try {
      const cacheInstance = await caches.open(CACHE_NAME);
      const cachedResponse = await cacheInstance.match(new Request(metadataKey, { method: "GET" }));
      if (!cachedResponse) {
        console.warn(
          `[WorldPacksCacheManager] validateAndRetrieve() CacheAPI mismatch for key: ${metadataKey}`
        );
        return null;
      }
      return cachedResponse;
    } catch (err) {
      const error = err as Error;
      console.warn(
        `[WorldPacksCacheManager] validateAndRetrieve() CacheAPI match failed: ${error.message}`
      );
      return null;
    }
  }

  static async enforceCapacity(): Promise<void> {
    if (WorldPacksCacheManager.dbInstance === null) {
      return;
    }

    const entries = await new Promise<WorldPackMetadata[]>((resolve) => {
      try {
        const tx = WorldPacksCacheManager.dbInstance!.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const countRequest = store.count();
        countRequest.onsuccess = async () => {
          const count = countRequest.result;
          if (count < MAX_CAPACITY) {
            resolve([]);
            return;
          }
          // Collect all entries via cursor
          const allEntries: WorldPackMetadata[] = [];
          const cursorRequest = store.openCursor();
          cursorRequest.onsuccess = (event) => {
            const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
            if (cursor) {
              allEntries.push(cursor.value as WorldPackMetadata);
              cursor.continue();
            } else {
              resolve(allEntries);
            }
          };
          cursorRequest.onerror = () => resolve([]);
        };
        countRequest.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });

    if (entries.length < MAX_CAPACITY) {
      return;
    }

    // Sort by accessCount ascending, then createdAt ascending as tiebreaker
    entries.sort((a, b) => {
      if (a.accessCount !== b.accessCount) {
        return a.accessCount - b.accessCount;
      }
      return a.createdAt - b.createdAt;
    });

    let count = entries.length;
    while (count >= MAX_CAPACITY && entries.length > 0) {
      const entry = entries.shift()!;
      count--;

      try {
        await new Promise<void>((resolve) => {
          try {
            const tx = WorldPacksCacheManager.dbInstance!.transaction(STORE_NAME, "readwrite");
            const store = tx.objectStore(STORE_NAME);
            const deleteRequest = store.delete(entry.metadataKey);
            deleteRequest.onsuccess = () => resolve();
            deleteRequest.onerror = () => resolve();
          } catch {
            resolve();
          }
        });
      } catch {
        // continue
      }

      try {
        const cacheInstance = await caches.open(CACHE_NAME);
        await cacheInstance.delete(new Request(entry.metadataKey, { method: "GET" }));
      } catch {
        // continue
      }
    }
  }

  static async clearAll(): Promise<void> {
    if (WorldPacksCacheManager.dbInstance === null) {
      return;
    }

    await new Promise<void>((resolve) => {
      try {
        const tx = WorldPacksCacheManager.dbInstance!.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const clearRequest = store.clear();
        clearRequest.onsuccess = () => resolve();
        clearRequest.onerror = (event) => {
          const error = (event.target as IDBRequest).error;
          console.warn(
            `[WorldPacksCacheManager] clearAll() IndexedDB clear failed: ${error?.message ?? "unknown error"}`
          );
          resolve();
        };
      } catch (err) {
        const error = err as Error;
        console.warn(`[WorldPacksCacheManager] clearAll() failed: ${error.message}`);
        resolve();
      }
    });

    try {
      await caches.delete(CACHE_NAME);
    } catch (err) {
      const error = err as Error;
      console.warn(`[WorldPacksCacheManager] clearAll() CacheAPI delete failed: ${error.message}`);
    }

    console.log("[WorldPacksCacheManager] All caches cleared");
  }

  static async getStats(): Promise<{ count: number; totalSize: number; oldestEntry: number }> {
    if (WorldPacksCacheManager.dbInstance === null) {
      return { count: 0, totalSize: 0, oldestEntry: 0 };
    }

    return new Promise((resolve) => {
      try {
        const tx = WorldPacksCacheManager.dbInstance!.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        let count = 0;
        let totalSize = 0;
        let oldestEntry = 0;

        const cursorRequest = store.openCursor();
        cursorRequest.onsuccess = (event) => {
          const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
          if (cursor) {
            const entry = cursor.value as WorldPackMetadata;
            count++;
            totalSize += entry.responseSize;
            if (oldestEntry === 0 || entry.createdAt < oldestEntry) {
              oldestEntry = entry.createdAt;
            }
            cursor.continue();
          } else {
            resolve({ count, totalSize, oldestEntry });
          }
        };
        cursorRequest.onerror = () => resolve({ count: 0, totalSize: 0, oldestEntry: 0 });
      } catch (err) {
        const error = err as Error;
        console.warn(`[WorldPacksCacheManager] getStats() failed: ${error.message}`);
        resolve({ count: 0, totalSize: 0, oldestEntry: 0 });
      }
    });
  }
}
