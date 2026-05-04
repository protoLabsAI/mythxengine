# World-Gen Flow + Langfuse Tracing Audit

> **📸 SNAPSHOT — point-in-time findings, not a description of current
> state.** This doc captured the world-gen flow + Langfuse coverage as
> of the audit date. The "Gaps + recommendations" punch list at the
> bottom is **still valid + unimplemented** — none of the 10 gaps have
> been addressed since. Read this for the design discussion + as a
> remaining-work checklist; if you need to verify _current_ workflow
> behavior, read the code in `packages/agents/src/graph/world-gen-*.ts`
> directly.

> **Audit date:** 2026-05-01
> **Branch:** `docs/world-gen-tracing-audit`
> **Purpose:** Capture the full UI-to-delivery world-building spec and compare it against the bundled-pack regen script. Map current Langfuse coverage, surface gaps.

## Executive summary

- **UI flow and script flow share the workflow core.** Both `apps/web/src/app/(frontend)/generate/GeneratePageClient.tsx` and `scripts/generate-bundled-packs.ts` call `createWorldGenWorkflow().invoke(...)` with the same input shape (`campaignSeed`, `tier`, `packId`). Same StateGraph, same 11 nodes, same parallel waves, same assembly.
- **The real divergence is image bake.** Script bakes images via `generateWorldImagesTool.handler()` after the workflow completes (`scripts/generate-bundled-packs.ts:122-138`). UI does **not** — `/api/generate/run` returns as soon as `assembleWorldPack` writes the pack to SQLite. Every world the UI generates is text-only.
- **Langfuse coverage is partial.** 11 phase-named spans are emitted (`world-gen:seed`, `:archetypes`, `:monsters`, `:items`, `:encounters`, `:locations`, `:npcs`, `:narrative`, `:situations`, `:arcs`, `:factions`). All use `sessionId = packId` so they group by world. **They are not nested under a parent trace** — siblings, not a tree. Total run duration / cost requires aggregating by sessionId after the fact.
- **Image bake is untraced.** `generateWorldImagesTool` calls `pixelgen` over HTTP and writes to `WorldMediaManager`. No langfuse handler is wired in. Per-pack: ~50 image generations completely dark.
- **Retries are spans without context.** Seed generation does up to 3 attempts (`world-gen-nodes.ts:741` with `metadata: { attempt }`) but each retry creates a separate sibling span with no parent linking them to "this was the 2nd attempt of run X."
- **The Langfuse OTel processor is registered separately** at `apps/web/src/instrumentation.ts:1-30` via `@langfuse/otel`. The LangChain callbacks (per-node) and the OTel processor (process-level) coexist. Both export to the same Langfuse project; figure-out-overlap is a separate cleanup.

---

## UI flow — `/generate` end-to-end

### Component tree

| Layer       | File                                                          | Purpose                                    |
| ----------- | ------------------------------------------------------------- | ------------------------------------------ |
| Route       | `apps/web/src/app/(frontend)/generate/page.tsx`               | Server component, mounts the client        |
| Client      | `apps/web/src/app/(frontend)/generate/GeneratePageClient.tsx` | Stateful page, owns generation lifecycle   |
| Input       | `apps/web/src/components/generate/generate-input.tsx`         | Campaign-seed prompt input + tier selector |
| Suggestions | `apps/web/src/components/generate/suggestion-badges.tsx`      | Pre-canned seed prompts the user can click |
| Progress    | `apps/web/src/components/generate/generation-progress.tsx`    | Phase indicator, % progress, error display |

### Lifecycle

1. **User enters seed prompt + selects tier** (`generate-input.tsx`).
2. **Submit** → `handleGenerate(input)` at `GeneratePageClient.tsx:232`.
3. **POST `/api/generate/start`** at `GeneratePageClient.tsx:155` — body `{ campaignSeed, tier, settings }`. Server creates a `world_packs` row in SQLite, returns `{ packId }`.
4. **POST `/api/generate/run`** at `GeneratePageClient.tsx:105` — body `{ packId, campaignSeed, tier, settings }`. Server-side fire-and-forget; route returns 202 immediately.
5. **Progress subscription** — UI subscribes to a WebSocket / SSE channel keyed on `packId` to receive `WORLDGEN_PROGRESS` events emitted by the workflow nodes (via the `progressPublisher` registered in `run/route.ts`).
6. **Workflow runs in-process** in the API server (single Node process) — the LangGraph workflow + all 7 wave-1 + 3 wave-2 nodes execute, writes pack to SQLite via `worldPackManager.save()`.
7. **On completion**, the UI's progress channel sees `phase=complete, progress=100` plus the world's name + content counts.
8. **No image bake step.** Pack is text-only.
9. **No automatic redirect.** The generated pack is browsable via `/world/<worldId>` afterward.

