/// <reference lib="webworker" />
import {
  Serwist,
  RegExpRoute,
  NetworkFirst,
  StaleWhileRevalidate,
  CacheFirst,
  NetworkOnly,
  ExpirationPlugin,
} from "serwist";
import { WorldPacksCacheManager } from "@/lib/cache/world-packs-cache";
import { isNativePath } from "@/lib/native-path";

declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST: (string | { url: string; revision: string | null })[];
};

declare let __worldPacksStorePromise: Promise<void> | undefined;

// CacheFirst strategy used as network fallback for world packs
const cacheFirst = new CacheFirst({
  cacheName: "world-packs-serwist",
  plugins: [new ExpirationPlugin({ maxAgeSeconds: 2592000 })],
});

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: {
    cleanupOutdatedCaches: true,
  },
  skipWaiting: false,
  clientsClaim: true,
  runtimeCaching: [
    {
      // Must precede extension-based caches, including native paths ending .js.
      matcher: ({ url }) => isNativePath(url.pathname),
      handler: new NetworkOnly(),
    },
    {
      matcher: /.*\.(js|css)$/,
      handler: new NetworkFirst({
        cacheName: "assets",
        plugins: [new ExpirationPlugin({ maxAgeSeconds: 2592000 })],
      }),
    },
    {
      matcher: /\.html$/,
      handler: new StaleWhileRevalidate({
        cacheName: "pages",
        plugins: [new ExpirationPlugin({ maxAgeSeconds: 604800 })],
      }),
    },
    {
      matcher: /fonts\/.*\.(woff2?|ttf)$/,
      handler: new CacheFirst({
        cacheName: "fonts",
        plugins: [new ExpirationPlugin({ maxAgeSeconds: 31536000 })],
      }),
    },
    {
      matcher: /(api\/(chat|plain-chat|generate|admin)|admin)/,
      handler: new NetworkOnly(),
    },
  ],
});

// Initialize WorldPacksCacheManager during install
self.addEventListener("install", (event) => {
  event.waitUntil(WorldPacksCacheManager.init());
});

// Register route handler for /api/world-packs/* GET requests
const worldPacksRegex = /^https?:\/\/[^/]+\/api\/world-packs\//;

serwist.registerRoute(
  new RegExpRoute(
    worldPacksRegex,
    async ({ event, request }) => {
      // Method filter: only GET
      if (request.method !== "GET") {
        return new Response("Method Not Allowed", { status: 405 });
      }

      const url = new URL(request.url);
      const metadataKey = "wp:" + encodeURIComponent(url.pathname);
      const cacheBust = url.searchParams.has("cache-bust");
      let skipValidation = cacheBust;

      // Cache validation (unless cache-bust)
      if (!skipValidation) {
        try {
          const cachedResponse = await WorldPacksCacheManager.validateAndRetrieve(metadataKey);
          if (cachedResponse !== null) {
            return cachedResponse;
          }
        } catch (err) {
          const error = err as Error;
          console.warn("[WorldPacksCache] validateAndRetrieve error:", error.message);
          skipValidation = true;
        }
      }

      // Network fetch via cacheFirst strategy
      let response: Response | null = null;
      try {
        response = await cacheFirst.handle({ event, request });
      } catch (err) {
        const error = err as Error;
        console.warn("[WorldPacksCache] Network fetch failed:", error.message);
        response = null;
      }

      // Check response status
      if (response === null || !response.ok) {
        // Fallback phase: try cache again
        try {
          const fallbackResponse = await WorldPacksCacheManager.validateAndRetrieve(metadataKey);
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

      // 2xx response processing
      let finalResponse = response;

      // Inject Cache-Control if absent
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

      // Fire-and-forget store
      const storePromise = WorldPacksCacheManager.store(metadataKey, finalResponse.clone());
      storePromise.catch((err: Error) =>
        console.warn("[WorldPacksCache] Store async error:", err.message)
      );
      (
        globalThis as unknown as { __worldPacksStorePromise: Promise<void> }
      ).__worldPacksStorePromise = storePromise;

      return finalResponse;
    },
    "GET"
  )
);

serwist.addEventListeners();

// Handle SKIP_WAITING message from the useServiceWorker hook
self.addEventListener("message", (event: ExtendableMessageEvent) => {
  try {
    if (event.data && event.data.type === "SKIP_WAITING") {
      self.skipWaiting();
    }
  } catch {
    // Silently ignore malformed payloads
  }
});

// Push notification handler
self.addEventListener("push", (event: PushEvent) => {
  if (!event.data) return;
  let parsed: Record<string, unknown>;
  try {
    parsed = event.data.json() as Record<string, unknown>;
  } catch {
    return;
  }
  const title = (parsed.title as string)?.substring(0, 100) ?? "Notification";
  const body = (parsed.body as string)?.substring(0, 500) ?? "";
  const options: NotificationOptions = {
    body,
    icon: (parsed.icon as string) ?? undefined,
    badge: (parsed.badge as string) ?? undefined,
    tag: (parsed.tag as string) ?? "default",
    data: (parsed.data as Record<string, unknown>) ?? {},
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// Notification click — open or focus the relevant route
self.addEventListener("notificationclick", (event: NotificationEvent) => {
  const route: string = event.notification.data?.route ?? "/";
  event.notification.close();
  event.waitUntil(
    (self as unknown as ServiceWorkerGlobalScope).clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (new URL(client.url).pathname === route && "focus" in client) {
            return client.focus();
          }
        }
        return (self as unknown as ServiceWorkerGlobalScope).clients.openWindow(route);
      })
  );
});

// Notification close — analytics hook point
self.addEventListener("notificationclose", (_event: NotificationEvent) => {
  // Future: send analytics event
});
