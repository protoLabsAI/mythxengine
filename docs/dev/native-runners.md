# Native Claude/Codex runners

## Status and scope

The dependency foundation is merged in [#639](https://github.com/protoLabsAI/mythxengine/pull/639).
The reviewed foundation merged in [#642](https://github.com/protoLabsAI/mythxengine/pull/642)
adds **internal transport and protocol primitives only** under
`packages/agents/src/native`. It does not switch any GM, AI-player, or generation
call site, launch a provider, inspect credentials, or add a public package export.
Existing API-backed paths remain unchanged. Integration work is tracked in
[#641](https://github.com/protoLabsAI/mythxengine/issues/641).

## Delivery plan and acceptance

| Slice                             | Acceptance                                                                                                                                                                                  | Status                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Print transport and text events   | Explicit child environment, literal arguments, bounded JSONL/stdout/stderr, abort/deadline/tree cleanup; validated Claude/Codex text and completion; Node 22 tests and Bun subprocess smoke | Merged #642; independent reviews and CI pass            |
| Native startup and authentication | Operator-only local desktop/localhost opt-in; provider-owned login/refresh; verified capability isolation with hostile ambient config fixtures; no credential copying                       | Not implemented                                         |
| Codex RPC lifecycle               | Initialize/initialized, correlated requests, thread/turn startup, turn interruption and teardown; fail closed on unsupported requests; bounded bidirectional transport                      | Internal lifecycle implemented (#677); activation gated |
| GM tools                          | Session-scoped allowlist using the shared session override → Zod → gate → pre-hook → handler → post-hook path; tool budget; streaming/recovery/persistence equivalence                      | Not implemented                                         |
| Players and generation            | Existing decision schemas/fallbacks and canonical LangGraph graph preserved; role-specific model selection, cancellation and error tests                                                    | Not implemented                                         |
| Enablement                        | Setup docs, explicit live-account smoke, security review and required CI before activation                                                                                                  | Human/security gated                                    |

Each implementation PR needs tests and updated status here. Gates are the
repository's library/production builds, workspace typechecks/tests/lint,
changed-file formatting, and production dependency audit. This private package
does not require a public-package changeset. No UI or docs navigation generator
is involved; the developer index and runtime-refresh document link here.

The shared dispatcher ([#672](https://github.com/protoLabsAI/mythxengine/pull/672))
and pure selection policy ([#674](https://github.com/protoLabsAI/mythxengine/pull/674))
are also merged. They do not complete the native GM-tool integration row above.
The [sprint plan](./local-provider-sprint.md) tracks the remaining work.
The [Codex RPC lifecycle](./codex-rpc.md) now implements the internal persistent
transport/session layer; managed auth, verified isolation, and game-tool wiring
remain separate activation gates.
The [operation port and scheduler](./native-operations.md) supply internal
cross-role admission and cleanup ownership; application consumers remain unwired.

## Implemented contracts

`runJsonlCommand` is for a **finite print command**, not Codex's persistent RPC
connection. Executable and cwd must be absolute, trusted operator configuration.
It passes an explicit environment and arguments without a shell; it does not
invent an environment allowlist or provide a filesystem/network sandbox.
Its default deadline is 60 seconds (maximum 10 minutes), input cap is 1 MiB,
combined stdout/stderr cap is 4 MiB (maximum 16 MiB), and JSONL line cap is 1 MiB.
Stderr is counted and discarded, not surfaced in user errors. POSIX process-group
cleanup escalates TERM to KILL after 200 ms. Windows is deliberately rejected
until equivalent tree cleanup is implemented. The synchronous record callback
must remain small and nonblocking; asynchronous host requests use the separate
RPC layer, not this finite print transport.
The process group is also killed when the parent exits, before waiting for stdio
closure, so a descendant inheriting its pipes cannot delay a successful command.
Returning a promise/thenable fails as configuration misuse and stops record
delivery; its rejection is consumed without exposing the consumer's error.

`JsonlDecoder` handles fragmented UTF-8 and CRLF, rejects malformed JSON/UTF-8,
and requires the final newline. A malformed/oversized line permanently ends the
decoder; callers cannot catch an error and resume it. Its bounded buffer grows
geometrically so byte-by-byte input does not repeatedly copy the entire prefix.
Never repair a truncated provider result.

`ClaudeTextTurn` accepts root-assistant text deltas only. Full assistant messages
are ignored because they duplicate streaming text; thinking, tool input, and
subagent text are not narration. Final text comes from a successful `result`
record, and `finish` additionally requires exit code zero. When composed with the
transport, call `finish(0)` **only after** `runJsonlCommand` resolves; never in
`finally` or after catching a transport failure. Structured output needs a
separate schema-aware adapter; this collector does not implement it.

`CodexTextTurn` consumes notifications for one already-started thread/turn.
Only agent-message deltas stream; item completion supplies authoritative text.
It requires successful turn completion and complete text items. It ignores
reasoning/tool output and unrelated turns. Server requests fail closed rather
than being treated as narration or implicitly approved. The RPC layer routes
responses and server requests separately; a future text/game adapter must wire
the collector and abort/tear down on collector failure.
Ignoring tool-result notifications is text filtering, **not prevention of native
tool execution**. Final text joins completed agent messages, including commentary;
role adapters must decide how to project that into game narration/structured data.

Text limits count both deltas and authoritative completed text (including repeat
copies), not just unique final text. Any parse/provider failure poisons a collector.
Streamed deltas are provisional: do not persist a GameFrame until transport and
provider completion checks both succeed.

## Isolation gates before integration

- Do not port Protoagent's raw OAuth headers, identity spoofing, token storage,
  or refresh logic. The unmodified provider runtime must own login and refresh.
- The generic `/api/tools/execute` endpoint that used to sit here was deleted
  in #855 (unauthenticated, uncalled). It was never the route for native tools:
  it bypasses the shared gate/hooks. SQLite and the host's tool middleware remain
  authoritative, including the host-supplied session ID.
- Read-only filesystem access is not a no-tools boundary. Codex's empty
  `environments` setting needs verification alongside inherited MCP servers,
  hooks, plugins, skills, instructions, and other native capabilities.
- Claude's `--bare` skips OAuth/keychain auth, so it is not a subscription-login
  solution. Subscription-compatible restricted startup and explicit MCP behavior
  need isolation probes, including managed policy. Do not bypass admin policy.
- If reusing an existing login cannot be separated safely from ambient settings,
  require an operator-created dedicated native profile and fresh official login;
  do not silently copy credentials or modify the user's normal profile.
- Local desktop/localhost opt-in is not authentication. Verify route access control,
  concurrency/tool budgets, client-disconnect cancellation and isolation before
  exposing a native runner to browser requests.
- No real model/account invocation was part of this slice. Subscription billing
  and programmatic entitlement must be verified; do not promise included usage.

## Protocol sources

The inspected local versions were Claude Code 2.1.260 and Codex 0.153.4.
These are reference versions, not a claim of support for every installed CLI.
The Codex CLI-generated TypeScript schema was checked for notification and turn
field shapes. The implementation intentionally validates only the fields it
consumes, permits additive fields, and rejects malformed recognized events.

- [Claude programmatic usage](https://code.claude.com/docs/en/headless)
- [Claude CLI reference](https://code.claude.com/docs/en/cli-reference)
- [Codex app-server protocol](https://learn.chatgpt.com/docs/app-server)

Run the fixtures from the repository root:

```bash
pnpm --filter @mythxengine/agents test src/native
bun packages/agents/src/native/__tests__/bun-smoke.ts
```

Local verification passed on Node 22.19.0: 70 new boundary tests; all 55 combined
workspace build/typecheck/test/lint tasks; production builds; changed-file
formatting; zero known production dependency vulnerabilities. Bun 1.3.11 passed
the Unicode, abort, deadline, stderr-limit, async-rejection, and inherited-pipe
cleanup smoke. Independent steelman and subsequent adversarial reviews passed
for these primitives; actual runtime isolation and live acceptance remain
separate gates, not claims established by these tests.

The test fixtures are synthetic and never contact a provider. A protocol schema
or fixture passing is not proof of account entitlement or runtime isolation.
