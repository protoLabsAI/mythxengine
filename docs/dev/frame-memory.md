# Frame memory

A frame turn replays the last eight committed beats to the GM verbatim.
Until #710, anything older left the GM's context for good: a long
session forgot the choices the players had made, the leads still open
and what NPCs had given away. The long-term memory seam already existed
for chat play (story pages); frame play never fed it.

Now it does. Beats that age out of the replay become story pages, and
the GM reads them from the same "Story so far" slab chat play uses. This
page covers what enters each GM call, how the frame half of the seam
works, and how a future provider path reuses it.

## What enters each GM call

A frame turn (`POST /api/sessions/:id/frame/turn` → `runFrameTurn`)
makes one tool loop call and, only if that produced no prose, one
recovery call.

| Part                           | Source                                                                                                                               | Kind                             | Bound              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- | ------------------ |
| System, static half            | `buildSystemPromptParts` pinned slab: GM rules, templates, party roster                                                              | Instructions                     | Fixed              |
| System, state slab             | Session snapshot, world summary, companion states, pacing, turn-1 framing (`buildGMTurnPromptInputs` → `buildSystemPromptParts`)     | **Authoritative state**          | Rebuilt every turn |
| System, "Story so far" slab    | Complete story pages (`StoryPageManager.listCompleteForSession`)                                                                     | Narrative summary                | Newest 16 pages    |
| System, frame instruction      | `FRAME TURN MODE` rules plus "Current frame state": time, location id, clocks and their ids (`buildGameSnapshot`)                    | Instructions + authoritative now | Fixed              |
| Messages                       | The last `FRAME_REPLAY_WINDOW` (8) committed frames — player input, then narration plus `[resolution: …]` — then the player's intent | Narrative, verbatim              | 8 frames           |
| Tools                          | Phase allowlist (`getActiveTools`)                                                                                                   | —                                | —                  |
| Recovery call (no-prose turns) | Same system and tools; the messages plus the loop's own response messages plus a "write the beat" instruction; `toolChoice: none`    | —                                | One call           |

Story pages are written by a separate, detached call — the summarizer
(`summarizeStoryPage`, `scene-framer` role). It sees a fixed system
prompt and one window's transcript, at most 8,000 characters. No
session state and no world data enter it.

For comparison, `/api/chat` uses the same `buildGMTurnPromptInputs` and
the same pages, but its messages are the active act's whole UI message
history rather than a frame window.

## Authoritative state and narrative summary

**Authoritative** is the session: characters, HP, stress, conditions,
inventory, time, location, clocks, combat, relationships, leads. Tools
mutate it and it is rendered fresh into the state slab every turn.

**Narrative** is the frame replay and the story pages. Neither is kept
current: a replayed beat says what happened then, and a page is fixed
when it is written. The pages say so to the model — the "Story so far"
header tells the GM that where a page disagrees with the session
snapshot, the snapshot is authoritative — and the summarizer is told to
record story, not state: no HP, gold, dice, DCs or clock stages, which
the game tracks itself and a copy would let go stale. What a page keeps
is labelled so the GM can scan it: `Decision:`, `Lead:`, `NPC:`,
`Event:`.

## The seam

`apps/web/src/server/frames/memory.ts` owns the frame half. Summarizing,
storing and reading pages are shared with chat play.

**Window.** Committed frames group into pages of `FRAME_PAGE_SIZE` (8)
turns, aligned on the turn number — turns 1–8, 9–16, … — and split
where the act changes, so a page never folds two acts together. Each
committed frame carries the `actNumber` it was played in; the executor
opens act 1 on first play, the way the chat client does on mount.

**Seal.** A window is sealed once a later frame has committed. From then
on its beats cannot change (a push only ever edits the live frame).
Because `FRAME_PAGE_SIZE ≤ FRAME_REPLAY_WINDOW`, every window seals
before its oldest beat leaves the replay:

| Turn committed | Next turn replays | Pass does                          |
| -------------- | ----------------- | ---------------------------------- |
| 8              | 1–8               | Nothing — turn 8 is the live frame |
| 9              | 2–9               | Seals 1–8, writes page 1           |
| 10             | 3–10              | Nothing new                        |

Page 1 is written between turn 9's commit and turn 10's prompt — while
the player reads and chooses. If they act before the summarizer answers,
turn 10 goes without turn 1 for that one turn; turn 11 has it.

Sealing on the window's own last frame would buy a turn of slack, but
the live frame is the one beat that can still change: a push rewrites
its resolution today, and anything that revises the latest beat later
would do the same. A page is never regenerated, so it waits until its
beats are final. Pages and the replay overlap by up to seven beats for
a few turns; overlap costs a few hundred tokens, a gap costs the story.

**Claim.** A sealed window owns exactly one `story_pages` row, keyed by
the id of the frame that closes it (`trigger_turn_id`, unique per
session). `StoryPageManager.claimFramePage` reserves or declines in one
transaction.

**Retry.** A failed row is taken again, in place — same row, same page
number — by a later pass. So is a pending row older than five minutes,
whose worker died. The summarizer call is capped at two minutes, so a
live worker always settles before its row can be reclaimed, and a
superseded worker's late write is refused: `completePage` and `failPage`
check the row's claim token (`created_at`).

### Ownership

