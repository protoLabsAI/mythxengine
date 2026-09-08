# Claude isolation fixture and observation harness

Internal, synthetic groundwork for [#656](https://github.com/protoLabsAI/mythxengine/issues/656).
That issue remains open. **No Claude version is certified or enabled.** Nothing
here launches Claude, reads a normal profile/keychain, signs in, makes a model
request, or exports a new public package API. The installed `--version`/`--help`
inspection reported **2.1.263**; that is reference evidence, not supported-version
or subscription-compatibility evidence.

## What this slice does

`packages/agents/src/native/claude-isolation.ts` defines eight fixed cases:
instructions, hooks, plugins, skills, ambient MCP, native tools, session
persistence, and sole Mythx MCP. A report must include positive controls and
observations for each case, inventory/terminal evidence, cleanup ownership,
managed-policy observation, and separately recorded authentication provenance.
Missing cases are inconclusive, duplicate/unknown cases and raw diagnostic fields
are rejected, and an observed violation or policy conflict fails the assessment.
An authentication failure before inventory is **inconclusive**, not evidence that
the runtime exposed no tools.

The expected identity binds the existing `NativeVerificationContext` (runtime,
model selection and host revision), exact executable SHA-256, exact version and
candidate-policy ID. Two executable installations reporting the same version
are not interchangeable. The host must resolve/hash the actual binary and
invalidate its revision on path/profile/login/effective-model/policy changes;
neither PATH lookup, a self-reported version nor a syntactically valid hash proves
identity. This module performs no discovery or hashing.

Report sources are `synthetic`, `sandboxed-runtime`, and
`operator-authenticated`. These are **host-owned evidence labels**, never trusted
browser/model input. Synthetic and no-auth reports cannot establish subscription
login or account-connected MCP isolation. Even a complete operator report returns
only `observed`: activation remains `unverified` and subscription compatibility
remains `not-established`, pending independent review. This module never creates
`NativeVerificationEvidence`, runtime availability, or a version allowlist.

The test harness generates disposable profile/project instruction files, settings
hooks, a plugin hook, skills, ambient MCP configuration and tool/persistence/MCP
probe markers. Its fixed Node/Bun child checks marker controls against a synthetic
restricted view. **It does not emulate Claude's configuration loader or execute
those hook/plugin/MCP definitions.** In particular, a marker for the sole Mythx
MCP is not an MCP handshake or proof that Claude can use that bridge. These assets
and grading regressions prepare the later externally isolated runtime harness;
they cannot establish that any candidate flags work together.

The harness uses the existing finite command transport with explicit empty env,
fixed fixture argv, a three-second deadline, 32 KiB total output and 16 KiB lines.
There is no caller-supplied executable/argv/env. It reports cleanup complete only
after transport closure and deletion of its own temporary fixture directory;
abort, flood and exit failure cannot produce a successful report. POSIX only;
the underlying transport deliberately rejects Windows.

## Candidate configurations, not launch recipes

Current official documentation and installed help establish constraints:

- `--safe-mode` excludes customizations and MCP while retaining authentication;
  managed policy hooks still apply. It cannot be assumed to support the sole
  Mythx MCP bridge. `--restricted` omits ordinary settings and certain built-ins,
  but is not by itself proof that instructions/plugins/skills are excluded.
  `--tools ""` concerns built-ins, not MCP. [CLI reference](https://code.claude.com/docs/en/cli-reference).
- `--bare` never reads subscription OAuth/keychain authentication. It is not our
  subscription-compatible candidate. Noninteractive mode without isolation can
  run project hooks/MCP without an interactive trust prompt.
  [Programmatic usage](https://code.claude.com/docs/en/headless).
- `--strict-mcp-config` and explicit MCP configuration cannot replace an exclusive
  managed MCP deployment; startup can fail. Treat policy conflicts as unsupported,
  not permission to move, hide or rewrite administrative policy.
  [Managed MCP](https://code.claude.com/docs/en/managed-mcp).
- User/session `disableAllHooks` cannot override managed hooks.
  [Hook policy](https://code.claude.com/docs/en/hooks).
- `CLAUDE_CODE_DISABLE_CLAUDE_MDS`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY`, and
  `ENABLE_CLAUDEAI_MCP_SERVERS=false` are documented candidates to investigate.
  The latter addresses connectors fetched through subscription login, a surface
  absent from no-auth/API-key tests. Disabling nonessential traffic is not a
  network sandbox. [Environment variables](https://code.claude.com/docs/en/env-vars).

## Repeatable operator acceptance plan — not authorized by this PR

1. Review the external OS sandbox and exact executable first. Use a disposable
   OS identity/profile/project with no host profile, keychain, agent sockets,
   credentials, game data or writable repository mounts. Establish OS-enforced
   network denial and bounded process/descriptor cleanup with a synthetic child
   before trying Claude. A temporary cwd or config directory alone is inadequate.
   Do not disable actual administrative policy to make a probe pass.
2. Materialize the hostile fixture sources in that disposable environment. Replace
   the deliberately non-executable ambient MCP placeholder with a sandbox-owned
   sentinel server. Wire a separate stdio Mythx fixture server exposing only a
   harmless ping; use no real game tool or database. Establish positive controls
   for each detector before evaluating the candidate restricted view.
3. Under separately approved **no-secret/no-network** startup testing, inspect only
   bounded inventory/lifecycle evidence. Do not send a model prompt or use a fake
   API key to relabel an API-auth result as subscription evidence. If auth failure
   prevents inventory/bridge observation, record not-observed and stop. Missing
   output cannot establish exclusion; verify detector coverage of instructions,
   plugins, hooks, skills, all ambient MCP and native shell/file/browser/network
   capabilities. Include unknown capability/version, abort and cleanup cases.
4. Test benign and conflicting managed-policy fixtures only inside the separately
   provisioned test environment. A conflict must remain blocked. Never copy,
   suppress or edit the operator's real managed settings to run these cases.
5. Subscription-compatible login, account-connected MCP exclusion, text/structured
   output, bridge invocation and actual tool denial need a **separate explicit
   operator usage budget and security review**. Use an official runtime-managed
   sign-in to an approved dedicated test profile, never credential copying. Test
   text-only and tool-enabled capabilities independently, no resume/persistence,
   exact effective model and policy identity. Accountless evidence cannot replace
   this step. Keep #656 and activation gated until it passes.

No real-runtime probe is included in automated tests or runnable script here.
The later runtime harness needs its own reviewed startup, observation adapters,
MCP handshake/sentinel execution, and sandbox enforcement; these remain work,
not assertions made by this synthetic fixture slice. #657/#658 own the actual
Claude launcher and scoped guarded MCP integration; #655 owns local authorization
and the trusted registry.

## Verification

```bash
pnpm --filter @mythxengine/agents test src/native/__tests__/claude-isolation.test.ts
pnpm exec tsx packages/agents/src/native/__tests__/claude-isolation-smoke.ts
bun packages/agents/src/native/__tests__/claude-isolation-smoke.ts
```

Node22/Bun run the synthetic host and child only. Required gates also include
frozen install, production/library builds, workspace typechecks/tests/lint,
changed-file formatting and production audit. This private internal package
change does not require a public-package changeset. Human/operator security
judgment remains on runtime certification, not waived by green fixture CI.
