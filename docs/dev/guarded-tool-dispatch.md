# Guarded shared tool dispatch

`apps/web/src/lib/guarded-tool-dispatch.ts` is the host-side execution seam for
shared tools. It has no AI SDK, HTTP, MCP, or provider runtime dependency.
`toAISDKTools` supplies the AI SDK transport shape and delegates every execution
to `dispatchSharedTool`.

The order is deliberate:

1. Overwrite object input `sessionId` with the active host context's session,
   when present. This mutates the input, as the previous adapter did.
2. Parse using the selected tool's Zod schema. Missing values, defaults,
   transforms, and unknown-field handling remain the schema's responsibility.
3. Run the optional gate. A refusal returns `{ status: "denied", reason }`.
4. Run the optional `preTool` observation hook.
5. Invoke the handler once with the parsed input and host context.
6. Run the optional `postTool` transform with that handler's result.

Validation and gate exceptions reject the dispatch promise. Pre/post hook errors
are logged; pre-hook failure continues to the handler, and post-hook failure
returns the original result. Handler exceptions skip the post-hook and return a
denial with collapsed whitespace and at most 200 characters (including an
ellipsis when truncated). Gate denial reasons are preserved verbatim. An
explicit `undefined` post-hook return is also preserved.

One hook-error bug is fixed by the extraction: throwing `null`, `undefined`, or
an unprintable value no longer causes logging itself to reject the tool call.
Ordinary `Error` warnings retain their existing text.

## Types and trust

Author definitions with `defineSharedTool` so schema, handler, and hooks retain
their concrete input/output relationship. `DispatchableSharedTool` is an erased
view used only to accept heterogeneous definitions at the dispatch boundary;
method signatures avoid the former `any` variance escape hatches. Dispatch
parses against the same definition's schema before invoking its methods, and
passes only that handler's result to its post-hook.

The caller must select a definition from a **host-owned allowlist** and provide
the trusted request context. This function does not authorize callers, expose
tools by name, start provider processes, or add a native tool bridge. The generic
`/api/tools/execute` endpoint is unchanged and must not be used as the native
bridge: it does not provide this guarded lifecycle.

The existing diagnostic behavior is retained, not upgraded to secret redaction:
server warnings contain complete handler messages, and truncation does not make
arbitrary messages safe. Tools must not throw secrets. A native transport must
apply its own safe public-error policy before exposing diagnostics outside the
host. Cancellation, deduplication, tool budgets, and runtime isolation also
remain the caller's responsibilities; this extraction does not establish them.

## Verification

`apps/web/src/__tests__/guarded-tool-dispatch.test.ts` runs the same
characterization cases against direct dispatch and the actual AI SDK adapter.
It covers host overrides, schema transformations, lifecycle ordering, denials,
validation/gate errors, synchronous and asynchronous hook failures, handler
error bounds, and post-transform behavior without a model or network call.

```bash
pnpm --filter @mythxengine/web test src/__tests__/guarded-tool-dispatch.test.ts
```
