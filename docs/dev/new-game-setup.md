# New-game setup

The solo wizard enters play only after the session, human character, every
selected companion and host token are confirmed. Name suggestions and the
sessionStorage display-name cache are optional. Required responses must be
successful JSON naming the exact requested ids; malformed success stops setup.

Implementation: `components/solo-wizard/setup.ts` owns the client plan and
attempt, `NewSoloClient.tsx` owns its mounted lifetime, and
`server/sessions/setup.ts` owns durable staging and publication. Character
construction and join-code generation are shared with the normal session APIs.

## Ownership, retries and publication

Each attempt chooses a session UUID, character UUIDs, and an independent owner
UUID. The owner travels in `x-mythx-setup-owner`, never in a URL, cookie, session
state or response body. SQLite stores its SHA-256 hash in `session_setups`.
The initial create includes `setupCharacters`, the immutable list of ids,
names, classes, control types and companion playstyles to be created.

| Operation                           | Owned behavior                                                                                                         |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `POST /api/sessions`                | Reserve an owner-scoped draft and its exact plan.                                                                      |
| `POST /api/sessions/:id/characters` | Stage one exact planned character.                                                                                     |
| `POST /api/sessions/:id/token`      | Verify all planned characters, mint the cookie, then atomically publish the complete session and mark setup completed. |
| `DELETE /api/sessions/:id/setup`    | Cancel only the owner's unfinished draft, or record cancellation before create arrives. Completed games survive.       |

Requests without the owner header retain the regular session/character/token
API contracts. Normal exclusive creation still answers 409 for a taken id.
A generic 409 **never** proves that this wizard owns a session or character.
Owned retries validate the owner and exact payload, then return the original
ids with 200. Changed payloads and foreign owners return 409 without adopting,
modifying or deleting anyone else's game.

Confirmed steps are skipped on retry. Unconfirmed requests replay the same ids
and owner. Resolved names are written back into wizard fields, so retry does
not request different suggestions. Changing a selection creates a new attempt
and cancels the old one. A 404 means that owned setup is no longer resumable.

Draft progress is durable but stays outside `sessions`: Continue shows a game
only after all selected characters and the host token are ready. Publication
and completion share a synchronous SQLite transaction with no awaited work.
Token signing happens first; ownership and cancellation are checked again in
the publication transaction. If cancellation wins while signing is pending,
no session or cookie response is returned. If publication wins, later cleanup
cannot delete the complete game, even when the token response was lost.

A regular API writer can claim the same session id while a draft is pending.
Publication then refuses the conflict; canceling the draft preserves that
unrelated session. A deleted completed game is never recreated by replay. A separate random
`worldState.soloSetupId` binds completed replay to the published incarnation,
so deleting and recreating the same session id cannot reuse the old authority.

## Leaving and delayed responses

Start Adventure holds a ref guard and stays disabled until setup fails or the
play route replaces the wizard. A late press while navigation is loading
cannot create another game.

Unmount aborts in-flight work and sends owner-scoped cancellation with
`keepalive`. Cancellation records a tombstone even if its create has not arrived,
so a delayed server create cannot leave an orphan. The runner checks abort after
fetch and JSON continuations; the wizard checks both controller and attempt
ownership immediately before navigation. A delivered response cannot pull the
player back into play after leaving.

Network delivery remains best effort. Closing/reloading a tab has no guaranteed
unload request; an undelivered cancellation can leave a draft ledger entry, but
never a partial Continue save. Cancellation tombstones are intentionally retained
without expiry so old requests cannot resurrect abandoned setup. Pending and
completed ledger records also persist; automatic retention is not implemented.
These records contain only synthetic/game setup data and owner hashes, not
provider credentials. The owner header is an operation-ownership boundary, not
an account authentication scheme for the existing local session API.

## Error interaction

Fixed reasons are `network`, `server`, `rejected`, `malformed`, `session-lost`
and `unexpected`. The notice names the failed step, shows confirmed **setup
progress**, retains choices and offers Try again. A failed companion can be
removed using the existing party controls. The notice sits above the footer,
outside the scrollable party body. It never displays server error text or
makes claims about accounts, credits or quota.

An uncertain create says "Setup is not confirmed yet", since losing its
response does not prove that nothing was stored. Confirmed progress explains
that the game appears in Continue only when setup finishes.

## Validation and human acceptance

Unit tests cover required payloads, malformed/failed responses, exact replay,
first-conflict retries, cancellation after final token JSON, duplicate presses
and late navigation. Real handlers use isolated SQLite tests for owner mismatch,
changed plans, partial-save visibility, cancellation-before-create across DB
reopening, cancellation during signing, foreign session preservation and lost
completion response. Regular API behavior remains covered separately.

The real browser harness uses Chromium, actual wizard controls and actual Next
setup routes against a new temporary database. Only world, config and other
non-session APIs are mocked; external requests and WebSockets are blocked.
It records the first submitted API bodies and owner, tests failure/retry through
the real storage, and navigates Home before a delayed create reaches the server.

```bash
# Node 22, after frozen dependency install and package builds
pnpm --filter @mythxengine/web setup:regression
# Optional installed Chromium binary; fresh isolated browser context only:
CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' \
  pnpm --filter @mythxengine/web setup:regression
```

The harness launches/stops its own loopback Next process with temporary data and
no inherited provider configuration. On failure it retains a temporary Next log;
on success it removes its temporary database. It does not invoke a model or open
normal profiles. Automated coverage does not clear #714's **human UX gate**:
review setup/error copy, notice placement on short screens, retained choices,
companion removal, and late navigation behavior in the actual product. Keep
PR #733 draft until that review is complete. Native-provider gates are unchanged.
