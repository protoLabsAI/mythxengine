# Frame turn contract checks

The frame executor now has direct tests through the installed AI SDK, shared
tool adapter, real shared handlers, SQLite persistence, and frame projection.
A scripted `MockLanguageModelV3` supplies provider output; an owned temporary
directory contains every database and media path. Prompt assembly, telemetry,
event delivery, and detached art generation are isolated at their boundaries.
The suite never reads normal app data or credentials and never calls a model.

## Inventory registry

The shared registry includes the existing nine inventory tools. They were
exported individually but omitted from `allSharedTools`, so the frame/chat
phase allowlists silently dropped inventory upgrade, reward, and item actions.
The real executor reward fixture now loads `engine-flows` and calls
`modify_gold` through the SDK adapter. Existing registry tests reject duplicate
tool names. The MCP server already builds its inventory adapter separately and
does not consume this aggregate, so its tool list is unchanged.

## Skill prerequisites

Each frame turn starts with an empty `loadedSkills` set. A guarded operation
returns a denial until `load_skill` succeeds, after which its post-tool hook
allows retries within that turn. Frame history retains player input and prose,
not skill bodies, so a later turn must load its required playbooks again.
Omitting the set previously enabled the compatibility bypass intended for MCP
and scripts, letting frame turns mutate state without loading the playbook.

Chat preserves completed skill loads from its tool history. The installed SDK
converts successful UI tool parts to a JSON output envelope, so the history
reader checks `output.value` only when `output.type` is `json`. It requires a
matching `load_skill` call and result name plus explicit `status: "ok"`.
Denied, errored, missing, or mismatched results do not satisfy prerequisites.

## Completion and failure

Successful frame turns emit the turn's finish reason, step count, and tool
names in `CHAT_TURN_FINISHED` and matching span attributes. The finish reason
is NARRATE's, because NARRATE produces the prose the player reads: a NARRATE
cut off at the token limit reports `finishReason: "length"`. `outcome` records
RESOLVE: twelve tool-call steps report `outcome: "capped"`. The existing whole-frame HTTP and
live preview contracts retain the same event types. Frame started,
narration-delta, and finished payloads now carry the durable request ID so a
recovering client can distinguish its own turn from another tab and refresh
authoritative state when either finishes.

The tests cover persisted narration/history and real tool changes, same-turn
skill loading, next-turn memory and prerequisite reset, tool-only recovery,
step exhaustion, provider cutoff, and a provider failure after a committed
tool mutation. The last case deliberately asserts that no new frame is saved
while the tool mutation remains. Failure is not rollback, and the
[frame request ledger](./frame-request-ledger.md) prevents automatic replay of
that uncertain mutation while requiring the player to review current state.
The provider boundary and its API characterization are documented in the
[host-owned GM turn port](./host-gm-turn-port.md).

```bash
pnpm --filter @mythxengine/web exec vitest run \
  src/server/frames/__tests__/executor.test.ts \
  src/lib/chat/__tests__/loaded-skills.test.ts
```
