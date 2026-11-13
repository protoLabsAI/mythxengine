# Handoff 035 — Frame-Loop Pivot

**Date:** 2026-06-10
**Status:** shipped and playable behind a flag; chat SoloView is legacy-pending-parity
**Ground truth docs:** [`docs/frame-loop-design.md`](../docs/frame-loop-design.md) (presentation model) + [`docs/frame-loop-audit.md`](../docs/frame-loop-audit.md) (chat-vs-frame gap analysis, written same day)

## 1. The pivot decision

The chat-based SoloView reads like a transcript with widgets in it. KJ's
call (2026-06-10): the game is a **classic retro turn-based loop** — the
GM produces a **frame** (scene image + narration beat + scene-type band +
party/world state), the player acts (suggested action or free text), the
engine + GM resolve and produce the next frame. A frame is the atomic
unit of play; the chat transcript becomes internal representation, not
the surface.

This supersedes the chat-first direction (handoff 029) and the
"artifacts render inline in chat" rule — in the frame loop, artifacts
have dedicated slots in the frame anatomy.

## 2. Layout choice: Terminal

Three layouts were comped in Storybook (Crawler / Cinematic / Terminal).
**KJ picked Terminal (C)** — text-first, large narration panel with
inset scene image, parser-style input — because it handles the 4:3
(1024×768, degrade to 800×600) constraints best. Refinements from
review: no CRT glow (flat pixel borders), right column full-height with
party panel on top and a **World panel** (clocks/timers/location)
beneath, parser input directly under the terminal panel. The comps were
promoted to real components the same day; the A/B comps and story-local
lib were deleted (greenfield rule — git history has them).

## 3. What shipped (the pipeline)

```
GameFrame contract          packages/types/src/frames.ts
        │
projection (read)           GET /api/sessions/:id/frame
        │                   apps/web/src/server/frames/project.ts
turn executor (write)       POST /api/sessions/:id/frame/turn
        │                   apps/web/src/server/frames/executor.ts
history                     GET /api/sessions/:id/frame/history
        │
page                        /frame/[sessionId]  (flag-gated)
                            apps/web/src/components/frame/ (TerminalFrame + bands + panels)
```

