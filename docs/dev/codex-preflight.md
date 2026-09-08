# Codex preflight observations

This internal, fixture-tested adapter is **partial progress on
[#660](https://github.com/protoLabsAI/mythxengine/issues/660)**, not completion of
Codex isolation or managed-login proof. Native activation remains disabled.
Nothing exports this module from the agents package or connects it to browser,
gameplay, settings, process discovery, or sign-in flows.

`readCodexPreflight` consumes an **already admitted, initialized, exclusively
owned** [RPC client](./codex-rpc.md). The host must establish that starting the
process itself is safe before this adapter can run. Preflight cannot retrospectively
contain startup hooks, credential access, or network calls.

## What it reads and returns

The adapter sends `config/read` with `includeLayers: true`, then
`configRequirements/read`. Only an explicit trusted `readAuth: true` option can
add `account/read`, always with `refreshToken: false`, and only when the narrow
policy checks below do not block it. It never initializes a connection, starts
a thread/turn, refreshes tokens, starts/cancels login, logs out, reads usage/rate
limits, imports credentials, or changes configuration. These are official
[app-server methods](https://learn.chatgpt.com/docs/app-server#auth-endpoints);
the consumed protocol shapes were checked against locally generated schemas
from **Codex CLI 0.153.4**. Generation was not an app-server launch.

The result contains the host verification context, a provider category, approval,
sandbox and web-search settings, deduplicated config-source categories, fixed
blocker codes, and optional auth-method metadata. It discards provider/model
strings, paths, raw layers, instructions, account email, plan, tokens and errors.
`requiresOpenaiAuth` is preserved: a null account with this field false is **not**
evidence that an OpenAI sign-in is needed. A recognized Bedrock account is reported
as unsupported for this slice; unknown account variants fail closed.

Every result says `isolation: "unverified"`. An unblocked result says
`policy: "unreviewed"`, never ready, safe, supported or verified. Even authenticated
metadata does not prove valid credentials, model access, billing, account-connected
capabilities, or a working inference operation. This adapter never creates
`NativeVerificationEvidence` and has no path from synthetic results to readiness.

## Conservative checks, not a configuration manager

- Unknown consumed policy enums/config-layer categories, malformed payloads and
  more than 32 layers are protocol failures. Granular approval objects are deliberately
  unsupported by this narrow projection, although the provider protocol defines them.
- Any non-null managed requirements object, **including an empty object or unknown
  future requirements**, blocks auth probing. System, MDM, enterprise-managed and
  legacy-managed source categories also block it. The adapter does not merge,
  weaken or try to override policy; an operator must review the conflict.
- Missing explicit OpenAI provider, read-only sandbox, `never` approval policy,
  or disabled web search blocks the optional auth read. These are conservative
  metadata-probe prerequisites, not proof that native tools are excluded.
- Other config fields are intentionally not interpreted. Their omission from the
  report does not mean they were absent or disabled. In particular, these checks
  cannot establish excluded hooks, plugins, skills, MCP, builtin tools or instructions.

Blocking reports stop the client before returning diagnostic data. Protocol,
identity, cancellation and deadline failures also stop it. The host still awaits
`client.closed` before releasing its scheduler permit; process pipes closing is
not sufficient while admitted host callbacks remain unsettled.

The trusted host supplies matching expected/current
[`NativeVerificationContext`](./native-selection.md) snapshots and the exact
schema version. Revisions must change when executable identity/path, profile,
login, effective default model or capability policy changes. Snapshots are checked
before/after every await and before returning. The adapter cannot discover an
unreported change or authenticate browser-supplied revisions. Do not share the
connection with concurrent configuration/login/inference work.

The synchronous RPC `assertReady()` health check also runs at those boundaries.
A successful final response followed by an unsupported server request, duplicate
response or malformed envelope in the same stdout chunk must not escape as a
successful observation. The check preserves the existing notification listener
and does not add a protocol roundtrip. Later asynchronous failures still belong
to the host's live revision/lifecycle management; a returned snapshot is not a lease.

Each request has a 5-second deadline; the complete read has a 15-second deadline.
The existing RPC transport bounds input/output and contains server requests with
no handlers by default. Use that contract for injected clients; this adapter is
not a replacement transport. Never register credential-refresh or approval handlers
for these probes. The adapter does not replace the client's notification listener;
the admitting host owns notification-driven revision invalidation.

## Remaining real-runtime and operator proof

The current [configuration documentation](https://learn.chatgpt.com/docs/config-file/config-advanced#config-and-state-locations)
does not make an empty `CODEX_HOME` an isolation guarantee: project and system
layers remain separate, and auth can use the OS credential store. Local
[skills discovery](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills)
also covers user, repository, admin and bundled locations, including symlinks.
The `--ignore-user-config` / `--ignore-rules` options documented for `codex exec`
were not advertised by the inspected app-server help; do not transfer exec flags
to app-server by assumption.

[Managed requirements](https://learn.chatgpt.com/docs/enterprise/managed-configuration#enforce-managed-hooks-from-requirements)
can enforce hooks even when local hooks are disabled. Conflicts must stop the
integration, not be hidden by relocating profiles or bypassing policy. Official
[auth documentation](https://learn.chatgpt.com/docs/auth#enforce-a-login-method-or-workspace)
warns that mismatched enforced login/workspace restrictions can log users out.
Normal-profile launches are therefore not harmless read-only discovery.

Before any real runtime probe, separately review a disposable external sandbox:

1. Use a fixed executable/version on the sandbox's platform; mount no normal home,
   credentials, keychain, SSH files or host sockets. Deny network for the entire
   process tree and limit writes to the disposable fixture root. Prove the outer
   boundary using synthetic read/write/network/descendant tests first.
2. Seed only synthetic hostile config/instructions, marker-writing hooks/MCP,
   plugins and skills. Use positive controls to establish that each fixture can
   actually be discovered. A marker not appearing without a working positive
   control is not proof of suppression.
3. Admit only initialization/config/requirements requests at first. Even the
   no-refresh auth metadata request requires separate explicit authorization in
   the empty fixture profile. Record bounded assertions, not raw protocol logs.
4. Keep no-auth/no-turn startup observations distinct from builtin exclusion,
   prompt contamination and authenticated/cloud-managed-policy proof. Those need
   additional reviewed evidence. Never copy/import the user's cached login;
   any necessary dedicated official sign-in is an explicit operator action.

No such real-runtime sandbox/probe was run for this slice. Synthetic Node/Bun
results test the host adapter, **not Codex's behavior**. No provider account,
model, normal profile, credential file or keychain was accessed.

One observed version-selection pitfall: the standalone CLI's `--version`
reported 0.153.4, while prepending the installed Node22 bin directory selected a
different `codex` reporting 0.146.0. These were version/help checks only. The
host's Node runtime and the provider executable identity are separate choices;
the launcher must not infer a supported provider version from ambient `PATH`.

## Fixture gates

```bash
pnpm --filter @mythxengine/agents test src/native/__tests__/codex-preflight.test.ts
bun packages/agents/src/native/__tests__/preflight-bun-smoke.ts
```

Tests use the existing real JSONL transport with a synthetic Node/Bun child.
They cover default no-auth behavior, no-refresh opt-in, safe projections,
unknown/managed policies, unknown auth, stale/changed context, authority snapshots,
server credential requests, same-chunk terminal protocol failures, abort and timeout cleanup. The Bun command is a
direct host/child smoke, not a full Bun Vitest claim (tracked in #651).
Required PR gates remain frozen install, production/library builds, workspace
typecheck/tests/lint, changed-file formatting and blocking production audit.
