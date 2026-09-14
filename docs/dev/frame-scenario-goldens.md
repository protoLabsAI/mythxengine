# Frame-path scenario goldens

The chat harness evaluates `/api/chat`. Normal play does not go through
`/api/chat` — it goes through `POST /api/sessions/:id/frame/turn`, which
calls `runFrameTurn`. Until now nothing exercised that path across more
than one turn, so "the harness passed" said nothing about the loop
players actually use.

`apps/web/src/server/frames/__tests__/scenario.golden.test.ts` plays a
scripted scenario end to end through the production executor and records
the result.

## What is real

Everything below the model. The SQLite database (a temp directory the
test owns and deletes), the shared tool registry, the skill gates, SDK
tool dispatch, frame projection, event publication, and persistence.

Only the model is synthetic, and the RNG seed is pinned, so the
transcript is reproducible. No credentials, no provider calls, no user
data, nothing that touches a saved game.

## What is recorded

Per turn: the `GameFrame` the executor returned, the session as persisted
afterwards, the frame history one line per beat, and the events published
in order. Timestamps, durations, generated frame ids and the session id
are normalized (`apps/web/src/server/frames/__tests__/helpers/scenario.ts`)
— nothing else is, because a golden that normalizes away the interesting
parts is a shape check that passes while the game misbehaves.

## The scenario

| Beat | Intent                 | What it covers                                                                         |
| ---- | ---------------------- | -------------------------------------------------------------------------------------- |
| 1    | Look around            | Prose-only turn; first frame and first history entry                                   |
| 2    | Attack                 | Gate refuses the mutation, model loads `combat-runner`, retries, HP drops 7 → 5        |
| 3    | Search                 | Loads `engine-flows`, gold 10 → 15, `GOLD_CHANGED` published                           |
| 4    | Pocket another handful | Assumes turn 3's skill is still loaded; refused, gold stays 15, no `CHARACTER_UPDATED` |

Beat 4 is the one worth reading twice. Skills do not survive the turn
that loaded them — frame memory replays prose, not skill bodies (#706) —
and the golden records the refusal, so a silent no-op cannot pass as a
successful turn.

## Working with it

A golden diff is not automatically a failure. It is the loop telling you
what your change did to a played turn. Read the diff, and if the new
behaviour is what you meant, update it deliberately:

```bash
pnpm --filter @mythxengine/web exec vitest run src/server/frames/__tests__/scenario.golden.test.ts -u
```

Alongside the golden, four facts are asserted directly — persisted HP and
gold, the refusal in beat 4, one history entry per beat, and the frame
counter — so a careless `-u` cannot quietly bless a broken loop.

## Still open

Deterministic isolation for seeded runs and rejecting zero-work engine
stress are **#709**. This scenario deliberately plays only turns that
complete; crash, retry, cancellation, and partial-effect recovery live in the
[frame request ledger suite](./frame-request-ledger.md).
