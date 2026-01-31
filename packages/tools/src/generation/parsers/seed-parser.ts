/**
 * World Seed XML Parser
 *
 * Parses XML output for world seed into WorldSeed schema.
 */

import { WorldSeedSchema, type WorldSeed } from "@rpg-mcp/worlds";
import {
  extractRequiredTag,
  extractTag,
  extractAllTags,
  extractRequiredEnum,
  extractOptionalEnum,
} from "../xml-parser.js";

const LETHALITY_VALUES = ["low", "medium", "high", "brutal"] as const;
const MAGIC_LEVEL_VALUES = ["none", "rare", "common", "high"] as const;
const TECHNOLOGY_LEVEL_VALUES = [
  "primitive",
  "medieval",
  "renaissance",
  "industrial",
  "modern",
  "futuristic",
] as const;
const SUPERNATURAL_PRESENCE_VALUES = ["subtle", "common", "pervasive"] as const;
const THREAT_VALUES = ["minion", "standard", "elite", "boss"] as const;
const URGENCY_VALUES = ["low", "medium", "high", "critical"] as const;
const STRUCTURE_VALUES = [
  "funnel",
  "layer_cake",
  "hub_spoke",
  "chain",
  "web",
] as const;

/**
 * Parse a world seed from XML output.
 *
 * Expected format:
 * ```xml
 * <seed>
 *   <id>world:noir-city</id>
 *   <name>Noir City</name>
 *   <tagline>Where shadows hide secrets</tagline>
 *   <core_conflict>The city teeters on the brink of gang war...</core_conflict>
 *
 *   <aesthetic>
 *     <visual_style>Rain-slicked streets, neon lights, and smoky bars</visual_style>
 *     <tone>Gritty, morally ambiguous, tension-filled</tone>
 *     <themes>
 *       <theme>Corruption</theme>
 *       <theme>Redemption</theme>
 *     </themes>
 *     <inspirations>
 *       <inspiration>Blade Runner</inspiration>
 *       <inspiration>Chinatown</inspiration>
 *     </inspirations>
 *   </aesthetic>
 *
 *   <settings>
 *     <lethality>high</lethality>
 *     <magic_level>rare</magic_level>
 *     <technology_level>industrial</technology_level>
 *     <supernatural_presence>subtle</supernatural_presence>
 *   </settings>
 *
 *   <archetype_seeds>
 *     <archetype>
 *       <name>Private Eye</name>
 *       <concept>A hardboiled detective seeking truth in a city of lies</concept>
 *     </archetype>
 *   </archetype_seeds>
 *
 *   <location_seeds>
 *     <location>
 *       <name>The Rusty Anchor</name>
 *       <concept>A dockside bar where information flows like whiskey</concept>
 *     </location>
 *   </location_seeds>
 *
 *   <npc_seeds>
 *     <npc>
 *       <name>Vince "The Shadow" Morello</name>
 *       <concept>Crime boss with a veneer of respectability</concept>
 *     </npc>
 *   </npc_seeds>
 *
 *   <monster_seeds>
 *     <monster>
 *       <name>Street Thug</name>
 *       <concept>Low-level muscle for hire</concept>
 *       <threat>minion</threat>
 *     </monster>
 *   </monster_seeds>
 *
 *   <situation_seeds>
 *     <situation>
 *       <name>The Missing Heiress</name>
 *       <concept>A wealthy family's daughter has vanished</concept>
 *       <urgency>medium</urgency>
 *     </situation>
 *   </situation_seeds>
 *
 *   <arc_seeds>
 *     <arc>
 *       <name>City on Fire</name>
 *       <concept>Gang war threatens to consume everything</concept>
 *       <structure>funnel</structure>
 *     </arc>
 *   </arc_seeds>
 * </seed>
 * ```
 */
