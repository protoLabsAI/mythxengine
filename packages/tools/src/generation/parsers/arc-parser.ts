/**
 * Arc XML Parser
 *
 * Parses XML output for arcs into WorldArc schema.
 * Arcs group related situations around a central tension.
 */

import { WorldArcSchema, type WorldArc } from "@rpg-mcp/worlds";
import {
  extractRequiredTag,
  extractTag,
  extractAllTags,
  extractRequiredEnum,
} from "../xml-parser.js";

const STATUS_VALUES = ["dormant", "foreshadowed", "active", "climax", "resolved"] as const;
const STRUCTURE_TYPE_VALUES = [
  "funnel",
  "layer_cake",
  "hub_spoke",
  "chain",
  "web",
] as const;

/**
 * Parse arcs from XML output.
 *
 * Expected format:
 * ```xml
 * <arcs>
 *   <arc>
 *     <id>arc:cult-conspiracy</id>
 *     <name>The Cult Conspiracy</name>
 *     <description>A dark cult seeks to awaken an ancient evil beneath the city.</description>
 *     <status>active</status>
 *
 *     <tension>
 *       <central_conflict>The cult races to complete their ritual before the party stops them.</central_conflict>
 *       <source>The cult's discovery of the ancient temple</source>
 *       <opposing_forces>
 *         <force>
 *           <name>The Shadow Cult</name>
 *           <goal>Awaken the Elder God</goal>
 *           <faction_id>faction:shadow-cult</faction_id>
 *         </force>
 *         <force>
 *           <name>The City Watch</name>
 *           <goal>Maintain order and protect citizens</goal>
 *         </force>
 *       </opposing_forces>
 *       <urgency>The stars align in seven days</urgency>
 *     </tension>
 *
 *     <situation_ids>
 *       <situation_id>situation:missing-heiress</situation_id>
 *       <situation_id>situation:cult-hideout</situation_id>
 *       <situation_id>situation:final-ritual</situation_id>
 *     </situation_ids>
 *
 *     <structure>
 *       <type>funnel</type>
 *       <entry_points>
 *         <entry>situation:missing-heiress</entry>
 *         <entry>situation:strange-disappearances</entry>
 *       </entry_points>
 *       <climax>situation:final-ritual</climax>
 *       <layers>
 *         <layer>
 *           <situation_id>situation:missing-heiress</situation_id>
 *           <layer_num>1</layer_num>
 *         </layer>
 *         <layer>
 *           <situation_id>situation:cult-hideout</situation_id>
 *           <layer_num>2</layer_num>
 *         </layer>
 *       </layers>
 *       <suggested_order>
 *         <situation_id>situation:missing-heiress</situation_id>
 *         <situation_id>situation:cult-hideout</situation_id>
 *         <situation_id>situation:final-ritual</situation_id>
 *       </suggested_order>
 *     </structure>
 *
 *     <resolution>
 *       <patterns>
 *         <pattern>
 *           <name>Complete Victory</name>
 *           <description>The cult is destroyed and the ritual prevented.</description>
 *           <trigger_conditions>
 *             <condition>Cult leader defeated</condition>
 *             <condition>Ritual components destroyed</condition>
 *           </trigger_conditions>
 *         </pattern>
 *       </patterns>
 *       <unlocks_arcs>
 *         <arc_id>arc:aftermath</arc_id>
 *       </unlocks_arcs>
 *       <world_changes>
 *         <change>The cult's influence is broken</change>
 *         <change>The temple is sealed</change>
 *       </world_changes>
 *     </resolution>
 *
 *     <themes>
 *       <theme>Hidden evil</theme>
 *       <theme>Race against time</theme>
 *       <theme>Corruption of power</theme>
 *     </themes>
 *
 *     <gm_guidance>
 *       <introduction>Start with rumors of disappearances, then the noble's plea.</introduction>
 *       <pacing>Escalate tension with each discovered clue. The clock is always ticking.</pacing>
 *       <key_npcs>
 *         <npc>npc:cult-leader</npc>
 *         <npc>npc:lord-vance</npc>
 *       </key_npcs>
 *       <atmosphere>Mounting dread punctuated by moments of revelation.</atmosphere>
 *     </gm_guidance>
 *   </arc>
 * </arcs>
 * ```
 */
