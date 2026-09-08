import { describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ options: undefined as unknown }));
vi.mock("serwist", () => ({
  Serwist: class {
    constructor(options: unknown) {
      captured.options = options;
    }
    registerRoute() {}
    addEventListeners() {}
  },
  RegExpRoute: class {},
  NetworkFirst: class {},
  StaleWhileRevalidate: class {},
  CacheFirst: class {},
  NetworkOnly: class NetworkOnly {},
  ExpirationPlugin: class {},
}));
vi.mock("@/lib/cache/world-packs-cache", () => ({ WorldPacksCacheManager: {} }));

describe("native service-worker policy", () => {
  it("registers a network-only native matcher before every extension cache", async () => {
    vi.stubGlobal("self", { __SW_MANIFEST: [], addEventListener: vi.fn() });
    try {
      await import("../app/sw");
      const { runtimeCaching } = captured.options as {
        runtimeCaching: { matcher: (args: { url: URL }) => boolean; handler: object }[];
      };
      const first = runtimeCaching[0];
      expect(first.handler.constructor.name).toBe("NetworkOnly");
      for (const path of [
        "/api/native",
        "/api/native/status.js",
        "/api/%6eative/status.html",
        "/api/%6eative/%ff.js",
      ]) {
        expect(first.matcher({ url: new URL(path, "http://localhost:3000") })).toBe(true);
      }
      expect(first.matcher({ url: new URL("http://localhost:3000/app.js") })).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