### ASCII sequence

```text
User                  GeneratePageClient            /api/generate/start         /api/generate/run         LangGraph workflow         SQLite           EventBus
 │                          │                              │                          │                          │                       │                  │
 │ enter seed + submit      │                              │                          │                          │                       │                  │
 │─────────────────────────▶│                              │                          │                          │                       │                  │
 │                          │ POST /api/generate/start     │                          │                          │                       │                  │
 │                          │─────────────────────────────▶│                          │                          │                       │                  │
 │                          │                              │ createWorldStub(packId) ────────────────────────────────────────────────────▶│                  │
 │                          │                              │                          │                          │                       │                  │
 │                          │ ◀── { packId } ──────────────│                          │                          │                       │                  │
 │                          │                              │                          │                          │                       │                  │
 │                          │ POST /api/generate/run ──────────────────────────────────▶│                          │                       │                  │
 │                          │                              │                          │ workflow.invoke() ──────▶│                          │                  │
 │                          │ ◀── 202 Accepted ──────────────────────────────────────│                          │                          │                  │
 │                          │                              │                          │                          │ generateSeed             │                  │
 │  subscribe (WS/SSE)      │                              │                          │                          │ (1-3 LLM attempts)      │                  │
 │ ◀───────────────────────▶│                              │                          │                          │                          │ progress events ▶│
 │                          │                              │                          │                          │ wave1 (7 parallel) ─────▶│                  │
 │                          │                              │                          │                          │ wave1Complete            │                  │
 │                          │                              │                          │                          │ wave2 (3 parallel) ─────▶│                  │
 │                          │                              │                          │                          │ assembleWorldPack ──────▶│ (worldPack JSON)│
 │ ◀── progress 100% ───────│ (via WS)                     │                          │                          │ END                      │                  │
```

---

## API flow

