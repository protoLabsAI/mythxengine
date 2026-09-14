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

`apps/web/src/server/frames/memory.ts` owns the frame half. It has no
Next import: the window plan, the transcript and the pass itself
(`compactFrameMemory`) run on any host. The one Next-specific piece,
running a pass after the response with `after()`, is
`apps/web/src/server/frames/schedule-memory.ts`, and only the frame turn
route imports it. Summarizing, storing and reading pages are shared with
chat play.

**Window.** Committed frames group into pages of `FRAME_PAGE_SIZE` (8)
turns, aligned on the turn number — turns 1–8, 9–16, … — and split
where the act changes, so a page never folds two acts together. Each
committed frame carries the `actNumber` it was played in; the executor
opens act 1 on first play, the way the chat client does on mount.

Opening the act is best effort, like every other act read on the GM-turn
path. If act storage fails, the turn still runs and commits, the error
is logged, and the frame goes unstamped. An unstamped frame belongs to
no window, so memory loses that one beat and nothing else.

**Seal.** A window is sealed once no later frame can join it: a stamped
frame has committed after its last beat (that frame is in a later page
or a later act), or any frame has committed past the window's turns.
From then on its beats cannot change (a push only ever edits the live
frame). An unstamped frame does not count as a later frame inside the
window's turns, because the stamped frame after it could still join the
window; sealing on it would page the window early and then again, under
a new key. Because `FRAME_PAGE_SIZE ≤ FRAME_REPLAY_WINDOW`, every window
seals before its oldest beat leaves the replay:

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

**Give up.** A window gets `FRAME_PAGE_MAX_ATTEMPTS` (3) summarizer
attempts, the first included. `story_pages.attempts` counts them: 1 when
the row is reserved, +1 per reclaim. Past the cap, `claimFramePage`
declines the window and the pass skips it. The row stays `failed` and is
never retried automatically, and the pass that gave up logs
`[frame-memory] giving up on page N (turns a–b) …`. If the worker running
the last attempt died, the next claim settles its row as `failed` and
logs that instead. The count is on the row, so it holds across restarts.
A given-up window's beats reach the GM only while they are in the
replay. A summary that always fails (a refusal, or JSON cut off at the
400-token output cap) therefore costs three calls in all, not one per
turn for the rest of the session.

### Ownership

| Concern                   | Owner                                                                      |
| ------------------------- | -------------------------------------------------------------------------- |
| Whether a pass runs       | Frame turn route, only after a turn commits (`scheduleFrameMemory`)        |
| Running it detached       | `schedule-memory.ts`: `after()` from `next/server`; failures only logged   |
| Which windows, which keys | `sealedFrameWindows` — pure, from persisted frame history                  |
| Paying for a window once  | `claimFramePage` + unique index on `(session_id, trigger_turn_id)`         |
| Giving up on a window     | `FRAME_PAGE_MAX_ATTEMPTS`, counted in `story_pages.attempts`               |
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
  retried by the next pass, up to three attempts per window. A pass makes
  at most two summarizer calls, tries unattempted windows before retries,
  and stops at the first failure — a failing summarizer costs one call
  per turn, one bad window cannot hold back the ones after it, and a
  window that always fails is given up after its third attempt.
- **Act storage failure during a turn.** The turn commits anyway, with an
  unstamped frame. That beat is left out of its page; the rest of the
  window, and every later window, pages as usual.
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
  share per beat after the separators, 400 output tokens.
- Prompt: the newest 16 complete pages (about 128 turns). Older pages stay
  in `story_pages` but leave the prompt.
- Inference: at most two summarizer calls per committed turn; one per
  eight turns in steady play; at most three attempts per window.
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
  which model produced a frame. The executor imports only `memory.ts`,
  which has no Next import, so the port inherits no framework dependency
  from memory; `after()` stays in `schedule-memory.ts`, with the route.
- **Operation ledger.** Request identity and turn deduplication use the
  [frame request ledger](./frame-request-ledger.md). Page idempotency is keyed on the committed frame,
  not the request, so the two compose. The claim row is a narrow ledger
  of its own; if the ledger grows background operations, paging can
  become one without changing its keys.
- **#666 — native GM frames.** A native runtime that commits frames
  through the same route gets this with no further work. The summarizer
  resolves the `scene-framer` role through `getModel`; when a native
  runtime serves that role, the call belongs on the shared operation
  scheduler (#673) like any other inference.
- **A host without Next.** Call `compactFrameMemory(sessionId)` from
  `memory.ts` after a frame commits, in whatever background mechanism
  the host has.

## Limits

- Chat and frame memory are not converged. They share pages, the
  summarizer and prompt inputs; chat still replays the whole active act.
- Frame play has no act-break trigger of its own. Act transitions come
  from the acts close route today; frames honour them when they happen.
- Frames with no act (committed before act stamping, or while act
  storage was failing) are not paged.
- A window given up after three failed attempts is not retried
  automatically. Its beats survive only in the replay.
- Long-session model quality has not been measured live.

## Tests

No test calls a model. The GM and the summarizer are scripted
`MockLanguageModelV3` instances.

- `apps/web/src/server/frames/__tests__/memory.test.ts` — through the real
  turn route, executor, SQLite, prompt inputs and system-prompt builder:
  more than eight turns, with turn 1 reaching turn 10's GM only through
  its page; a restart that lost a pass; an act transition; a failed and
  then unusable summary retried in place; a summary that fails once and
  then lands; a summary that always fails, given up after three attempts
  and left alone across a restart; one pass with four windows due,
  covering the two-call cap, untried windows before retries, and the
  stop at the first failure; an act-storage failure that still commits
  the turn; retried requests and duplicate passes buying one summary.
  Also the window plan (including unstamped beats never moving,
  re-paging or delaying a window) and the transcript (separators
  budgeted, so the summarizer's cut never lands in the newest beat).
- `packages/storage/src/__tests__/story-page-manager.test.ts` — claim,
  decline, reclaim, dead-worker takeover, the attempt count and cap
  (including a dead worker's last attempt), the unique index, the schema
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