export function parseSeedXML(output: string, campaignSeed: string): WorldSeed {
  const seedBlock = extractRequiredTag(output, "seed");

  // Parse aesthetic
  const aestheticBlock = extractRequiredTag(seedBlock, "aesthetic");
  const aesthetic = {
    visualStyle: extractRequiredTag(aestheticBlock, "visual_style"),
    tone: extractRequiredTag(aestheticBlock, "tone"),
    themes: extractAllTags(extractRequiredTag(aestheticBlock, "themes"), "theme"),
    inspirations: extractAllTags(
      extractRequiredTag(aestheticBlock, "inspirations"),
      "inspiration"
    ),
  };

  // Parse settings
  const settingsBlock = extractRequiredTag(seedBlock, "settings");
  const settings = {
    lethality: extractRequiredEnum(settingsBlock, "lethality", LETHALITY_VALUES),
    magicLevel: extractRequiredEnum(settingsBlock, "magic_level", MAGIC_LEVEL_VALUES),
    technologyLevel: extractRequiredEnum(
      settingsBlock,
      "technology_level",
      TECHNOLOGY_LEVEL_VALUES
    ),
    supernaturalPresence: extractRequiredEnum(
      settingsBlock,
      "supernatural_presence",
      SUPERNATURAL_PRESENCE_VALUES
    ),
  };

  // Parse archetype seeds
  const archetypeSeedsBlock = extractTag(seedBlock, "archetype_seeds");
  const archetypeSeeds = archetypeSeedsBlock
    ? extractAllTags(archetypeSeedsBlock, "archetype").map((block) => ({
        name: extractRequiredTag(block, "name"),
        concept: extractRequiredTag(block, "concept"),
      }))
    : [];

  // Parse location seeds
  const locationSeedsBlock = extractTag(seedBlock, "location_seeds");
  const locationSeeds = locationSeedsBlock
    ? extractAllTags(locationSeedsBlock, "location").map((block) => ({
        name: extractRequiredTag(block, "name"),
        concept: extractRequiredTag(block, "concept"),
      }))
    : [];

  // Parse NPC seeds
  const npcSeedsBlock = extractTag(seedBlock, "npc_seeds");
  const npcSeeds = npcSeedsBlock
    ? extractAllTags(npcSeedsBlock, "npc").map((block) => ({
        name: extractRequiredTag(block, "name"),
        concept: extractRequiredTag(block, "concept"),
      }))
    : [];

  // Parse monster seeds
  const monsterSeedsBlock = extractTag(seedBlock, "monster_seeds");
  const monsterSeeds = monsterSeedsBlock
    ? extractAllTags(monsterSeedsBlock, "monster").map((block) => ({
        name: extractRequiredTag(block, "name"),
        concept: extractRequiredTag(block, "concept"),
        threat: extractRequiredEnum(block, "threat", THREAT_VALUES),
      }))
    : [];

  // Parse situation seeds (optional)
  const situationSeedsBlock = extractTag(seedBlock, "situation_seeds");
  const situationSeeds = situationSeedsBlock
    ? extractAllTags(situationSeedsBlock, "situation").map((block) => ({
        name: extractRequiredTag(block, "name"),
        concept: extractRequiredTag(block, "concept"),
        urgency: extractOptionalEnum(block, "urgency", URGENCY_VALUES),
      }))
    : undefined;

  // Parse arc seeds (optional)
  const arcSeedsBlock = extractTag(seedBlock, "arc_seeds");
  const arcSeeds = arcSeedsBlock
    ? extractAllTags(arcSeedsBlock, "arc").map((block) => ({
        name: extractRequiredTag(block, "name"),
        concept: extractRequiredTag(block, "concept"),
        structure: extractOptionalEnum(block, "structure", STRUCTURE_VALUES),
      }))
    : undefined;

  const seed: WorldSeed = {
    id: extractRequiredTag(seedBlock, "id"),
    name: extractRequiredTag(seedBlock, "name"),
    tagline: extractRequiredTag(seedBlock, "tagline"),
    campaignSeed,
    aesthetic,
    settings,
    coreConflict: extractRequiredTag(seedBlock, "core_conflict"),
    archetypeSeeds,
    locationSeeds,
    npcSeeds,
    monsterSeeds,
    situationSeeds,
    arcSeeds,
    createdAt: new Date().toISOString(),
  };

  // Validate against Zod schema
  return WorldSeedSchema.parse(seed);
}
