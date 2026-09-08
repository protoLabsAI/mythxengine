# Local native request boundary

Both custom HTTP wrappers now bind to actual loopback by default. `localhost`
listens on `127.0.0.1`; an explicit `HOSTNAME` still supports hosted non-native
APIs. Only exact `localhost`, `127.0.0.1`, and `::1` bindings can support the native
guard. Ports must be decimal integers from 1 through 65535.

This is the first slice of [#655](https://github.com/protoLabsAI/mythxengine/issues/655),
tracked by [#679](https://github.com/protoLabsAI/mythxengine/issues/679).
**Native operations remain unavailable.** Both `server.ts` and the desktop
`server-prod.ts` wrapper reserve `/api/native` before Next routing and reject
native WebSocket upgrades. Direct Next startup has an always-unavailable route.
No native runtime, login, model request or capability provisioning is enabled.
Existing API connections and gameplay WebSockets keep their existing policy;
they do not authorize native execution.

## Guard contract for host integration

`src/server/native/request-guard.ts` provides an in-memory per-launch capability
factory and an authorization/body-reader seam. Future host bootstrap must supply
the capability explicitly; there is no environment, cookie, URL or public
bootstrap fallback. The current wrappers deliberately do not provision one.

An admitted request requires actual loopback socket endpoints, the exact bound
Host **and port** (browser-canonical omission for HTTP port 80), exact HTTP Origin,
a constant-time-checked 256-bit capability
in `x-mythx-native-capability`, POST, and JSON. Missing/null/foreign Origin and
duplicate security headers fail closed. Proxy headers cannot establish local
identity. If `Sec-Fetch-Site` is present it must be `same-origin`. Capability
possession is not proof of runtime isolation, verified models or permission to
spend inference; those gates are separate. This is not a defense against a
compromised same-origin script or a malicious process already reading host memory.

Body reading starts only after authorization, defaults to 64 KiB and five seconds,
rejects compressed/non-UTF-8/malformed JSON, and rechecks authority after the body
arrives. Callers must apply their operation-specific strict Zod schema to the
returned `unknown` before dispatch. Errors contain fixed codes only. Failure
responses are `no-store`, close the connection and never add permissive CORS.
Host shutdown must revoke authority before stopping its owned child.

The shared path matcher conservatively reserves normalized/encoded aliases.
Only canonical origin-form paths can pass authorization. A network-only native
service-worker rule precedes asset/HTML caches, including paths ending `.js`.
The guard does not store capabilities in browser storage, logs or campaign data.

## Remaining gates

- [#680](https://github.com/protoLabsAI/mythxengine/issues/680): owned desktop child,
  fail-closed port collisions, authenticated private readiness; human startup UX review.
- [#681](https://github.com/protoLabsAI/mythxengine/issues/681): narrow webview IPC,
  browser pairing, per-launch capability delivery/revocation and trusted registry.
- Provider-specific real isolation proofs and budgeted explicit verification
  before activation. Synthetic transport/guard tests are not those proofs.

## Verification

Tests use a disposable loopback HTTP fixture with synthetic capabilities, never
Next startup, existing app data, CLI credentials or inference. They cover forged
Host/Origin, missing/duplicate headers, stale capabilities, cookie/proxy bypass,
bounded chunked bodies/timeouts, malformed JSON, upgrades, wrapper wiring,
client disconnect/cleanup, default-port serialization, direct-Next fallback and
the actual service-worker route configuration (including malformed encoded aliases).

```bash
pnpm --filter @mythxengine/web test src/server/native/__tests__/request-guard.test.ts src/__tests__/native-sw.test.ts
pnpm exec tsx apps/web/src/server/native/__tests__/guard-smoke.ts
bun apps/web/src/server/native/__tests__/guard-smoke.ts
```

Full workspace build/typecheck/test/lint, changed-file formatting and production
dependency audit remain required. Do not run the existing desktop launcher as
a test: its owned-child replacement has not landed yet.
