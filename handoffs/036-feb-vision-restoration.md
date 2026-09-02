# Handoff 036 — Restoring the February Vision

**Date:** 2026-09-01
**Status:** plan, no code yet
**Supersedes:** the fork ship-plan's decision S1 (`mythxAgent/docs/ship-plan.md`)
— mythxengine is the product, not a protoAgent fork.

---

## 1. The decision

MythxEngine itself is the product again. The target is the vision written
down in February (`projects/app-overhaul/README.md`):

> transformation from RPG MCP platform to a **16-bit retro storytelling
> desktop application**

Concretely, that means: it is a **game**. Title screen → game menu → play.
The **World Forge is a menu entry**, not a developer tool behind a flag.
The play surface is a **composed game screen** — the paradigm M1 Phase 1
named as _"the shift from 'chat as interface' to 'stage as interface'"_ —
not a transcript.

---

## 2. The finding: we do not need a fifth derivation

The system has derived stage-as-interface **four times**. The important
part is that the third one got the contract right.

| #   | Date      | Name                | What it produced                                                                                                                          | Fate                                                                                                                 |
| --- | --------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1   | Feb 2026  | Agent Stage Control | `set_stage` tool, `StageContext`, 6 stage components, `MainStage`, EventBus `STAGE_CHANGE`. Frontend **100% built**, backend never wired. | Killed by the Mar 23 chat-first pivot. `StageContext` gone; only `DialogueStage` + `ShopStage` survive.              |
| 2   | Mar 22–23 | V2 GameLoop         | `GameLoopView`, `ScenePanel`, `CharacterBar`, `CombatView`, `NarrativeLog` + a full game-loop server. 14 features / 15 PRs in ~3.5h.      | Parked **one day later** by the same pivot. Still on main, header reads _"Don't delete… Don't add features either."_ |
| 3   | Jun 10    | Frame loop          | `GameFrame` contract, projection, turn executor, `TerminalFrame` + bands.                                                                 | **Live**, flag-gated.                                                                                                |
| 4   | Jul 11    | Fork `mythx-frame`  | `set_scene`, middleware → SSE bus, inline frame cards.                                                                                    | In Python, on someone else's console.                                                                                |

**`GameFrame` is `set_stage`, formalized.** `sceneType` is `StageType`;
the bands are the stage components; `docs/frame-loop-design.md` explicitly
reuses `stage/types.ts` for its dialogue and shop bands. It is server-side,
projected _and_ executed, Zod-typed, and it carries things the Feb design
never reached — structured pre-roll stakes, the resolution beat, clock
ticks with hidden-clock redaction.

**Keep the contract. It is the Feb idea, finished.**

What broke was everything around it.

---

## 3. What actually went wrong

### 3a. The layout pick went down the wrong branch

Three layouts were comped in Storybook on 2026-06-10
(`docs/frame-loop-design.md` §"Layout directions"):

- **A. Crawler** — image viewport top-left (~60%), party HUD column right,
  narration below the image, action bar bottom. _"Densest; closest to Eye
  of the Beholder / SSI gold box."_
- **B. Cinematic** — full-width letterboxed image, narration beneath,
  dialogue overlaying the image.
- **C. Terminal** — text-first: large narration panel, **small inset**
  scene image, parser input.

**C was picked, on the stated grounds that it handled 4:3 best.** But C is
the most transcript-like of the three — and Crawler (A) _is_ the Feb/V2
vision: `GameLoopView` is `HudBar` / `CharacterBar` portrait column /
`ScenePanel` centre / `NarrativeLog` bottom. The picked layout drifted back
toward the exact feel the Feb vision was written to escape.

Today's `TerminalFrame.tsx`: the scene image is a **266×150 inset**
(line ~100), narration is `flex-[2.6]` in `font-mono`, the right column is
250px. The image — the whole point of a 16-bit storytelling app — is a
thumbnail next to a wall of monospace.

**This is the branch to walk back.** Not the contract; the chrome.

### 3b. The shell was dismantled

The Feb IA (handoff 024) was: title → `PLAY / WORLDS / GENERATE / ADMIN`,
with GENERATE = the World Forge.

Today (`HomeClient.tsx`): `PLAY / RULEBOOK / SETTINGS`. `WORLDS` and
`IMAGE GEN` are behind `flags.dev`. **`/generate` — the Forge — is not in
the menu at all.** `flags.ts` states the intent plainly: _"the user-test
build leaves this off so users only see the solo play flow."_ The forge
stopped being part of the game.