| Route                                                                  | Method   | Purpose                                                                                                 | Response                         |
| ---------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `/api/generate/start` (`apps/web/src/app/api/generate/start/route.ts`) | POST     | Create `world_packs` row, return `packId`                                                               | `{ packId }`                     |
| `/api/generate/run` (`apps/web/src/app/api/generate/run/route.ts`)     | POST     | Fire-and-forget — invokes `workflow.invoke()` in background, registers progressPublisher for the packId | `202 { accepted: true, packId }` |
| `/api/worlds` (`apps/web/src/app/api/worlds/route.ts`)                 | GET      | List all worlds (used for /worlds index page)                                                           | `{ worlds: [...] }`              |
| `/api/worlds/[worldId]/entities?type=<type>`                           | GET      | Read entity records from compiled pack JSON, hydrate images from worldMedia (per PR #268)               | `{ entities, count }`            |
| `/api/worlds/[worldId]/sessions`                                       | GET/POST | List + create sessions tied to a world                                                                  | varies                           |
| `/api/worlds/[worldId]/meta`                                           | PATCH    | Edit world metadata (name/tagline) post-gen                                                             | `{ ok }`                         |
| `/api/worlds/[worldId]/archetypes`                                     | GET      | Separate consumer (character creation), hydrates flat `imageUrl`                                        | `{ archetypes }`                 |
| `/api/worlds/import`                                                   | POST     | Import a pre-built pack JSON                                                                            | varies                           |
| `/api/chat/world-gen`                                                  | POST     | Chat-driven world iteration (separate from the wizard)                                                  | streaming                        |

**Progress reporting**: `run/route.ts` registers a publisher with `registerProgressPublisher(packId, fn)` from `@mythxengine/agents`. The publisher emits over an internal event bus that the WS handler subscribes to and forwards to the client.

---

## LangGraph workflow nodes

`packages/agents/src/graph/world-gen-workflow.ts` defines the StateGraph. `packages/agents/src/graph/world-gen-nodes.ts` contains the node implementations.

| Node                 | File:line                                          | LLM calls                    | State writes        | Side effects                               | Langfuse span          |
| -------------------- | -------------------------------------------------- | ---------------------------- | ------------------- | ------------------------------------------ | ---------------------- |
| `generateSeed`       | `world-gen-nodes.ts:687` (start), `:741` (handler) | 1–3 (retry on parse failure) | `worldSeed`         | progress event @ 5%                        | `world-gen:seed`       |
| `generateArchetypes` | `:913`                                             | 1                            | `archetypes`        | progress event                             | `world-gen:archetypes` |
| `generateMonsters`   | `:999`                                             | 1                            | `monsters`          | progress event                             | `world-gen:monsters`   |
| `generateItems`      | `:1079`                                            | 1                            | `items`             | progress event                             | `world-gen:items`      |
| `generateEncounters` | `:1169`                                            | 1                            | `encounters`        | progress event                             | `world-gen:encounters` |
| `generateLocations`  | `:1254`                                            | 1                            | `locations`         | progress event                             | `world-gen:locations`  |
| `generateNPCs`       | `:1340`                                            | 1                            | `npcs`              | progress event                             | `world-gen:npcs`       |
| `generateNarrative`  | `:1431`                                            | 1                            | `narrativeGuidance` | progress event                             | `world-gen:narrative`  |
| `wave1Complete`      | (convergence node)                                 | 0                            | none                | progress event                             | none                   |
| `generateSituations` | `:1581`                                            | 1                            | `situations`        | progress event                             | `world-gen:situations` |
| `generateArcs`       | `:1680`                                            | 1                            | `arcs`              | progress event                             | `world-gen:arcs`       |
| `generateFactions`   | `:1789`                                            | 1                            | `factions`          | progress event                             | `world-gen:factions`   |
| `assembleWorldPack`  | `:1874` (meta), `:1919`                            | 0                            | `worldPack`         | `worldPackManager.save()`, progress @ 100% | none                   |

**Topology** (from the `.addNode` / `.addEdge` calls in `world-gen-workflow.ts:172-228`):

```text
START
  ↓
generateSeed (1-3 attempts)
  ↓ dispatchWave1Workers (Send API)
[7 parallel: archetypes, monsters, items, encounters, locations, npcs, narrative]
  ↓ all converge to wave1Complete
  ↓ dispatchWave2Workers (Send API)
[3 parallel: situations, arcs, factions]
  ↓ converge to assembleWorldPack
  ↓
END
```

---

## Image-bake flow (script-only today)

The bundled-pack regen script `scripts/generate-bundled-packs.ts:122-138` runs the bake **after** `workflow.invoke()` returns:

```ts
if (!options.skipImages) {
  const partialCtx = {
    worldPacks: new SqliteWorldPackManager(getDb(DB_PATH)),
    worldMedia: new WorldMediaManager(DATA_DIR),
    eventBus: nullEventBus,
    getRules: async () => ({ rules: {} }),
  };
  const bakeResult = await generateWorldImagesTool.handler(
    { packId: pack.id },
    partialCtx as Parameters<typeof generateWorldImagesTool.handler>[1]
  );
}
```

**This same step does NOT exist in `apps/web/src/app/api/generate/run/route.ts`.** The route's `runWorldGeneration` function ends at `worldPackManager.save()` from `assembleWorldPackNode` and emits the completion event. No image bake.

**Implication:** every world a user creates via the UI has empty `images` fields on every entity. Only worlds generated via `pnpm bundle:gen` have baked images. The world-browser image-hydration fix from PR #268 silently does nothing for UI-generated worlds.

To close this gap: lift the image-bake invocation from the script into `runWorldGeneration` in `run/route.ts`. The route already has access to a `ToolContext` (or can construct one — `apps/web/src/lib/sqlite-tool-context.ts:151` does this). Add a step after `assembleWorldPack` succeeds: call `generateWorldImagesTool.handler({ packId }, ctx)`, emit `worldgen:imagebake` progress events, then signal complete.

---

## UI flow vs script flow

| Step                      | UI (`/api/generate/run`)                                 | Script (`bundle:gen`)                                                                |
| ------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Validate input            | Zod schema (`run/route.ts`)                              | TS interface, no Zod                                                                 |
| API key check             | `ANTHROPIC_API_KEY` env required                         | Same — uses `process.env.OPENAI_API_KEY` for protolabs                               |
| LLM config loading        | Implicit via `getModelForRole`                           | `RPG_LLM_CONFIG=apps/web/llm-config.json` set explicitly before importing            |
| createWorldStub in db     | ✅ via `/api/generate/start`                             | Workflow's `assembleWorldPackNode` writes the pack on completion                     |
| Workflow invocation       | `createWorldGenWorkflow().invoke({ input })`             | `createWorldGenWorkflow().invoke({ input })` — same call                             |
| Progress reporting        | WebSocket via event bus                                  | Console logs only                                                                    |
| Pack saved to SQLite      | ✅ via `assembleWorldPackNode → worldPackManager.save()` | Same                                                                                 |
| Pack JSON written to disk | ❌                                                       | ✅ at `packages/mcp-server/bundled-packs/packs/<slug>.world.json` (for distribution) |
| **Image bake**            | ❌                                                       | ✅ `generateWorldImagesTool.handler` post-assembly                                   |
| Manifest stamping         | n/a                                                      | ✅ `manifest.generatedAt` updated                                                    |

**The single user-visible difference: images.** Everything else is structurally equivalent.

---

## Langfuse coverage today

### Helpers + setup

| File:line                              | What                                                                                                                                                                                                        |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/agents/src/langfuse.ts:9`    | `createLangfuseHandler({ name, sessionId, metadata })` returns a LangChain callback handler when `LANGFUSE_PUBLIC_KEY` + `LANGFUSE_SECRET_KEY` are set, else `null`.                                        |
| `apps/web/src/instrumentation.ts:1-30` | Next.js `instrumentation.ts` registers `@langfuse/otel`'s `LangfuseSpanProcessor` on a `NodeTracerProvider` when both env vars are present. Logs `[Langfuse] v5 OTel span processor registered` on success. |

### Call sites (in `world-gen-nodes.ts`)

11 LLM-call nodes wrap their model.invoke in a langfuse handler. Each uses:

- `name: "world-gen:<phase>"`
- `sessionId: packId`
- `metadata: { tier, count }` (or `{ tier, attempt }` for seed retries)

| Phase      | Span name              | File:line | Metadata            |
| ---------- | ---------------------- | --------- | ------------------- |
| Seed       | `world-gen:seed`       | `:741`    | `{ tier, attempt }` |
| Archetypes | `world-gen:archetypes` | `:913`    | `{ tier, count }`   |
| Monsters   | `world-gen:monsters`   | `:999`    | `{ tier, count }`   |
| Items      | `world-gen:items`      | `:1079`   | `{ tier, count }`   |
| Encounters | `world-gen:encounters` | `:1169`   | `{ tier, count }`   |
| Locations  | `world-gen:locations`  | `:1254`   | `{ tier, count }`   |
| NPCs       | `world-gen:npcs`       | `:1340`   | `{ tier, count }`   |
| Narrative  | `world-gen:narrative`  | `:1431`   | `{ tier }`          |
| Situations | `world-gen:situations` | `:1581`   | `{ tier, count }`   |
| Arcs       | `world-gen:arcs`       | `:1680`   | `{ tier, count }`   |
| Factions   | `world-gen:factions`   | `:1789`   | `{ tier, count }`   |

**Plus** the OTel span processor at `apps/web/src/instrumentation.ts` captures everything that emits OTel spans inside the Next.js process — including any spans LangChain emits at the framework level.

### What we get on Langfuse today

- Per-LLM-call traces grouped by `sessionId = packId` (filterable by world).
- LLM model + token usage + latency per span (LangChain handler captures these by default).
- Tier + count + (for seed) attempt visible as metadata.

---

## Gaps + recommendations

Ordered by leverage. S/M/L scope.

### 1. No parent trace per world build (M)

The 11 phase spans are siblings. There's no single trace that says "world build X took 3.7 minutes total, used N tokens, cost $Y."

**Fix:** wrap `runWorldGeneration` in `apps/web/src/app/api/generate/run/route.ts` (and the script's `generatePack`) in a top-level langfuse trace using either `langfuse.trace()` directly or an OTel root span. Pass a `traceId` through to each child handler so they nest. With `@langfuse/langchain`'s callback handler, this is `parent: trace` or use a shared `traceId` across handler invocations.

### 2. Image-bake is untraced (S)

`generateWorldImagesTool.handler` calls `pixelgen` over HTTP for every entity. Per-pack: 50–55 generations, completely dark in Langfuse today.

**Fix:** add a langfuse handler around the bake loop in `packages/tools/src/imagegen/generate-world-images.ts`. Span name `imagegen:<entityType>` per entity, or one `imagegen:bake` parent with per-entity child spans. Capture `{ entityType, entityId, role, prompt, generationTimeMs, seed }`.

### 3. Seed retries don't link to each other or to the parent (S, depends on #1)

When `generateSeed` retries, three separate `world-gen:seed` spans appear in Langfuse with no relationship indicator beyond the `attempt` metadata. Filtering "show me all multi-attempt runs" requires aggregating across siblings.

**Fix:** if we land #1, retries become children of the parent trace and the parent shows total attempts. Even without #1, we could pass a shared run-uuid in metadata so traces self-correlate.

### 4. UI doesn't bake images, divergence from script (M — fix the flow, then trace)

This is a flow gap, not a tracing gap, but it's the most user-visible divergence. Lift the image-bake invocation from `scripts/generate-bundled-packs.ts:122-138` into `apps/web/src/app/api/generate/run/route.ts` after `assembleWorldPack` succeeds. With #2 in place, the UI run will have full text + image traces.

### 5. No user / world / cost dimensions for filtering (S)

Current metadata: `{ tier, count, attempt }`. We can't filter "all generations of Port Miriam" or "all generations on `protolabs/fast`" or "all generations costing > $1." The `sessionId` is `packId` so we get per-world grouping, but model/provider/tier-mapping aren't in any span.

**Fix:** in `langfuse.ts:9`, accept additional metadata (`provider`, `model`, `tier`, `campaignSeedHash`). Threads through from `getModelForRole`'s tier-config resolution. The resolver already has these values; just propagate.

### 6. Cross-ref / fuzzy-match resolution untraced (M, low value)

Each wave node runs cross-reference resolution against the seed manifest after parsing the LLM output (`reassignIdsByPosition` + `resolveLocationRefs` etc.). Failures show up as "Dropped unresolvable ref" warnings. Currently console-only.

**Fix:** count `dropped_refs` per node, add to span metadata. Lets us track "Port Miriam regen dropped 5 refs, Aethelgard 0, Threshold Deep 3" over time.

### 7. Two parallel telemetry pipelines (M, cleanup)

`apps/web/src/instrumentation.ts` registers `@langfuse/otel`'s OTel processor at the process level. `world-gen-nodes.ts` uses `@langfuse/langchain`'s LangChain callback handler per node. Both export to Langfuse. Either:

- Drop the per-node LangChain handler if the OTel processor captures everything (simpler — one source of truth)
- Or keep both deliberately and document why

Worth investigating which approach gives richer data. LangChain handler captures LangChain-specific concepts (chain, prompt, completion); OTel captures the broader Next.js + node process.

### 8. No cost / token aggregation surfaced anywhere (S)

LangChain handler captures token usage per call, but we don't have a per-world-build "this generation used X input tokens, Y output tokens, Z dollars" summary.

**Fix:** post-completion, query langfuse API for the trace and emit a final `world-gen:summary` event with the totals to our UI's progress channel. Or just rely on Langfuse dashboards.

### 9. Validation + assembly not traced (S, low value)

`assembleWorldPackNode` does cross-reference validation and emits warnings for unresolvable refs. Those warnings don't surface in Langfuse.

**Fix:** create a `world-gen:assembly` span with metadata `{ unresolvableRefs, validationErrors }`. Lets us track validation health over time.

### 10. Per-world post-completion metrics (S)

A user-visible "this world took N min, used $X" summary could surface in the UI's `/world/<worldId>` page metadata, derived from Langfuse traces. Doesn't change the workflow — just exposes what's already there.

---

## Recommended sequence

**Phase 1 (highest leverage, smallest scope):**

- **#4 (close the image-bake divergence)** — biggest user-visible bug. Pure refactor of existing tool, ~2 hours. Once landed, UI worlds get visuals.
- **#2 (trace image-bake)** — follows naturally once the bake is in the run path.

**Phase 2 (observability tightening):**

- **#1 (parent trace)** — restructures all child spans into a single tree. Foundation for #3, #5, #8.
- **#5 (dimensions)** — provider/model/tier in span metadata enables real filtering.

**Phase 3 (polish):**

- **#7 (decide pipeline overlap)** — investigate OTel-vs-LangChain dual capture and consolidate.
- **#6, #9, #10** — incremental health metrics.

The headline finding: **the UI flow works — it just doesn't bake images.** Closing that one gap brings the UI to script-parity for what users actually see.
