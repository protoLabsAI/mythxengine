/**
 * World Generation Node Functions
 *
 * Each node is a direct LLM call without tool-calling overhead.
 * Workers receive context via LangGraph's Send API for parallel execution.
 */

import type { RunnableConfig } from "@langchain/core/runnables";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { withLLMSpan, recordLLMUsage } from "../telemetry.js";
import {
  parseSeedXML,
  parseArchetypesXML,
  parseMonstersXML,
  parseItemsXML,
  parseEncountersXML,
  parseLocationsXML,
  parseNPCsXML,
  parseNarrativeXML,
  parseSituationsXML,
  parseArcsXML,
  parseFactionsXML,
  resolveRef,
  resolveRefs,
} from "@mythxengine/tools";
import {
  WorldContentPackSchema,
  type WorldContentPack,
  type WorldMeta,
  type WorldSeed,
  type WorldArchetype,
  type WorldMonster,
  type WorldEncounter,
  type WorldLocation,
  type WorldNPC,
  type WorldFaction,
  type WorldSituation,
  type WorldArc,
} from "@mythxengine/worlds";
import { getRawPrompt, compileTemplate, PromptName } from "@mythxengine/prompts";
import { getModelForRole, getModelInfoForRole } from "../config/llm-config.js";
import {
  type WorldGenState,
  type WorkerContext,
  type Wave2WorkerContext,
  SEED_TARGETS,
} from "./world-gen-state.js";

// ============================================================================
// Progress Publishing
// ============================================================================

/**
 * Optional progress publisher callback
 * Set this from the API route to publish progress events
 */
export type ProgressPublisher = (
  packId: string,
  phase: string,
  progress: number,
  message: string,
  details?: Record<string, unknown>
) => Promise<void>;

/**
 * Per-packId publisher registry to handle concurrent requests safely.
 * Each workflow invocation registers its own publisher by packId.
 */
const progressPublishers = new Map<string, ProgressPublisher>();

/**
 * Register a progress publisher for a specific packId.
 * Use this instead of the old global setProgressPublisher.
 */
export function registerProgressPublisher(packId: string, publisher: ProgressPublisher): void {
  progressPublishers.set(packId, publisher);
}

/**
 * Unregister a progress publisher for a specific packId.
 * Call this when workflow completes or errors.
 */
export function unregisterProgressPublisher(packId: string): void {
  progressPublishers.delete(packId);
}

/**
 * @deprecated Use registerProgressPublisher instead for concurrent safety
 * Kept for backwards compatibility - sets publisher for all packIds
 */
export function setProgressPublisher(_publisher: ProgressPublisher | null): void {
  // For backwards compatibility, this is now a no-op
  // Use registerProgressPublisher(packId, publisher) instead
  console.warn(
    "[world-gen] setProgressPublisher is deprecated, use registerProgressPublisher(packId, publisher)"
  );
}

/**
 * Publish progress if publisher is configured for the given packId
 */
async function publishProgress(
  packId: string,
  phase: string,
  progress: number,
  message: string,
  details?: Record<string, unknown>
): Promise<void> {
  const publisher = progressPublishers.get(packId);
  if (publisher) {
    await publisher(packId, phase, progress, message, details);
  }
  console.log(`[world-gen] ${packId} - ${phase} (${progress}%): ${message}`);
}

// ============================================================================
// LLM Configuration
// ============================================================================

// All world-gen LLM calls share the same role config. Cache the model
// metadata so each phase node can stamp `gen_ai.request.model` /
// `gen_ai.system` on its Langfuse generation span (lets Langfuse
// compute cost from token counts).
const WORLD_GEN_MODEL_OPTS = { maxTokens: 16000 } as const;
const WORLD_GEN_MODEL_INFO = getModelInfoForRole("world-generator", WORLD_GEN_MODEL_OPTS);

function getModel(): BaseChatModel {
  return getModelForRole("world-generator", WORLD_GEN_MODEL_OPTS);
}

// ============================================================================
// ============================================================================
// Retry Helper
// ============================================================================

/**
 * Generate an array of items, retrying when the count is short of target.
 * Returns the largest attempt across retries — never silently accepts 1 of 5
 * but also never loses partial output to retry exhaustion.
 *
 * Threshold: at least `min(count, count - 1)` for count > 1, or 1 for count === 1.
 * Tolerates off-by-one (LLMs occasionally short by one) but rejects severe
 * under-generation.
 */
async function generateWithMinCount<T>(
  fn: () => Promise<T[]>,
  opts: { maxAttempts: number; delayMs: number; label: string; targetCount: number }
): Promise<T[]> {
  const minCount = opts.targetCount > 1 ? opts.targetCount - 1 : 1;
  let best: T[] = [];
  let lastError: unknown;

  for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
    try {
      const result = await fn();
      if (result.length >= minCount) {
        return result;
      }
      if (result.length > best.length) best = result;
      console.warn(
        `[${opts.label}] Attempt ${attempt}/${opts.maxAttempts}: got ${result.length}, target ${opts.targetCount} (min ${minCount})`
      );
    } catch (err) {
      lastError = err;
      console.warn(
        `[${opts.label}] Attempt ${attempt}/${opts.maxAttempts} failed:`,
        err instanceof Error ? err.message : String(err)
      );
    }
    if (attempt < opts.maxAttempts) {
      await new Promise((r) => setTimeout(r, opts.delayMs));
    }
  }

  if (best.length > 0) {
    console.warn(
      `[${opts.label}] Accepting best-effort partial: ${best.length} of ${opts.targetCount} target`
    );
    return best;
  }
  if (lastError) throw lastError;
  return [];
}

// ============================================================================
// Manifest Helpers
// ============================================================================

/**
 * Format a list of seed entries for prompt injection. Uses the canonical
 * `id` already assigned by the seed parser.
 *
 *   archetype:jockey — Jockey: The cockpit is the only place they feel safe
 *   archetype:wrench — Wrench: ...
 */
function formatSeedManifest(seeds: Array<{ id: string; name: string; concept?: string }>): string {
  if (seeds.length === 0) return "(none)";
  return seeds
    .map((s) => (s.concept ? `${s.id} — ${s.name}: ${s.concept}` : `${s.id} — ${s.name}`))
    .join("\n");
}

/**
 * Format just the IDs (for cross-reference manifests where the agent doesn't
 * need the full description, just the legal ID set).
 */
function formatIdList(seeds: Array<{ id: string }>): string {
  if (seeds.length === 0) return "(none)";
  return seeds.map((s) => s.id).join(", ");
}

/**
 * Reassign each entity's `id` from the manifest by position. The seed-allocated
 * IDs are canonical; the LLM's job is to flesh out the entity, not name it.
 *
 * If the LLM produced fewer entities than the manifest expected, the extras
 * in the manifest are dropped (we can't make up content). If it produced
 * more, the surplus are dropped (manifest is the contract).
 */
function reassignIdsByPosition<T extends { id: string }>(
  parsed: T[],
  manifest: Array<{ id: string }>
): T[] {
  const limit = Math.min(parsed.length, manifest.length);
  const result: T[] = [];
  for (let i = 0; i < limit; i++) {
    result.push({ ...parsed[i], id: manifest[i].id });
  }
  return result;
}

/**
 * Build a Set of canonical IDs from a list of seed entries. Used as
 * the "manifest" parameter to `resolveRefs` for cross-ref fix-up.
 */
function manifestIds(seeds: ReadonlyArray<{ id: string }>): ReadonlySet<string> {
  return new Set(seeds.map((s) => s.id));
}

/**
 * Resolve a single ref against a manifest with the same trace logging
 * the array helper provides. Returns null when the ref is unresolvable
 * so callers can drop the field. The plain `resolveRef` from
 * @mythxengine/tools is silent — this thin wrapper restores observability.
 */
function resolveSingleRef(
  value: string,
  manifest: ReadonlySet<string>,
  context: string
): string | null {
  const result = resolveRef(value, manifest);
  if (result.outcome === "fuzzy") {
    console.warn(`[${context}] Fuzzy-resolved ref: ${result.original}→${result.resolved}`);
  } else if (result.outcome === "missing") {
    console.warn(`[${context}] Dropped unresolvable ref: ${result.original}`);
  }
  return result.resolved;
}

/**
 * Patch cross-references on parsed entities against the seed manifest.
 *
 * Each entity has cross-refs to *other* domains (e.g. archetypes
 * reference items, locations reference NPCs and encounters). The
 * wave-1/wave-2 generators occasionally drift from the manifest IDs
 * in subtle ways — typos like `nanoite-repair-paste` instead of
 * `nanite-repair-paste`. `resolveRefs` does Levenshtein fuzzy match
 * (≤ 2) to fix these in place; truly missing refs are dropped.
 *
 * Each function below takes the parsed entity list and the relevant
 * domain manifests, and returns the patched list.
 */

