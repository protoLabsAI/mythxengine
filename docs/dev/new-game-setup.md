# New-game setup

"Start Adventure" in the solo wizard (`/solo/new`) is several requests,
not one. Until all of them land there is no game to play, so the wizard
redirects into play only when every required one is confirmed. Before
this, a failed host token was ignored, a failed companion was only logged,
and the redirect told the player setup had worked when it hadn't.

Code: `apps/web/src/components/solo-wizard/setup.ts` (the operations and
their retry rules), `SetupFailureNotice.tsx` (the error state), and
`apps/web/src/app/(frontend)/solo/new/NewSoloClient.tsx` (the wizard
that runs them).

## Required and optional

| Operation | Request                                 | Required | Why                                                                      |
| --------- | --------------------------------------- | -------- | ------------------------------------------------------------------------ |
| session   | `POST /api/sessions`                    | Yes      | No session, no game.                                                     |
| character | `POST /api/sessions/:id/characters`     | Yes      | The player's character.                                                  |
| companion | `POST /api/sessions/:id/characters` × N | Yes      | The player chose them; a game without them is not the game they set up.  |
| token     | `POST /api/sessions/:id/token`          | Yes      | The host cookie. Without it this browser isn't the session's host.       |
| names     | `GET /api/worlds/:id/name-suggestions`  | No       | A blank name falls back to the class name.                               |
| cache     | `sessionStorage` display name           | No       | A display cache for the legacy chat surface; storage can be unavailable. |

Required operations run in that order and stop at the first that is not
confirmed. **Confirmed** means 2xx _and_ a body naming what was asked
for — the same session id, the same character id, `{ ok: true }` with the
same player id. A 2xx that doesn't is treated as `malformed`, not success.

## Retrying without duplicates

An attempt picks every id before it sends anything: the session id and
one character id per character. `POST /api/sessions` already took a
client id; `POST /api/sessions/:id/characters` now takes an optional
`characterId` too, and both answer **409** when the id is taken. Creation
is exclusive, the same rule `create()` follows since
[session revisions](./session-revisions.md).

That makes a retry a replay:

- A confirmed operation is skipped.
- An operation whose outcome is unknown — no response, a 5xx, a malformed
  reply — is re-sent with the same id. If the first send landed, the
  server answers 409, and a 409 for an id _this attempt already sent_
  counts as confirmed. A 409 on a first send is still a conflict.
- The token is idempotent (it re-mints a cookie), so it is simply re-sent.

Characters are sent one at a time. The characters route read-modify-writes
the session, and concurrent creates would race.

The wizard writes the resolved names back into its own fields before
sending — generated names included — so "Try again" replays the names it
tried rather than asking for new ones.

## One game per press

"Start Adventure" locks on the first press and unlocks only when setup
fails, so **Try again** can run. A ref guard covers a second press that
lands before React re-renders the button as disabled.

Success doesn't unlock it. `router.push` returns before the play page is
ready, and until then the wizard stays on screen. `/frame/[id]` has no
loading state, and Next dev compiles it on its first visit. Re-enabling
the button then would let a slow double-click, or any press while the
page compiles, build a second complete game. So the wizard stays on
"Starting..." until the play page replaces it.

## When an attempt is abandoned

A retry resumes only the **same plan**: same world, names, classes,
companions and playstyles. Changing any of them after a failure makes it a
different game, so the next "Start Adventure" discards the unfinished one
(`DELETE /api/sessions/:id`) and starts a new attempt with new ids.

Leaving the wizard mid-setup aborts the in-flight request, never
redirects, and discards the unfinished game the same way. The delete is
`keepalive` so it outlives the page. A finished attempt is cleared before
the redirect, so a successful setup is never discarded.

If a later step answers 404, the session this attempt built is gone
(deleted elsewhere). Nothing it confirmed can be trusted, so the failure is
`session-lost` and the next retry starts fresh.

## The error state

The notice says which step failed, why in one fixed category, what is
already saved, and offers **Try again**. The player's choices stay in the
wizard. Categories: `network` (no response), `server` (5xx), `rejected`
(4xx), `malformed`, `session-lost` and `unexpected` (a fault in the wizard
itself). A failed companion also offers leaving them out of the party —
which counts as changed choices, so it starts a fresh game.

It sits above the footer, outside the scrolling step body: on the party
step the player has usually scrolled down, and a notice at the top of the
list would appear off-screen while the button quietly reset. Dismissing it
keeps the attempt; the next "Start Adventure" still resumes.

The server's own error text is never shown. None of the copy mentions
quota or suggests that signing in again will help — the rule
[#671](https://github.com/protoLabsAI/mythxengine/issues/671) sets for
provider errors (see [Safe Provider Failures](./provider-failures.md)),
and here neither would even be true: these are the app's own local routes.
A small diagnostic line (`companion · server · HTTP 500`) gives a safe
string to quote when reporting a problem.

## What this does not cover

- **Closing or reloading the tab mid-setup.** React doesn't unmount on
  unload, so nothing is discarded. The unfinished game stays in the
  session list.
- **A session create still in flight when abandoned.** The abort is
  client-side. If the delete reaches the server before the create, the
  delete misses (404) and the create lands afterwards.
- **A route change into play that hangs.** The wizard stays on
  "Starting..."; the game is complete and listed under Continue. A route
  change that _fails_ is not this case: Next falls back to a full page
  load.
- **Name suggestions.** They are optional here. Their request volume and
  cancellation belong to
  [#722](https://github.com/protoLabsAI/mythxengine/issues/722).

## Tests

- `apps/web/src/components/solo-wizard/__tests__/setup.test.ts` — every
  required operation's payload, response validation, resume, lost-response
  adoption, abort, discard, and the copy rules.
- `apps/web/src/app/(frontend)/solo/new/__tests__/NewSoloClient.setup.test.tsx`
  — the wizard end to end against a recording fake of the routes: token,
  malformed and companion failures, retry, changed choices, unmount,
  double submit, and a press after success while play loads.
- `apps/web/src/app/api/sessions/__tests__/setup-routes.test.ts` — the
  real route handlers on a temp SQLite database: exclusive creation, and
  whole attempts (including a lost response) landing through them.
