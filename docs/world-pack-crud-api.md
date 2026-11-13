# World-Pack CRUD API

Reference for the HTTP surface that the world-browser UI uses to read,
mutate, and hydrate world-pack content. Stabilized in May 2026 across
PRs #277 / #280–#288 — this document captures the shipped state.

The CRUD surface is **strict** (greenfield, no legacy tolerance — see
`CLAUDE.md` principle #0). Invalid input → `400`, no exceptions. The
entity schemas (`@mythxengine/worlds`) are the single source of truth
for shape; any drift between generation pipeline and CRUD rejection is
a bug at the source, not a tolerance branch in the routes.

## Endpoint map

```text
/api/worlds
  GET                           List all packs
  POST                          Create empty pack

/api/worlds/[worldId]
  DELETE                        Delete pack (cascades media + sessions)

/api/worlds/[worldId]/duplicate
  POST                          Clone pack with new id + name

/api/worlds/[worldId]/manifest
  GET                           Flat type→ids map for cross-entity link resolution

/api/worlds/[worldId]/schema/[entityType]
  GET                           JSON Schema for the entity type (cached, immutable)

/api/worlds/[worldId]/entities?type=<plural>
  GET                           List entities of one type

/api/worlds/[worldId]/entities/create?type=<plural>
  POST                          Create stub entity (server slugifies name → id)

/api/worlds/[worldId]/entities/[entityId]?type=<plural>
  GET                           Read one entity, returns ETag header
  PATCH                         Update with optimistic concurrency (If-Match)
  DELETE                        Delete (refuses if inbound refs unless ?force=true)

/api/worlds/[worldId]/entity-image?type=<plural>&entityId=<id>
  POST                          Generate image (replaces same-role)

/api/worlds/[worldId]/entity-image/upload?type=<plural>&entityId=<id>
  POST   multipart/form-data    Upload PNG/JPEG/WebP (replaces same-role)
```

## Entity types

The world pack carries 10 entity types, all CRUD-able through the same
routes. The plural form is the URL key; the schema lives in
`@mythxengine/worlds`.

| Plural       | Image role | Notes                            |
| ------------ | ---------- | -------------------------------- |
| `archetypes` | portrait   | Playable classes                 |
| `locations`  | scene      | Wide composition (1024×640)      |
| `npcs`       | portrait   |                                  |
| `monsters`   | portrait   | Full-creature framing            |
| `items`      | icon       | Square low-res (512×512)         |
| `factions`   | banner     | Heraldic banner shape (1024×512) |
| `encounters` | —          | No canonical art role            |
| `conditions` | —          | No canonical art role            |
| `situations` | —          | Alexandrian node-based           |
| `arcs`       | —          | Story arcs grouping situations   |

The 6 image-bearing types are listed in `SUPPORTED_ENTITY_IMAGE_TYPES`
(derived from `ENTITY_IMAGE_CONFIG` in
`apps/web/src/lib/entity-image-gen.ts`); the route returns this list
in the `400` body when the caller asks for an image on a type without
art so the client can surface a helpful error.

## Optimistic concurrency

Every entity mutation goes through `compiled_version` — a monotonic
integer the SQLite `world_packs` row carries. Reads return it as an
`ETag: "<n>"` header; writes echo it back via `If-Match`. A mismatch
returns `412 Precondition Failed` instead of silently overwriting.

This was added (audit task #19) because the generation pipeline can
write the compiled blob asynchronously while the user has an entity
open in the editor. Without the version check, the editor's PATCH
would overwrite freshly-generated content.

```http
GET /api/worlds/.../entities/captain-ravens?type=npcs
< ETag: "3"
< { ... }

PATCH /api/worlds/.../entities/captain-ravens?type=npcs
> If-Match: "3"
> { ... }
< 200 OK   (compiled_version was 3, now 4)

# Concurrent write happens, version is now 5
PATCH /api/worlds/.../entities/captain-ravens?type=npcs
> If-Match: "3"
< 412 Precondition Failed
```

The status-gate runs in the same code path: if the pack is `status =
generating`, mutations get `409 Conflict` so they don't race with the
LangGraph workflow (`packages/agents/src/graph/`).

## Referential integrity

`DELETE /entities/[id]` scans the compiled pack for inbound references
(string-equality, depth-uncapped — entity ids are slugs/UUIDs so false
positives in prose are vanishingly rare). If any are found, the route
returns `409` with the list:

```http
DELETE /api/worlds/w1/entities/captain-ravens?type=npcs
< 409 Conflict
< {
<   "refs": [
<     { "refType": "locations", "refId": "harbor-district",
<       "paths": ["npcs[0]"] },
<     { "refType": "situations", "refId": "raven-hunt",
<       "paths": ["actors[0].entityId"] }
<   ]
< }
```

Pass `?force=true` to override — the entity drops, refs become dangling
strings (the consumer's problem). The UI surfaces a "force?" prompt
showing the affected paths so the user knows what they're orphaning.

## Schema endpoint

`GET /api/worlds/[worldId]/schema/[entityType]` reflects the canonical
Zod schema as JSON Schema draft 2020-12, inlined so `properties` and
`required` sit at the top level. Schemas are precomputed at module load
and served with `Cache-Control: public, max-age=3600, immutable` since
they only change on a deploy.

The `useEntitySchema` hook fetches this with a
`?v=<SCHEMA_RESPONSE_VERSION>` version param. The route ignores it, but
it is what keeps `immutable` safe: when the response shape changes,
bumping that constant moves the URL, so a browser or CDN entry cached
under the old version can never answer the new request.

`worldId` is part of the path for routing symmetry but ignored — schemas
are uniform per type across all packs. The endpoint exists so the
EntityEditor can drive its add-field flow, type-aware widget selection,
and inline validation hints without duplicating the schema definitions
client-side.

## Manifest endpoint

`GET /api/worlds/[worldId]/manifest` returns a flat type→ids map:

```json
{
  "manifest": {
    "archetypes": ["fighter", "scholar"],
    "locations": ["harbor-district"],
    "npcs": ["captain-ravens"],
    "monsters": [],
    "items": [],
    "encounters": ["the-fire"],
    "conditions": [],
    "factions": [],
    "situations": ["raven-hunt"],
    "arcs": []
  }
}
```

Used by `useWorldManifest()` for cross-entity link resolution — when
LocationPage renders `encounters: ["the-fire"]`, EntityLink consults
the manifest to know `the-fire` is a real encounter id and produces
a clickable link that jumps the WorldBrowser to that entity.

Empty buckets show as `[]` (not omitted) so the consumer doesn't need
to defend against missing keys.

## Image generation + upload

The two routes share the same world/entity gating, role-based
replacement, media-manifest behavior, and error shape. UI code can
swap between them without restructuring.

- **Generate** uses the image service set in Settings → Image Gen, else
  `IMAGE_API_URL` or `PIXELGEN_URL`; with none configured it returns 503
  `IMAGE_GEN_UNAVAILABLE`. 30s timeout. Returns
  `{ imageUrl, seed, prompt, role }` on success.
- **Upload** accepts `multipart/form-data` with a `file` field. PNG /
  JPEG / WebP only (SVG excluded — XSS surface). 8 MB cap. Returns
  `{ imageUrl, role, sizeBytes }` on success.

Both invoke `WorldMediaManager.replaceByRole()` to atomically save and select
new art. The manager serializes mutations across managers and local processes.
Every attempt gets a fresh UUID URL independent of provider seed. Replaced,
promoted, and discarded images retain their immutable bytes for saved frame
and chat URLs; only current/pending selections remain in the manifest. Normal
entity and archetype reads exclude previews and prefer accepted same-role images
over bundled defaults; see the [shared resolver policy](./accepted-world-images.md). See
[media storage concurrency and retention](./media-storage-concurrency.md).

### Error codes

`EntityImageGenError.code` is a stable discriminator:

| Code               | Status | Meaning                                             |
| ------------------ | ------ | --------------------------------------------------- |
| `UNSUPPORTED_TYPE` | 400    | Entity type doesn't have an image config            |
| `WORLD_NOT_FOUND`  | 404    | Pack id doesn't resolve                             |
| `WORLD_MALFORMED`  | 500    | Pack JSON parses but fails the minimal schema check |
| `ENTITY_NOT_FOUND` | 404    | Entity id missing in the pack's bucket              |
| `PIXELGEN_FAILED`  | 502    | Upstream image service returned non-OK or rejected  |
| `INVALID_UPLOAD`   | 400    | Uploaded file failed mime/size/empty validation     |

Routes branch on `code` rather than message text — message text is for
humans and shouldn't drive control flow.

## WorldMediaManager concurrency model

Per-pack in-process Promise-chain mutex (`withPackLock`). All
read-modify-write manifest operations serialize per pack so two
concurrent saves can't snapshot the same manifest, write back
independently, and lose each other's mutations. Different packs
proceed in parallel — the lock is per-pack, not global.

`replaceByRole(packId, entry, data)` is the canonical operation for
image upserts:

1. Write the new file first (a crash here leaves a stray file —
   hydration ignores files without manifest entries; no correctness
   loss).
2. Read manifest, identify removed entries (same id OR same
   `entityType + entityId + role` tuple).
3. Drop the removed entries, push the new one, write manifest.
4. Sweep the orphaned files — but skip any whose filename equals the
   new entry's filename (defends against UUID-slice or seed
   collisions producing identical filenames).

Single-process scope — adequate for the current Next.js server
topology. Multi-process deployments would need a file-system lock
(proper-lockfile or similar) layered on top.

## UI surface

The `WorldBrowser` component (`apps/web/src/components/world-browser/`)
is the read/write canvas:

- **TOC sidebar**: chapter list per entity type, entry list per chapter,
  search (per-type or "Search all types" cross-bucket).
- **Page area**: type-specific Sourcebook renderer per entity (10
  specialized pages — `ArchetypePage`, `LocationPage`, `NPCPage`,
  `MonsterPage`, `ItemPage`, `EncounterPage`, `ConditionPage`,
  `FactionPage`, `SituationPage`, `ArcPage`). Cross-entity refs render
  as clickable `EntityLink`s.
- **Action bar**: Image (generate / upload), Edit (modal), Delete
  (confirm + force-on-refs).
- **EntityEditor modal**: field-by-field JSON-schema-aware editor with
  null-typed-stub creation, dirty-state guard, add-field affordance,
  optimistic concurrency on save.

The `WorldsClient` page (`apps/web/src/app/(frontend)/worlds/`) hosts
the pack-level CRUD: create empty pack, duplicate, delete. Each card
has an overflow menu with the destructive actions behind a confirm
prompt that lists what will be cascaded.

## Audit history

The work landed across the following PRs (May 2026):

| PR   | What                                                              |
| ---- | ----------------------------------------------------------------- |
| #277 | World-pack-level CRUD: create / delete / duplicate                |
| #280 | Cross-entity reference links via manifest endpoint                |
| #281 | UI for pack-level CRUD (create / duplicate / delete)              |
| #282 | Specialized pages for Conditions, Factions, Situations, Arcs      |
| #283 | EntityEditor polish: null type-selector + dirty guard + add field |
| #284 | Global search across all entity types in WorldBrowser             |
| #285 | Optimistic concurrency via `compiled_version` + status gate       |
| #286 | Cleanup unused inline-editing scaffolding + Zod schema endpoint   |
| #287 | Image upload as a peer to entity-image generation                 |
| #278 | Unified entity-image generation for all 6 image-bearing types     |
| #288 | Atomic `replaceByRole` + per-pack manifest mutex                  |

The original audit identified 23 tasks; #24 (the race fix) was
deferred from #278's CodeRabbit review and shipped as #288. Final
state: **24/24 tasks done**, full QA regression pass against the live
API surface clean.
