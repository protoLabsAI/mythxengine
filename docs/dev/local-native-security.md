# Local native request boundary

Both custom HTTP wrappers now bind to actual loopback by default. `localhost`
listens on `127.0.0.1`; an explicit `HOSTNAME` still supports hosted non-native
APIs. Only exact `localhost`, `127.0.0.1`, and `::1` bindings can support the native
guard. Ports must be decimal integers from 1 through 65535.

The guard originated in [#679](https://github.com/protoLabsAI/mythxengine/issues/679),
the first slice of [#655](https://github.com/protoLabsAI/mythxengine/issues/655).
[#681](./native-bootstrap.md) now integrates private launch provisioning and
explicit dev pairing. **Native model execution remains disabled.** Both wrappers
reserve `/api/native` before Next routing; only an admitted owned launch exposes
guarded status and (in explicit dev mode) one-use pairing. Ordinary startup and
direct Next remain unavailable. Native WebSocket upgrades are rejected.
No native runtime discovery, login or model request is enabled.
Existing API connections and gameplay WebSockets keep their existing policy;
they do not authorize native execution.

## Guard contract for host integration

`src/server/native/request-guard.ts` provides an in-memory per-launch capability
factory and an authorization/body-reader seam. The private V2 host bootstrap
supplies the capability explicitly; there is no environment, cookie, URL or
public automatic bootstrap fallback. Its purpose-separated one-time dev code
cannot authorize normal native operations. Pairing has a separate exact-route
guard sharing the private boundary/body parser, not an optional-auth bypass.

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
Pairing enforces the same socket/Host/Origin/media boundary before inspecting a
strict Zod body, capped at 256 bytes/one second; it is single-use, five-minute
TTL and five failed-code attempts. Status requires the distinct capability and
strict empty JSON body. Both responses are `no-store`.

## Remaining gates

- [#680](./desktop-readiness.md) and [#681](./native-bootstrap.md): integrated
  owned-child startup, scoped IPC, explicit pairing, lifetime revocation and
  inert trusted registry remain human-gated drafts until setup/startup review.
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
dependency audit remain required. Automated checks use synthetic children only;
actual built desktop/setup acceptance remains an explicit human gate.
