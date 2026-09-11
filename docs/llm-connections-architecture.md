# LLM Connections — Architecture

Internal reference for the connections layer. For the user-facing guide,
see [`llm-connections.md`](./llm-connections.md). For the design
rationale and the AionUi-derived `IProvider` model, see
[`llm-connections-redesign.md`](./llm-connections-redesign.md).

---

## High-level shape

```text
                     ┌──────────────────────────┐
                     │ User (settings overlay)  │
                     │ Connections + Assignment │
                     └─────────────┬────────────┘
                                   │ POST /api/config/llm
                                   ▼
        client localStorage  ◀──── server mirror file
        rpg-mcp-settings           $RPG_MCP_DATA_DIR/llm-connections.json
                                   │
                                   │ resolveModelForRole(role)
                                   ▼
              ┌────────────────────────────────────┐
              │ packages/agents/src/config/        │
              │   connections-resolver.ts          │
              │                                    │
              │   1. user role override            │
              │   2. user tier                     │
              │   3. legacy llm-config.json        │
              │   4. hardcoded FALLBACK_TIERS      │
              │                                    │
              │   → ResolvedModel                  │
              │     { providerKind, modelId,       │
              │       auth, baseUrl, headers,      │
              │       source, connectionId, ... }  │
              └─────────────┬──────────────────────┘
                            │
            ┌───────────────┴───────────────┐
            ▼                               ▼
    Vercel AI SDK                   LangChain
    (ai-provider.ts)                (llm-config.ts)
    chat / world-gen-chat /         world-gen graph
    narrative / plain-chat /        nodes
    name-suggestions /
    ai-companion / etc.
```

The resolver is the single source of truth for "which model should this
role use, and what credential does it need". Both SDK paths feed off
the same `ResolvedModel` shape so the LangChain side and the Vercel AI
SDK side can never disagree.

---

## Data shapes

### `Connection` (discriminated union by `kind`)

```ts
type Connection =
  | (ConnectionBase & {
      kind: "anthropic";
      baseUrl?: string;
      apiKey?: string;
      apiKeyRef?: string; // future indirection; throws today if used alone
    })
  | (ConnectionBase & {
      kind: "anthropic-oauth";
      baseUrl?: string;
      oauthSource?: "claude-cli" | "keychain";
    })
  | (ConnectionBase & {
      kind: "openai-compatible";
      baseUrl: string; // REQUIRED — see "Why baseUrl is required" below
      apiKey?: string;
      apiKeyRef?: string;
    });

interface ConnectionBase {
  id: string;
  name: string;
  availableModels: string[];
  modelCapabilities?: Record<string, ModelCapability[]>;
  enabled: boolean;
  builtin?: boolean;
  health?: ConnectionHealth;
}
```

**Why baseUrl is required for `openai-compatible`:** when omitted,
`@ai-sdk/openai`'s `createOpenAI` defaults to `https://api.openai.com/v1`.
A misconfigured connection would silently start sending traffic to the
official OpenAI API instead of the user's gateway. The discriminated
union catches that at schema validation.

### `TierRoleAssignment`

```ts
interface TierRoleAssignment {
  tiers: {
    fast?: { connectionId: string; modelId: string };
    smart?: { connectionId: string; modelId: string };
    creative?: { connectionId: string; modelId: string };
  };
  roles: Partial<Record<RPGAgentRole, { connectionId: string; modelId: string }>>;
}
```

`roles` overrides `tiers` per the resolver's step order.

### `ResolvedModel` (resolver output)

```ts
interface ResolvedModel {
  modelId: string;
  providerKind: "anthropic" | "openai-compatible";
  auth:
    | { type: "apiKey"; value: string }
    | { type: "oauthToken"; value: string }
    | { type: "none" };
  baseUrl?: string;
  headers?: Record<string, string>;
  temperature?: number;
  maxTokens?: number;
  source: "user-role-override" | "user-tier" | "legacy-config" | "fallback-default";
  connectionId?: string;
  connectionName?: string;
}
```

`source` is for telemetry — Langfuse spans get tagged with it so we can
slice traces by where the model choice came from.

`auth.type === "none"` is the explicit "no credential anywhere" sentinel.
The SDK wrappers (both LangChain and Vercel AI SDK) check for this and
throw with a 503-mappable message rather than constructing a dead client.

---

## Resolution chain