function resolveArchetypeRefs(
  archetypes: WorldArchetype[],
  worldSeed: WorldSeed
): WorldArchetype[] {
  const itemMan = manifestIds(worldSeed.itemSeeds);
  return archetypes.map((a) => ({
    ...a,
    startingItems: resolveRefs(a.startingItems, itemMan, `archetype:${a.id}.startingItems`),
  }));
}

function resolveMonsterRefs(monsters: WorldMonster[], worldSeed: WorldSeed): WorldMonster[] {
  const itemMan = manifestIds(worldSeed.itemSeeds);
  return monsters.map((m) => ({
    ...m,
    loot: m.loot ? resolveRefs(m.loot, itemMan, `monster:${m.id}.loot`) : m.loot,
  }));
}

function resolveEncounterRefs(
  encounters: WorldEncounter[],
  worldSeed: WorldSeed
): WorldEncounter[] {
  const monsterMan = manifestIds(worldSeed.monsterSeeds);
  const npcMan = manifestIds(worldSeed.npcSeeds);
  return encounters.map((e) => {
    const next = { ...e };
    if (next.combat?.monsters) {
      const validMonsterIds = next.combat.monsters
        .map((spawn) => {
          const resolved = resolveSingleRef(
            spawn.monsterId,
            monsterMan,
            `encounter:${e.id}.combat.monsters`
          );
          return resolved ? { ...spawn, monsterId: resolved } : null;
        })
        .filter((s): s is NonNullable<typeof s> => s !== null);
      next.combat = { ...next.combat, monsters: validMonsterIds };
    }
    if (next.social?.npcIds) {
      next.social = {
        ...next.social,
        npcIds: resolveRefs(next.social.npcIds, npcMan, `encounter:${e.id}.social.npcIds`),
      };
    }
    return next;
  });
}

function resolveLocationRefs(locations: WorldLocation[], worldSeed: WorldSeed): WorldLocation[] {
  const locMan = manifestIds(worldSeed.locationSeeds);
  const npcMan = manifestIds(worldSeed.npcSeeds);
  const encMan = manifestIds(worldSeed.encounterSeeds);
  return locations.map((l) => {
    // Connections may be flat IDs or structured { to, travel, ... }.
    // Resolve each ID against the manifest, preserving travel narrative
    // when present. Drop entries whose target ID can't be resolved.
    const resolvedConnections: WorldLocation["connections"] = [];
    for (const conn of l.connections) {
      const rawId = typeof conn === "string" ? conn : conn.to;
      const single = resolveSingleRef(rawId, locMan, `location:${l.id}.connections`);
      if (!single) continue;
      if (typeof conn === "string") {
        resolvedConnections.push(single);
      } else {
        resolvedConnections.push({ ...conn, to: single });
      }
    }
    return {
      ...l,
      connections: resolvedConnections,
      encounters: resolveRefs(l.encounters, encMan, `location:${l.id}.encounters`),
      npcs: resolveRefs(l.npcs, npcMan, `location:${l.id}.npcs`),
    };
  });
}

function resolveNPCRefs(npcs: WorldNPC[], worldSeed: WorldSeed): WorldNPC[] {
  const locMan = manifestIds(worldSeed.locationSeeds);
  const npcMan = manifestIds(worldSeed.npcSeeds);
  return npcs.map((n) => {
    const next = { ...n };
    if (next.locations) {
      next.locations = resolveRefs(next.locations, locMan, `npc:${n.id}.locations`);
    }
    if (next.relationships) {
      const fixed: Record<string, string> = {};
      for (const [key, val] of Object.entries(next.relationships)) {
        const resolved = resolveSingleRef(key, npcMan, `npc:${n.id}.relationships`);
        if (resolved) fixed[resolved] = val;
      }
      next.relationships = Object.keys(fixed).length > 0 ? fixed : undefined;
    }
    return next;
  });
}

function resolveFactionRefs(factions: WorldFaction[], worldSeed: WorldSeed): WorldFaction[] {
  const locMan = manifestIds(worldSeed.locationSeeds);
  const npcMan = manifestIds(worldSeed.npcSeeds);
  const factionMan = manifestIds(worldSeed.factionSeeds);
  return factions.map((f) => {
    const next = { ...f };
    next.territory = resolveRefs(f.territory, locMan, `faction:${f.id}.territory`);
    next.keyMembers = resolveRefs(f.keyMembers, npcMan, `faction:${f.id}.keyMembers`);
    if (f.relationships) {
      // WorldFaction.relationships is required (z.record(...) not .optional()),
      // so we keep it as `{}` even when all entries are unresolvable.
      // (Compare WorldNPC.relationships, which is optional and can be undefined.)
      const fixed: WorldFaction["relationships"] = {};
      for (const [key, val] of Object.entries(f.relationships)) {
        const resolved = resolveSingleRef(key, factionMan, `faction:${f.id}.relationships`);
        if (resolved) fixed[resolved] = val;
      }
      next.relationships = fixed;
    }
    return next;
  });
}

function resolveSituationRefs(
  situations: WorldSituation[],
  worldSeed: WorldSeed
): WorldSituation[] {
  const locMan = manifestIds(worldSeed.locationSeeds);
  const npcMan = manifestIds(worldSeed.npcSeeds);
  const sitMan = manifestIds(worldSeed.situationSeeds);
  return situations.map((s) => {
    const next = { ...s };
    if (next.actors) {
      next.actors = next.actors
        .map((a) => {
          const resolved = resolveSingleRef(a.entityId, npcMan, `situation:${s.id}.actors`);
          return resolved ? { ...a, entityId: resolved } : null;
        })
        .filter((a): a is NonNullable<typeof a> => a !== null);
    }
    if (next.locations) {
      const locs = next.locations;
      next.locations = {
        primary: resolveRefs(locs.primary ?? [], locMan, `situation:${s.id}.locations.primary`),
        related: locs.related
          ? resolveRefs(locs.related, locMan, `situation:${s.id}.locations.related`)
          : locs.related,
        details: locs.details,
      };
    }
    // Outgoing leads point to other situations. Per LeadSchema, the
    // discovery.sourceId can be an NPC, location, or item ID — we
    // can't tell which from the schema alone, so leave it untouched
    // here (the prompt should keep it consistent already; if it
    // drifts, a separate per-domain pass would need to try multiple
    // manifests).
    if (next.outgoingLeads && next.outgoingLeads.length > 0) {
      next.outgoingLeads = next.outgoingLeads
        .map((lead) => {
          const resolved = resolveSingleRef(
            lead.targetSituationId,
            sitMan,
            `situation:${s.id}.outgoingLeads.targetSituationId`
          );
          return resolved ? { ...lead, targetSituationId: resolved } : null;
        })
        .filter((l): l is NonNullable<typeof l> => l !== null);
    }
    // entryPoints.directDiscovery may carry locationId / npcId — patch
    // those domain-typed fields against their manifests.
    if (next.entryPoints?.directDiscovery && next.entryPoints.directDiscovery.length > 0) {
      next.entryPoints = {
        ...next.entryPoints,
        directDiscovery: next.entryPoints.directDiscovery.map((d) => {
          const patched = { ...d };
          if (d.locationId) {
            const r = resolveSingleRef(
              d.locationId,
              locMan,
              `situation:${s.id}.entryPoints.directDiscovery.locationId`
            );
            patched.locationId = r ?? undefined;
          }
          if (d.npcId) {
            const r = resolveSingleRef(
              d.npcId,
              npcMan,
              `situation:${s.id}.entryPoints.directDiscovery.npcId`
            );
            patched.npcId = r ?? undefined;
          }
          return patched;
        }),
      };
    }
    return next;
  });
}