And the click-path stacks three eras:

```
title screen (Feb)
  → /play  ← still a MULTIPLAYER LOBBY: Quick Join, JOIN GAME panel,
              link to /multiplayer/new  (multiplayer deferred indefinitely)
    → /solo/new wizard (Mar)
      → /frame (Jun, flag-gated)
```

### 3c. Two turn engines run at once

`apps/web/server.ts:125` calls `startGameLoop()` on every boot — the March
V2 service (registry, handlers, narrator, auto-mode, presence, turns) is
live in-process. The June `runFrameTurn` is the engine that actually plays
the game. Both are running.

Meanwhile `/api/chat` still holds the _richest_ context assembly (subagent
personas, turn spans, training events, channel-marker transform) that the
frame executor never got — `STATUS.md` has wanted a shared `runGMTurn`
since June.

---

## 4. Workstreams

### WS-A — The shell (restore the game)

Make the app read as one game from the title screen down.

- **Menu**: `PLAY` (or `CONTINUE` / `NEW GAME`), **`FORGE`**, `RULEBOOK`,
  `SETTINGS`. The Forge is a first-class destination, not `flags.dev`.
- **`/play`**: stop being a multiplayer lobby. It is the save-file screen —
  continue a run, start a new one. Drop Quick Join, JOIN GAME, and the
  `/multiplayer/new` link from the product path.
- **Retire from the product route**: `/lobby`, `/join`, `/multiplayer`,
  `/chat`, `/solo`. (Multiplayer has been deferred indefinitely since May.)
- **Collapse** `/solo/new` into the new-game flow; the wizard is a Mar-era
  artifact sitting between a menu and a game screen.
- **One chrome**: `GameViewport` / `ScreenFrame` / 4:3 is the game's
  identity. `docs/design-audit.md` is the standing survey of where that
  chrome is applied wrongly (it wraps the world-browser, which needs an
  editorial layout, not a CRT bezel).

### WS-B — The surface (Terminal → Crawler)

Re-skin the frame loop onto the composed screen. **The `GameFrame` contract
does not change**, and the bands are already typed against it — this is
chrome work, not a rewrite.

- Target anatomy: **scene image as the primary viewport** (~60%, top-left),
  persistent **party portrait column**, narration panel below the image,
  action bar across the bottom, world/clocks panel in the right column.
- Harvest from V2 rather than re-invent: `CharacterBar` (108px portrait
  column with HP/stress/conditions), `ScenePanel` (location image, NPCs,
  navigation affordances), `CombatStatus`.
- Keep from the frame loop: every band (`components/frame/bands/`),
  `PartyPanel`, `WorldPanel`, `ParserInput`, `OutcomeCard`, `PushOverlay`,
  turn history (◀▶), live narration streaming.
- **Constraint, honestly stated**: 1024×768 primary, degrade to 800×600
  (`tauri.conf.json` sets minWidth 960 / minHeight 720). This is what drove
  the Terminal pick. Gold-box games did image-forward at 320×200, so it is
  clearly possible — but it is a real design pass, not a free swap. Comp it
  in Storybook (`stories/4-GameFrame`) against the existing fixtures before
  committing.
- **Scene art becomes load-bearing.** An image-forward layout with an empty
  viewport is worse than Terminal. WS-D's art wiring is a hard dependency,
  not a nice-to-have.

### WS-C — The cleanup (one engine, one surface)

The system cannot be cohesive while three eras run simultaneously.

