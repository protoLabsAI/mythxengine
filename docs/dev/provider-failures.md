# Safe provider failure classification

`@mythxengine/agents/provider-failures` is a pure, isolated package entry point.
It exports the typed `ProviderFailure` contract, its strict Zod schema,
`classifyProviderFailure(error)`, and `HostProviderFailure` for explicit host
check results. It imports only Zod, not configuration, provider SDKs, credentials,
native process launchers, or gameplay. No existing route/UI uses it yet;
integration and reviewed error copy remain [#671](https://github.com/protoLabsAI/mythxengine/issues/671).

## What the classifier returns

Every result has exactly two fixed fields: `kind` and `diagnostic`. Kinds are
`auth`, `model`, `version`, `capability`, `protocol`, `confirmed-quota`, `network`,
`cancel`, and `unknown`. Diagnostics are an allowlisted discriminated union; the
Zod schema rejects extra fields and mismatched kind/diagnostic pairs.

There are no raw messages, exception objects, stacks, URLs, bodies, prompts,
tokens, account details, request IDs, reset times or response headers in the
result. It does not log input, stringify arbitrary errors, retry, reconnect,
change models/accounts, switch providers, or say whether replay is safe. UI text
and any operator recovery workflow must be added separately. Cancellation is
not rollback of committed tools; a classification never authorizes mutating
replay or removes the requirement to await actual runtime cleanup.

## Evidence, not guesses

| Evidence                                                                                                            | Classification  |
| ------------------------------------------------------------------------------------------------------------------- | --------------- |
| AI SDK API error with HTTP 401, structured invalid API key/authentication code, or SDK missing-key error            | Auth            |
| Structured `model_not_found`, or SDK no-such-model error                                                            | Model           |
| SDK unsupported model-interface version or explicit host version check                                              | Version         |
| SDK unsupported functionality or explicit host capability check                                                     | Capability      |
| Native protocol/incomplete response, SDK JSON/response/type validation error                                        | Protocol        |
| HTTP 429 with explicit `insufficient_quota`, or complete exhausted Anthropic limit headers                          | Confirmed quota |
| Known network/system code in the selected error/cause chain                                                         | Network         |
| AbortError, native aborted, or AI SDK retry reason `abort`                                                          | Cancel          |
| Generic HTTP 400/403/404/408/409/5xx, native configuration/process/timeout/output-limit/provider, prose-only errors | Unknown         |

In particular, `429`, `rate_limit_error`, the message `Error`, SDK
`isRetryable: true`, or a `retry-after` header **do not confirm quota**. They
return `{ kind: "unknown", diagnostic: "ambiguous-rate-limit" }` without a
re-login instruction or invented reset promise. This preserves the distinction
behind the observed raw-Claude OAuth request-format failure; it does not port
identity emulation or claim to have reproduced that failure with live accounts.

Confirmed Anthropic exhaustion requires HTTP 429 plus a lowercase
`anthropic-ratelimit-requests-remaining` or `anthropic-ratelimit-tokens-remaining`
value exactly `0`, and the corresponding valid UTC `-reset` timestamp. A reset
hint alone is insufficient. The timestamp is never returned or used to schedule
a retry. AI SDK normalizes its `responseHeaders` record through the Fetch
`Headers` iterator. Unsupported metadata stays unknown until an adapter supplies
validated evidence.

Native `configuration` can mean queue admission or bad host configuration, not
unsupported CLI version; `timeout` can mean queue/operation deadline, not a
network outage. Their fixed diagnostics preserve those distinctions under
`unknown`. Host probes may throw `new HostProviderFailure("version-unsupported")`
(or its other narrow diagnostics) **only after** a validated check establishes
that fact. Do not manufacture host evidence from user/model input or text
matching. This is diagnostic classification, not an authentication or trust
boundary; error-like objects cannot establish local authorization or isolation.

## Wrapped errors and hostile input

The classifier follows at most 16 nodes with cycle detection. For
`AI_RetryError`, its `lastError` wins; if absent, only the final `errors[]` entry
is inspected. Earlier auth/quota errors cannot override a final ambiguous 429.
A retry explicitly terminated with reason `abort` remains cancellation.
Otherwise it follows `cause`; an actual HTTP error takes precedence over a stale
network cause. Primitive throws, missing fields and unsupported error forms
degrade to unknown.

Only data properties are inspected, with bounded prototype lookup for Error
names; arbitrary getters, `toString` and `toJSON` are not invoked. A built-in
DOMException getter is used directly for actual AbortError instances. Throwing
or revoked proxy inspection is contained. JSON body fallback is limited to
65,536 UTF-16 code units and parses only a structured `error` envelope; it never
searches prose for keywords. Unknown properties and earlier retry attempts are
not recursively scanned. These are traversal/retention limits, not an execution
sandbox for arbitrary JavaScript Proxy traps supplied by trusted host code.

## SDK characterization and verification

The implementation was checked against the installed, locked source:

- `ai@6.0.277/src/util/retry-error.ts`: `name`, `reason`, `lastError`, `errors`.
- `@ai-sdk/provider@3.0.15/src/errors/api-call-error.ts`: `statusCode`, `data`,
  `responseBody`, `responseHeaders`, `cause`, and independently `isRetryable`.
- `@ai-sdk/openai@3.0.109/src/openai-error.ts` and
  `@ai-sdk/anthropic@3.0.116/src/anthropic-error.ts`: structured error envelopes.
- `@ai-sdk/provider-utils@4.0.50/src/extract-response-headers.ts`: normalized
  header record extraction.

Tests construct real installed `APICallError`/`RetryError` instances in the web
package and import the built isolated subpath. Agents fixtures cover native and
host errors, nested wrappers, ambiguity, positive quota evidence, malformed
metadata, cycles, getters/proxies, and fixed serialized diagnostics. No provider
account, network inference, or credential access is involved.

```bash
pnpm --filter @mythxengine/agents build
pnpm --filter @mythxengine/agents test src/__tests__/provider-failures.test.ts
pnpm --filter @mythxengine/web test src/__tests__/provider-failures-sdk.test.ts
pnpm exec tsx packages/agents/src/__tests__/provider-failures-smoke.ts
bun packages/agents/src/__tests__/provider-failures-smoke.ts
```

The direct smoke runs without Vitest under Bun. Full workspace gates, production
builds and audit remain required. Native activation and any UI changes remain
outside this classifier slice.