function resolveArcRefs(arcs: WorldArc[], worldSeed: WorldSeed): WorldArc[] {
  const sitMan = manifestIds(worldSeed.situationSeeds);
  return arcs.map((a) => {
    const next = { ...a };
    // Top-level situationIds — required field, the arc's defining membership
    next.situationIds = resolveRefs(a.situationIds, sitMan, `arc:${a.id}.situationIds`);

    if (next.structure) {
      const struct = next.structure;
      // climax & hub are optional. Drop them when unresolvable — leaving
      // the original would ship a dangling cross-reference.
      const climax = struct.climax
        ? (resolveSingleRef(struct.climax, sitMan, `arc:${a.id}.structure.climax`) ?? undefined)
        : undefined;
      const hub = struct.hub
        ? (resolveSingleRef(struct.hub, sitMan, `arc:${a.id}.structure.hub`) ?? undefined)
        : undefined;

      // entryPoints (situation IDs that begin the arc) — drop unresolvable
      const entryPoints = struct.entryPoints
        ? resolveRefs(struct.entryPoints, sitMan, `arc:${a.id}.structure.entryPoints`)
        : struct.entryPoints;

      // suggestedOrder — already handled, drop unresolvable
      const suggestedOrder = struct.suggestedOrder
        ? resolveRefs(struct.suggestedOrder, sitMan, `arc:${a.id}.structure.suggestedOrder`)
        : struct.suggestedOrder;

      // layers is keyed by situation ID — patch keys against the manifest
      let layers = struct.layers;
      if (layers) {
        const fixed: Record<string, number> = {};
        for (const [key, val] of Object.entries(layers)) {
          const r = resolveSingleRef(key, sitMan, `arc:${a.id}.structure.layers`);
          if (r) fixed[r] = val;
        }
        layers = Object.keys(fixed).length > 0 ? fixed : undefined;
      }

      next.structure = {
        ...struct,
        layers,
        entryPoints,
        climax,
        hub,
        suggestedOrder,
      };
    }
    return next;
  });
}

// ============================================================================
// Seed Generation Node
// ============================================================================

/**
 * Generate world seed - the foundation for all other content
 */
