# Scene art settlement

Issue #737 closes residual pending-slot failures after #731 and builds on #755's
snapshot-safe frame push. Narration and actions continue independently of art.

## Restart-safe push

Stored `pending` does not prove that generation survived a restart. Frame-history
reads and push responses now share `withoutPendingArt` from `lib/frame-art.ts`:
pending is served as none, ready art remains intact. The push uses the latest
committed frame and sanitizes only the response, leaving persisted pending slots
available for a generation that is still running to settle. The page keeps art
it already received when a same-frame push carries a sanitized empty slot, and
applies any outcome event that arrived before the response.

## Scoped failure threshold

One failed image no longer stops every session. Two consecutive failed/no-image
outcomes within five minutes open a five-minute cooldown **only for that
session**. A successful image clears its failure count immediately. Failure
entries expire on subsequent requests, so unrelated sessions and isolated
transient failures continue generating. This is a retry threshold, not a claim
that every failure proves the provider unreachable. It does not classify errors
by server message text or expose provider diagnostics to the player.

A request marked pending before another location opens the cooldown checks it
again in `start()`, after storage commits and before invoking the provider. It
settles directly to none without another doomed provider call. A request may
still join a genuinely running generation for its location.

The in-flight location claim is released **before** awaiting outcome storage.
A new frame arriving during that write starts its own request rather than
joining a completed waiter list. Storage continues using optimistic mutation,
so outcomes cannot overwrite subsequent gameplay state.

## Missed-outcome safety net

`lib/frame-art.ts` defines the 45-second detached server generation bound and a
60-second page safety deadline. The page records the first observation of each
pending frame in live/history state and retains that deadline across history
hydration and pushes. If no usable outcome arrives, its slot becomes none; later
ready events still restore the image by frame id. Timers are canceled when no
pending slots remain or the page unmounts. Narration and action controls do not
wait for these timers.

The page safety net covers storage errors after generation and WebSocket events
lost during reconnection. It does not invent a stored success or claim to cancel
a provider job; a later projection can use art that reached world media. Browser
suspension can delay a timer until the page resumes.

## Image beats (#1291)

A turn's `show_picture` adds an image beat with id `<frame id>-picture`. Its
picture settles under that id: the same FRAME_IMAGE_READY /
FRAME_IMAGE_UNAVAILABLE events, written onto the stored beat (in `turnBeats`
or a paused turn's `pendingTurn.beats`) and read back as none by
`withoutPendingArt`. The beat's scene slot is the turn's scene, so it settles
with the narration beat's id (`<frame id>`), never with the picture's. The
page waits on the two ids separately, each with its own deadline. A decision
answered on a paused turn keeps a picture that settled while its tool ran;
the answer's write never puts `pending` back.

## Validation

Focused tests use isolated SQLite and a fake generator; no image provider is
called. They pin response-only pending sanitization, concurrent push/art updates,
two-failure and session-scoped cooldown, queued-request rechecking, recovery,
and in-flight release during a deliberately paused outcome write. Page tests
cover missing outcomes, unchanged action availability, late ready events,
retained deadlines during delayed history, and both previously displayed and
newly received art on a push response.

Run under Node 22 after frozen install and package builds:

```bash
pnpm --filter @mythxengine/web exec vitest run \
  src/server/frames/__tests__/scene-art.test.ts \
  src/server/frames/__tests__/push.test.ts \
  'src/app/(frontend)/frame/[sessionId]/__tests__/page.test.tsx'
```

General provider job lifecycle and persistent scheduling remain #748's scope.
