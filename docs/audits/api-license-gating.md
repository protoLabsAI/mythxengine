# API endpoint audit — license gating

> Audit date: 2026-05-04. Companion to [`license-system-spec.md`](../license-system-spec.md) §6 (gate inventory) and the server-gate primitive in `apps/web/src/lib/license/server.ts`.
>
> This doc classifies every route under `apps/web/src/app/api/` into one of five gating categories so the team can wire `requireLicense` (or skip it) consistently. Update this when routes are added or change shape.

## Categories

| Category              | Meaning                                                                                                                                                             | Server treatment                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **PUBLIC**            | Unauthenticated by design (Stripe webhooks, license issuance/resend, identity bootstrap). License header MUST NOT be required — adding it would break the contract. | No `requireLicense`. Already secured by other means (signature verification, IP rate-limiting, etc.). |
| **DEMO_OK**           | Core gameplay loop. Demo users need this to play any session at all. Locking these would make the demo unusable.                                                    | No `requireLicense`. Demo allowed in v1; per-session caps live client-side.                           |
| **PAID**              | A gate from §6 inventory. UI already shows an `UpsellTile`/`UpsellModal`; server enforcement is defense-in-depth.                                                   | Wrap with `requireLicense(req, "<gate_id>")`.                                                         |
| **PAID-on-LARGE-OPS** | Hybrid: cheap reads OK in demo, expensive writes paid. Currently zero routes here, but flagged as a future slot.                                                    | `requireLicense` on POST/PATCH/DELETE only.                                                           |
| **INTERNAL**          | Server-to-server (e.g. push send). Not callable from the client.                                                                                                    | No `requireLicense`. Different auth (shared secret, network ACL, etc.).                               |

## Gate IDs

From the §6 inventory plus one new gate added during this audit:

- `multiplayer` — paid, deferred (UI not yet shipped)
- `export_world_pack` — paid (endpoint TBD)
- `import_world_pack` — paid
- `generate_new_world` — paid
- `image_generation` — paid
- **`edit_world_content`** — paid. **NEW**, added 2026-05-04 to cover entity edits, world metadata edits, and world deletion. The decision was "demo can play and view bundled worlds as sourcebooks but cannot edit." The §6 inventory will be updated to include this gate.
- `second_session_in_bundled_world` — client-side cap, not API-gated
- `fifth_demo_session_total` — client-side cap, not API-gated

---

## Inventory

### License system itself (PUBLIC)

| Route                 | Methods | Notes                                                                                                                                                                                                                                  |
| --------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/license/issue`  | POST    | **PUBLIC.** Stripe Checkout webhook. Signature-verified via `stripe.webhooks.constructEvent`. Already gated on `payment_status` + idempotency. **Never add `requireLicense`** — the customer doesn't have a license yet at this point. |
| `/api/license/resend` | POST    | **PUBLIC.** Anti-enumeration design (always 200 ok:true). IP-rate-limited. **Never add `requireLicense`** — the use case is "I lost my license, send me a copy."                                                                       |

### Identity / session bootstrap (PUBLIC)

| Route                             | Methods | Notes                                                                                                                                       |
| --------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/session-identity`           | GET     | **PUBLIC.** Reads the `mythx-session` cookie and returns the decoded player identity. Required pre-auth so the client knows who it is.      |
| `/api/sessions/[sessionId]/token` | POST    | **PUBLIC.** Issues a session cookie for an existing in-session player. The token here is a multiplayer-session cookie, not a license token. |

### Internal (server-to-server)

| Route            | Methods | Notes                                                                                     |
| ---------------- | ------- | ----------------------------------------------------------------------------------------- |
| `/api/push/send` | POST    | **INTERNAL.** Server-to-server. Not callable from the client. Uses its own shared secret. |

### Core gameplay loop (DEMO_OK)

These power "the four bundled starter worlds work in demo." Locking them would defeat the demo.