- **Contract** (#545): `GameFrame` — `sceneType`
  (exploration/combat/dialogue/shop/rest MVP set; loot/travel/
  investigation later), image slot with `pending|ready|none` (narration
  never waits on art), narration, per-scene band data
  (dialogue/shop/combat/rest), party HUD, clocks, GM-curated
  `SuggestedAction[]`, `allowFreeText`. Composes the existing snapshot
  schemas (`CharacterSnapshot`, `ClockSnapshot`, `TimeSnapshot`) so the
  HUD speaks the shapes frontend sync already uses.
- **Projection** (#545): pure read of persisted session state → frame
  (party, clocks, combat, location + compiled-pack scene art). Bands and
  actions come from the turn flow, not projection.
- **Turn executor** (#546, hardened all day): `runFrameTurn(sessionId, {text})`
  — single `streamText` run (step cap 12) over the shared AI tools with
  the gameplay-phase prompt + a FRAME TURN MODE instruction; maps band
  tool outputs (`start_dialogue`, shop tools, combat, `take_rest`) onto
  the frame; persists `worldState.lastFrame`, `frameTurn`, and
  `frameHistory` (capped at 100, with `playerInput` stored per frame).
  Whole-frame contract: the POST returns the complete GameFrame.
- **Page** (#547/#548): `/frame/[sessionId]` behind
  `NEXT_PUBLIC_FEATURE_FRAME_LOOP=true` (`apps/web/src/lib/flags.ts`).
  Auto-runs the opening turn on a fresh session and shows a visible
  GM-thinking state.
- **Streaming** (#555/#556): live narration deltas during turn
  resolution, published on the session chat channel
  (`session:{id}:chat`) via the existing eventBus → ws-adapter bridge
  (`server/frames/stream-events.ts`: `FRAME_TURN_STARTED` /
  `FRAME_NARRATION_DELTA` / `FRAME_TURN_FINISHED`, correlated by
  `turnToken`). Deltas are **append-only** (step-boundary paragraph
  breaks; streamed text is never discarded), and the player's action is
  echoed in the terminal. The stream is a live preview only — the page
  swaps to the returned frame on POST completion. Deltas never hit the
  training DB (gameplay-events sink ignores unmapped types).
- **History** (#557): `GET /frame/history` returns the played frames
  (re-validated against `GameFrameSchema`); the page tabs back through
  them read-only with `◀ TURN N / M ▶`.
- **Wiring** (#553): the solo wizard (`NewSoloClient.tsx`) routes new
  sessions to `/frame/:id` when the flag is on, `/solo/:id` otherwise.

### Wave-1 GM-context fixes (#558, from the audit)

The first playtest showed "Unknown" location, frozen time, no clocks —
the executor reused chat's model/tool plumbing but skipped its context
assembly. #558 closed the P0s:

- `runOnSessionStart` lifecycle hook now runs in the frame path
  (idempotent; sets `currentLocationId`, primes situation clocks).
- Full prompt kit: `sessionSnapshot` + `worldSummary` (extracted
  `getWorldSummary` into `apps/web/src/server/world-summary.ts`) +
  pacing state passed to `buildSystemPromptParts`.
- Conversation memory: last 8 `frameHistory` entries replayed as
  alternating user/assistant messages (player input stored per frame).
- `set_party_location` added to the active tool lists (it was in **no**
  phase list before — mid-session location transitions were silently
  broken in the chat path too).
- Frame instruction now nudges `advance_time` / clock ticks /
  `set_party_location`.

### Supporting fixes shipped the same day

- **#549** don't crash on errored band-tool outputs; **#550** persist
  last played frame + success-only turn counter; **#551** unlock
  dialogue/combat/shop bands in the exploration phase; **#552**
  record-typed world-pack lookups + auto-upgrade inventory in shop
  tools.
- **Tool ergonomics** (#545): `create_character.id` is now optional
  (auto-slugged from name); `start_combat` inline enemies need only
  `name` (id auto-slugged with `-2/-3` dedupe, hp/armor/abilities
  default).
- **`DELETE /api/sessions/:id`** (#545): same op as the `delete_session`
  tool, exposed on the web surface for the frame page + test harnesses
  (404 on unknown id).
- **beads tracker removed** (#545, after #544's workspace-config
  conformance).

## 4. PR list (all merged to main, 2026-06-10)

| PR   | What                                                                                  |
| ---- | ------------------------------------------------------------------------------------- |
| #545 | GameFrame contract, projection endpoint, Terminal play surface, DELETE sessions route |
| #546 | Frame turn executor + POST /frame/turn                                                |
| #547 | /frame play page behind NEXT_PUBLIC_FEATURE_FRAME_LOOP                                |
| #548 | Auto-run opening turn + visible GM-thinking state                                     |
| #549 | Don't crash on errored band-tool outputs                                              |
| #550 | Persist last played frame + success-only turn counter                                 |
| #551 | Unlock dialogue/combat/shop bands in exploration phase                                |
| #552 | Record-typed world pack lookups + auto-upgrade inventory in shop tools                |
| #553 | Solo wizard routes to /frame when frame loop flag is on                               |
| #555 | Stream narration deltas live during frame turns                                       |
| #556 | Append-only narration streaming + player action echo                                  |
| #557 | Turn-history navigation                                                               |
| #558 | Wave-1 GM context fixes — lifecycle hook, prompt kit, memory, set_party_location      |

(#554 is not a PR — it's the GitHub issue tracking the connections
direction, see §5.)

## 5. Current flags / config

- `NEXT_PUBLIC_FEATURE_FRAME_LOOP=true` → frame surface; wizard routes
  to `/frame`. Off → legacy chat SoloView. Other flags unchanged
  (`worldGen` default-on; `chat`/`multiplayer`/`dev` default-off).
- Frame turns run as the **`orchestrator`** role
  (`getModel(undefined, "orchestrator")`, default tier `smart`).
  Runtime connections (`data/llm-connections.json`, gitignored) route
  everything through the protoLabs Gateway; KJ currently runs the
  orchestrator on **`protolabs/fast`**. Assignable per-tier/role in
  Settings → Connections.
- **Claude-subscription (OAuth) connections are dead** — Anthropic API
  change broke the path. Direction per
  [issue #554](https://github.com/protoLabsAI/mythxengine/issues/554):
  OpenAI-compatible endpoints become the only supported connection
  kind; delete the OAuth code path when picked up (greenfield rule, no
  migration).

## 6. Remaining gaps (from the audit — what #558 did NOT close)

See the prioritized table in `docs/frame-loop-audit.md`; still open:

1. **Prompt/tool contradiction (P1):** the gameplay pinned slab still
   mandates "no direct prose — everything via `dispatch_subagent`",
   but the frame executor has no `dispatch_subagent` and requires
   direct prose. `frameInstruction` partially overrides; the right fix
   is a `mode: "frame"` variant in `BuildSystemPromptOptions` that
   drops the persona block/doctrine. Later quality upgrade: port
   `dispatch_subagent` into the executor for tiered narration.
2. **Scene images (P1):** projection only reads compiled-pack art —
   world-media DB art (post-compile generated images) and on-demand
   `generate_scene_image` are unreachable. Fix: worldMedia fallback in
   `project.ts:resolveLocation`; map `generate_scene_image` output onto
   `frame.image` in the executor's artifact merge; consider
   deterministic lightning-quality gen on location change.
3. **Missing ctx plumbing (P2):** `abortSignal` (no stop button),
   `loadedSkills` (skill gates vacuously pass), turn spans / Langfuse
   trace / training events (frame turns invisible to the corpus).
4. **Channel-marker stripping (P2):** gpt-oss-family token leaks would
   reach frame narration verbatim (chat path strips them).
5. **Story pages** for long-range memory beyond the 8-frame window.

## 7. Next steps

1. **Extract `runGMTurn`** — the merge direction. The frame executor
   currently re-implements (a growing subset of) `/api/chat`'s context
   assembly; both paths should call one shared GM-turn core (context
   assembly + prompt build + stream + tool loop), with chat and frame
   as thin presentation adapters. The audit's §1 table is effectively
   the spec for what the shared core must assemble.
2. **Scene-image generation** for frames (gap #2 above).
3. **Tool ticker** — surface tool activity in the frame UI while the GM
   resolves (today only narration deltas stream; tool calls are
   invisible until the frame lands).
4. Frame-mode prompt variant (gap #1), then the P2 plumbing.
5. **Chat parity → sunset:** once the MVP scene set reaches parity,
   sunset chat-primary SoloView (frame-loop-design.md "Next steps" #5).

## 8. How to pick this up cold

```bash
pnpm install && pnpm build
# .env.local in apps/web:
#   NEXT_PUBLIC_FEATURE_FRAME_LOOP=true
pnpm dev
# create a solo session via the wizard → it lands on /frame/<sessionId>
```

Read `docs/frame-loop-design.md` first (what the surface is), then
`docs/frame-loop-audit.md` (how the executor relates to the chat route
and what's still missing), then `apps/web/src/server/frames/executor.ts`
top-of-file comments. Smoke-test via the real UI endpoints
(`POST /api/sessions/:id/frame/turn`), not direct tool calls.
