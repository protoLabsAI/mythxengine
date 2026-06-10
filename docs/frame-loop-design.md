# Frame Loop — Retro Turn-Based Presentation (Design Exploration)

> **Status:** Exploration (2026-06-10). Supersedes the "chat stream with
> inline cards" presentation direction. The engine, content generation,
> and agent flows are unchanged — this is a rethink of the _play
> surface_ and the cadence of play.

## The pivot

The chat-based SoloView works, but it reads like a transcript with
widgets in it. The game we actually want is a **classic retro
turn-based loop** — think old dungeon crawlers (Eye of the Beholder,
Wizardry), Sierra adventures, and gamebooks:

1. The GM (agent + engine) produces a **frame**: a scene image, a
   narration beat, any active dialogue, and the current party/world
   state.
2. The frame is **rendered as a composed screen** — image viewport,
   narration panel, dialogue, HUD — not appended to a scrolling log.
3. The player **acts**: picks a suggested action, or types a free-form
   intent.
4. Engine + GM resolve the action and decide the **next frame**.

A frame is the atomic unit of play. The chat transcript becomes an
internal representation (and maybe a reviewable "journal"), not the
primary surface.

## Scene types

Every frame has a `sceneType` that selects the frame's anatomy. Shared
chrome (image viewport, narration panel, party HUD, action bar) stays
constant; the middle band and the action affordances change per type.

| Scene type      | Image                | Center band                                 | Action affordances                                     |
| --------------- | -------------------- | ------------------------------------------- | ------------------------------------------------------ |
| `exploration`   | Location scene       | Narration + discoverable hints              | Contextual verbs (go, search, examine) + free text     |
| `combat`        | Encounter tableau    | Enemy row (HP/conditions), initiative strip | Attack / Skill / Item / Defend / Flee + targeting      |
| `dialogue`      | NPC portrait + scene | Dialogue box w/ speaker + typewriter        | Response choices + free text ("say something else")    |
| `shop`          | Shop interior        | Buy/sell inventory grid, gold               | Buy / Sell / Haggle / Leave                            |
| `rest`          | Camp / safe haven    | Recovery summary (stress, HP), watch order  | Short rest / Long rest / Flashback / Talk / Break camp |
| `loot`          | Treasure close-up    | Item reveal cards, rarity                   | Take / Leave / Identify / Distribute                   |
| `travel`        | Map / vista          | Route, time cost, deadline clocks           | Choose route / Forced march / Make camp                |
| `investigation` | Evidence close-up    | Clue board excerpt, hypotheses              | Examine / Connect / Test hypothesis + free text        |

The first five are the MVP set; `loot`, `travel`, `investigation` map
cleanly onto existing tools (leads, clocks, investigation board) and
come later.

Mechanics interrupts (push roll, resist consequence, position/effect
confirm) render as **modal overlays on the frame**, not as separate
frames — they're beats inside a turn, not turns.

## Layout directions (decide via Storybook)

Three candidate layouts, built as comps in `stories/4-Game Frame/`:

- **A. Crawler** — image viewport top-left (~60%), party HUD column on
  the right, narration panel below the image, action bar bottom.
  Densest; closest to Eye of the Beholder / SSI gold box. Best for
  combat-heavy play; HUD always visible.
- **B. Cinematic** — full-width image up top (16:7 letterboxed),
  narration beneath, dialogue overlaying the image's lower third,
  collapsed party strip, action bar bottom. Closest to a visual novel /
  Sierra adventure. Best narration feel; HUD minimal.
- **C. Terminal** — text-first: large narration panel with a small
  inset scene image, parser-style input with verb shortcuts. Cheapest
  to render, most "1980s".

All three target the 4:3 retro viewport (1024×768) first — that's the
Tauri window minimum — and must degrade to 800×600.

