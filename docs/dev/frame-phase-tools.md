# Frame phase tool policy

Frame turns may cross a phase boundary inside one provider loop. An exploration
step can call `start_combat`; a later combat step can call `end_combat`. The next
provider step must see the tools for the state produced by that mutation.

Each gameplay phase has a hot set: the core tools plus that phase's tools,
listed in `apps/web/src/lib/active-tools.ts` (#907 lever 2). Exploration has 32
names, combat 29 and dialogue 29, down from the old 50-name exploration set. The
FitD stress meta stays in every gameplay set: `push_roll`, `resist_consequence`,
`flashback` (the frame's flashback chip, #893) and `adjust_stress` (the overflow
path that roll results name). `recover_stress` is downtime, so it is in
exploration only; `take_rest` covers recovery during a rest. A world without
stress spends drops `push_roll`, `resist_consequence` and `flashback`.

The long tail is not in any gameplay set: per-entity `get_*` reads,
`generate_*`, `upgrade_inventory`, `add_npc` and the AI-player turn pair. The GM
reaches world detail through `quick_research` and `batch_lookup`, and guidance
through `load_skill`. All three are core tools.

## The registered union and the active subset

The host registers the bounded union of exploration and combat definitions for
the turn. This union is what the transport can validate and dispatch. It is
never what the model sees. Before every tool-capable main-loop step, including the first, it
re-reads the session through the authoritative session manager and resolves one
active subset:

- `session.combat.active === true` selects combat tools;
- every other state selects exploration tools.

The API SDK adapter uses `prepareStep` to expose only that subset to the model.
While the phase is unchanged, the subset is byte-identical from step to step
(same names, same order), so the provider's tool-prefix cache holds. A mid-turn
`start_combat` or `end_combat` changes the subset and costs one cache miss.
Because the union is already registered, the new phase's tools dispatch on the
very next step.
It intersects the returned names with the fixed turn-level union, so a resolver
cannot add world-generation or other unregistered tools. Shared dispatch still
overwrites model-supplied session IDs and applies schema validation, skill gates,
and lifecycle hooks.

Phase changes take effect on the next provider step. They do not force an early
turn end. If `start_combat` lands on the step cap, combat remains committed and
the tool-disabled NARRATE call supplies player-visible narration while
termination metadata records `outcome: "capped"` (RESOLVE hit the step cap)
and NARRATE's own `finishReason`.
If the provider fails after a transition, the mutation remains committed, no
frame is appended, and the turn reports an error. Cancellation and rollback are
outside this policy.

## The set_party_location guard

Party location changes are an exploration operation. `set_party_location` is in
the exploration and dialogue subsets and not in the combat subset. It is still
in the registered union, though, so a call the model makes from memory during
combat would dispatch. The handler therefore refuses it itself:
`packages/tools/src/location/set-party-location.ts` throws while
`session.combat?.active` is true, and the error tells the GM to resolve the
fight with `end_combat` first. The guard lives in the handler, not in the
subset, because the subset only controls what is advertised. When combat ends,
the refreshed exploration subset exposes the location tool again.

## GM-facing text agrees with the sets

`apps/web/src/lib/__tests__/gm-text-tool-agreement.test.ts` scans every text the
gameplay GM reads: `frame/gm.md`, the tone guidance, every runtime skill, the
string literals in the pinned and state prompt sections, and the prose string
literals in the tool files a gameplay tool runs (descriptions, result hints and
error messages). Each tool name it finds must be in at least one gameplay
subset. A short allowlist covers names the text mentions only to say "do not
call". When the test fails, fix the text or the set; do not add to the
allowlist without the same kind of reason.

The executor fixtures cover exploration to combat to postcombat with real shared
tools and owned SQLite. They also pin transition behavior at the cap and before a
provider failure. The tool-disabled NARRATE call receives no active tool
definitions:

```bash
pnpm --filter @mythxengine/web exec vitest run \
  src/server/gm-turn/__tests__/api-sdk-turn.golden.test.ts \
  src/server/frames/__tests__/executor.test.ts \
  src/server/frames/__tests__/scenario.golden.test.ts
```

The production executor still selects only `createApiSdkGMTurnPort`. This policy
does not activate a native provider.
