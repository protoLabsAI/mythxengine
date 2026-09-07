# Runtime dependency refresh

The September 2026 refresh prepares the existing GM, player, and world-generation
paths for additional model providers. GameFrame, game mechanics, and SQLite remain
the application boundaries; OAuth and external agent runtimes are separate work.

## Delivery plan

- Align LangChain core, LangGraph, checkpointing, and model adapters
  on compatible current stable releases. Match Node 22 with CI.
- Update the maintained AI SDK 6 release line, Langfuse, MCP SDK, and Next.js 15
  security backports. Keep AI SDK 7, Next.js 16, and Zod 4 migrations separate.
- Normalize generated model content to text without including reasoning or tool
  payloads. Preserve XML and cover mixed content with regression tests.
- Restore meaningful agents typechecking and remove misleading dependency/build
  configuration where verified safe.
- Remove the unused Deep Agents factory and stale npm lockfile. Align workspace
  tests on Vitest 4 and Storybook's compatible 10.2 patch line.
- Verify library builds, workspace typechecks/tests/lint, changed-file formatting,
  production web build, and CI; review the final dependency graph before merging.
- Make the production security audit blocking and run the entire workspace unit
  suite in CI, including generated-text regression coverage.

## Dependency policy

pnpm and `pnpm-lock.yaml` are authoritative. Upgrade the AI dependency family
together: current provider packages declare peer requirements on LangChain core.
The unused factory's Deep Agents, LangChain umbrella, and Langfuse callback
dependencies are removed; production generation uses the direct LangGraph workflow.
The root overrides keep one core and graph version across workspace consumers.

AI SDK 6 remains maintained through the upstream `ai-v6` release tags. A migration
to AI SDK 7 changes provider and telemetry contracts and is not necessary for this
foundation refresh. Zod 3.25.76 satisfies the current AI dependency peers while
preserving the application's existing schemas and JSON Schema conversion.

The version-bounded security overrides in the root manifest establish minimum
patched versions for vulnerable transitive dependencies without crossing their
major release lines. Next 15.5.25 pins PostCSS exactly, so its override is scoped
to that parent version. Review and remove these overrides when upstream ranges
and the refreshed lockfile resolve patched versions without them. Sharp 0.35.4
is supported by Next 15.5.25's published dependency range.

`@mythxengine/agents` now checks source and emits declarations with the pinned
native TypeScript compiler. There are no handwritten public declaration copies.
The package's development watcher regenerates declarations after each build.
Vitest is aligned on the existing version-4 release line; source-only test globs
prevent the runner from executing emitted `dist` tests a second time.

## Verification and known limits

The starting production audit reported 117 advisories (including one critical);
the refreshed lockfile reports zero. This is a dependency-advisory check, not a
claim that the entire application is security-audited. CI now fails on production
audit findings rather than ignoring them.

LangGraph CLI 1.4.5 retains an upstream peer mismatch: `@hono/node-ws` declares
node-server v1 compatibility, while LangGraph API uses node-server v2. Do not
downgrade node-server or suppress that warning. Upstream intends native v2
WebSockets to replace node-ws; track LangGraph adopting that integration.
See [the upstream disposition](https://github.com/honojs/middleware/issues/1860).
A local HTTP health check and WebSocket echo round-trip pass with those exact
dependencies under Node 22.19.0; this does not cover the full LangGraph streaming
protocol. Follow-up is tracked in [#638](https://github.com/protoLabsAI/mythxengine/issues/638).

Local verification passed: frozen installation and all 15 build tasks (including
the production web build), all 52 combined build/typecheck/test/lint tasks,
2,004 unit tests (one existing skip), and the static Storybook build. Existing
non-blocking warnings include two tools-package lint warnings, bundle-size
warnings, and Next's Edge-runtime warning for JOSE compression APIs.

Native Claude/Codex execution and authentication, AI SDK 7, Next.js 16, Zod 4,
and a wholesale UI-toolchain major upgrade remain outside this refresh.
The next workstream is tracked in the [native-runner delivery plan](native-runners.md).

References: [LangGraph release notes](https://docs.langchain.com/oss/javascript/releases/langgraph-v1)
and [AI SDK 7 migration guide](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0).
