/**
 * World Generation Node Functions
 *
 * Each node is a direct LLM call without tool-calling overhead.
 * Workers receive context via LangGraph's Send API for parallel execution.
 */

import type { RunnableConfig } from "@langchain/core/runnables";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { Langfuse } from "langfuse";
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
} from "@rpg-mcp/tools";
import { WorldContentPackSchema, type WorldContentPack, type WorldMeta } from "@rpg-mcp/worlds";
import { getRawPrompt, compileTemplate, PromptName } from "@rpg-mcp/prompts";
import { getModelForRole } from "../config/llm-config.js";
import {
  type WorldGenState,
  type WorkerContext,
  type Wave2WorkerContext,
  TIER_COUNTS,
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

function getModel(): BaseChatModel {
  return getModelForRole("world-generator", { maxTokens: 16000 });
}

// ============================================================================
// Langfuse Tracing
// ============================================================================

let _langfuse: Langfuse | null | undefined;

function getLangfuse(): Langfuse | null {
  if (_langfuse !== undefined) return _langfuse;
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
  const secretKey = process.env.LANGFUSE_SECRET_KEY;
  if (!publicKey || !secretKey) {
    _langfuse = null;
    return null;
  }
  _langfuse = new Langfuse({ publicKey, secretKey });
  return _langfuse;
}

// ============================================================================
// Retry Helper
// ============================================================================

/**
 * Retry an async function up to maxAttempts times with a delay between attempts.
 * Returns the result on success, or the last error on exhaustion.
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  opts: { maxAttempts: number; delayMs: number; label: string }
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      console.warn(
        `[${opts.label}] Attempt ${attempt}/${opts.maxAttempts} failed:`,
        err instanceof Error ? err.message : String(err)
      );
      if (attempt < opts.maxAttempts) {
        await new Promise((r) => setTimeout(r, opts.delayMs));
      }
    }
  }
  throw lastError;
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

    // Build the full prompt for seed generation
    const seedPrompt = `${prompt}

Generate a world seed for the following campaign concept:
"${campaignSeed}"

The seed should establish the world's name, core conflict, aesthetic, settings, and initial seeds for archetypes, locations, NPCs, and monsters.

Output ONLY valid XML in the <seed> format. No markdown, no explanation.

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
      <name>NPC Name</name>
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

    const langfuse = getLangfuse();
    const trace = langfuse?.trace({
      name: "world-gen:seed",
      sessionId: packId,
      metadata: { tier, campaignSeed: campaignSeed.slice(0, 200) },
    });
    const generation = trace?.generation({
      name: "generate-seed",
      input: seedPrompt.slice(0, 5000),
    });

    const model = getModel();
    const response = await model.invoke([{ role: "user", content: seedPrompt }]);
    const content =
      typeof response.content === "string" ? response.content : JSON.stringify(response.content);

    generation?.end({ output: content.slice(0, 5000) });

    const worldSeed = parseSeedXML(content, campaignSeed);

    trace?.update({ metadata: { worldName: worldSeed.name } });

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

  const count = TIER_COUNTS[tier].archetypes;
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

    const seedHints = worldSeed.archetypeSeeds.map((s) => `- ${s.name}: ${s.concept}`).join("\n");

    const fullPrompt = `${prompt}

Based on these archetype seeds:
${seedHints}

Generate ${count} complete archetypes with full stats, abilities, and background.
Output ONLY valid XML in the <archetypes> format shown above.`;

    const archetypes = await withRetry(
      async () => {
        const langfuse = getLangfuse();
        const trace = langfuse?.trace({
          name: "world-gen:archetypes",
          sessionId: packId,
          metadata: { tier, count },
        });
        const generation = trace?.generation({
          name: "generate-archetypes",
          input: fullPrompt.slice(0, 5000),
        });

        const model = getModel();
        const response = await model.invoke([{ role: "user", content: fullPrompt }]);
        const content =
          typeof response.content === "string"
            ? response.content
            : JSON.stringify(response.content);

        generation?.end({ output: content.slice(0, 5000) });

        const parsed = parseArchetypesXML(content);
        if (parsed.length === 0) throw new Error("LLM returned 0 archetypes");

        trace?.update({ metadata: { resultCount: parsed.length } });
        return parsed;
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateArchetypesNode" }
    );

    console.log(`[generateArchetypesNode] Generated ${archetypes.length} archetypes`);
    return { archetypes };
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

  const count = TIER_COUNTS[tier].monsters;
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

    const seedHints = worldSeed.monsterSeeds
      .map((s) => `- ${s.name} (${s.threat}): ${s.concept}`)
      .join("\n");

    const fullPrompt = `${prompt}

Based on these monster seeds:
${seedHints}

Generate ${count} complete monsters with full stats, attacks, and tactics.
Include a mix of threat tiers: minions, standard, elite, and at least one boss.
Output ONLY valid XML in the <monsters> format shown above.`;

    const monsters = await withRetry(
      async () => {
        const langfuse = getLangfuse();
        const trace = langfuse?.trace({
          name: "world-gen:monsters",
          sessionId: packId,
          metadata: { tier, count },
        });
        const generation = trace?.generation({
          name: "generate-monsters",
          input: fullPrompt.slice(0, 5000),
        });

        const model = getModel();
        const response = await model.invoke([{ role: "user", content: fullPrompt }]);
        const content =
          typeof response.content === "string"
            ? response.content
            : JSON.stringify(response.content);

        generation?.end({ output: content.slice(0, 5000) });

        const parsed = parseMonstersXML(content);
        if (parsed.length === 0) throw new Error("LLM returned 0 monsters");

        trace?.update({ metadata: { resultCount: parsed.length } });
        return parsed;
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateMonstersNode" }
    );

    console.log(`[generateMonstersNode] Generated ${monsters.length} monsters`);
    return { monsters };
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

  const count = TIER_COUNTS[tier].items;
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

    const fullPrompt = `${prompt}

Generate ${count} items appropriate for this world.
Include a mix of:
- Weapons (melee and ranged as appropriate for technology level)
- Armor (light and heavy)
- Consumables (healing, utility)
- Special/misc items

Output ONLY valid XML in the <items> format shown above.`;

    const items = await withRetry(
      async () => {
        const langfuse = getLangfuse();
        const trace = langfuse?.trace({
          name: "world-gen:items",
          sessionId: packId,
          metadata: { tier, count },
        });
        const generation = trace?.generation({
          name: "generate-items",
          input: fullPrompt.slice(0, 5000),
        });

        const model = getModel();
        const response = await model.invoke([{ role: "user", content: fullPrompt }]);
        const content =
          typeof response.content === "string"
            ? response.content
            : JSON.stringify(response.content);

        generation?.end({ output: content.slice(0, 5000) });

        const parsed = parseItemsXML(content);
        if (parsed.length === 0) throw new Error("LLM returned 0 items");

        trace?.update({ metadata: { resultCount: parsed.length } });
        return parsed;
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateItemsNode" }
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

  const count = TIER_COUNTS[tier].encounters;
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

    // Generate monster and NPC IDs based on seeds for reference
    const monsterIds = worldSeed.monsterSeeds
      .map((s) => `monster:${s.name.toLowerCase().replace(/\s+/g, "-")}`)
      .join(", ");
    const npcIds = worldSeed.npcSeeds
      .map((s) => `npc:${s.name.toLowerCase().replace(/\s+/g, "-")}`)
      .join(", ");

    const fullPrompt = `${prompt}

Generate ${count} encounters with a mix of types:
- Combat encounters (use monster IDs like: ${monsterIds})
- Social encounters (use NPC IDs like: ${npcIds})
- Event encounters (environmental challenges)

Output ONLY valid XML in the <encounters> format shown above.`;

    const encounters = await withRetry(
      async () => {
        const langfuse = getLangfuse();
        const trace = langfuse?.trace({
          name: "world-gen:encounters",
          sessionId: packId,
          metadata: { tier, count },
        });
        const generation = trace?.generation({
          name: "generate-encounters",
          input: fullPrompt.slice(0, 5000),
        });

        const model = getModel();
        const response = await model.invoke([{ role: "user", content: fullPrompt }]);
        const content =
          typeof response.content === "string"
            ? response.content
            : JSON.stringify(response.content);

        generation?.end({ output: content.slice(0, 5000) });

        const parsed = parseEncountersXML(content);
        if (parsed.length === 0) throw new Error("LLM returned 0 encounters");

        trace?.update({ metadata: { resultCount: parsed.length } });
        return parsed;
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateEncountersNode" }
    );

    console.log(`[generateEncountersNode] Generated ${encounters.length} encounters`);
    return { encounters };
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

  const count = TIER_COUNTS[tier].locations;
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

    const seedHints = worldSeed.locationSeeds.map((s) => `- ${s.name}: ${s.concept}`).join("\n");

    const fullPrompt = `${prompt}

Based on these location seeds:
${seedHints}

Generate ${count} complete locations with connections to each other.
Include a variety of types: settlements, dungeons, wilderness, landmarks, buildings.
Make sure locations connect to form a navigable world.
Output ONLY valid XML in the <locations> format shown above.`;

    const locations = await withRetry(
      async () => {
        const langfuse = getLangfuse();
        const trace = langfuse?.trace({
          name: "world-gen:locations",
          sessionId: packId,
          metadata: { tier, count },
        });
        const generation = trace?.generation({
          name: "generate-locations",
          input: fullPrompt.slice(0, 5000),
        });

        const model = getModel();
        const response = await model.invoke([{ role: "user", content: fullPrompt }]);
        const content =
          typeof response.content === "string"
            ? response.content
            : JSON.stringify(response.content);

        generation?.end({ output: content.slice(0, 5000) });

        const parsed = parseLocationsXML(content);
        if (parsed.length === 0) throw new Error("LLM returned 0 locations");

        trace?.update({ metadata: { resultCount: parsed.length } });
        return parsed;
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateLocationsNode" }
    );

    console.log(`[generateLocationsNode] Generated ${locations.length} locations`);
    return { locations };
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

  const count = TIER_COUNTS[tier].npcs;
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

    const seedHints = worldSeed.npcSeeds.map((s) => `- ${s.name}: ${s.concept}`).join("\n");

    // Generate location IDs based on seeds for reference
    const locationIds = worldSeed.locationSeeds
      .map((s) => `location:${s.name.toLowerCase().replace(/\s+/g, "-")}`)
      .join(", ");

    const fullPrompt = `${prompt}

Based on these NPC seeds:
${seedHints}

Generate ${count} complete NPCs with motivations, dialogue hints, and relationships.
Include a variety of narrative roles: quest_giver, ally, obstacle, information, antagonist, merchant, background.
Reference locations (IDs like: ${locationIds}).
Output ONLY valid XML in the <npcs> format shown above.`;

    const npcs = await withRetry(
      async () => {
        const langfuse = getLangfuse();
        const trace = langfuse?.trace({
          name: "world-gen:npcs",
          sessionId: packId,
          metadata: { tier, count },
        });
        const generation = trace?.generation({
          name: "generate-npcs",
          input: fullPrompt.slice(0, 5000),
        });

        const model = getModel();
        const response = await model.invoke([{ role: "user", content: fullPrompt }]);
        const content =
          typeof response.content === "string"
            ? response.content
            : JSON.stringify(response.content);

        generation?.end({ output: content.slice(0, 5000) });

        const parsed = parseNPCsXML(content);
        if (parsed.length === 0) throw new Error("LLM returned 0 NPCs");

        trace?.update({ metadata: { resultCount: parsed.length } });
        return parsed;
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateNPCsNode" }
    );

    console.log(`[generateNPCsNode] Generated ${npcs.length} NPCs`);
    return { npcs };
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
    const response = await model.invoke([{ role: "user", content: fullPrompt }]);
    const content =
      typeof response.content === "string" ? response.content : JSON.stringify(response.content);

    const narrative = parseNarrativeXML(content);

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

  const count = TIER_COUNTS[tier].situations;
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

    const situationSeeds =
      worldSeed.situationSeeds
        ?.map((s) => `- ${s.name} (${s.urgency ?? "medium"}): ${s.concept}`)
        .join("\n") ?? "No situation seeds provided";

    const locationIds = locations.map((l) => l.id).join(", ");
    const npcIds = npcs.map((n) => n.id).join(", ");

    const fullPrompt = `${prompt}

Based on these situation seeds:
${situationSeeds}

Generate ${count} Alexandrian node-based situations with:
- Stakes (risks and opportunities)
- Actors with agendas
- Outgoing leads to other situations
- Entry points (following the Three Clue Rule)
- Complications
- Victory and failure outcomes

Reference existing content:
- Location IDs: ${locationIds}
- NPC IDs: ${npcIds}

Output ONLY valid XML in the <situations> format shown above.`;

    const situations = await withRetry(
      async () => {
        const langfuse = getLangfuse();
        const trace = langfuse?.trace({
          name: "world-gen:situations",
          sessionId: packId,
          metadata: { tier, count },
        });
        const generation = trace?.generation({
          name: "generate-situations",
          input: fullPrompt.slice(0, 5000),
        });

        const model = getModel();
        const response = await model.invoke([{ role: "user", content: fullPrompt }]);
        const content =
          typeof response.content === "string"
            ? response.content
            : JSON.stringify(response.content);

        generation?.end({ output: content.slice(0, 5000) });

        const parsed = parseSituationsXML(content);
        if (parsed.length === 0) throw new Error("LLM returned 0 situations");

        trace?.update({ metadata: { resultCount: parsed.length } });
        return parsed;
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateSituationsNode" }
    );

    console.log(`[generateSituationsNode] Generated ${situations.length} situations`);
    return { situations };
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

  const count = TIER_COUNTS[tier].arcs;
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

    const arcSeeds =
      worldSeed.arcSeeds
        ?.map((s) => `- ${s.name} (${s.structure ?? "funnel"}): ${s.concept}`)
        .join("\n") ?? "No arc seeds provided";

    const situationIds = situations.map((s) => s.id).join(", ");

    const fullPrompt = `${prompt}

Based on these arc seeds:
${arcSeeds}

Generate ${count} story arcs that group situations into meaningful narratives.
Each arc should have:
- Central tension with opposing forces
- Structure type (funnel, layer_cake, hub_spoke, chain, web)
- Resolution patterns
- GM guidance

Reference situation IDs: ${situationIds || "Generate new situation IDs as needed"}

Output ONLY valid XML in the <arcs> format shown above.`;

    const arcs = await withRetry(
      async () => {
        const langfuse = getLangfuse();
        const trace = langfuse?.trace({
          name: "world-gen:arcs",
          sessionId: packId,
          metadata: { tier, count },
        });
        const generation = trace?.generation({
          name: "generate-arcs",
          input: fullPrompt.slice(0, 5000),
        });

        const model = getModel();
        const response = await model.invoke([{ role: "user", content: fullPrompt }]);
        const content =
          typeof response.content === "string"
            ? response.content
            : JSON.stringify(response.content);

        generation?.end({ output: content.slice(0, 5000) });

        const parsed = parseArcsXML(content);
        if (parsed.length === 0) throw new Error("LLM returned 0 arcs");

        trace?.update({ metadata: { resultCount: parsed.length } });
        return parsed;
      },
      { maxAttempts: 2, delayMs: 2000, label: "generateArcsNode" }
    );

    console.log(`[generateArcsNode] Generated ${arcs.length} arcs`);
    return { arcs };
  } catch (error) {
    console.error("[generateArcsNode] Error after retries:", error);
    return { arcs: [] };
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
        factions: 0,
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
      factions: undefined,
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

    await publishProgress(packId, "complete", 100, "World generation complete!", {
      name: meta.name,
      contentCounts: meta.contentCounts,
    });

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
