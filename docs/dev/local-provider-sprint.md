# Sprint: local-first native providers

Status: foundation delivery in progress; native providers are not enabled. Local desktop and localhost dev scope confirmed
by KJ. Tracking: [milestone](https://github.com/protoLabsAI/mythxengine/milestone/1)
and [parent #641](https://github.com/protoLabsAI/mythxengine/issues/641).

## Sprint outcome

A user who has Claude Code or Codex can connect the installed runtime, verify it,
and use it for a real GM turn, AI-player decision, and world generation without
manually supplying an API key or choosing a credential-file location. Both native
providers must pass the same acceptance checklist. A model list or a successful
login is not the deliverable: a complete game operation is.

This is an outcome-scoped sprint, not a promised calendar duration. Effort below
is relative; staffing and dates are not assigned. The first checkpoint is the
isolation/protocol proof in S1–S3. If either runtime cannot meet the boundary,
report that provider as blocked and revise scope explicitly; do not enable it or
silently declare a one-provider sprint complete.

## Scope and platform assumptions

- Local desktop and localhost web dev; the runtime runs on the user's machine.
- Claude Code and Codex are equal first-class choices. Existing API-key/gateway
  paths remain available under Advanced; no automatic fallback to them.
- All three use cases are in scope: GM, AI players, canonical LangGraph worldgen.
- Initial validation target: macOS live acceptance and Linux fixture CI, using
  Node 22 for dev and Bun for the actual desktop sidecar. This is an explicit
  proposed platform boundary, not a claim of Windows support. S7 must display
  Windows native execution as unsupported until its cleanup/isolation/launcher
  tests pass. Expanding that support is a separate capacity decision.
- Hosted multi-user auth, shared subscription accounts, cloud sandboxes, native
  installers/auto-updaters, desktop signing/notarization, image-provider changes,
  and unrelated dependency major upgrades are outside this sprint.

## First-run workflow and defaults

1. **Detect:** show Claude Code and Codex cards with installed version and safe
   status. Detect through the installed runtime's supported surface, not by
   reading/copying OAuth JSON or Keychain secrets into MythxEngine. Missing or
   unsupported runtime gives setup guidance. Do not install or log in silently.
2. **Choose:** preselect a single usable runtime; when both are usable, require
   an explicit choice. Neither provider wins by name, discovery order, or an
   assumed price. Remember the user's choice; never replace a valid saved choice
   merely because another runtime appears.
3. **Verify & use:** after explicit confirmation, run a small native text,
   structured-result, and harmless host-tool check. Explain that verification can
   consume provider usage. The tool check uses an isolated fixture, not the
   user's saved campaign. Do not run inference on mount, refresh, or reconnect.
4. **Play or generate:** the chosen runtime supplies unassigned text roles.
   Model selection initially uses **Provider default**, not the first model in
   a list, an API model catalog, or a hardcoded cross-provider model slug.
   Show the effective model once resolved; unsupported explicit choices fail
   visibly rather than silently substituting another model.

| Setting                          | Default / behavior                                                                                                                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication                   | Runtime-owned existing login; explicit official sign-in when needed                                                                                                                          |
| Credentials UI                   | No native CLI-file/Keychain picker; no subscription tokens in settings                                                                                                                       |
| GM / player / worldgen           | Inherit the chosen runtime and its default model when unassigned; a phased GM turn may pick a model per phase (see Phased turns)                                                             |
| Existing role overrides          | Preserve; show an impact preview before applying a new default                                                                                                                               |
| AI-player automation             | Preserve the user's existing toggle; connecting does not start turns                                                                                                                         |
| Reasoning / temperature / tokens | Use runtime-supported defaults; do not forward incompatible API knobs                                                                                                                        |
| Provider/model fallback          | Off; an error never silently spends another account or switches providers                                                                                                                    |
| Concurrency                      | One active native operation per selected runtime/profile, plus session turn locking; visible bounded queue. A phased turn is a sequence of operations under one admission (see Phased turns) |
| Speculative work                 | No background inference or hidden verification. A session in play may keep its native process warm; warm never means a model call (see Phased turns)                                         |
| Tools                            | Only host-selected Mythx tools through the shared guarded dispatcher                                                                                                                         |
| Memory and persistence           | Mythx context and SQLite are authoritative, not an ambient CLI conversation                                                                                                                  |
| Images                           | Keep existing image configuration separate; missing pixelgen cannot block text-only play/worldgen                                                                                            |
| Disconnect                       | Remove Mythx selection/access only; do not silently log out the user's CLI                                                                                                                   |

Native status must distinguish **not installed**, **signed out**, **unsupported**,
**available (not verified)**, **checking**, **ready**, and **failed**. Keep installation/auth/protocol/inference
results separate with timestamps and safe diagnostic codes. Display Ready only
after the relevant operation has passed verification; recheck configuration
changes without silently issuing a paid model call. A model, path, login or
capability change invalidates prior readiness and returns to an unverified state.

## Architecture boundaries

### Runtime versus model API

Claude CLI and Codex app-server execute their own agent loops. Add a host-owned
turn interface, with separate text/structured-output operations where appropriate.
Do not disguise an internally tool-executing native agent as an AI SDK model and
then run the same tools a second time in the host's model loop.

Use the unmodified Claude runtime and official Codex app-server with provider-owned
authentication. Do not port Protoagent's raw token adapter or emulate a Claude
Code client identity in direct API requests. Native runners own request formatting
and credential refresh; Mythx owns game instructions, tool permissions and state.

Auth-profile reuse is conditional on verified isolation. If normal login cannot
be separated safely from ambient configuration, explain the need for a dedicated
profile and a fresh official sign-in. Never copy credentials or rewrite the
user's normal provider profile. Respect managed policy; a policy conflict is a
blocked capability, not a reason to bypass it.

### Local authorization and tools

Native control routes need a local trust boundary before activation: actual
loopback binding, Host/Origin validation, request authorization and CSRF or a
launcher-issued capability. Merely running on localhost is insufficient. Neither
browser input nor model arguments may choose an executable, cwd, environment,
profile path or arbitrary tool registry.

All native tool calls use the same host execution order as the API path:

`host session override → Zod → gate → preTool → handler → postTool`

Extract/reuse that dispatcher from `apps/web/src/lib/tool-adapter.ts` without
changing its existing semantics. Do not route native calls through the generic
`/api/tools/execute` handler, which does not preserve that boundary. Claude's
per-run MCP bridge and Codex's dynamic tools must expose only the host allowlist.

Isolation tests must cover ambient MCP servers, project instructions, hooks,
plugins, skills and native shell/filesystem/browser/network tools. A read-only
sandbox, empty environment list, approval allowlist, or ignored tool notification
is not sufficient evidence. Unknown capabilities or versions fail closed.

### Cancellation and recovery

Propagate disconnect, explicit cancellation and deadlines from the route through
native transport and dispatch. Preserve existing host step/tool budgets initially;
choose explicit per-operation deadlines during S1 based on current behavior and
fixtures rather than silently applying a short print timeout to a whole worldgen.

Streamed narration is provisional. Commit a GameFrame only after valid completion,
but do not pretend cancelling a turn rolls back tools already committed to SQLite.
Record request progress and tool results; deduplicate repeated transport call IDs.
Never automatically replay a mutating turn after failure. A repeated request must
recover its recorded status rather than apply the same mechanics twice. Recovery
must accurately show already-applied state before accepting another player action.

### Phased turns

Decided 2026-11-11 (KJ), for the beat pipeline proposed in
[#863](https://github.com/protoLabsAI/mythxengine/issues/863). That plan turns one
GM turn into host-owned phases (INTENT, RESOLVE, NARRATE, OFFER), each a separate
model call with its own tool allowlist, and wants the dice on screen in a few
seconds. A native runner runs each phase as its own operation through the host
turn port. Three defaults above were written for a single-loop turn and are
amended as follows. Everything else in this plan stands.

- **A kept-warm session.** Once the player is in a session whose GM role resolves
  to a verified native runtime, the host may start that runtime's process and keep
  it alive between phases and between turns. Warm means a started, authenticated,
  isolated process that is ready to accept a request. It never means a model call:
  no inference is issued until the player acts, and verification stays explicit.
  The warm process is visible in the runtime status, is torn down on session exit,
  idle timeout, cancellation of the runtime selection, or any change that
  invalidates readiness, and is covered by the same isolation proof as a cold
  start. A warm process holds no game memory: each phase request carries the full
  host context, and Mythx context and SQLite remain authoritative.
- **A model per phase.** The host declares the tier a phase wants (a fast tier
  for INTENT and RESOLVE, the orchestrator tier for NARRATE). Each runtime maps
  those tiers onto models it reports as available, and the user sees and confirms
  the mapping. A tier the runtime cannot map uses that runtime's default model.
  It never falls back to another provider, an API connection, or a hardcoded
  cross-provider slug, and the effective model per phase is recorded.
- **One admission per turn.** The one-active-operation rule holds: phases of a
  turn run one at a time. The visible queue admits whole turns, not phases, so a
  second session cannot interleave between two phases of the same turn. A turn
  paused on a player decision keeps its session lock and releases the runtime.

Consequences for the workstreams:

- **S5c ([#666](https://github.com/protoLabsAI/mythxengine/issues/666)) waits for
  #863 Phase 1.** Building native GM frame integration against the single-loop
  turn would be rebuilt once turns are phased. S5a and S5b are done and are the
  seam the phases use.
- **S2 and S3 gain two acceptance items:** the isolation proof covers a process
  kept alive across several requests, and the capability manifest records which
  models the runtime can select per request.
- **S4 gains the tier-to-model mapping** on the provider card, with the same
  impact preview as any other default.
- **S7 measures native phase latency separately** from the API path. #863's
  budgets are targets for the API path; the native numbers are recorded, not
  assumed.

S6 (AI players, world generation) is unaffected: those operations are not phased.

## Workstreams (tracking parents, not individual PRs)

| Order  | Ticket                                                        | Deliverable / principal code areas                                                                                                       | Depends on                         | Effort |
| ------ | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------ |
| S1     | [#645](https://github.com/protoLabsAI/mythxengine/issues/645) | Native contracts, local authorization, probes, shared guarded dispatch; agents runtime/config, web tool adapter/server, desktop launcher | #642 merged                        | L      |
| S2     | [#646](https://github.com/protoLabsAI/mythxengine/issues/646) | Claude CLI adapter, per-run MCP bridge, text/structured output, verified isolation and teardown                                          | S1                                 | L      |
| S3     | [#647](https://github.com/protoLabsAI/mythxengine/issues/647) | Codex RPC lifecycle, managed login, dynamic tools, structured output and teardown                                                        | S1                                 | L      |
| S4     | [#648](https://github.com/protoLabsAI/mythxengine/issues/648) | Provider cards, first-run verification, model/role defaults, reconnect flow; settings/context/config                                     | S1; activate after S2/S3           | M      |
| S5     | [#649](https://github.com/protoLabsAI/mythxengine/issues/649) | Native GM turn integration, streaming/tool-result/persistence parity and safe cancellation; frame executor/route/storage                 | S1 + S2/S3; S5c after #863 Phase 1 | L      |
| S6     | [#650](https://github.com/protoLabsAI/mythxengine/issues/650) | Both player paths and shared LangGraph worldgen model seam; retain schemas/fallbacks/checkpoints                                         | S1 + S2/S3                         | M–L    |
| Errors | [#643](https://github.com/protoLabsAI/mythxengine/issues/643) | Safe actionable provider failures, including ambiguous 429; no quota diagnosis from status alone                                         | Contract in S1; integrate S4–S6    | M      |
| S7     | [#651](https://github.com/protoLabsAI/mythxengine/issues/651) | Local/desktop acceptance matrix, operator live tests, docs and release gates                                                             | All above                          | M      |

S2 and S3 are independent after S1. S4 can develop against fixtures while the
runners are built. Start S5 with the first verified runner, then run the same
acceptance suite against the second; that sequencing does not descope either one.
No dates or people are assigned by this plan. The parents above are split into
the reviewable units below; do not implement an L-sized parent as one PR.

### PR-sized delivery plan

The first delivery batch is merged: **#642**, dispatcher **#672** (closes **#653**),
selection policy **#674** (closes **#654**), and this plan (**#652**). It makes
the internal foundation reviewable without advertising working native gameplay.
The second batch adds S1d's internal operation port and runtime/profile scheduler
(#673, merged in #676) and S3a's internal persistent Codex RPC lifecycle
(#659, implemented in #677). Both have fixture coverage, not live provider
acceptance. Scheduler consumer wiring remains #665/#667/#669/#662; Codex
auth/isolation and guarded game-tool integration remain #660/#661. This is not
working native gameplay, and native activation remains off.
The local-security batch splits S1c into #679 (shared wrapper guard and loopback
bind, merged in #685), #680 (owned desktop child and private readiness, draft
#686), and #681 (scoped browser bootstrap, explicit dev pairing and trusted
registry, integrated draft dependent on #686). The latter two retain human
startup/setup review. Provider groundwork merged in #683/#684 is deliberately
partial: Claude synthetic hostile fixtures and Codex preflight projections
cannot close the real isolation/login proof gates in #656/#660. The pure safe
failure classifier merged in #682 closes #670; user-facing integration stays
#671. The setup preview connects local control status only, with native execution
disabled and no discovered runtimes. No live provider use or native activation
is enabled by these internal slices.

Other rows remain dependency-ordered follow-on delivery, not removed from the
sprint. Isolation and local authorization must pass before activation. The
existing Auto-detect UI fix (#644) is ready for review at the user's request and
QA-approved; human UX/copy review remains outstanding. It is not native-provider
support.

| Slice    | Issue                                                         | Scope / acceptance focus                                                                                      | Depends on                        | Human gate                |
| -------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------- |
| S1a      | [#653](https://github.com/protoLabsAI/mythxengine/issues/653) | Extract shared guarded dispatcher; characterize API lifecycle and errors                                      | Independent                       | No                        |
| S1b      | [#654](https://github.com/protoLabsAI/mythxengine/issues/654) | Strict native selections, deterministic defaults, operation-scoped verification; no I/O                       | Independent                       | No                        |
| S1c      | [#655](https://github.com/protoLabsAI/mythxengine/issues/655) | Actual loopback bind, Host/Origin checks, request capability and desktop bootstrap                            | S1b                               | Setup flow                |
| S1d      | [#673](https://github.com/protoLabsAI/mythxengine/issues/673) | Shared native operation port and bounded runtime/profile scheduler for every inference entry point            | S1b                               | Queue copy at integration |
| S2a      | [#656](https://github.com/protoLabsAI/mythxengine/issues/656) | Claude hostile ambient-config isolation proof and version manifest, including allowed MCP coexistence         | S1b                               | Operator evidence         |
| S2b      | [#657](https://github.com/protoLabsAI/mythxengine/issues/657) | Claude text/structured launcher, successful terminal + exit, cancellation                                     | S2a, #642                         | No                        |
| S2c      | [#658](https://github.com/protoLabsAI/mythxengine/issues/658) | Scoped authenticated per-run MCP bridge, allowlist, budgets, cleanup                                          | S1a, S2b                          | No                        |
| S3a      | [#659](https://github.com/protoLabsAI/mythxengine/issues/659) | Persistent Codex RPC lifecycle, bounded queues, correlation, interrupt                                        | S1b, #642                         | No                        |
| S3b      | [#660](https://github.com/protoLabsAI/mythxengine/issues/660) | Codex isolation proof, supported versions and runtime-managed auth/probe lifecycle                            | S3a                               | Operator evidence         |
| S3c      | [#661](https://github.com/protoLabsAI/mythxengine/issues/661) | Guarded dynamic tools and structured native turns                                                             | S1a, S3b                          | No                        |
| S4a      | [#662](https://github.com/protoLabsAI/mythxengine/issues/662) | Cards/status/explicit verification; fixture-first, inactive without verified runner                           | S1b, S1c, S1d                     | UI/copy                   |
| S4b      | [#663](https://github.com/protoLabsAI/mythxengine/issues/663) | Role defaults, impact preview, reconnect and raw OAuth retirement after parity                                | S4a, both runners and role parity | UI/copy                   |
| S5a      | [#664](https://github.com/protoLabsAI/mythxengine/issues/664) | Extract host GM-turn port with API prompt/history/recovery/persistence characterization                       | S1a                               | No                        |
| S5b      | [#665](https://github.com/protoLabsAI/mythxengine/issues/665) | Request ledger, session locks, shared runtime queue integration, tool deduplication and cancel/crash recovery | S5a, S1d                          | Recovery/queue copy       |
| S5c      | [#666](https://github.com/protoLabsAI/mythxengine/issues/666) | Native GM streaming/tool-result/frame parity; final acceptance both providers                                 | S5b, S2c/S3c, #863 Phase 1        | Operator evidence in S7   |
| S6a      | [#667](https://github.com/protoLabsAI/mythxengine/issues/667) | Both player paths, native text/structured decisions and existing fallbacks                                    | S1b, S1d, verified runner         | Operator evidence in S7   |
| S6b      | [#668](https://github.com/protoLabsAI/mythxengine/issues/668) | Canonical LangGraph text-operation seam with API/XML/checkpoint characterization                              | S1b                               | No                        |
| S6c      | [#669](https://github.com/protoLabsAI/mythxengine/issues/669) | Native worldgen wiring, cancellation and resume; images remain separate                                       | S6b, S1d, verified runner         | Operator evidence in S7   |
| Errors A | [#670](https://github.com/protoLabsAI/mythxengine/issues/670) | Safe failure classifier and nested SDK/native fixtures; ambiguous 429 stays uncertain                         | S1b                               | No                        |
| Errors B | [#671](https://github.com/protoLabsAI/mythxengine/issues/671) | Apply safe errors across routes, roles and onboarding                                                         | Errors A, role/UI integration     | Error copy                |
| S7       | [#651](https://github.com/protoLabsAI/mythxengine/issues/651) | Actual desktop/operator acceptance matrix and release gate                                                    | All enabled paths                 | UI + live operator        |

Each row is one PR target with focused tests, developer documentation/index updates,
the common implementation gates below, and no incidental dependency refresh.
Protocol/isolation changes also run Node 22 and Bun fixtures. Human-gated PRs remain
draft until that judgment is recorded. S7 may record blocked capabilities; green
fixture CI is never substituted for a live acceptance result.

All inference entry points, including explicit verification, share S1d's bounded
runtime/profile scheduler. Per-role queues would violate the single-operation
default. S5b separately owns session/request persistence; neither a scheduler nor
cancellation implies rollback or mutating-call idempotency.

Review confirmed three implementation constraints: the dev listener originally
bound broadly despite the localhost display (the shared guard slice #679 fixes
the actual loopback bind); the frame route lacks request identity
and abort propagation; and worldgen's factory returns an API-specific `BaseChatModel`.
Those are assigned to S1c, S5b and S6b respectively, not hidden inside a launcher PR.

### Existing work and conflicting directions

- [#639](https://github.com/protoLabsAI/mythxengine/pull/639): merged dependency
  baseline. No further broad package refresh belongs in this sprint.
- [#642](https://github.com/protoLabsAI/mythxengine/pull/642): merged after independent
  steelman/adversarial reviews and green CI, with
  internal finite-command transport/text collectors, not a runnable provider.
  Codex now has an [internal persistent RPC lifecycle](./codex-rpc.md) in #677;
  both providers still need isolation/host integration and real acceptance.
- [#644](https://github.com/protoLabsAI/mythxengine/pull/644): ready for review at
  the user's request, with QA approval and human UX/copy review still outstanding.
  It fixes Auto-detect in the old OAuth preset. Preserve the current dev fix while
  the native replacement is built; this is not the final onboarding design.
- [#554](https://github.com/protoLabsAI/mythxengine/issues/554): its older
  gateway-only direction is superseded by the confirmed native-first sprint.
  Keep the intent to retire raw subscription-token routing, but preserve working
  direct API choices under Advanced. S4 owns that replacement; remove the old
  adapter after native parity, with explicit reconnect guidance for affected
  selections and no silent token migration or permissive legacy schema branch.
- [#643](https://github.com/protoLabsAI/mythxengine/issues/643): the observed
  `429 rate_limit_error` with only `Error` and no reset headers is not proof of
  quota exhaustion. Protoagent documents the same failure for request-format
  rejection. Treat the cause as ambiguous until supported by diagnostics; do not
  add automatic retries or account switching to work around it.
- [#640](https://github.com/protoLabsAI/mythxengine/issues/640): Beads is currently
  unavailable. Use this GitHub milestone/checklist as the temporary tracker; do
  not initialize or migrate an unrelated database just to unblock planning.

## Acceptance and definition of done

For **each** native provider, record sanitized evidence of:

1. Fresh setup, existing supported login, signed-out, neither-installed and
   both-installed flows. No account mutation or inference during passive detection.
2. Explicit verification through the same runtime used by gameplay, including
   text, structured output and a harmless session-scoped tool.
3. Two consecutive GM turns with at least one real game tool, valid narration,
   correct saved state, and a reload that shows the same frame/state.
4. Both AI-player code paths returning valid decisions, including malformed-output
   fallback; a complete minimal world generated through the existing LangGraph.
5. Cancellation, process failure and lost connection before and after a mutating
   tool; no orphaned process, incomplete frame presented as success, or duplicated
   mechanical action when the same request is retried.
6. Auth expiry, unavailable model, unsupported version, ambiguous 429, genuine
   quota metadata, offline transport and hostile tool requests producing the
   correct safe status without exposing prompts, tokens or provider error dumps.
7. Node 22 localhost and actual Bun/Tauri GUI launch with a restricted PATH;
   tested executable discovery, supported-platform behavior and cleanup. POSIX
   fixtures cannot satisfy Windows acceptance.

Implementation gates: frozen dependency install; library and production builds;
workspace typechecks/tests/lint; changed-file formatting; blocking production
audit; native fixture suite under Node 22 and Bun. Use fixtures at the provider
boundary in CI, not real accounts. Live provider tests require explicit operator
action and a disclosed usage budget. Check both providers' programmatic account
terms; never promise subscription-included or unlimited usage.

All implementation PRs include tests and docs. Human review covers onboarding,
error copy and the first-run flow. Independent review covers native isolation,
auth ownership and tool/state boundaries. Green CI alone does not lift these
gates. Document exact tested CLI versions and effective models at acceptance;
leave native activation unavailable where capabilities remain unverified.

## Source notes

The following are evidence, not assumptions that all current flags compose safely:

- Codex documents a bidirectional app-server and managed ChatGPT login/refresh.
  Use that supported ownership boundary; verify dynamic-tool and capability
  schemas against the installed version during S3.
  [Codex app-server](https://learn.chatgpt.com/docs/app-server)
- Claude documents print streaming/structured output and notes that bare mode
  skips subscription OAuth/keychain login. Subscription-compatible isolation is
  therefore a concrete S2 probe, not an assumed bare-mode configuration.
  [Claude programmatic use](https://code.claude.com/docs/en/headless)
- Anthropic distinguishes user sign-in through its unmodified binary from
  third-party handling of subscription credentials. Keep login and auth inside
  the runtime and recheck the applicable terms during activation.
  [Claude authentication terms](https://code.claude.com/docs/en/legal-and-compliance)
- Protoagent's local `graph/middleware/claude_code_identity.py` documents a live
  request-shape A/B result matching the ambiguous 429. That informs diagnostics,
  not a decision to port identity emulation into MythxEngine.