> **Direction picked (KJ, 2026-06-10): Terminal (C)** — it handles the
> size constraints best. Refinements from review: no CRT/background
> glow (flat pixel borders only); right column runs full height with
> the party panel on top and a dedicated **World panel** (clocks /
> timers / location) beneath it; the parser input sits directly under
> the terminal panel at the same width. All five MVP scene types are
> comped in this layout.
>
> **Promoted (same day):** the Terminal layout now lives at
> `apps/web/src/components/frame/` (`TerminalFrame` + bands + panels),
> typed against the real `GameFrame` contract in
> `@mythxengine/types/frames`. Stories in `stories/4-GameFrame` render
> the promoted components with GameFrame fixtures. The A/B comps and
> the story-local lib were deleted with the promotion (greenfield rule;
> git history has them).

## Frame data contract (sketch)

The existing game-loop protocol (`apps/web/src/server/game-loop/protocol.ts`)
already models most of this: `PlayerActionCategory` (attack, move,
dialogue_choice, free_text, use_item, rest, custom_tool) and server
responses (narrative, state update, action result). The frame loop
formalizes the server side into one envelope:

```ts
interface GameFrame {
  id: string;
  turn: number;
  sceneType: SceneType;
  image: { url: string | null; prompt: string; status: "pending" | "ready" };
  narration: string; // the GM beat for this frame
  dialogue?: DialogueContent; // reuse stage/types.ts
  shop?: ShopContent; // reuse stage/types.ts
  combat?: CombatFrameState; // enemies, initiative, round
  rest?: RestFrameState; // recovery options, camp events
  party: PartyMemberHUD[]; // hp, stress, conditions, portrait
  clocks: ClockSummary[]; // visible countdown clocks
  actions: SuggestedAction[]; // GM-curated affordances for this frame
  allowFreeText: boolean; // almost always true
}
```

Image latency is the hard constraint: frames render immediately with
`image.status: "pending"` (narration + actions never wait on the
image), and the viewport swaps in the image when generation lands —
same pattern as today's `ImageCard` executing→complete flow.

## What we reuse

| Existing piece                                                                  | Role in the frame loop                                                        |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `use-game-loop` hook + `server/game-loop/*` protocol                            | Action dispatch + response channel — built for exactly this, currently parked |
| `DialogueStage`, `ShopStage` (`components/stage/`)                              | Near-direct reuse as the dialogue/shop center bands                           |
| `ImageCard` + imagegen EventBus plumbing                                        | Scene viewport pending→ready behavior                                         |
| `StoryBook` page transitions                                                    | Frame-to-frame transition (slide/fade between turns)                          |
| GlyphKit `Frame`, `Button`, `PixelHealthBar`, `PixelSegmentBar`, motion presets | All frame chrome                                                              |
| Persona dispatch (scene_framer, combat_runner, npc_dialogue)                    | Maps ~1:1 onto scene types — scene_framer literally produces frames           |
| Engine outcomes / GM moves / clocks / stress                                    | Unchanged; surfaced in HUD + interrupt overlays                               |

The chat-era inline-card rule ("artifacts render inline in chat") is
superseded: in the frame loop, artifacts have dedicated slots in the
frame anatomy.

## Open questions (to answer with the comps)

1. Which layout wins — Crawler (A) or Cinematic (B)? (C is likely a mode, not the flagship.)
2. Does narration typewriter-in per frame, and is it skippable per-click (it should be)?
3. Frame history: can the player page back through previous frames (StoryBook-style), read-only?
4. Where do clocks live — always-on HUD, or only surfaced when the GM ticks them?
5. Free-text input: always visible, or behind a "do something else" affordance to push players toward the verb buttons?
6. How does combat targeting feel — click enemy in the row, or a target submenu after picking Attack?

## Next steps

1. ✅ Storybook comps: `stories/4-Game Frame/` — shared parts + Crawler/Cinematic/Terminal stories across scene types.
2. Pick a direction (or hybrid) in Storybook review.
3. Promote winning comps into `apps/web/src/components/frame/` as real components fed by `GameFrame`.
4. Server: formalize `GameFrame` assembly in the game-loop handlers; wire scene_framer persona to emit frame envelopes.
5. Sunset chat-primary SoloView once the frame loop reaches parity for the MVP scene set.
