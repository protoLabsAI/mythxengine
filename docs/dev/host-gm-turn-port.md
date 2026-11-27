# Host-owned GM turn port

`HostGMTurnPort` is the provider-neutral boundary for one frame GM turn. The
frame executor still owns the game. A provider adapter receives the completed
prompt, bounded replay history, a host-selected shared-tool allowlist, the
trusted tool context, the step cap, and a player-safe narration sink. It returns
normalized steps, tool results, narration, tool names, and the provider's real
finish reason.

The active implementation is `createApiSdkGMTurnPort`. Frame execution selects
it directly after resolving the existing orchestrator model. There is no native
selection, fallback, launcher call, or second engine in this slice. Native frame
activation remains disabled until native parity work in #666 is complete.

## Ownership

| Host frame executor                                                                 | Turn adapter                                                                        |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Session lookup and `onSessionStart`                                                 | Provider stream invocation                                                          |
| System prompt, dynamic context, snapshot instructions, act stamp, and replay window | Conversion of canonical messages and selected definitions to its transport format   |
| Exploration/combat tool union, per-step active subset, and trusted SQLite context   | Bounded provider loop using exactly the refreshed active subset                     |
| EventBus turn markers, delta batching, training markers, and tracing                | RESOLVE text kept out of streamed and stored narration                              |
| Tool-result projection into dialogue, shop, rest, resolution, and actions           | One tool-disabled NARRATE call after RESOLVE, every turn; its text is the narration |
| `GameFrame` projection, compare-and-set history commit, and detached scene art      | Normalized steps, results, finish reason, cap outcome, narration, and tool names    |

This split prevents a native runtime from being wrapped as an AI SDK language
model and then having its tools executed a second time. A future adapter uses
the same `DispatchableSharedTool` definitions and trusted `ToolContext`, calling
the shared guarded dispatcher once for each accepted provider tool request.

## API parity

The API adapter retains the existing behavior:

- AI SDK channel-marker filtering and the twelve-step cap;
- alternating player/narrator frame replay plus current input;
- host session override and the guarded tool lifecycle through `toAISDKTools`;
- authoritative phase refresh before every provider step;
- two provider calls per turn (#863 Phase 1, S2): RESOLVE, the tool loop, whose
  text is never streamed or stored as narration; then NARRATE, one
  tool-disabled call over the RESOLVE transcript with the same system blocks,
  whose streamed text is the narration. Spans `frame:resolve` and
  `frame:narrate` carry `frame.phase` RESOLVE and NARRATE. A failed NARRATE
  fails the turn (aborted or not) and commits no frame, since partial prose
  may already have streamed;
- actual `finishReason`, capped outcome, step count, and tool-name reporting;
- a flush before provider errors reach the executor, so live subscribers do not
  lose already approved narration.
- request abort propagation and a host-owned tool execution callback, allowing
  the durable ledger to deduplicate mutations outside the provider adapter.

The adapter deliberately returns only fields the host consumes from SDK steps.
Provider-private response messages remain inside the adapter and are used only
to give NARRATE the RESOLVE transcript.

## Verification

`api-sdk-turn.golden.test.ts` records the provider-facing prompt/history, trusted
tool execution, normalized result, and player-safe narration. Direct assertions
prevent a golden refresh from accepting either a leaked tool preamble or a
model-supplied session id. Its second case pins cap metadata and recovery with
`toolChoice: none`.

The existing executor and scenario suites remain the integration proof below
the port: real SQLite, skill gates, tool mutations, EventBus/training events,
`GameFrame` projection, history, failure-after-mutation, and the recorded
multi-turn transcript.

```bash
pnpm --filter @mythxengine/web exec vitest run \
  src/server/gm-turn/__tests__/api-sdk-turn.golden.test.ts \
  src/server/frames/__tests__/executor.test.ts \
  src/server/frames/__tests__/scenario.golden.test.ts
```

Request identity, cancellation propagation, deduplication, session locking, and
crash recovery are documented in [Frame Request Ledger](./frame-request-ledger.md).
The port does not claim rollback: a provider error after a mutating tool can
still leave the mutation committed without a frame, which forces human review.
