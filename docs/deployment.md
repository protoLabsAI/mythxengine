# Deployment Guide

## Service Worker Deployment

The Serwist service worker (`public/sw.js`) is generated automatically during `next build`. It must be served from the root scope (`/`) with appropriate HTTP headers.

### Requirements

- `public/sw.js` must be included in deployment artifacts
- The file is listed in `apps/web/.gitignore` (generated artifact) — CI/CD must run `next build` to produce it
- The service worker scope must be `/` (handled automatically by `@serwist/next`)

### Verifying Deployment

After deploying, confirm the SW is served correctly:

```bash
curl -I https://your-domain.com/sw.js
# Expect: Content-Type: application/javascript
# Expect: Cache-Control: no-cache (or similar non-long-cache directive)
```

## Service Worker Cache Headers

The `sw.js` file itself must NOT be aggressively cached by the browser or CDN, otherwise updated service workers will not be detected. The manifest JSON files should also be served fresh.

### nginx Configuration

```nginx
# Service worker - must not be cached by browser
location = /sw.js {
    add_header Cache-Control "no-cache, no-store, must-revalidate";
    add_header Pragma "no-cache";
    expires 0;
}

# Static assets referenced by the SW (long-lived cache is fine)
location /_next/static/ {
    add_header Cache-Control "public, max-age=31536000, immutable";
}

# Fonts
location /fonts/ {
    add_header Cache-Control "public, max-age=31536000, immutable";
}
```

### Vercel Configuration (`vercel.json`)

```json
{
  "headers": [
    {
      "source": "/sw.js",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "no-cache, no-store, must-revalidate"
        },
        {
          "key": "Service-Worker-Allowed",
          "value": "/"
        }
      ]
    },
    {
      "source": "/_next/static/(.*)",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "public, max-age=31536000, immutable"
        }
      ]
    }
  ]
}
```

## Cache Invalidation

Serwist handles cache invalidation automatically through its hash-based precache manifest:

1. **Automatic on deploy:** Each `next build` generates a new `sw.js` with updated content hashes for changed files. Users receive the new service worker on their next visit.

2. **Force update:** If a critical bug requires immediate cache invalidation, bump the `cacheId` in the Serwist config in `next.config.ts`:

   ```ts
   withSerwistInit({
     swSrc: "src/app/sw.ts",
     swDest: "public/sw.js",
     cacheId: "v2", // increment to force full cache clear
     cacheOnNavigation: true,
   });
   ```

3. **Manual cache clear:** Users can clear the service worker cache via DevTools → Application → Storage → Clear site data.

4. **Programmatic invalidation:** The `cleanupOutdatedCaches()` function in `sw.ts` runs on every service worker activation and removes caches from previous SW versions.
