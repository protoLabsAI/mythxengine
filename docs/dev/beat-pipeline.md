# Beat pipeline: server plan for #863 Phase 1

Phase 1 turns one opaque frame turn into a sequence of beats: an outcome beat per roll as soon
as it resolves, an optional pause for a decision, then prose that streams against the final
result. This doc fixes the server design and the order it ships in. The play-surface plan and
KJ's layout decisions are on #863 (comment 7206544838). The contract types are in
`packages/types/src/frames.ts` (`BeatKindSchema`, `FrameAwaitingSchema`, `FrameTurnBeatsSchema`,
card br-197).

## What the code does today

- One GM tool loop per turn through the host turn port
  (`apps/web/src/server/gm-turn/host-turn.ts:98`, `runFrameTurn` in
  `apps/web/src/server/frames/executor.ts`). Prose and tool calls share steps.
- `resolutionsOf` (`executor.ts`) returns one resolution per `roll_test` or `attack` result,
  in call order. `runFrameTurn` builds the turn's beats with `turnBeatsOf` (`executor.ts`):
  an outcome beat per roll, then the narration beat (the turn's frame), which keeps the **last**
  resolution so a client that reads only `frame` still shows a card (the narration-beat build in `runFrameTurn`). The commit `mutate` writes them to `worldState.turnBeats`, keyed by turn and
  capped to the turns still in `frameHistory` by `capTurnBeats` (`executor.ts`, called from the
  commit `mutate` in `runFrameTurn`). The turn route responds `{ frame, beats, requestId }` and the ledger stores
  the same, so a replay returns beats too (`frame/turn/route.ts:115`, `:230-232`).
- The player sees nothing mechanical until the turn commits (the commit `mutate` in `runFrameTurn`); only prose
  deltas stream (`FRAME_NARRATION_DELTA`, `FrameStreamEventTypes` in `stream-events.ts`).
- Push is a separate request after the turn (`runFramePush` in `apps/web/src/server/frames/push.ts`) that
  rewrites `lastFrame` and its `frameHistory` entry (the `mutate` in `runFramePush`).
- Every tool call already goes through one host-owned executor
  (`createLedgerToolExecutor` in `request-ledger.ts`, passed from the turn route at
  `frame/turn/route.ts:209`). That is the
  seam for live beats: the host sees each roll result the moment it returns.

## Decisions

1. **History stays one entry per turn.** `worldState.frameHistory` keeps the turn's final
   (narration) frame, so frame memory, `FRAME_REPLAY_WINDOW` and story pages keep meaning
   "turns" and don't change. A turn's beats are stored beside it in `worldState.turnBeats`
   (keyed by turn, capped with the same limit as `frameHistory`). The history route returns
   beats for per-beat paging.
2. **Outcome beats are published from the tool executor**, not parsed from the finished
   transcript. When a `roll_test` or `attack` result returns, the host builds the outcome beat
   with the same envelope parsing `resolutionsOf` uses and publishes `FRAME_BEAT_COMMITTED`. The
   committed turn's `beats[]` is the same list, so the live view and the reload view match.
   A failed roll whose RESIST offer depends on harm later in the turn holds its beat (and every
   beat after it, to keep index order) until that harm lands or the turn commits; held beats
   go out from the committed parse before `FRAME_TURN_FINISHED` (#988).
3. **A pause is a persisted turn state, not a held request.** When a turn reaches DECIDE, the
   host saves `worldState.pendingTurn = { turn, phase: "decide", awaiting, beats, toolResults }`,
   settles the ledger request as completed with the beats so far (the last carries `awaiting`),
   and releases the session lock. `POST /api/sessions/:id/frame/turn/decision`
   (`{ requestId, decisionId, choice }`) resumes it under the same ledger and lock rules. A
   reload reads `pendingTurn` and reopens the same panel. No connection is held open while the
   player thinks.
4. **Push and resist become DECIDE choices.** The decision route runs `push_roll` or
   `resist_consequence` as host tool calls on the paused turn, then NARRATE. The separate push
   route and `push.ts`'s rewrite of a committed frame are deleted once the decision route ships
   (greenfield, `CLAUDE.md`).
5. **Phases are separate port calls.** RESOLVE runs the tool loop with a phase prompt that asks
   for tool calls and no prose. NARRATE is a call with no tools that streams prose against the
   final results. This removes the prose/tool interleave that #726 patched. Each phase gets a
   span (`frame.phase`), extending the existing `frame:commit` span attribute.
6. **Stakes confirm intercepts RESOLVE's first roll, with no INTENT call.** The port offers every
   RESOLVE tool call to the host before it runs (`holdToolCall`). The executor holds the first
   `roll_test` or `attack` when all of these are true: the world has position and effect
   (`fitd.positionEffect`), the player's input was unstaked (free text, or a chip without
   stakes), the roller is a party member, the per-request policy matches the call's `position`
   (default `risky`), and every tool before it was a read-only lookup (`READ_ONLY_TOOLS` in
   `apps/web/src/server/frames/stakes.ts`). The policy `stakesConfirm` is one of three values:
   `"desperate"` holds desperate rolls, `"always"` holds any unstaked roll, and `"off"` never
   holds. A staked suggestion never pauses: clicking the button is the confirm. If a
   state-changing tool ran first, the roll goes ahead and the turn span records
   `frame.stakes_skipped=true`, because Rethink cannot undo that change. A held call never
   executes: there's no ledger row and the RNG doesn't move. RESOLVE stops after the step that
   held it. The turn saves `worldState.pendingTurn` with phase `"stakes"`, the call verbatim
   (`held`), and one stakes beat (`beatKind: "stakes"`, carrying the `stakes_confirm`
   `awaiting`), which goes out as `FRAME_STAKES_BEAT`. `frameTurn` doesn't advance. Roll runs
   `held` and the turn continues; Rethink clears the pause and commits nothing. No model call is
   added.

## Slices

| Slice | What ships | Player sees |
|---|---|---|
| S1 | Every roll becomes an outcome beat, published live and committed as `beats[]`; `turnBeats` storage; history route returns beats | Each roll's card as it happens, every roll in a multi-roll turn |
| S2 | RESOLVE and NARRATE as separate port calls with phase prompts and spans | Prose streams after the dice, never interleaved |
| S3 | `pendingTurn`, the decision route, push and resist as DECIDE; delete the push route | Push and resist inside the turn, surviving reload |
| S4 | Stakes confirm: RESOLVE's first unstaked roll held, behind the per-request `stakesConfirm` policy | Roll or Rethink before the dice |

Each slice is measured with `pnpm frame:drive` against the #873 baseline before the next one
starts. The client wiring (`BeatReel`, `DecisionPanel`) lands after KJ reviews the comps.
