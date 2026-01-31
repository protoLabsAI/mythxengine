/**
 * Location XML Parser
 *
 * Parses XML output for locations into WorldLocation schema.
 */

import { WorldLocationSchema, type WorldLocation } from "@rpg-mcp/worlds";
import {
  extractRequiredTag,
  extractTag,
  extractAllTags,
  extractRequiredEnum,
} from "../xml-parser.js";

const LOCATION_TYPE_VALUES = [
  "settlement",
  "dungeon",
  "wilderness",
  "landmark",
  "building",
] as const;

/**
 * Parse locations from XML output.
 *
 * Expected format:
 * ```xml
 * <locations>
 *   <location>
 *     <id>location:rusty-anchor</id>
 *     <name>The Rusty Anchor</name>
 *     <description>A weathered dockside tavern where sailors trade stories and secrets.</description>
 *     <type>building</type>
 *     <atmosphere>Smoke hangs in the air, mingling with the smell of salt and cheap ale.</atmosphere>
 *
 *     <features>
 *       <feature>A hidden back room for private meetings</feature>
 *       <feature>A trapdoor leading to smuggling tunnels</feature>
 *       <feature>An ancient anchor mounted above the bar</feature>
 *     </features>
 *
 *     <connections>
 *       <connection>location:docks</connection>
 *       <connection>location:smuggler-tunnels</connection>
 *     </connections>
 *
 *     <encounters>
 *       <encounter>encounter:bar-brawl</encounter>
 *       <encounter>encounter:informant-meeting</encounter>
 *     </encounters>
 *
 *     <npcs>
 *       <npc>npc:one-eyed-jack</npc>
 *       <npc>npc:mysterious-stranger</npc>
 *     </npcs>
 *
 *     <secrets>
 *       <secret>The anchor is actually enchanted and points to buried treasure</secret>
 *       <secret>The owner is a retired pirate with a bounty on his head</secret>
 *     </secrets>
 *
 *     <gm_notes>This is a hub for information. Most NPCs here know rumors.</gm_notes>
 *   </location>
 * </locations>
 * ```
 */
export function parseLocationsXML(output: string): WorldLocation[] {
  const locationsBlock = extractRequiredTag(output, "locations");
  const locationBlocks = extractAllTags(locationsBlock, "location");

  return locationBlocks.map((block) => {
    // Parse features
    const featuresBlock = extractTag(block, "features");
    const features = featuresBlock
      ? extractAllTags(featuresBlock, "feature")
      : [];

    // Parse connections
    const connectionsBlock = extractTag(block, "connections");
    const connections = connectionsBlock
      ? extractAllTags(connectionsBlock, "connection")
      : [];

    // Parse encounters
    const encountersBlock = extractTag(block, "encounters");
    const encounters = encountersBlock
      ? extractAllTags(encountersBlock, "encounter")
      : [];

    // Parse NPCs
    const npcsBlock = extractTag(block, "npcs");
    const npcs = npcsBlock ? extractAllTags(npcsBlock, "npc") : [];

    // Parse secrets (optional)
    const secretsBlock = extractTag(block, "secrets");
    const secrets = secretsBlock
      ? extractAllTags(secretsBlock, "secret")
      : undefined;

    const location: WorldLocation = {
      id: extractRequiredTag(block, "id"),
      name: extractRequiredTag(block, "name"),
      description: extractRequiredTag(block, "description"),
      type: extractRequiredEnum(block, "type", LOCATION_TYPE_VALUES),
      atmosphere: extractRequiredTag(block, "atmosphere"),
      features,
      connections,
      encounters,
      npcs,
      secrets,
      gmNotes: extractTag(block, "gm_notes"),
    };

    // Validate against Zod schema
    return WorldLocationSchema.parse(location);
  });
}