export function parseArcsXML(output: string): WorldArc[] {
  const arcsBlock = extractRequiredTag(output, "arcs");
  const arcBlocks = extractAllTags(arcsBlock, "arc");

  return arcBlocks.map((block) => {
    // Parse tension
    const tensionBlock = extractRequiredTag(block, "tension");
    const opposingForcesBlock = extractRequiredTag(tensionBlock, "opposing_forces");

    const tension = {
      centralConflict: extractRequiredTag(tensionBlock, "central_conflict"),
      source: extractRequiredTag(tensionBlock, "source"),
      opposingForces: extractAllTags(opposingForcesBlock, "force").map((forceBlock) => ({
        name: extractRequiredTag(forceBlock, "name"),
        goal: extractRequiredTag(forceBlock, "goal"),
        factionId: extractTag(forceBlock, "faction_id"),
      })),
      urgency: extractTag(tensionBlock, "urgency"),
    };

    // Parse situation IDs
    const situationIdsBlock = extractRequiredTag(block, "situation_ids");
    const situationIds = extractAllTags(situationIdsBlock, "situation_id");

    // Parse structure
    const structureBlock = extractRequiredTag(block, "structure");
    const structureType = extractRequiredEnum(structureBlock, "type", STRUCTURE_TYPE_VALUES);

    const layersBlock = extractTag(structureBlock, "layers");
    const layers = layersBlock
      ? extractAllTags(layersBlock, "layer").reduce(
          (acc, layerBlock) => {
            const sitId = extractRequiredTag(layerBlock, "situation_id");
            const layerNum = extractRequiredTag(layerBlock, "layer_num");
            acc[sitId] = parseInt(layerNum, 10);
            return acc;
          },
          {} as Record<string, number>
        )
      : undefined;

    const entryPointsBlock = extractTag(structureBlock, "entry_points");
    const entryPoints = entryPointsBlock
      ? extractAllTags(entryPointsBlock, "entry")
      : undefined;

    const suggestedOrderBlock = extractTag(structureBlock, "suggested_order");
    const suggestedOrder = suggestedOrderBlock
      ? extractAllTags(suggestedOrderBlock, "situation_id")
      : undefined;

    const structure = {
      type: structureType,
      layers,
      entryPoints,
      climax: extractTag(structureBlock, "climax"),
      hub: extractTag(structureBlock, "hub"),
      suggestedOrder,
    };

    // Parse resolution
    const resolutionBlock = extractRequiredTag(block, "resolution");
    const patternsBlock = extractRequiredTag(resolutionBlock, "patterns");

    const resolution = {
      patterns: extractAllTags(patternsBlock, "pattern").map((patternBlock) => ({
        name: extractRequiredTag(patternBlock, "name"),
        description: extractRequiredTag(patternBlock, "description"),
        triggerConditions: extractAllTags(
          extractRequiredTag(patternBlock, "trigger_conditions"),
          "condition"
        ),
      })),
      unlocksArcs: (() => {
        const unlocksBlock = extractTag(resolutionBlock, "unlocks_arcs");
        return unlocksBlock ? extractAllTags(unlocksBlock, "arc_id") : undefined;
      })(),
      worldChanges: extractAllTags(
        extractRequiredTag(resolutionBlock, "world_changes"),
        "change"
      ),
    };

    // Parse themes
    const themesBlock = extractRequiredTag(block, "themes");
    const themes = extractAllTags(themesBlock, "theme");

    // Parse GM guidance
    const gmGuidanceBlock = extractRequiredTag(block, "gm_guidance");
    const keyNpcsBlock = extractRequiredTag(gmGuidanceBlock, "key_npcs");

    const gmGuidance = {
      introduction: extractRequiredTag(gmGuidanceBlock, "introduction"),
      pacing: extractRequiredTag(gmGuidanceBlock, "pacing"),
      keyNpcs: extractAllTags(keyNpcsBlock, "npc"),
      atmosphere: extractRequiredTag(gmGuidanceBlock, "atmosphere"),
    };

    const arc: WorldArc = {
      id: extractRequiredTag(block, "id"),
      name: extractRequiredTag(block, "name"),
      description: extractRequiredTag(block, "description"),
      tension,
      situationIds,
      structure,
      resolution,
      themes,
      gmGuidance,
      status: extractRequiredEnum(block, "status", STATUS_VALUES),
    };

    // Validate against Zod schema
    return WorldArcSchema.parse(arc);
  });
}
