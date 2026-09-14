# Frame phase tool policy

Frame turns may cross a phase boundary inside one provider loop. An exploration
step can call `start_combat`; a later combat step can call `end_combat`. The next
provider step must see the tools for the state produced by that mutation.

The host registers the bounded union of exploration and combat definitions for
the turn. Before every tool-capable main-loop step, including the first, it
re-reads the session through the authoritative session manager and resolves one
active subset:

- `session.combat.active === true` selects combat tools;
- every other state selects exploration tools.

The API SDK adapter uses `prepareStep` to expose only that subset to the model.
It intersects the returned names with the fixed turn-level union, so a resolver
cannot add world-generation or other unregistered tools. Shared dispatch still
overwrites model-supplied session IDs and applies schema validation, skill gates,
and lifecycle hooks.

Phase changes take effect on the next provider step. They do not force an early
turn end. If `start_combat` lands on the step cap, combat remains committed and
the existing tool-disabled recovery pass supplies player-visible narration while
termination metadata remains `finishReason: "tool-calls"`, `outcome: "capped"`.
If the provider fails after a transition, the mutation remains committed, no
frame is appended, and the turn reports an error. Cancellation and rollback are
outside this policy.

Party location changes are an exploration operation. The frame instruction tells
the GM to call `set_party_location` only outside combat and explicitly keeps
combat at its current location while that tool is unavailable. When combat ends,
the refreshed exploration subset exposes the location tool again.

The executor fixtures cover exploration to combat to postcombat with real shared
tools and owned SQLite. They also pin transition behavior at the cap and before a
provider failure. The tool-disabled narration recovery pass receives no active
tool definitions:

```bash
pnpm --filter @mythxengine/web exec vitest run \
  src/server/gm-turn/__tests__/api-sdk-turn.golden.test.ts \
  src/server/frames/__tests__/executor.test.ts \
  src/server/frames/__tests__/scenario.golden.test.ts
```

The production executor still selects only `createApiSdkGMTurnPort`. This policy
does not activate a native provider.
