/**
 * Archetype XML Parser
 *
 * Parses XML output for archetypes into WorldArchetype schema.
 */

import { WorldArchetypeSchema, type WorldArchetype } from "@rpg-mcp/worlds";
import {
  extractRequiredTag,
  extractTag,
  extractAllTags,
  extractRequiredInt,
  extractClampedInt,
} from "../xml-parser.js";

/**
 * Parse archetypes from XML output.
 *
 * Expected format:
 * ```xml
 * <archetypes>
 *   <archetype>
 *     <id>archetype:shadow-dancer</id>
 *     <name>Shadow Dancer</name>
 *     <tagline>Master of darkness and misdirection</tagline>
 *     <description>A nimble warrior who uses shadows as both weapon and shield.</description>
 *
 *     <starting>
 *       <abilities>
 *         <str>-1</str>
 *         <agi>2</agi>
 *         <wit>1</wit>
 *         <con>0</con>
 *       </abilities>
 *       <hp>6</hp>
 *       <max_hp>6</max_hp>
 *     </starting>
 *
 *     <starting_items>
 *       <item>item:obsidian-daggers</item>
 *       <item>item:smoke-bombs</item>
 *     </starting_items>
 *
 *     <features>
 *       <feature>
 *         <id>feature:shadow-step</id>
 *         <name>Shadow Step</name>
 *         <description>Once per encounter, teleport to any shadow within 30 feet.</description>
 *       </feature>
 *     </features>
 *
 *     <playstyle>Hit-and-run tactics, exploiting darkness and positioning.</playstyle>
 *     <background>Shadow dancers train in secret monasteries...</background>
 *     <flavor>The darkness is not your enemy—it is your ally.</flavor>
 *   </archetype>
 * </archetypes>
 * ```
 */
export function parseArchetypesXML(output: string): WorldArchetype[] {
  const archetypesBlock = extractRequiredTag(output, "archetypes");
  const archetypeBlocks = extractAllTags(archetypesBlock, "archetype");

  return archetypeBlocks.map((block) => {
    // Parse starting stats
    const startingBlock = extractRequiredTag(block, "starting");
    const abilitiesBlock = extractRequiredTag(startingBlock, "abilities");

    // Clamp abilities to valid range [-3, 3] since LLMs may generate out-of-bounds values
    const starting = {
      abilities: {
        STR: extractClampedInt(abilitiesBlock, "str", -3, 3),
        AGI: extractClampedInt(abilitiesBlock, "agi", -3, 3),
        WIT: extractClampedInt(abilitiesBlock, "wit", -3, 3),
        CON: extractClampedInt(abilitiesBlock, "con", -3, 3),
      },
      hp: extractRequiredInt(startingBlock, "hp"),
      maxHp: extractRequiredInt(startingBlock, "max_hp"),
    };

    // Parse starting items
    const startingItemsBlock = extractTag(block, "starting_items");
    const startingItems = startingItemsBlock
      ? extractAllTags(startingItemsBlock, "item")
      : [];

    // Parse features
    const featuresBlock = extractTag(block, "features");
    const features = featuresBlock
      ? extractAllTags(featuresBlock, "feature").map((featureBlock) => ({
          id: extractRequiredTag(featureBlock, "id"),
          name: extractRequiredTag(featureBlock, "name"),
          description: extractRequiredTag(featureBlock, "description"),
        }))
      : [];

    const archetype: WorldArchetype = {
      id: extractRequiredTag(block, "id"),
      name: extractRequiredTag(block, "name"),
      tagline: extractRequiredTag(block, "tagline"),
      description: extractRequiredTag(block, "description"),
      starting,
      startingItems,
      features,
      playstyle: extractRequiredTag(block, "playstyle"),
      background: extractRequiredTag(block, "background"),
      flavor: extractRequiredTag(block, "flavor"),
    };

    // Validate against Zod schema
    return WorldArchetypeSchema.parse(archetype);
  });
}