| Concern                   | Owner                                                                      |
| ------------------------- | -------------------------------------------------------------------------- |
| Whether a pass runs       | Frame turn route, only after a turn commits (`scheduleFrameMemory`)        |
| Running it detached       | `after()` from `next/server`; failures are logged, never surfaced          |
| Which windows, which keys | `sealedFrameWindows` — pure, from persisted frame history                  |
| Paying for a window once  | `claimFramePage` + unique index on `(session_id, trigger_turn_id)`         |
| The summary               | `summarizeStoryPage` in `apps/web/src/lib/story-page.ts`, shared with chat |
| Reading it back to the GM | `buildGMTurnPromptInputs` → history slab                                   |

### Duplicates, failures and restarts

- **Retried turn request.** The admission guard answers `FRAME_BUSY`
  while the turn runs and `FRAME_STALE` after it commits. Neither
  commits a frame, so neither schedules a pass.
- **Duplicate passes** (another process, a second trigger). The claim
  declines a window that is complete or being paged now. One inference
  per window.
- **Summarizer failure or unusable answer.** The row is marked failed and
  retried by the next pass. A pass makes at most two summarizer calls,
  tries unattempted windows before retries, and stops at the first
  failure — a failing summarizer costs one call per turn, and one bad
  window cannot hold back the ones after it.
- **Restart, or a pass that never ran.** Passes read only persisted
  state, so the next committed turn's pass catches up.

### Provenance

A frame page records its act, the inclusive frame turns it summarizes
(`first_frame_turn`, `last_frame_turn`) and the id of the frame that
closes its window (`trigger_turn_id`). The prompt heading shows the act
and turns — `**Page 3 — The Bell Tower** (Act 1, turns 17–24)` — and
`STORY_PAGE_READY` carries `frameTurns`. Chat pages leave all three
columns NULL, and the chat cadence counts only its own pages.

### Bounds

- Replay: 8 frames.
- A page: at most 8 frames in, 8,000 transcript characters with an even
  share per beat, 400 output tokens.
- Prompt: the newest 16 complete pages (about 128 turns). Older pages stay
  in `story_pages` but leave the prompt.
- Inference: at most two summarizer calls per committed turn; one per
  eight turns in steady play.
- History: frame history keeps 100 frames. Windows are aligned on turn
  numbers, so dropping old frames cannot shift a key; a window left
  unpaged for 92 turns loses the beats that fell off.

Unlike chat paging, frame paging does not pause during combat. Chat
pages raw, tool-heavy transcripts; frame pages summarize committed prose
beats, and combat's numbers already live in state. Deferring would leave
the start of a long fight in neither the replay nor a page.

## Reusing it from another provider path

- **#664 — GM-turn port.** The port extracted from the executor keeps the
  prompt assembly as it is: `buildGMTurnPromptInputs`,
  `buildSystemPromptParts` and a `FRAME_REPLAY_WINDOW` replay. The act
  stamp belongs to its commit step, and whatever commits the frame calls
  `scheduleFrameMemory` afterwards. Nothing in `memory.ts` depends on
  which model produced a frame.
- **#665 — operation ledger.** Request identity and turn deduplication
  belong to the ledger. Page idempotency is keyed on the committed frame,
  not the request, so the two compose. The claim row is a narrow ledger
  of its own; if the ledger grows background operations, paging can
  become one without changing its keys.
- **#666 — native GM frames.** A native runtime that commits frames
  through the same route gets this with no further work. The summarizer
  resolves the `scene-framer` role through `getModel`; when a native
  runtime serves that role, the call belongs on the shared operation
  scheduler (#673) like any other inference.
- **A host without Next.** Call `compactFrameMemory(sessionId)` after a
  frame commits, in whatever background mechanism the host has.

## Limits

- Chat and frame memory are not converged. They share pages, the
  summarizer and prompt inputs; chat still replays the whole active act.
- Frame play has no act-break trigger of its own. Act transitions come
  from the acts close route today; frames honour them when they happen.
- Frames committed before act stamping carry no act and are not paged.
- Long-session model quality has not been measured live.

## Tests

No test calls a model. The GM and the summarizer are scripted
`MockLanguageModelV3` instances.

- `apps/web/src/server/frames/__tests__/memory.test.ts` — through the real
  turn route, executor, SQLite, prompt inputs and system-prompt builder:
  more than eight turns, with turn 1 reaching turn 10's GM only through
  its page; a restart that lost a pass; an act transition; a failed and
  then unusable summary retried in place; retried requests and duplicate
  passes buying one summary. Also the window plan and the transcript.
- `packages/storage/src/__tests__/story-page-manager.test.ts` — claim,
  decline, reclaim, dead-worker takeover, the unique index, the schema
  upgrade.
- `apps/web/src/server/frames/__tests__/admission.test.ts` — one pass per
  committed turn, none for rejected, failed or invalid requests.
- `apps/web/src/server/gm-turn/__tests__/prompt-inputs.test.ts`,
  `apps/web/src/lib/__tests__/story-page.test.ts`,
  `packages/agents/src/__tests__/system-prompt.test.ts` — the page bound,
  provenance, the chat cadence, and the authority line.

```bash
pnpm --filter @mythxengine/web exec vitest run \
  src/server/frames/__tests__/memory.test.ts \
  src/server/frames/__tests__/admission.test.ts
pnpm --filter @mythxengine/storage exec vitest run src/__tests__/story-page-manager.test.ts
```
