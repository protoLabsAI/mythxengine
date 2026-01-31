/**
 * NPC XML Parser
 *
 * Parses XML output for NPCs into WorldNPC schema.
 */

import { WorldNPCSchema, type WorldNPC } from "@rpg-mcp/worlds";
import {
  extractRequiredTag,
  extractTag,
  extractAllTags,
  extractRequiredEnum,
} from "../xml-parser.js";

const ATTITUDE_VALUES = ["friendly", "neutral", "hostile", "unknown"] as const;
const NARRATIVE_ROLE_VALUES = [
  "quest_giver",
  "ally",
  "obstacle",
  "information",
  "antagonist",
  "merchant",
  "background",
] as const;

/**
 * Parse NPCs from XML output.
 *
 * Expected format:
 * ```xml
 * <npcs>
 *   <npc>
 *     <id>npc:one-eyed-jack</id>
 *     <name>One-Eyed Jack</name>
 *     <description>A grizzled bartender with a patch over his left eye and a knowing smile.</description>
 *     <personality>Gruff but fair, with a soft spot for underdogs.</personality>
 *     <motivation>To protect his establishment and the people who depend on it.</motivation>
 *     <attitude>neutral</attitude>
 *     <narrative_role>information</narrative_role>
 *
 *     <dialogue_hints>
 *       <hint>"What'll it be, stranger?"</hint>
 *       <hint>"I've seen things in this bar you wouldn't believe."</hint>
 *       <hint>"Keep your voice down - walls have ears."</hint>
 *     </dialogue_hints>
 *
 *     <locations>
 *       <location>location:rusty-anchor</location>
 *     </locations>
 *
 *     <relationships>
 *       <relationship>
 *         <id>npc:mysterious-stranger</id>
 *         <description>Old friend from his pirate days</description>
 *       </relationship>
 *       <relationship>
 *         <id>npc:crime-boss</id>
 *         <description>Uneasy truce after past conflict</description>
 *       </relationship>
 *     </relationships>
 *
 *     <secrets>
 *       <secret>He was once a notorious pirate captain</secret>
 *       <secret>He knows where the cult holds their meetings</secret>
 *     </secrets>
 *   </npc>
 * </npcs>
 * ```
 */
export function parseNPCsXML(output: string): WorldNPC[] {
  const npcsBlock = extractRequiredTag(output, "npcs");
  const npcBlocks = extractAllTags(npcsBlock, "npc");

  return npcBlocks.map((block) => {
    // Parse dialogue hints
    const dialogueHintsBlock = extractTag(block, "dialogue_hints");
    const dialogueHints = dialogueHintsBlock
      ? extractAllTags(dialogueHintsBlock, "hint")
      : [];

    // Parse locations (optional)
    const locationsBlock = extractTag(block, "locations");
    const locations = locationsBlock
      ? extractAllTags(locationsBlock, "location")
      : undefined;

    // Parse relationships (optional)
    const relationshipsBlock = extractTag(block, "relationships");
    const relationships = relationshipsBlock
      ? extractAllTags(relationshipsBlock, "relationship").reduce(
          (acc, relBlock) => {
            const id = extractRequiredTag(relBlock, "id");
            const description = extractRequiredTag(relBlock, "description");
            acc[id] = description;
            return acc;
          },
          {} as Record<string, string>
        )
      : undefined;

    // Parse secrets (optional)
    const secretsBlock = extractTag(block, "secrets");
    const secrets = secretsBlock
      ? extractAllTags(secretsBlock, "secret")
      : undefined;

    const npc: WorldNPC = {
      id: extractRequiredTag(block, "id"),
      name: extractRequiredTag(block, "name"),
      description: extractRequiredTag(block, "description"),
      personality: extractRequiredTag(block, "personality"),
      motivation: extractRequiredTag(block, "motivation"),
      attitude: extractRequiredEnum(block, "attitude", ATTITUDE_VALUES),
      dialogueHints,
      narrativeRole: extractRequiredEnum(
        block,
        "narrative_role",
        NARRATIVE_ROLE_VALUES
      ),
      locations,
      relationships,
      secrets,
    };

    // Validate against Zod schema
    return WorldNPCSchema.parse(npc);
  });
}