```text
resolveModelForRole(role, options?) → ResolvedModel
│
├─ Step 1: assignment.roles[role]
│    if present and connection exists and enabled → ResolvedModel(source: user-role-override)
│
├─ Step 2: assignment.tiers[ROLE_TO_TIER[role]]
│    if present and connection exists and enabled → ResolvedModel(source: user-tier)
│
├─ Step 3: resolveLegacyTierConfig(role, tier) (llm-config-schema.ts)
│    if returns a config → ResolvedModel(source: legacy-config)
│      auth comes from env-var chain (ANTHROPIC_API_KEY → Claude OAuth file →
│      ANTHROPIC_AUTH_TOKEN → macOS Keychain for anthropic; OPENAI_API_KEY +
│      RPG_LLM_API_KEY_{ROLE}/{TIER} for openai-compatible)
│
└─ Step 4: FALLBACK_TIERS[tier] (hardcoded panic path)
     emits a console.warn (once per role per process)
     auth comes from the same env-var chain
     → ResolvedModel(source: fallback-default)
```

Steps 3+4 share a synthetic-Connection bridge so downstream callers
only ever deal with one shape. Steps 1+2's "connection exists and
enabled" guard means a stale assignment (pointing at a deleted or
toggled-off connection) falls through to the next step instead of
throwing.

`options.modelId` (if present) overrides the resolved model at every
step uniformly, via `?? resolved.modelId`. Empty-string semantics are
consistent across all four steps.

---

## Credential resolution per kind

### `anthropic`