| Route                                               | Methods     | Gate?                                                                                             |
| --------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------- |
| `/api/chat`                                         | POST        | DEMO_OK — main game-master streaming chat.                                                        |
| `/api/plain-chat`                                   | POST        | DEMO_OK — lightweight chat.                                                                       |
| `/api/decide`                                       | POST        | DEMO_OK — auto-mode AI decision.                                                                  |
| `/api/narrative`                                    | POST        | DEMO_OK — streaming narrative text.                                                               |
| ~~`/api/tools/execute`~~                            | —           | Deleted in #855: unauthenticated shared-tool execution, with no callers.                          |
| `/api/sessions`                                     | GET,POST    | DEMO_OK — session list + create. The `fifth_demo_session_total` cap is enforced client-side.      |
| `/api/sessions/create`                              | POST        | DEMO_OK — session create with join code.                                                          |
| `/api/sessions/join`                                | POST,DELETE | DEMO_OK — multiplayer-relevant; multiplayer is a separate gate (see PAID). For solo this is fine. |
| `/api/sessions/[sessionId]`                         | GET         | DEMO_OK — session read.                                                                           |
| `/api/sessions/[sessionId]/start`                   | POST        | DEMO_OK — start the game from lobby.                                                              |
| `/api/sessions/[sessionId]/ready`                   | POST        | DEMO_OK — toggle ready in lobby.                                                                  |
| `/api/sessions/[sessionId]/action`                  | POST        | DEMO_OK — submit a player action.                                                                 |
| `/api/sessions/[sessionId]/action-round`            | POST,GET    | DEMO_OK — coordinate action rounds.                                                               |
| `/api/sessions/[sessionId]/acts`                    | GET         | DEMO_OK — list acts.                                                                              |
| `/api/sessions/[sessionId]/acts/[number]`           | GET         | DEMO_OK — read an act.                                                                            |
| `/api/sessions/[sessionId]/acts/[number]/summarize` | POST        | DEMO_OK — AI act summary.                                                                         |
| `/api/sessions/[sessionId]/acts/active`             | GET,POST    | DEMO_OK — active act ops.                                                                         |
| `/api/sessions/[sessionId]/acts/active/close`       | POST        | DEMO_OK — close active act.                                                                       |
| `/api/sessions/[sessionId]/characters`              | GET,POST    | DEMO_OK — character CRUD.                                                                         |
| `/api/sessions/[sessionId]/claim-character`         | POST        | DEMO_OK — atomic create+claim.                                                                    |
| `/api/sessions/[sessionId]/chorus`                  | POST        | DEMO_OK — spectator reactions.                                                                    |
| `/api/sessions/[sessionId]/switch-control`          | GET,POST    | DEMO_OK — switch human/AI control.                                                                |
| `/api/sessions/[sessionId]/add-ai-player`           | POST        | DEMO_OK — add AI party member.                                                                    |
| `/api/sessions/[sessionId]/remove-player`           | POST        | DEMO_OK — host removes AI player.                                                                 |
| `/api/push/subscribe`                               | POST        | DEMO_OK — Web Push notifications opt-in.                                                          |
| `/api/push/unsubscribe`                             | DELETE      | DEMO_OK — opt-out.                                                                                |
| `/api/media/[sessionId]/[filename]`                 | GET         | DEMO_OK — serve session media (file storage).                                                     |
| `/api/media/world/[packId]/[filename]`              | GET         | DEMO_OK — serve world media.                                                                      |
| `/api/worlds`                                       | GET         | DEMO_OK — list worlds (read-only enumeration; needed to pick a starter).                          |
| `/api/worlds/[worldId]/manifest`                    | GET         | DEMO_OK — entity manifest.                                                                        |
| `/api/worlds/[worldId]/sessions`                    | GET         | DEMO_OK — list sessions in a world.                                                               |
| `/api/worlds/[worldId]/archetypes`                  | GET         | DEMO_OK — list archetypes (read).                                                                 |
| `/api/worlds/[worldId]/entities`                    | GET         | DEMO_OK — list entities (read).                                                                   |
| `/api/worlds/[worldId]/entities/[entityId]`         | GET         | DEMO_OK on GET — read individual entity. **PATCH/DELETE are PAID — see below.**                   |
| `/api/worlds/[worldId]/schema/[entityType]`         | GET         | DEMO_OK — Zod schema as JSON Schema.                                                              |
| `/api/worlds/[worldId]/name-suggestions`            | GET         | DEMO_OK — small LLM op, matches plain-chat precedent. **Decision: DEMO_OK.**                      |

### Paid (gate-mapped)

These map to gate IDs. Wire `requireLicense` with the matching gate ID. Demo can play and view bundled worlds as sourcebooks but cannot author content of any kind.