export async function generateSeedNode(
  state: WorldGenState,
  _config: RunnableConfig
): Promise<Partial<WorldGenState>> {
  const { campaignSeed, tier, packId } = state.input;

  await publishProgress(packId, "seed", 5, "Generating world foundation...");

  try {
    // Load and compile the world generator prompt for seed
    const template = await getRawPrompt(PromptName.WorldGenerator);
    const prompt = compileTemplate(template, {
      CAMPAIGN_SEED: campaignSeed,
      TIER: tier,
      CONTENT_TYPE: "seed",
      COUNT: 1,
      WORLD_NAME: "",
      WORLD_DESCRIPTION: "",
      TONE: "",
      THEMES: "",
      TECH_LEVEL: "",
      MAGIC_LEVEL: "",
      SUPERNATURAL_PRESENCE: "",
      LETHALITY: "",
    });

    // Tier-driven target counts for each domain. The seed step pre-allocates
    // names for ALL nine domains; the seed parser slugifies each name into a
    // canonical ID. Wave-1/Wave-2 generators receive the resulting ID manifest
    // and reference each other by canonical ID — no more uncoordinated invented
    // IDs across parallel generators.
    const targets = SEED_TARGETS[tier];

    const seedPrompt = `${prompt}

Generate a world seed for the following campaign concept:
"${campaignSeed}"

You must produce names + concepts for every entity that will exist in this world,
across all nine domains. Each domain has a target count below — produce EXACTLY
that many entries (don't be lazy, don't go over). Names must be unique within
each domain.

Target counts (tier: ${tier}):
- archetype_seeds: ${targets.archetypes}
- location_seeds: ${targets.locations}
- npc_seeds: ${targets.npcs}
- monster_seeds: ${targets.monsters}
- item_seeds: ${targets.items}
- encounter_seeds: ${targets.encounters}
- faction_seeds: ${targets.factions}
- situation_seeds: ${targets.situations}
- arc_seeds: ${targets.arcs}

Output ONLY valid XML in the <seed> format. No markdown, no explanation.
Do NOT include <id> tags inside seed entries — IDs are generated deterministically
from the names by the parser. Just emit <name> and <concept> (and any per-domain
extras shown below).

<seed>
  <id>world:your-world-id</id>
  <name>Creative name matching the campaign concept (NOT generic fantasy)</name>
  <tagline>One-line hook</tagline>
  <core_conflict>The central tension driving the world</core_conflict>

  <aesthetic>
    <visual_style>Description of the visual feel</visual_style>
    <tone>Emotional tone of the world</tone>
    <themes>
      <theme>Theme 1</theme>
      <theme>Theme 2</theme>
    </themes>
    <inspirations>
      <inspiration>Inspiration 1</inspiration>
      <inspiration>Inspiration 2</inspiration>
    </inspirations>
  </aesthetic>

  <settings>
    <lethality>low|medium|high|brutal</lethality>
    <magic_level>none|rare|common|high</magic_level>
    <technology_level>primitive|medieval|renaissance|industrial|modern|futuristic</technology_level>
    <supernatural_presence>subtle|common|pervasive</supernatural_presence>
  </settings>

  <archetype_seeds>
    <archetype>
      <name>Archetype Name</name>
      <concept>Brief concept</concept>
    </archetype>
  </archetype_seeds>

  <location_seeds>
    <location>
      <name>Location Name</name>
      <concept>Brief concept</concept>
    </location>
  </location_seeds>

  <npc_seeds>
    <npc>
      <name>NPC Full Name</name>
      <concept>Brief concept</concept>
    </npc>
  </npc_seeds>

  <monster_seeds>
    <monster>
      <name>Monster Name</name>
      <concept>Brief concept</concept>
      <threat>minion|standard|elite|boss</threat>
    </monster>
  </monster_seeds>

  <item_seeds>
    <item>
      <name>Item Name</name>
      <kind>weapon|armor|consumable|tool|treasure</kind>
    </item>
  </item_seeds>

  <encounter_seeds>
    <encounter>
      <name>Encounter Name</name>
      <concept>What happens, briefly</concept>
      <type>combat|social|exploration|puzzle</type>
    </encounter>
  </encounter_seeds>

  <faction_seeds>
    <faction>
      <name>Faction Name</name>
      <concept>Their identity and what they want</concept>
    </faction>
  </faction_seeds>

  <situation_seeds>
    <situation>
      <name>Situation Name</name>
      <concept>Brief concept</concept>
      <urgency>low|medium|high|critical</urgency>
    </situation>
  </situation_seeds>

  <arc_seeds>
    <arc>
      <name>Arc Name</name>
      <concept>Brief concept</concept>
      <structure>funnel|layer_cake|hub_spoke|chain|web</structure>
    </arc>
  </arc_seeds>
</seed>`;

    const worldSeed = await runSeedWithFeedback({
      basePrompt: seedPrompt,
      packId,
      tier,
      campaignSeed,
      targets,
      maxAttempts: 3,
      delayMs: 1500,
    });

    await publishProgress(packId, "seed", 15, "World foundation complete", {
      name: worldSeed.name,
      tagline: worldSeed.tagline,
    });

    return {
      worldSeed,
      phase: "wave1",
      progress: 15,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : "Unknown error";
    console.error("[generateSeedNode] Error:", errorMsg);
    await publishProgress(packId, "error", 0, `Seed generation failed: ${errorMsg}`);
    return {
      phase: "error",
      error: errorMsg,
    };
  }
}

/**
 * Run the seed LLM call with feedback-driven retries.
 *
 * On parse error or count shortfall, append the failure reason to the
 * next attempt's prompt and retry. Returns the first successful seed
 * with both:
 *   1. all 9 seed lists meeting their target count (off-by-one tolerance), and
 *   2. valid Zod-parseable XML.
 *
 * Throws on exhaustion with the last error.
 */
async function runSeedWithFeedback(opts: {
  basePrompt: string;
  packId: string;
  tier: "small" | "medium" | "large";
  campaignSeed: string;
  targets: (typeof SEED_TARGETS)[keyof typeof SEED_TARGETS];
  maxAttempts: number;
  delayMs: number;
}): Promise<WorldSeed> {
  let feedback = "";
  let lastError: unknown;

  for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
    const promptForAttempt = feedback
      ? `${opts.basePrompt}\n\n## CORRECTION REQUIRED\nYour previous attempt had this problem:\n${feedback}\n\nFix it and re-emit the FULL <seed>...</seed> XML. Do not output anything else.`
      : opts.basePrompt;

    // Step 1: invoke the model. Failures here are upstream (timeout,
    // rate limit, auth) — they are NOT XML correction signals and must
    // not be turned into "fix your XML" feedback for the next attempt.
    let content: string;
    try {
      const model = getModel();
      content = await withLLMSpan(
        "world-gen:seed",
        { phase: "seed", tier: opts.tier, attempt },
        async (span) => {
          const response = await model.invoke([{ role: "user", content: promptForAttempt }]);
          recordLLMUsage(
            span,
            response,
            WORLD_GEN_MODEL_INFO.modelName,
            WORLD_GEN_MODEL_INFO.provider
          );
          return typeof response.content === "string"
            ? response.content
            : JSON.stringify(response.content);
        }
      );
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[generateSeedNode] Attempt ${attempt}/${opts.maxAttempts} provider error: ${errMsg}`
      );
      // Reset feedback — the previous attempt's correction (if any)
      // wasn't the cause of this failure; don't carry it forward.
      feedback = "";
      if (attempt < opts.maxAttempts) {
        await new Promise((r) => setTimeout(r, opts.delayMs));
      }
      continue;
    }

    // Step 2: parse + validate. Failures here ARE correction signals
    // and become the next attempt's feedback block.
    try {
      const worldSeed = parseSeedXML(content, opts.campaignSeed);

      // Validate counts. Tier targets are guidance for the seed prompt,
      // not a hard cap — if the model produces MORE than the target
      // (e.g. tier-small wants 8 monsters, model emits 10), we run with
      // it. Wave nodes derive counts from manifest length, so the
      // resulting world is consistent. Shortages are still flagged for
      // retry since the wave generators expect at least target-1
      // entries.
      const shortages = checkSeedShortages(worldSeed, opts.targets);
      if (shortages.length > 0) {
        feedback = `Some seed lists were short. Produce EXACTLY the listed target counts:\n${shortages
          .map((s) => `- ${s.field}: got ${s.got}, need ${s.target}`)
          .join("\n")}`;
        console.warn(
          `[generateSeedNode] Attempt ${attempt}/${opts.maxAttempts} short: ${shortages.map((s) => `${s.field}=${s.got}/${s.target}`).join(", ")}`
        );
        lastError = new Error(`Seed count shortage on attempt ${attempt}`);
        if (attempt < opts.maxAttempts) {
          await new Promise((r) => setTimeout(r, opts.delayMs));
        }
        continue;
      }

      if (attempt > 1) {
        console.log(`[generateSeedNode] Succeeded on attempt ${attempt}/${opts.maxAttempts}`);
      }
      return worldSeed;
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      feedback = `The XML parser rejected your output: ${errMsg}\n\nMake sure every required tag is present and the XML is well-formed.`;
      console.warn(
        `[generateSeedNode] Attempt ${attempt}/${opts.maxAttempts} parse failed: ${errMsg}`
      );
      if (attempt < opts.maxAttempts) {
        await new Promise((r) => setTimeout(r, opts.delayMs));
      }
    }
  }

  throw lastError ?? new Error("Seed generation exhausted all attempts");
}

interface SeedShortage {
  field: string;
  got: number;
  target: number;
}

/**
 * Report any seed lists that are short of `target - 1` (off-by-one
 * tolerance, matching the wave generators' threshold).
 *
 * Tier targets are guidance for the seed prompt, not a hard cap.
 * Excesses pass through unchanged — the wave nodes pick up
 * `worldSeed.<domain>Seeds.length` and the resulting pack is
 * internally consistent. We only re-prompt on shortages.
 */
function checkSeedShortages(
  seed: WorldSeed,
  targets: (typeof SEED_TARGETS)[keyof typeof SEED_TARGETS]
): SeedShortage[] {
  const checks: Array<[string, number, number]> = [
    ["archetype_seeds", seed.archetypeSeeds.length, targets.archetypes],
    ["location_seeds", seed.locationSeeds.length, targets.locations],
    ["npc_seeds", seed.npcSeeds.length, targets.npcs],
    ["monster_seeds", seed.monsterSeeds.length, targets.monsters],
    ["item_seeds", seed.itemSeeds.length, targets.items],
    ["encounter_seeds", seed.encounterSeeds.length, targets.encounters],
    ["faction_seeds", seed.factionSeeds.length, targets.factions],
    ["situation_seeds", seed.situationSeeds.length, targets.situations],
    ["arc_seeds", seed.arcSeeds.length, targets.arcs],
  ];
  const shortages: SeedShortage[] = [];
  for (const [field, got, target] of checks) {
    const minCount = target > 1 ? target - 1 : 1;
    if (got < minCount) shortages.push({ field, got, target });
  }
  return shortages;
}

// ============================================================================
// Wave 1 Worker Nodes (Parallel Content Generation)
// ============================================================================

/**
 * Generate archetypes - playable character classes
 */
export async function generateArchetypesNode(
  state: WorldGenState & Partial<WorkerContext>,
  _config: RunnableConfig
): Promise<Partial<WorldGenState>> {
  // Worker context comes from Send
  const worldSeed = state.worldSeed ?? (state as WorkerContext).worldSeed;
  const tier = state.input?.tier ?? (state as WorkerContext).tier;
  const packId = state.input?.packId ?? (state as WorkerContext).packId;

  if (!worldSeed) {
    throw new Error("No worldSeed available for archetype generation");
  }

  const targets = worldSeed.archetypeSeeds;
  const count = targets.length;
  await publishProgress(packId, "wave1", 20, `Generating ${count} archetypes...`);

  try {
    const template = await getRawPrompt(PromptName.WorldGenerator);
    const prompt = compileTemplate(template, {
      CAMPAIGN_SEED: worldSeed.campaignSeed,
      TIER: tier,
      CONTENT_TYPE: "archetypes",
      COUNT: count,
      WORLD_NAME: worldSeed.name,
      WORLD_DESCRIPTION: worldSeed.coreConflict,
      TONE: worldSeed.aesthetic.tone,
      THEMES: worldSeed.aesthetic.themes.join(", "),
      TECH_LEVEL: worldSeed.settings.technologyLevel,
      MAGIC_LEVEL: worldSeed.settings.magicLevel,
      SUPERNATURAL_PRESENCE: worldSeed.settings.supernaturalPresence,
      LETHALITY: worldSeed.settings.lethality,
    });

    const fullPrompt = `${prompt}

GENERATE EACH ARCHETYPE BELOW IN THIS ORDER. Use the listed ID exactly as given.
Output the archetypes in the same order as this list:

${formatSeedManifest(targets)}

Cross-reference rules — when populating <starting_items>, you may ONLY use IDs
from the items manifest below. If an item you'd like to give doesn't exist in
the manifest, pick the closest one or omit it. Do NOT invent item IDs.

Items available:
${formatSeedManifest(worldSeed.itemSeeds)}

Generate ${count} complete archetypes with full stats, abilities, and background.
Output ONLY valid XML in the <archetypes> format shown above.`;

    const archetypes = await generateWithMinCount(
      async () => {
        const model = getModel();
        return withLLMSpan(
          "world-gen:archetypes",
          { phase: "archetypes", tier, count },
          async (span) => {
            const response = await model.invoke([{ role: "user", content: fullPrompt }]);
            recordLLMUsage(
              span,
              response,
              WORLD_GEN_MODEL_INFO.modelName,
              WORLD_GEN_MODEL_INFO.provider
            );
            const content =
              typeof response.content === "string"
                ? response.content
                : JSON.stringify(response.content);
            return reassignIdsByPosition(parseArchetypesXML(content), targets);
          }
        );
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateArchetypesNode", targetCount: count }
    );

    const resolved = resolveArchetypeRefs(archetypes, worldSeed);
    console.log(`[generateArchetypesNode] Generated ${resolved.length} archetypes`);
    return { archetypes: resolved };
  } catch (error) {
    console.error("[generateArchetypesNode] Error after retries:", error);
    return { archetypes: [] };
  }
}

/**
 * Generate monsters - enemies and creatures
 */
export async function generateMonstersNode(
  state: WorldGenState & Partial<WorkerContext>,
  _config: RunnableConfig
): Promise<Partial<WorldGenState>> {
  const worldSeed = state.worldSeed ?? (state as WorkerContext).worldSeed;
  const tier = state.input?.tier ?? (state as WorkerContext).tier;
  const packId = state.input?.packId ?? (state as WorkerContext).packId;

  if (!worldSeed) {
    throw new Error("No worldSeed available for monster generation");
  }

  const targets = worldSeed.monsterSeeds;
  const count = targets.length;
  await publishProgress(packId, "wave1", 25, `Generating ${count} monsters...`);

  try {
    const template = await getRawPrompt(PromptName.WorldGenerator);
    const prompt = compileTemplate(template, {
      CAMPAIGN_SEED: worldSeed.campaignSeed,
      TIER: tier,
      CONTENT_TYPE: "monsters",
      COUNT: count,
      WORLD_NAME: worldSeed.name,
      WORLD_DESCRIPTION: worldSeed.coreConflict,
      TONE: worldSeed.aesthetic.tone,
      THEMES: worldSeed.aesthetic.themes.join(", "),
      TECH_LEVEL: worldSeed.settings.technologyLevel,
      MAGIC_LEVEL: worldSeed.settings.magicLevel,
      SUPERNATURAL_PRESENCE: worldSeed.settings.supernaturalPresence,
      LETHALITY: worldSeed.settings.lethality,
    });

    const monsterManifest = targets
      .map((s) => `${s.id} — ${s.name} (${s.threat}): ${s.concept}`)
      .join("\n");

    const fullPrompt = `${prompt}

GENERATE EACH MONSTER BELOW IN THIS ORDER. Use the listed ID exactly as given,
and respect the threat tier shown:

${monsterManifest}

Cross-reference rules — when populating <loot>, use ONLY item IDs from below.
Do NOT invent item IDs.

Items available:
${formatSeedManifest(worldSeed.itemSeeds)}

Generate ${count} complete monsters with full stats, attacks, and tactics.
Output ONLY valid XML in the <monsters> format shown above.`;

    const monsters = await generateWithMinCount(
      async () => {
        const model = getModel();
        return withLLMSpan(
          "world-gen:monsters",
          { phase: "monsters", tier, count },
          async (span) => {
            const response = await model.invoke([{ role: "user", content: fullPrompt }]);
            recordLLMUsage(
              span,
              response,
              WORLD_GEN_MODEL_INFO.modelName,
              WORLD_GEN_MODEL_INFO.provider
            );
            const content =
              typeof response.content === "string"
                ? response.content
                : JSON.stringify(response.content);
            return reassignIdsByPosition(parseMonstersXML(content), targets);
          }
        );
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateMonstersNode", targetCount: count }
    );

    const resolved = resolveMonsterRefs(monsters, worldSeed);
    console.log(`[generateMonstersNode] Generated ${resolved.length} monsters`);
    return { monsters: resolved };
  } catch (error) {
    console.error("[generateMonstersNode] Error after retries:", error);
    return { monsters: [] };
  }
}

/**
 * Generate items - equipment and gear
 */
export async function generateItemsNode(
  state: WorldGenState & Partial<WorkerContext>,
  _config: RunnableConfig
): Promise<Partial<WorldGenState>> {
  const worldSeed = state.worldSeed ?? (state as WorkerContext).worldSeed;
  const tier = state.input?.tier ?? (state as WorkerContext).tier;
  const packId = state.input?.packId ?? (state as WorkerContext).packId;

  if (!worldSeed) {
    throw new Error("No worldSeed available for item generation");
  }

  const targets = worldSeed.itemSeeds;
  const count = targets.length;
  await publishProgress(packId, "wave1", 30, `Generating ${count} items...`);

  try {
    const template = await getRawPrompt(PromptName.WorldGenerator);
    const prompt = compileTemplate(template, {
      CAMPAIGN_SEED: worldSeed.campaignSeed,
      TIER: tier,
      CONTENT_TYPE: "items",
      COUNT: count,
      WORLD_NAME: worldSeed.name,
      WORLD_DESCRIPTION: worldSeed.coreConflict,
      TONE: worldSeed.aesthetic.tone,
      THEMES: worldSeed.aesthetic.themes.join(", "),
      TECH_LEVEL: worldSeed.settings.technologyLevel,
      MAGIC_LEVEL: worldSeed.settings.magicLevel,
      SUPERNATURAL_PRESENCE: worldSeed.settings.supernaturalPresence,
      LETHALITY: worldSeed.settings.lethality,
    });

    const itemManifest = targets
      .map((s) => `${s.id} — ${s.name}${s.kind ? ` (${s.kind})` : ""}`)
      .join("\n");

    const fullPrompt = `${prompt}

GENERATE EACH ITEM BELOW IN THIS ORDER. Use the listed ID exactly as given.
The kind hint indicates the item's category — flesh out stats accordingly:

${itemManifest}

Items are leaf entities — they don't reference other domain IDs.
Output ONLY valid XML in the <items> format shown above.`;

    const items = await generateWithMinCount(
      async () => {
        const model = getModel();
        return withLLMSpan("world-gen:items", { phase: "items", tier, count }, async (span) => {
          const response = await model.invoke([{ role: "user", content: fullPrompt }]);
          recordLLMUsage(
            span,
            response,
            WORLD_GEN_MODEL_INFO.modelName,
            WORLD_GEN_MODEL_INFO.provider
          );
          const content =
            typeof response.content === "string"
              ? response.content
              : JSON.stringify(response.content);
          return reassignIdsByPosition(parseItemsXML(content), targets);
        });
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateItemsNode", targetCount: count }
    );

    console.log(`[generateItemsNode] Generated ${items.length} items`);
    return { items };
  } catch (error) {
    console.error("[generateItemsNode] Error after retries:", error);
    return { items: [] };
  }
}

/**
 * Generate encounters - combat, event, and social encounters
 */
export async function generateEncountersNode(
  state: WorldGenState & Partial<WorkerContext>,
  _config: RunnableConfig
): Promise<Partial<WorldGenState>> {
  const worldSeed = state.worldSeed ?? (state as WorkerContext).worldSeed;
  const tier = state.input?.tier ?? (state as WorkerContext).tier;
  const packId = state.input?.packId ?? (state as WorkerContext).packId;

  if (!worldSeed) {
    throw new Error("No worldSeed available for encounter generation");
  }

  const targets = worldSeed.encounterSeeds;
  const count = targets.length;
  await publishProgress(packId, "wave1", 35, `Generating ${count} encounters...`);

  try {
    const template = await getRawPrompt(PromptName.WorldGenerator);
    const prompt = compileTemplate(template, {
      CAMPAIGN_SEED: worldSeed.campaignSeed,
      TIER: tier,
      CONTENT_TYPE: "encounters",
      COUNT: count,
      WORLD_NAME: worldSeed.name,
      WORLD_DESCRIPTION: worldSeed.coreConflict,
      TONE: worldSeed.aesthetic.tone,
      THEMES: worldSeed.aesthetic.themes.join(", "),
      TECH_LEVEL: worldSeed.settings.technologyLevel,
      MAGIC_LEVEL: worldSeed.settings.magicLevel,
      SUPERNATURAL_PRESENCE: worldSeed.settings.supernaturalPresence,
      LETHALITY: worldSeed.settings.lethality,
    });

    const encounterManifest = targets
      .map((s) => `${s.id} — ${s.name}${s.type ? ` (${s.type})` : ""}: ${s.concept}`)
      .join("\n");

    const fullPrompt = `${prompt}

GENERATE EACH ENCOUNTER BELOW IN THIS ORDER. Use the listed ID exactly as given.
The type hint indicates combat / social / exploration / puzzle:

${encounterManifest}

Cross-reference rules — when populating combatants, locations, or NPC actors,
use ONLY IDs from the manifests below. Do NOT invent new IDs.

Monsters available:
${formatIdList(worldSeed.monsterSeeds)}

NPCs available:
${formatIdList(worldSeed.npcSeeds)}

Locations available:
${formatIdList(worldSeed.locationSeeds)}

Output ONLY valid XML in the <encounters> format shown above.`;

    const encounters = await generateWithMinCount(
      async () => {
        const model = getModel();
        return withLLMSpan(
          "world-gen:encounters",
          { phase: "encounters", tier, count },
          async (span) => {
            const response = await model.invoke([{ role: "user", content: fullPrompt }]);
            recordLLMUsage(
              span,
              response,
              WORLD_GEN_MODEL_INFO.modelName,
              WORLD_GEN_MODEL_INFO.provider
            );
            const content =
              typeof response.content === "string"
                ? response.content
                : JSON.stringify(response.content);
            return reassignIdsByPosition(parseEncountersXML(content), targets);
          }
        );
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateEncountersNode", targetCount: count }
    );

    const resolved = resolveEncounterRefs(encounters, worldSeed);
    console.log(`[generateEncountersNode] Generated ${resolved.length} encounters`);
    return { encounters: resolved };
  } catch (error) {
    console.error("[generateEncountersNode] Error after retries:", error);
    return { encounters: [] };
  }
}

/**
 * Generate locations - places in the world
 */
export async function generateLocationsNode(
  state: WorldGenState & Partial<WorkerContext>,
  _config: RunnableConfig
): Promise<Partial<WorldGenState>> {
  const worldSeed = state.worldSeed ?? (state as WorkerContext).worldSeed;
  const tier = state.input?.tier ?? (state as WorkerContext).tier;
  const packId = state.input?.packId ?? (state as WorkerContext).packId;

  if (!worldSeed) {
    throw new Error("No worldSeed available for location generation");
  }

  const targets = worldSeed.locationSeeds;
  const count = targets.length;
  await publishProgress(packId, "wave1", 40, `Generating ${count} locations...`);

  try {
    const template = await getRawPrompt(PromptName.WorldGenerator);
    const prompt = compileTemplate(template, {
      CAMPAIGN_SEED: worldSeed.campaignSeed,
      TIER: tier,
      CONTENT_TYPE: "locations",
      COUNT: count,
      WORLD_NAME: worldSeed.name,
      WORLD_DESCRIPTION: worldSeed.coreConflict,
      TONE: worldSeed.aesthetic.tone,
      THEMES: worldSeed.aesthetic.themes.join(", "),
      TECH_LEVEL: worldSeed.settings.technologyLevel,
      MAGIC_LEVEL: worldSeed.settings.magicLevel,
      SUPERNATURAL_PRESENCE: worldSeed.settings.supernaturalPresence,
      LETHALITY: worldSeed.settings.lethality,
    });

    const fullPrompt = `${prompt}

GENERATE EACH LOCATION BELOW IN THIS ORDER. Use the listed ID exactly as given:

${formatSeedManifest(targets)}

Cross-reference rules — for <connections>, use ONLY location IDs from the
manifest above. For <npcs> and <encounters> arrays, use ONLY IDs from the
manifests below. Do NOT invent new IDs. Make sure locations connect to form
a navigable world.

NPCs available:
${formatIdList(worldSeed.npcSeeds)}

Encounters available:
${formatIdList(worldSeed.encounterSeeds)}

Output ONLY valid XML in the <locations> format shown above.`;

    const locations = await generateWithMinCount(
      async () => {
        const model = getModel();
        return withLLMSpan(
          "world-gen:locations",
          { phase: "locations", tier, count },
          async (span) => {
            const response = await model.invoke([{ role: "user", content: fullPrompt }]);
            recordLLMUsage(
              span,
              response,
              WORLD_GEN_MODEL_INFO.modelName,
              WORLD_GEN_MODEL_INFO.provider
            );
            const content =
              typeof response.content === "string"
                ? response.content
                : JSON.stringify(response.content);
            return reassignIdsByPosition(parseLocationsXML(content), targets);
          }
        );
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateLocationsNode", targetCount: count }
    );

    const resolved = resolveLocationRefs(locations, worldSeed);
    console.log(`[generateLocationsNode] Generated ${resolved.length} locations`);
    return { locations: resolved };
  } catch (error) {
    console.error("[generateLocationsNode] Error after retries:", error);
    return { locations: [] };
  }
}

/**
 * Generate NPCs - non-player characters
 */
export async function generateNPCsNode(
  state: WorldGenState & Partial<WorkerContext>,
  _config: RunnableConfig
): Promise<Partial<WorldGenState>> {
  const worldSeed = state.worldSeed ?? (state as WorkerContext).worldSeed;
  const tier = state.input?.tier ?? (state as WorkerContext).tier;
  const packId = state.input?.packId ?? (state as WorkerContext).packId;

  if (!worldSeed) {
    throw new Error("No worldSeed available for NPC generation");
  }

  const targets = worldSeed.npcSeeds;
  const count = targets.length;
  await publishProgress(packId, "wave1", 45, `Generating ${count} NPCs...`);

  try {
    const template = await getRawPrompt(PromptName.WorldGenerator);
    const prompt = compileTemplate(template, {
      CAMPAIGN_SEED: worldSeed.campaignSeed,
      TIER: tier,
      CONTENT_TYPE: "npcs",
      COUNT: count,
      WORLD_NAME: worldSeed.name,
      WORLD_DESCRIPTION: worldSeed.coreConflict,
      TONE: worldSeed.aesthetic.tone,
      THEMES: worldSeed.aesthetic.themes.join(", "),
      TECH_LEVEL: worldSeed.settings.technologyLevel,
      MAGIC_LEVEL: worldSeed.settings.magicLevel,
      SUPERNATURAL_PRESENCE: worldSeed.settings.supernaturalPresence,
      LETHALITY: worldSeed.settings.lethality,
    });

    const fullPrompt = `${prompt}

GENERATE EACH NPC BELOW IN THIS ORDER. Use the listed ID exactly as given:

${formatSeedManifest(targets)}

Cross-reference rules — for <locations> and <connections>, use ONLY IDs from
the manifests below. Do NOT invent new IDs.

Locations available:
${formatIdList(worldSeed.locationSeeds)}

Other NPCs (for relationships):
${formatIdList(targets)}

Generate ${count} complete NPCs with motivations, dialogue hints, and relationships.
Include a variety of narrative roles: quest_giver, ally, obstacle, information,
antagonist, merchant, background.
Output ONLY valid XML in the <npcs> format shown above.`;

    const npcs = await generateWithMinCount(
      async () => {
        const model = getModel();
        return withLLMSpan("world-gen:npcs", { phase: "npcs", tier, count }, async (span) => {
          const response = await model.invoke([{ role: "user", content: fullPrompt }]);
          recordLLMUsage(
            span,
            response,
            WORLD_GEN_MODEL_INFO.modelName,
            WORLD_GEN_MODEL_INFO.provider
          );
          const content =
            typeof response.content === "string"
              ? response.content
              : JSON.stringify(response.content);
          return reassignIdsByPosition(parseNPCsXML(content), targets);
        });
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateNPCsNode", targetCount: count }
    );

    const resolved = resolveNPCRefs(npcs, worldSeed);
    console.log(`[generateNPCsNode] Generated ${resolved.length} NPCs`);
    return { npcs: resolved };
  } catch (error) {
    console.error("[generateNPCsNode] Error after retries:", error);
    return { npcs: [] };
  }
}

/**
 * Generate narrative guidance - GM help for running the world
 */
export async function generateNarrativeNode(
  state: WorldGenState & Partial<WorkerContext>,
  _config: RunnableConfig
): Promise<Partial<WorldGenState>> {
  const worldSeed = state.worldSeed ?? (state as WorkerContext).worldSeed;
  const tier = state.input?.tier ?? (state as WorkerContext).tier;
  const packId = state.input?.packId ?? (state as WorkerContext).packId;

  if (!worldSeed) {
    throw new Error("No worldSeed available for narrative generation");
  }

  await publishProgress(packId, "wave1", 50, "Generating narrative guidance...");

  try {
    const template = await getRawPrompt(PromptName.WorldGenerator);
    const prompt = compileTemplate(template, {
      CAMPAIGN_SEED: worldSeed.campaignSeed,
      TIER: tier,
      CONTENT_TYPE: "narrative",
      COUNT: 1,
      WORLD_NAME: worldSeed.name,
      WORLD_DESCRIPTION: worldSeed.coreConflict,
      TONE: worldSeed.aesthetic.tone,
      THEMES: worldSeed.aesthetic.themes.join(", "),
      TECH_LEVEL: worldSeed.settings.technologyLevel,
      MAGIC_LEVEL: worldSeed.settings.magicLevel,
      SUPERNATURAL_PRESENCE: worldSeed.settings.supernaturalPresence,
      LETHALITY: worldSeed.settings.lethality,
    });

    const fullPrompt = `${prompt}

Generate narrative guidance to help GMs run this world.

Output ONLY valid XML:
<narrative>
  <opening_scenes>
    <scene>Example opening scene description</scene>
    <scene>Another opening scene</scene>
    <scene>A third opening scene</scene>
  </opening_scenes>
  <plot_hooks>
    <hook>Plot hook 1</hook>
    <hook>Plot hook 2</hook>
    <hook>Plot hook 3</hook>
    <hook>Plot hook 4</hook>
  </plot_hooks>
  <common_conflicts>
    <conflict>Common conflict type 1</conflict>
    <conflict>Common conflict type 2</conflict>
    <conflict>Common conflict type 3</conflict>
  </common_conflicts>
  <resolution_patterns>
    <pattern>How stories typically resolve 1</pattern>
    <pattern>How stories typically resolve 2</pattern>
    <pattern>How stories typically resolve 3</pattern>
  </resolution_patterns>
</narrative>`;

    const model = getModel();
    const narrative = await withLLMSpan(
      "world-gen:narrative",
      { phase: "narrative", tier },
      async (span) => {
        const response = await model.invoke([{ role: "user", content: fullPrompt }]);
        recordLLMUsage(
          span,
          response,
          WORLD_GEN_MODEL_INFO.modelName,
          WORLD_GEN_MODEL_INFO.provider
        );
        const content =
          typeof response.content === "string"
            ? response.content
            : JSON.stringify(response.content);
        return parseNarrativeXML(content);
      }
    );

    console.log("[generateNarrativeNode] Generated narrative guidance");
    return { narrative };
  } catch (error) {
    console.error("[generateNarrativeNode] Error:", error);
    return { narrative: null };
  }
}

// ============================================================================
// Wave 1 Convergence Node
// ============================================================================

/**
 * Wave 1 complete - all core content generated
 */
export async function wave1CompleteNode(
  state: WorldGenState,
  _config: RunnableConfig
): Promise<Partial<WorldGenState>> {
  const packId = state.input.packId;

  console.log("[wave1Complete] Collected content:", {
    archetypes: state.archetypes.length,
    monsters: state.monsters.length,
    items: state.items.length,
    encounters: state.encounters.length,
    locations: state.locations.length,
    npcs: state.npcs.length,
    narrative: !!state.narrative,
  });

  await publishProgress(packId, "wave1", 55, "Core content generation complete", {
    archetypes: state.archetypes.length,
    monsters: state.monsters.length,
    items: state.items.length,
    encounters: state.encounters.length,
    locations: state.locations.length,
    npcs: state.npcs.length,
  });

  return {
    phase: "wave2",
    progress: 55,
  };
}

// ============================================================================
// Wave 2 Worker Nodes (Dependent Content)
// ============================================================================

/**
 * Generate situations - Alexandrian node-based design
 */
export async function generateSituationsNode(
  state: WorldGenState & Partial<Wave2WorkerContext>,
  _config: RunnableConfig
): Promise<Partial<WorldGenState>> {
  const worldSeed = state.worldSeed ?? (state as Wave2WorkerContext).worldSeed;
  const tier = state.input?.tier ?? (state as Wave2WorkerContext).tier;
  const packId = state.input?.packId ?? (state as Wave2WorkerContext).packId;
  const locations = state.locations?.length
    ? state.locations
    : ((state as Wave2WorkerContext).locations ?? []);
  const npcs = state.npcs?.length ? state.npcs : ((state as Wave2WorkerContext).npcs ?? []);

  if (!worldSeed) {
    throw new Error("No worldSeed available for situation generation");
  }

  const targets = worldSeed.situationSeeds;
  const count = targets.length;
  await publishProgress(packId, "wave2", 65, `Generating ${count} situations...`);

  try {
    const template = await getRawPrompt(PromptName.WorldGenerator);
    const prompt = compileTemplate(template, {
      CAMPAIGN_SEED: worldSeed.campaignSeed,
      TIER: tier,
      CONTENT_TYPE: "situations",
      COUNT: count,
      WORLD_NAME: worldSeed.name,
      WORLD_DESCRIPTION: worldSeed.coreConflict,
      TONE: worldSeed.aesthetic.tone,
      THEMES: worldSeed.aesthetic.themes.join(", "),
      TECH_LEVEL: worldSeed.settings.technologyLevel,
      MAGIC_LEVEL: worldSeed.settings.magicLevel,
      SUPERNATURAL_PRESENCE: worldSeed.settings.supernaturalPresence,
      LETHALITY: worldSeed.settings.lethality,
    });

    const situationManifest = targets
      .map((s) => `${s.id} — ${s.name}${s.urgency ? ` [${s.urgency}]` : ""}: ${s.concept}`)
      .join("\n");

    // Use realized wave-1 IDs when available (richer context), fall back to
    // seed-allocated IDs (which are identical anyway since wave-1 used the
    // manifest IDs verbatim).
    const npcIdList =
      npcs.length > 0 ? npcs.map((n) => n.id).join(", ") : formatIdList(worldSeed.npcSeeds);
    const locationIdList =
      locations.length > 0
        ? locations.map((l) => l.id).join(", ")
        : formatIdList(worldSeed.locationSeeds);

    const fullPrompt = `${prompt}

GENERATE EACH SITUATION BELOW IN THIS ORDER. Use the listed ID exactly as given:

${situationManifest}

Cross-reference rules — for actors and locations, use ONLY IDs from the
manifests below. For outgoing_leads.target_situation_id, use ONLY situation
IDs from the manifest above. Do NOT invent new IDs.

NPCs available:
${npcIdList}

Locations available:
${locationIdList}

Generate Alexandrian node-based situations with:
- Stakes (risks and opportunities)
- Actors with agendas AND a three-beat default_action timeline (now,
  if_ignored_1_step, if_ignored_2_steps) — each beat must be a DIFFERENT
  concrete event, escalating across sessions. Empty future steps mean
  the actor freezes waiting for players — that's wrong.
- Outgoing leads to other situations
- Entry points (following the Three Clue Rule)
- Complications
- Victory and failure outcomes

Output ONLY valid XML in the <situations> format shown above.`;

    const situations = await generateWithMinCount(
      async () => {
        const model = getModel();
        return withLLMSpan(
          "world-gen:situations",
          { phase: "situations", tier, count },
          async (span) => {
            const response = await model.invoke([{ role: "user", content: fullPrompt }]);
            recordLLMUsage(
              span,
              response,
              WORLD_GEN_MODEL_INFO.modelName,
              WORLD_GEN_MODEL_INFO.provider
            );
            const content =
              typeof response.content === "string"
                ? response.content
                : JSON.stringify(response.content);
            return reassignIdsByPosition(parseSituationsXML(content), targets);
          }
        );
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateSituationsNode", targetCount: count }
    );

    const resolved = resolveSituationRefs(situations, worldSeed);
    console.log(`[generateSituationsNode] Generated ${resolved.length} situations`);
    return { situations: resolved };
  } catch (error) {
    console.error("[generateSituationsNode] Error after retries:", error);
    return { situations: [] };
  }
}

/**
 * Generate arcs - story arc groupings
 */
export async function generateArcsNode(
  state: WorldGenState & Partial<Wave2WorkerContext>,
  _config: RunnableConfig
): Promise<Partial<WorldGenState>> {
  const worldSeed = state.worldSeed ?? (state as Wave2WorkerContext).worldSeed;
  const tier = state.input?.tier ?? (state as Wave2WorkerContext).tier;
  const packId = state.input?.packId ?? (state as Wave2WorkerContext).packId;
  const situations = state.situations?.length
    ? state.situations
    : ((state as Wave2WorkerContext).situations ?? []);

  if (!worldSeed) {
    throw new Error("No worldSeed available for arc generation");
  }

  const targets = worldSeed.arcSeeds;
  const count = targets.length;
  await publishProgress(packId, "wave2", 75, `Generating ${count} story arcs...`);

  try {
    const template = await getRawPrompt(PromptName.WorldGenerator);
    const prompt = compileTemplate(template, {
      CAMPAIGN_SEED: worldSeed.campaignSeed,
      TIER: tier,
      CONTENT_TYPE: "arcs",
      COUNT: count,
      WORLD_NAME: worldSeed.name,
      WORLD_DESCRIPTION: worldSeed.coreConflict,
      TONE: worldSeed.aesthetic.tone,
      THEMES: worldSeed.aesthetic.themes.join(", "),
      TECH_LEVEL: worldSeed.settings.technologyLevel,
      MAGIC_LEVEL: worldSeed.settings.magicLevel,
      SUPERNATURAL_PRESENCE: worldSeed.settings.supernaturalPresence,
      LETHALITY: worldSeed.settings.lethality,
    });

    const arcManifest = targets
      .map((s) => `${s.id} — ${s.name}${s.structure ? ` [${s.structure}]` : ""}: ${s.concept}`)
      .join("\n");

    // Situations were pre-allocated in the seed; arcs reference them by
    // canonical ID. Use the seed manifest directly — wave-2 dispatch may
    // pass an empty `situations` array because situations and arcs run
    // in parallel.
    const situationIdList = formatIdList(worldSeed.situationSeeds);
    void situations; // (unused; kept for context-shape compatibility)

    const fullPrompt = `${prompt}

GENERATE EACH ARC BELOW IN THIS ORDER. Use the listed ID exactly as given:

${arcManifest}

Cross-reference rules — for situationIds, use ONLY situation IDs from the
manifest below. Do NOT invent new IDs. Pick a coherent subset for each arc;
arcs may share situations.

Situations available:
${situationIdList}

Generate story arcs that group situations into meaningful narratives. Each arc
should have central tension, a structure type (funnel, layer_cake, hub_spoke,
chain, web), resolution patterns, and GM guidance.

Output ONLY valid XML in the <arcs> format shown above.`;

    const arcs = await generateWithMinCount(
      async () => {
        const model = getModel();
        return withLLMSpan("world-gen:arcs", { phase: "arcs", tier, count }, async (span) => {
          const response = await model.invoke([{ role: "user", content: fullPrompt }]);
          recordLLMUsage(
            span,
            response,
            WORLD_GEN_MODEL_INFO.modelName,
            WORLD_GEN_MODEL_INFO.provider
          );
          const content =
            typeof response.content === "string"
              ? response.content
              : JSON.stringify(response.content);
          return reassignIdsByPosition(parseArcsXML(content), targets);
        });
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateArcsNode", targetCount: count }
    );

    const resolved = resolveArcRefs(arcs, worldSeed);
    console.log(`[generateArcsNode] Generated ${resolved.length} arcs`);
    return { arcs: resolved };
  } catch (error) {
    console.error("[generateArcsNode] Error after retries:", error);
    return { arcs: [] };
  }
}

/**
 * Generate factions - organizations with NPCs as members and locations as territory
 */
export async function generateFactionsNode(
  state: WorldGenState & Partial<Wave2WorkerContext>,
  _config: RunnableConfig
): Promise<Partial<WorldGenState>> {
  const worldSeed = state.worldSeed ?? (state as Wave2WorkerContext).worldSeed;
  const tier = state.input?.tier ?? (state as Wave2WorkerContext).tier;
  const packId = state.input?.packId ?? (state as Wave2WorkerContext).packId;
  const locations = state.locations?.length
    ? state.locations
    : ((state as Wave2WorkerContext).locations ?? []);
  const npcs = state.npcs?.length ? state.npcs : ((state as Wave2WorkerContext).npcs ?? []);

  if (!worldSeed) {
    throw new Error("No worldSeed available for faction generation");
  }

  const targets = worldSeed.factionSeeds;
  const count = targets.length;
  await publishProgress(packId, "wave2", 70, `Generating ${count} factions...`);

  try {
    const template = await getRawPrompt(PromptName.WorldGenerator);
    const prompt = compileTemplate(template, {
      CAMPAIGN_SEED: worldSeed.campaignSeed,
      TIER: tier,
      CONTENT_TYPE: "factions",
      COUNT: count,
      WORLD_NAME: worldSeed.name,
      WORLD_DESCRIPTION: worldSeed.coreConflict,
      TONE: worldSeed.aesthetic.tone,
      THEMES: worldSeed.aesthetic.themes.join(", "),
      TECH_LEVEL: worldSeed.settings.technologyLevel,
      MAGIC_LEVEL: worldSeed.settings.magicLevel,
      SUPERNATURAL_PRESENCE: worldSeed.settings.supernaturalPresence,
      LETHALITY: worldSeed.settings.lethality,
    });

    // Use realized wave-1 IDs when available, fall back to seed IDs
    const npcIdList =
      npcs.length > 0 ? npcs.map((n) => n.id).join(", ") : formatIdList(worldSeed.npcSeeds);
    const locationIdList =
      locations.length > 0
        ? locations.map((l) => l.id).join(", ")
        : formatIdList(worldSeed.locationSeeds);

    const fullPrompt = `${prompt}

GENERATE EACH FACTION BELOW IN THIS ORDER. Use the listed ID exactly as given:

${formatSeedManifest(targets)}

Cross-reference rules — for territory (locations), keyMembers (NPCs), and
relationships (other factions), use ONLY IDs from the manifests below.
Do NOT invent new IDs.

Locations available:
${locationIdList}

NPCs available:
${npcIdList}

Other factions (for relationships):
${formatIdList(targets)}

Generate factions that drive the world's politics and conflict. Each faction
should have:
- Distinct goals (concrete, not vague)
- Resources and power they command
- Territory (location IDs they control or operate from)
- Key members (NPC IDs of leaders/important figures)
- Relationships to other factions (with attitudes and reasons)
- Plot hooks for the GM
- Hidden secrets that could reshape the world

Output ONLY valid XML in the <factions> format shown above.`;

    const factions = await generateWithMinCount(
      async () => {
        const model = getModel();
        return withLLMSpan(
          "world-gen:factions",
          { phase: "factions", tier, count },
          async (span) => {
            const response = await model.invoke([{ role: "user", content: fullPrompt }]);
            recordLLMUsage(
              span,
              response,
              WORLD_GEN_MODEL_INFO.modelName,
              WORLD_GEN_MODEL_INFO.provider
            );
            const content =
              typeof response.content === "string"
                ? response.content
                : JSON.stringify(response.content);
            return reassignIdsByPosition(parseFactionsXML(content), targets);
          }
        );
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateFactionsNode", targetCount: count }
    );

    const resolved = resolveFactionRefs(factions, worldSeed);
    console.log(`[generateFactionsNode] Generated ${resolved.length} factions`);
    return { factions: resolved };
  } catch (error) {
    console.error("[generateFactionsNode] Error after retries:", error);
    return { factions: [] };
  }
}

// ============================================================================
// Assembly Node
// ============================================================================

/**
 * Assemble the final world content pack
 */
export async function assembleWorldPackNode(
  state: WorldGenState,
  _config: RunnableConfig
): Promise<Partial<WorldGenState>> {
  const { packId } = state.input;

  await publishProgress(packId, "assembly", 85, "Assembling world pack...");

  try {
    if (!state.worldSeed) {
      throw new Error("No world seed available for assembly");
    }

    // Hard requirement — can't play without archetypes
    if (state.archetypes.length === 0) {
      const errorMsg = "Generation incomplete: missing archetypes (required)";
      console.error(`[assembleWorldPackNode] ${errorMsg}`);
      await publishProgress(packId, "error", 0, errorMsg);
      return { phase: "error", error: errorMsg };
    }

    // Soft requirements — warn but proceed
    const warnings: string[] = [];
    if (state.monsters.length === 0) warnings.push("monsters");
    if (state.items.length === 0) warnings.push("items");
    if (state.locations.length === 0) warnings.push("locations");
    if (state.npcs.length === 0) warnings.push("NPCs");

    if (warnings.length > 0) {
      console.warn(
        `[assembleWorldPackNode] Warning: missing ${warnings.join(", ")} — proceeding with partial content`
      );
      await publishProgress(
        packId,
        "assembly",
        87,
        `Warning: missing ${warnings.join(", ")} — assembling with available content`
      );
    }

    // Log warnings for optional wave-2 content that may have failed
    if (state.situations.length === 0) {
      console.warn("[assembleWorldPackNode] Warning: No situations generated");
    }
    if (state.arcs.length === 0) {
      console.warn("[assembleWorldPackNode] Warning: No arcs generated");
    }

    // Build metadata
    const meta: WorldMeta = {
      id: `world:${packId}`,
      name: state.worldSeed.name,
      tagline: state.worldSeed.tagline,
      version: "1.0.0",
      aesthetic: state.worldSeed.aesthetic,
      settings: state.worldSeed.settings,
      contentCounts: {
        archetypes: state.archetypes.length,
        items: state.items.length,
        monsters: state.monsters.length,
        encounters: state.encounters.length,
        conditions: 0, // TODO: Generate conditions
        locations: state.locations.length,
        npcs: state.npcs.length,
        factions: state.factions.length,
      },
    };

    // Convert arrays to record format
    const toRecord = <T extends { id: string }>(arr: T[]): Record<string, T> =>
      arr.reduce((acc, item) => ({ ...acc, [item.id]: item }), {});

    const worldPack: WorldContentPack = {
      meta,
      archetypes: toRecord(state.archetypes),
      items: toRecord(state.items),
      monsters: toRecord(state.monsters),
      encounters: toRecord(state.encounters),
      conditions: {}, // TODO: Generate conditions
      locations: toRecord(state.locations),
      npcs: toRecord(state.npcs),
      factions: state.factions.length > 0 ? toRecord(state.factions) : undefined,
      situations: state.situations.length > 0 ? toRecord(state.situations) : undefined,
      arcs: state.arcs.length > 0 ? toRecord(state.arcs) : undefined,
      narrativeGuidance: state.narrative ?? {
        openingScenes: [],
        plotHooks: [],
        commonConflicts: [],
        resolutionPatterns: [],
      },
    };

    // Validate with Zod
    const validated = WorldContentPackSchema.parse(worldPack);

    // Do NOT publish a terminal "complete" event from inside the
    // workflow — the host (apps/web/src/app/api/generate/run/route.ts)
    // still has post-workflow work to do (image bake) before the run
    // is actually complete. Publishing "complete 100%" here causes
    // subscribers to see progress jump 85 → 100 → 90 → 100 (workflow
    // says done, then host says imagebake 90%, then host says done).
    // Stop at "assembly" so the host owns the terminal phase.
    return {
      worldPack: validated,
      phase: "complete",
      progress: 100,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : "Unknown error";
    console.error("[assembleWorldPackNode] Error:", errorMsg);
    await publishProgress(packId, "error", 0, `Assembly failed: ${errorMsg}`);
    return {
      phase: "error",
      error: errorMsg,
    };
  }
}