- Connection's `apiKey` if set.
- Else `apiKeyRef` (NOT YET IMPLEMENTED — throws with a clear "v1
  doesn't have a secret store" message rather than falling back).
- Else (steps 3+4 only) the env-var chain: `ANTHROPIC_API_KEY` →
  Claude OAuth file → `ANTHROPIC_AUTH_TOKEN` → macOS Keychain.

### `anthropic-oauth`

- Tries `~/.claude/.credentials.json` (the Claude CLI session token).
- Then macOS Keychain (`security find-generic-password -s "Claude Code-credentials"`).
- Both lookups respect the connection's `oauthSource` field — `"claude-cli"`
  skips Keychain, `"keychain"` skips the file. Empty/absent probes both.
- Token is cached in-memory for **5 minutes** keyed by source. Failures
  are NOT cached (so a Keychain that becomes available later is picked
  up promptly).
- The cache resets when the process restarts. `resetOAuthTokenCache()`
  exported for test isolation.

### `openai-compatible`

- Connection's `apiKey` if set.
- Else `apiKeyRef` (same throw as above).
- Else (steps 3+4 only) `RPG_LLM_API_KEY_{ROLE}` →
  `RPG_LLM_API_KEY_{TIER}` → `OPENAI_API_KEY`.

---

## Server-side mirror file

Path: `$RPG_MCP_DATA_DIR/llm-connections.json`
(defaults to `./data/llm-connections.json` if the env var is unset).

**Concurrency / crash safety:**

- Atomic write: write to `<path>.tmp-<pid>-<ts>` in the same dir, chmod
  to `0o600`, then `rename` into place. The rename is atomic on POSIX,
  so a half-flushed JSON can't be observed.
- Permissions: `0o600` (owner-only) on the file, `0o700` on the
  containing directory. The mirror contains API keys, so it must not
  be world-readable.

**Cache:**

- `loadConnectionsConfig()` caches the validated shape for the process
  lifetime, but only on the **success path**. A miss or parse failure
  leaves the cache untouched, so a server that booted before the file
  existed picks it up when written, and a repaired invalid file becomes
  live without restart.

---

## Client → server sync (SettingsContext)

Two effects in `SettingsContext.tsx` handle the round-trip:

**Hydrate-on-mount** (one-shot, depends only on `isLoaded`):

- If the local `llm.connections` array is non-empty, skip — local is the
  source of truth.
- Otherwise `GET /api/config/llm` and merge the server mirror into local
  state.
- Sets `llmHydrated = true` when the GET settles (success or failure).

**Sync-on-change** (gated on `llmHydrated`):

- Whenever `llm.connections` or `llm.assignment` changes, `POST` the new
  shape to `/api/config/llm`.
- The `llmHydrated` gate prevents a race where the empty initial render
  could `POST` before the `GET` returned, clobbering a populated server
  mirror with `{ connections: [], roles: {} }`.

The same file also has effects for `credentials`, `imagegen`, and
`telemetry` — all use the same fire-and-forget POST pattern.

---

## SDK wrappers

### Vercel AI SDK — `getModel(modelId, role)` in `apps/web/src/lib/ai-provider.ts`

- Throws if `role` isn't a known `RPGAgentRole` — no silent
  defaulting to a tier or model.
- `modelId` arg is the only override considered; legacy `getRuntimeModel()`
  is **not** applied here (it would collapse every role onto one model
  and break the assignment UI for upgraded users).
- `runtimeKey` from `/api/config/credentials` is honored as a credential
  fallback for **both** providers (was openai-compatible-only previously
  — fixed during PR #361 review).
- `auth.type === "none"` → throw with a `[ai-provider] No <provider>
credential ...` message. The chat / world-gen / etc. routes map any
  match against the `[ai-provider] No ...` prefix or `ANTHROPIC_API_KEY`
  / `OPENAI_API_KEY` mention to HTTP 503 so the client can show a
  credential-error UI.
- Retries and cancellation are set per call, not by the wrapper. The AI
  SDK retries a retryable failure twice by default (2s, then 4s of
  backoff), which is right for a game turn and wasteful for an optional
  nicety. `name-suggestions` makes one attempt (`maxRetries: 0`) and
  passes `request.signal` as `abortSignal`, so a client that disconnects
  stops the model call instead of paying for it (#722).

### LangChain — `getModelForRole(role, options?)` in `packages/agents/src/config/llm-config.ts`

- Same role validation + resolver delegation.
- OAuth handled via `clientOptions.defaultHeaders.Authorization: Bearer`
  - `anthropic-beta: oauth-2025-04-20` (NOT `clientOptions.authToken` —
    `@langchain/anthropic` v1.3 doesn't reliably forward that field, so
    the request would silently go out unauthenticated).

---

## Testing notes

### Resolver tests

`packages/agents/src/config/__tests__/connections-resolver.test.ts`
covers all 4 fallback steps, role override priority, OAuth header
injection, `enabled: false` fallthrough, persistence roundtrip,
modelId override, schema validation (openai-compatible without baseUrl
rejected), `apiKeyRef`-only rejection, hermetic OAuth.

### Hermetic OAuth in tests

The OAuth path probes `$HOME/.claude/.credentials.json` and the macOS
Keychain. Tests that exercise `anthropic-oauth` must:

- Set `$HOME` to the per-test tmpdir (so the credentials file lookup
  can't escape into the dev's real `~`).
- Pin `oauthSource: "claude-cli"` on the test connection (skips
  Keychain).
- Reset the OAuth token cache in `beforeEach` (`resetOAuthTokenCache()`).

With both sources sealed off, `auth.type === "none"` is the
deterministic outcome.

### Route tests

`apps/web/src/app/api/config/llm/__tests__/route.test.ts` uses
`vi.stubEnv("RPG_MCP_DATA_DIR", dataDir)` rather than reassigning
`process.env`, so the mutation is restored cleanly via
`vi.unstubAllEnvs()` in `afterEach`.

### Modal + tab tests

Use `vi.stubGlobal` for `crypto`, `matchMedia`, and `fetch` so all
mocks are restored via `vi.unstubAllGlobals()`. Direct property
assignment to `window.matchMedia` leaks across files.

---

## Why these particular tradeoffs

**Single resolver, two SDK wrappers.** We have to support both LangChain
(world-gen graph nodes) and Vercel AI SDK (chat routes) because each
ecosystem has features we depend on (LangChain: structured graph
checkpoints; Vercel AI SDK: streaming, tool-call protocols, edge
runtime). Keeping the resolver authoritative means a config change in
the UI moves both worlds in lockstep — there's no second config plane.

**Discriminated union schema, not a flat shape.** The earlier draft had
`baseUrl: optional` on a flat `Connection` type. CodeRabbit caught that
this would let `openai-compatible` connections silently route to
`api.openai.com`. The discriminated union shape makes the schema
boundary fail the request rather than a runtime call.

**Hand-rolled `loadFromStorage` / `saveToStorage`, not `useLocalStorage`.**
The project has two settled persistence patterns (see CLAUDE.md):
client-only state uses `@uidotdev/usehooks`'s `useLocalStorage`;
settings that the server has to read at request time use the
`SettingsContext` hand-rolled flow with an explicit POST to a server
mirror endpoint. The `llm` slice is firmly in pattern 2 — chat /
world-gen / etc. resolve through the server-side mirror file, so the
client → server POST is load-bearing. Migrating to `useLocalStorage`
would buy free cross-tab sync but at the cost of triggering the POST
flow on every cross-tab event, which works against the explicit
hydration flag we use to avoid clobbering the server mirror.

**`baseUrl` not yet normalized to the discovery prefix.** The
fetch-models flow tries `/v1`, `/api/v1`, `/openai/v1` retries, but
inference uses the saved baseUrl verbatim. A connection that passes
discovery via `/v1/models` retry can later fail at chat time. Tracked
in [issue #369](https://github.com/protoLabsAI/mythxengine/issues/369);
the workaround for now is to enter the working full URL (e.g.
`https://gateway.example/v1`) rather than the host root.

---

## Related docs

- [`llm-connections.md`](./llm-connections.md) — user guide.
- [`llm-connections-redesign.md`](./llm-connections-redesign.md) — design rationale and rollout plan.
- [`finetuning-data-pipeline.md`](./finetuning-data-pipeline.md) — separate pipeline that consumes traces tagged with the resolver's `source` field.