| Route                                        | Methods       | Gate ID              | Notes                                                                         |
| -------------------------------------------- | ------------- | -------------------- | ----------------------------------------------------------------------------- |
| `/api/worlds`                                | POST          | `generate_new_world` | World pack create — both "Generate" and "New Empty" forms count.              |
| `/api/worlds/import`                         | POST          | `import_world_pack`  | Upload a world pack JSON. GET (list pending) is DEMO_OK.                      |
| `/api/worlds/[worldId]/duplicate`            | POST          | `generate_new_world` | Forks a world pack — counts as creating a new one.                            |
| `/api/generate/start`                        | POST          | `generate_new_world` | Creates a `world_packs` row. First step of generation.                        |
| `/api/generate/run`                          | POST          | `generate_new_world` | Triggers the actual generation workflow. Expensive (LLM-heavy).               |
| `/api/chat/world-gen`                        | POST          | `generate_new_world` | World-gen-specific chat. Same gate as start/run.                              |
| `/api/worlds/[worldId]/entity-image`         | POST          | `image_generation`   | Generate entity image.                                                        |
| `/api/worlds/[worldId]/entity-image/upload`  | POST          | `image_generation`   | Upload entity image — same gate (treats imports as "image gen" tier for now). |
| `/api/worlds/[worldId]/entity-image/pending` | POST,DELETE   | `image_generation`   | Promote/discard staged images.                                                |
| `/api/worlds/[worldId]/entities/[entityId]`  | PATCH, DELETE | `edit_world_content` | Edit or delete an entity. GET stays DEMO_OK (sourcebook view).                |
| `/api/worlds/[worldId]/entities/create`      | POST          | `edit_world_content` | Add a new entity to an existing world.                                        |
| `/api/worlds/[worldId]/meta`                 | PATCH         | `edit_world_content` | Edit world name/tagline/aesthetic.                                            |
| `/api/worlds/[worldId]`                      | DELETE        | `edit_world_content` | Delete a world pack. Demo cannot delete bundled worlds.                       |

### Future routes (not in repo yet)

| Route                                       | Gate ID             | Notes                                                              |
| ------------------------------------------- | ------------------- | ------------------------------------------------------------------ |
| `/api/worlds/[worldId]/export` (or similar) | `export_world_pack` | Per spec §6 inventory. Not implemented yet.                        |
| `/api/multiplayer/lobby` (or relay)         | `multiplayer`       | Per spec §6 inventory. Multiplayer UI deferred per project memory. |

---

## Decisions (resolved 2026-05-04)

The five open questions from the original audit pass have been answered. Locking the answers here so future readers don't re-litigate:

1. **World authoring** — **PAID.** Demo cannot edit world content of any kind. The product framing is "demo can play and view the four bundled worlds as sourcebooks; paying unlocks creation and authoring." Implemented under a new `edit_world_content` gate.
2. **`/api/worlds` POST (empty world)** — **PAID** under `generate_new_world`. Creating a world is creating a world, regardless of whether the LLM was involved.
3. **`/api/worlds/[worldId]/name-suggestions`** — **DEMO_OK.** Small LLM op, matches the `chat` / `plain-chat` precedent.
4. **`/api/worlds/[worldId]` DELETE** — **PAID** under `edit_world_content` (cascades from #1). Demo cannot delete bundled worlds either.
5. **Multiplayer** — **PAID + deferred.** Multiplayer UI hasn't shipped yet, so there's nothing to gate. When it lands, `/api/sessions/join` + `/api/sessions/[sessionId]/start` will gate inside the handler when human-player count > 1.

---

## Wire-up plan

The implementation pattern is one-line per route:

```ts
import { requireLicense } from "@/lib/license/server";

export async function POST(req: NextRequest) {
  const gate = await requireLicense(req, "generate_new_world");
  if (!("payload" in gate)) return gate; // 402, fully filled in
  // ... existing handler logic
}
```

PR breakdown — execution order:

- **PR A — `edit_world_content` gate setup.** Adds the new gate ID to both unions (`ServerGateId` in `apps/web/src/lib/license/server.ts`, `GateId` in `apps/web/src/components/license/UpsellTile.tsx`) and a `GATE_COPY` entry. Lands first because the editing wire-up depends on it.
- **PR B — wire `generate_new_world`** on 6 routes: `/api/worlds POST`, `/api/worlds/import`, `/api/worlds/[worldId]/duplicate`, `/api/generate/start`, `/api/generate/run`, `/api/chat/world-gen`.
- **PR C — wire `image_generation`** on 3 entity-image routes: `/api/worlds/[worldId]/entity-image` (POST), `/api/worlds/[worldId]/entity-image/upload` (POST), `/api/worlds/[worldId]/entity-image/pending` (POST + DELETE).
- **PR D — wire `edit_world_content`** on 4 routes: `/api/worlds/[worldId]/entities/[entityId]` (PATCH + DELETE), `/api/worlds/[worldId]/entities/create` (POST), `/api/worlds/[worldId]/meta` (PATCH), `/api/worlds/[worldId]` (DELETE). Depends on PR A.
- **PR E** (deferred) — `export_world_pack` once an export endpoint is built.
- **PR F** (deferred) — multiplayer once the UI ships.

Each PR also updates the matching client call sites to use `fetchWithLicense` (#347) instead of plain `fetch` so the header gets attached.
