/// <reference lib="webworker" />
import {
  Serwist,
  NetworkFirst,
  StaleWhileRevalidate,
  CacheFirst,
  NetworkOnly,
  ExpirationPlugin,
} from "serwist";

declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST: (string | { url: string; revision: string | null })[];
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: {
    cleanupOutdatedCaches: true,
  },
  skipWaiting: true,
  clientsClaim: true,
  runtimeCaching: [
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

serwist.addEventListeners();
