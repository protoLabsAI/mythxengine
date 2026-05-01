# Meta-Progression Roadmap

> **Status:** concept-stage. Captures design thinking from 2026-05-01. Not yet a committed product spec — when this graduates to active work, it should split into a full PRD per pillar with acceptance criteria.

## What this is

A roadmap for layering long-horizon meta-progression onto MythxEngine. The premise: the current play loop is one run. To turn that into a long-term obsession (the Drug-Wars / roguelike / incremental-game pull), the engine needs **persistent state that survives a Game Over** — and ideally state that _grows_ the world rather than just resetting it.

Crucially, this can mostly be built out of tools that already exist. The bottleneck is architecture (where state lives) and wiring (when it gets persisted), not new engine primitives.

## The three-layer state model

```text
┌─────────────────────────────────────────────────────────────┐
│  WorldPack (immutable, shareable)                           │
│  - The universe definition: archetypes, locations, NPCs,    │
│    monsters, items, situations, arcs.                       │
│  - Authored by world-gen pipeline. Exported as JSON.        │
│  - Identified by packId. Shared on a marketplace someday.   │
└──────────────────────┬──────────────────────────────────────┘
                       │ forked into
                       ▼
┌─────────────────────────────────────────────────────────────┐
│  WorldSave (persistent campaign delta)                      │
│  - One player's evolving relationship with a pack.          │
│  - Accumulates **escalation** (existing entities mutated)   │
│    and **expansion** (new content surfaces) across runs.    │
│  - Owns: faction shifts, dead NPCs, militarized locations,  │
│    newly-named places, surfaced lieutenants, portable clue  │
│    inventory, character legacy traits for next run.         │
│  - Two players who beat the same pack diverge here.         │
└──────────────────────┬──────────────────────────────────────┘
                       │ contains many
                       ▼
┌─────────────────────────────────────────────────────────────┐
│  Session (one playthrough / run)                            │
│  - In-run state: current HP, conditions, scene memory,      │
│    active clocks, party composition for this run.           │
│  - When the run ends (success, death, prison), distills     │
│    consequences upward into the WorldSave.                  │
└─────────────────────────────────────────────────────────────┘
```

**Hard rule:** never mutate the base WorldPack. The pack is the universe; the save is what the player has done to it; the session is what they're doing right now.

### Sharing semantics

- A pack is exported once. Anyone can fork it.
- A save is one player's branch off a pack. Saves can also be exported as forkable starting points (_"I beat this world on hard, here's where I left it"_).
- The interesting cultural artifact is the **save**: it carries authorship-without-authoring — content the player created via play, not via design tools.

## Two flavors of delta

| Flavor         | Description                                                                                                                                                                                                    | Engine surface                                                                                            |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Escalation** | Existing entities mutate. Cartel A wiped out, precinct militarized, neutral NPC turned hostile.                                                                                                                | `update_*` tools applied at run-end against save state                                                    |
| **Expansion**  | New content surfaces that wasn't in the base pack. Rival cartel's stash house gets named for the first time, dead lieutenant's brother appears as a new NPC, a flat district fleshes out into a real location. | World-gen tools (`generate_situations`, `generate_npcs`, `generate_locations`) seeded by run consequences |

Expansion is where world-gen becomes a retention loop, not just a setup tool.

## The four pillars

Each pillar maps to existing engine tools. Standalone they're individually compelling; **stacked, they compound** — a single run-end event can fire all four.

### 1. Trauma as prestige

**Hook into:** FitD-style stress system (max 9, exceed → trauma).

**Loop:** N traumas = forced run end (heat, burnout, prison). The dead kingpin's traumas codify into the next character's stats _and_ traits — narrative ascension without a Prestige menu.

**Open question:** stat bumps lose texture fast. Probably should carry as **traits** (`Paranoid` → +1 detect tails, -1 social with strangers) so the FitD feel survives across runs.

**Tools:** `update_character`, `create_character`. Trait carry-over needs a new save-level field; otherwise existing surface area is enough.

### 2. Multi-run conspiracies via portable clues

**Hook into:** Investigation Mode + `reveal_lead` + `create_portable_clue`.

**Loop:** Money/drugs/territory reset on run-end, but **clues persist on the save**. Each run is a chunk of a multi-session investigation. Drives the Zeigarnik effect — open loops keep the player coming back to close them.

**Why this is the strongest pillar:** it's the only one that creates a _cross-session narrative obligation_ the player feels personally. That's what makes meta-progression actually sticky in roguelike / incremental designs.

