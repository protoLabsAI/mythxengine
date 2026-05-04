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

## Gate IDs from §6 (recap)

`multiplayer`, `export_world_pack`, `import_world_pack`, `generate_new_world`, `image_generation`, `second_session_in_bundled_world` (client-side cap), `fifth_demo_session_total` (client-side cap).

The two `*_demo_session*` gates are session-count caps tracked client-side; they don't map to API routes.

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
| `/api/tools/execute`                                | POST,GET    | DEMO_OK — shared-tool execution from agents.                                                      |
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
| `/api/worlds/[worldId]`                             | DELETE      | DEMO_OK — delete user-created worlds (or PAID — see Open Questions below).                        |
| `/api/worlds/[worldId]/manifest`                    | GET         | DEMO_OK — entity manifest.                                                                        |
| `/api/worlds/[worldId]/sessions`                    | GET         | DEMO_OK — list sessions in a world.                                                               |
| `/api/worlds/[worldId]/archetypes`                  | GET         | DEMO_OK — list archetypes (read).                                                                 |
| `/api/worlds/[worldId]/entities`                    | GET         | DEMO_OK — list entities (read).                                                                   |
| `/api/worlds/[worldId]/entities/[entityId]`         | GET         | DEMO_OK on GET — read individual entity. **PATCH/DELETE — see PAID below.**                       |
| `/api/worlds/[worldId]/schema/[entityType]`         | GET         | DEMO_OK — Zod schema as JSON Schema.                                                              |

### Paid (gate-mapped)

These map directly to the §6 inventory. Wire `requireLicense` with the matching gate ID.

| Route                                        | Methods     | Gate ID              | Notes                                                                                         |
| -------------------------------------------- | ----------- | -------------------- | --------------------------------------------------------------------------------------------- |
| `/api/worlds`                                | POST        | `generate_new_world` | World pack create from generation. The "New Empty" flow may bypass this — see Open Questions. |
| `/api/worlds/import`                         | POST        | `import_world_pack`  | Upload a world pack JSON. GET (list pending) is DEMO_OK.                                      |
| `/api/worlds/[worldId]/duplicate`            | POST        | `generate_new_world` | Forks a world pack — counts as creating a new one.                                            |
| `/api/generate/start`                        | POST        | `generate_new_world` | Creates a `world_packs` row. First step of generation.                                        |
| `/api/generate/run`                          | POST        | `generate_new_world` | Triggers the actual generation workflow. Expensive (LLM-heavy).                               |
| `/api/chat/world-gen`                        | POST        | `generate_new_world` | World-gen-specific chat. Same gate as start/run.                                              |
| `/api/worlds/[worldId]/entity-image`         | POST        | `image_generation`   | Generate entity image.                                                                        |
| `/api/worlds/[worldId]/entity-image/upload`  | POST        | `image_generation`   | Upload entity image — same gate (treats imports as "image gen" tier for now).                 |
| `/api/worlds/[worldId]/entity-image/pending` | POST,DELETE | `image_generation`   | Promote/discard staged images.                                                                |
| `/api/worlds/[worldId]/name-suggestions`     | GET         | `image_generation`?  | LLM-generated names. **Open Question — small enough to be DEMO_OK?**                          |

### Paid-on-large-ops (hybrid, methods split)

| Route                                       | DEMO_OK methods | Paid methods  | Gate ID                                                                                                                                   |
| ------------------------------------------- | --------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/worlds/[worldId]/entities/[entityId]` | GET             | PATCH, DELETE | None of the existing gates fit cleanly. Likely `generate_new_world` (paid edits) or a new `edit_world_content` gate — **needs decision.** |
| `/api/worlds/[worldId]/entities/create`     | —               | POST          | Same — adding new entities is content authoring. **`generate_new_world`** is the closest fit.                                             |
| `/api/worlds/[worldId]/meta`                | —               | PATCH         | Editing world name/tagline/aesthetic. **Same authoring decision.**                                                                        |

### Future routes (not in repo yet)

| Route                                       | Gate ID             | Notes                                                              |
| ------------------------------------------- | ------------------- | ------------------------------------------------------------------ |
| `/api/worlds/[worldId]/export` (or similar) | `export_world_pack` | Per spec §6 inventory. Not implemented yet.                        |
| `/api/multiplayer/lobby` (or relay)         | `multiplayer`       | Per spec §6 inventory. Multiplayer UI deferred per project memory. |

---

## Open questions for product / engineering

1. **World authoring (entities, meta) — gated or free?** The §6 inventory only names `generate_new_world` (LLM generation), `import_world_pack`, `export_world_pack`. Manual entity edits aren't called out. Two reasonable answers:
   - **Free** — once you have a world (bundled or generated), editing it is just normal content authoring. UI affordances naturally segregate paid (Generate) vs free (Edit).
   - **Paid (under `generate_new_world`)** — anything that mutates a world pack counts as "creating new world". Stricter, but matches the spirit of "demo plays bundled content; paid creates content".

   Recommendation: **Free** for v1. Demo users can edit bundled worlds (they only have 4 starters, edits are constrained, doesn't undercut the value prop). Tighten later if abuse shows up.

2. **`/api/worlds` POST (create empty world)** — gated under `generate_new_world` or a new `create_empty_world` gate? STATUS.md flags this as an open product decision. Consistent with the recommendation above: probably free if it's a no-LLM "blank slate" flow.

3. **`/api/worlds/[worldId]/name-suggestions`** — uses LLM but trivially small. Could go either way. Recommendation: DEMO_OK (matches `chat` / `plain-chat` precedent for "small LLM ops on existing content").

4. **`/api/worlds/[worldId]` DELETE** — if world authoring is gated paid, deletion of paid-created worlds should also be paid. If authoring is free, this is DEMO_OK.

5. **Multiplayer** — once it ships, `/api/sessions/join` and `/api/sessions/[sessionId]/start` need a paid gate when the session has more than one human. The current routes can stay DEMO_OK; the gate fires inside the handler when human-player count > 1.

---

## Wire-up plan (for the next PR)

Once the questions above are answered, the implementation pattern is one-line per route:

```ts
import { requireLicense } from "@/lib/license/server";

export async function POST(req: NextRequest) {
  const gate = await requireLicense(req, "generate_new_world");
  if (!("payload" in gate)) return gate; // 402, fully filled in
  // ... existing handler logic
}
```

Suggested PR breakdown:

- **PR A** — wire `generate_new_world` on the 6 routes that match (assume free-authoring answer, so just the LLM-generation routes): `/api/worlds POST`, `/api/worlds/import`, `/api/worlds/[worldId]/duplicate`, `/api/generate/start`, `/api/generate/run`, `/api/chat/world-gen`.
- **PR B** — wire `image_generation` on the entity-image routes: `/api/worlds/[worldId]/entity-image` (POST), `/api/worlds/[worldId]/entity-image/upload` (POST), `/api/worlds/[worldId]/entity-image/pending` (POST + DELETE).
- **PR C** (deferred) — `import_world_pack` / `export_world_pack` once an export endpoint is added.
- **PR D** (deferred) — multiplayer once it ships.

Each PR should also update the matching client call sites to use `fetchWithLicense` instead of plain `fetch` so the header gets attached.