- **Converge the turn first**: extract `runGMTurn` so `/api/chat` and the
  frame executor share one context assembly (this is `STATUS.md`'s own
  named next step, and the fork's middleware pattern validates it).
- **Then delete the March engine**: `startGameLoop()` + `server/game-loop/*`
  — _after_ harvesting `protocol.ts`'s `PlayerActionCategory`, which
  `SuggestedAction.kind` already mirrors.
- **Then delete the chat surface**: `SoloView`, `SoloSessionContent`,
  `NarrativeChat`, `HudBar`, `/solo/[sessionId]`.
- **Then delete `GameLoopView`** — once WS-B has taken its layout.
- **Sweep the vestigial stage strings**: tool descriptions in
  `packages/tools/src/{shop,dialogue}` still say _"sets the stage"_ /
  _"returns to narrative stage"_, pointing at a runtime deleted in March.
  They are lying to the model in every prompt.
- Greenfield rule (CLAUDE.md §0) applies: delete, don't flag-guard. Git
  history has all of it.

### WS-D — The edges (port from the fork)

The fork's real contribution was never the loop — it re-derived that. It
was the **edges**, and the feel tail from `docs/frame-feel-report.md`.

| From         | What                                                                                                     | Notes                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| fork #17     | **First-run**: connect an OpenAI-compatible key → pick a bundled pack → session zero → playing in ~5 min | mythxengine has **none of this**. Biggest single product gap.                                    |
| fork #19     | Session-zero script + declare-the-scene prompt pass                                                      | Prompt work → `packages/prompts`                                                                 |
| fork #9      | Scene art into the image slot                                                                            | `pixelgen-client.ts` exists in `packages/tools`, unplugged from the frame loop. **Blocks WS-B.** |
| fork #20     | Stress chrome — flashback chip, burn flash, trauma pips                                                  |                                                                                                  |
| fork #21     | Clock reveal set piece + final-stage danger                                                              | `reveal_clock` shipped engine-side (#560)                                                        |
| fork #22     | RESIST window                                                                                            | Contract **already landed**: `resolution.resistable`, engine 0.3.1                               |
| fork #23     | Lead beat + journal                                                                                      |                                                                                                  |
| fork #11/#12 | Downtime / "while you were away" digest                                                                  | Post-v1; the meta-progression seed                                                               |

The fork also spent two months building "game mode" to _hide_ a console.
This app never needed that — it was born a game. That work does not port
because the problem does not exist here.

---

## 5. Sequencing

WS-C's convergence step gates the deletions; WS-D's art wiring gates WS-B.

```
1. runGMTurn convergence            (WS-C)  ─┐
2. scene art → image slot           (WS-D)  ─┤→ unblocks the re-skin
3. Crawler comp in Storybook        (WS-B)  ─┘
4. Crawler promotion + band carry-over        (WS-B)
5. Shell: menu + /play + route retirement     (WS-A)
6. Deletions: March engine, chat surface, GameLoopView, stage strings (WS-C)
7. First-run + session zero                   (WS-D)
8. Feel tail: stress / clocks / resist / journal (WS-D)
```

Steps 1–3 are parallel-safe. Step 5 can run alongside 3–4.

---

## 6. Decisions (all four settled 2026-09-01)

- **C1 — Crawler at 800×600. SETTLED by comp, not argument.** Layout A is
  revived at `stories/4-GameFrame/layouts/CrawlerFrame.tsx` with an
  identical prop contract to `TerminalFrameProps`. It **holds at 1024×768**
  — combat reads as a game screen rather than a transcript. At **800×600 it
  holds but is tight**: the first pass crushed narration to a single line,
  fixed by giving prose a floor so the scene viewport yields first. Two
  stories are the decision surface — `◆ A vs C` and `◆ C1 — degrade to
800×600`. KJ eyes on those before promotion.
- **C2 — The fork. KILLED.** `protoLabsAI/mythxAgent` is archived on GitHub
  (2026-09-01). Nothing was lost: main was in sync with origin, no unpushed
  or uncommitted work. The local clone stays read-only as the WS-D spec
  source. Weekly upstream syncs stop.
- **C3 — Desktop. `apps/desktop` is the ship vehicle** — Tauri 0.3.0,
  signed, `license_keychain.rs`. That anchors WS-B's constraint to a real
  window: 1024×768, floor 960×720.
- **C4 — `/api/chat` survives** the `runGMTurn` convergence as a debug and
  agent surface. It is not deleted; only the March game-loop engine is.

**Agent runtime (decided alongside):** converge on the Next.js executor
now, but treat `runGMTurn` as the seam, so a LangGraph-JS runtime with
subagents and checkpointing can slot in behind it later without touching
the frame contract or the UI.

---

## 7. Ground truth

| Doc                                                                       | What it holds                                                 |
| ------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `projects/app-overhaul/README.md`                                         | The Feb vision + milestone roadmap                            |
| `projects/app-overhaul/m1-core-experience/phase-1-agent-stage-control.md` | Stage-as-interface, original statement                        |
| `handoffs/024-app-layout-information-architecture.md`                     | The Feb game IA                                               |
| `docs/frame-loop-design.md`                                               | Presentation model + the three layout comps                   |
| `docs/frame-feel-report.md`                                               | **What the game should feel like.** The deepest artifact here |
| `docs/design-audit.md`                                                    | Standing survey of chrome misapplication                      |
| `packages/types/src/frames.ts`                                            | The contract to keep                                          |

---

## 8. Progress (2026-09-01)

Three PRs merged to `main`. What is done, and what the next session picks up.

### Shipped

|      | Item                                                                                                                                                                                  | Where |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| WS-B | **Layout A promoted.** `FrameSurface` replaces `TerminalFrame`; `/frame` renders the composed game screen. Contract untouched.                                                        | #627  |
| —    | **C1 dissolved.** "Degrade to 800×600" predates the shipped window config — the floor is 960×720, where A holds.                                                                      | #627  |
| WS-D | **Scene art end to end.** World-media fallback closes the §3 source divergence; frames with no art ship `pending` and generate detached, patched by frame id via `FRAME_IMAGE_READY`. | #627  |
| WS-A | **Game menu restored.** `CONTINUE / NEW GAME / FORGE / RULEBOOK / SETTINGS`; the Forge is a destination again, not `flags.dev`.                                                       | #628  |
| WS-A | **`/play` is the save-file screen**, not the multiplayer lobby. Fixed a real bug: resume linked to the legacy `/solo/` surface.                                                       | #628  |
| WS-C | **Vestigial stage strings swept** — shop/dialogue tools no longer describe a runtime deleted in March.                                                                                | #628  |
| WS-C | **The critical contradiction closed.** `narrationMode: "direct"` stops the frame prompt telling the GM three times per turn to emit no prose via a tool it wasn't given.              | #629  |
| —    | **CI off Namespace.** Five of six jobs; the spend was Namespace, not Actions minutes.                                                                                                 | #627  |
| —    | **Pre-push unblocked.** 16 tests failed on `main` (Node ≥22 shadows jsdom's `localStorage`; CI's Node 22 hid it).                                                                     | #627  |
| C2   | **Fork archived.** `protoLabsAI/mythxAgent` is read-only; weekly syncs stopped.                                                                                                       | —     |

### Not started

- **The tail of the `runGMTurn` convergence.** Mostly done — the shared
  `buildGMTurnPromptInputs` (`apps/web/src/server/gm-turn/prompt-inputs.ts`)
  is now called by both paths, so the frame GM has the roster, companion
  states, act count, story pages and pacing the chat path always had; frame
  turns are wrapped in the same OTel span. Still frame-only gaps:
  **`dispatch_subagent`** (a deliberate hold — the frame writes one beat
  directly, per `narrationMode: "direct"`) and **`loadedSkills`** — `ctx.loadedSkills`
  is undefined on the frame path, so `requireSkill` gates pass vacuously
  rather than blocking. Fixing that last one is a real behaviour change
  (gated tools start refusing), so it wants its own pass.
  `ctx.sessionId` was already fixed — the audit is stale on that row.
  Training-turn markers now ride a shared
  `server/gm-turn/training-events.ts`; the frame path emits them, and
  **`/api/chat` should adopt the same helper** — its own copy is tangled
  up with the `pendingFinish` / `onFinish` safety net, so it was left
  alone rather than refactored blind.
- **WS-C deletions — engine done, surfaces remain.** The March V2 turn
  engine is deleted: nothing published to the `session:*:action` channel it
  subscribed to (its only publishers were a hook no component rendered and
  an EventBus adapter never instantiated), yet it started on every boot
  alongside the frame executor. Gone with it: `/api/decide` (no callers),
  `use-game-loop.ts` (no importers), and the boot calls in BOTH `server.ts`
  and `server-prod.ts`. Kept: `sync.ts` (`buildGameSnapshot` is load-bearing
  for the frame projection) and `turns.ts` types — the directory is now
  misnamed and wants renaming.
  Still present: `SoloView`/`NarrativeChat`/`GameLoopView` and the
  `/multiplayer`, `/lobby`, `/join` routes. The multiplayer routes chain
  into `middleware.ts`, so they want a focused pass rather than a drive-by.
- **WS-D first-run and the feel tail.** The biggest remaining product gap
  is first-run — there is still no guided path from a cold install to a
  first narration.

### Landmines found along the way

- `packages/agents` sets `dts: false` and copies **hand-written**
  `src/*.d.ts` into `dist/`. Public types do not follow the `.ts` source;
  edit both. The convergence will hit this.
- `.gitignore` ignores `comps/` under an `# external` heading — that is why
  June's layout comps were never committed. Story comps go in `layouts/`
  or `screens/`.
- `stories/` is in no tsconfig project, so `pnpm tsgo --noEmit` does not
  typecheck stories. `pnpm build-storybook` is the real gate.