**Tools:** Already there. The wiring is "clues persist on save instead of session."

### 3. Inheriting the empire (AI companion succession)

**Hook into:** AI party members + `assign_character`.

**Loop:** PC dies / gets busted → promote a surviving companion to the new PC. They keep some of the previous gang's wealth, contacts, territory. **Endowed-progress effect:** new run starts with unearned momentum the player feels they earned across runs.

**Tools:** `assign_character`, plus a save-level "lieutenant pool" that survives sessions.

### 4. World-state escalation + expansion

**Hook into:** World-gen pipeline.

**Loop:** Run ends → run consequences feed into a re-generation pass. Targeted calls to `generate_situations`, `generate_npcs`, etc. with the consequences as seed inputs. The next run loads `pack + save.deltas + new generations`.

**Most technically ready of the four** — the world-gen pipeline already does this work. Missing piece: a "remix on run-end" trigger and a clean way to merge generated content into the save layer.

**Tools:** Existing world-gen tools, plus a save-level escalation/expansion store.

## Phasing

The compounding value comes from running all four together, but the cheapest experiment unlocks the architecture.

### Phase 0 — Three-layer state model (foundation)

Cheap experiment: persist a `runConsequences` delta on the save and have the GM read from `pack + save.deltas` instead of `pack` alone. This validates the three-layer separation without committing to event-log architecture or any specific pillar.

- Define `WorldSave` schema (just enough to carry one delta type)
- Wire run-end → save persistence
- Wire run-start → load `pack + save.deltas` into the agent's world view

If this hurts at session-resume time or gets confused about what's "in the world" vs "on the save," the model needs work _before_ layering pillars on top.

### Phase 1 — Pillar 2: Portable clues persist on save

Highest-impact pillar, lowest-risk implementation (Investigation Mode already exists). Move clue inventory from session to save. Validate the Zeigarnik retention pull on a tiny scale before building the rest.

### Phase 2 — Pillar 1: Trauma traits

Carry traumas as traits, not stat bumps. Requires save-level "character legacy" field that next-run `create_character` reads from. Smaller scope than it looks — the trauma mechanic is already in the engine.

### Phase 3 — Pillar 4: Escalation + expansion

The most architecturally interesting pillar. Run-end event → re-gen pass with consequences as seed. This is where the world-gen pipeline becomes a retention tool. Probably ships in two halves: escalation first (mutate existing), expansion second (generate new).

### Phase 4 — Pillar 3: Companion succession

Last because it depends on the lieutenant pool living somewhere persistent (Phase 0) and ideally the world having shifted around them (Phase 3). On its own it's the weakest pull; in context with the others it's the emotional payoff.

## Open architectural calls

These don't block Phase 0 but should be answered before Phase 3:

1. **Delta as event log vs. snapshot.** Append-only event log preserves _why_ the world looks the way it does and makes "show me the history of my campaign" trivial. Snapshot is simpler. Hybrid (write-ahead log + periodic snapshot) is likely correct, but Phase 0 can start with a flat snapshot and migrate later.

2. **Save-vs-session taxonomy.** Run-end consequences in save (faction state, clue inventory, dead NPCs). In-run scratch in session (HP, conditions, scene memory, current clocks). The line is mostly clear, but combat clocks that _intentionally_ persist across runs are an edge case worth pinning down.

3. **Save mergeability.** If two players collaborate on a save, can their deltas merge? Probably not for v1, but the data model shouldn't preclude it.

4. **Pack versioning.** What happens when the base pack ships an update (a typo fix, a new NPC) and existing saves point at the old version? Need a pack-version concept on the save so old saves stay valid.

## What this is _not_

- Not a Prestige menu. Meta-progression lives in the narrative + engine state, not in a meta-screen.
- Not a leveling treadmill. The carry-over is _narrative texture_, not power creep.
- Not a multiplayer feature. Saves are single-player; sharing is import/export, not sync.
- Not blocking the chat-loop dial-in. This is the next horizon, not the current one.

## When does this get committed?

When the chat loop is shipped and stable, and at least one of these is true:

- Players are playing the same world repeatedly and asking for "save" semantics
- The world-gen pipeline is generating content faster than players consume it (need expansion to give that content somewhere to land)
- The investigation mode is being used heavily and clues feel like they're being thrown away at session boundaries

Until then this is a captured concept, not a roadmap to execute against.
