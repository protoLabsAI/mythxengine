/**
 * Encounter XML Parser
 *
 * Parses XML output for encounters into WorldEncounter schema.
 */

import { WorldEncounterSchema, type WorldEncounter } from "@rpg-mcp/worlds";
import {
  extractRequiredTag,
  extractTag,
  extractAllTags,
  extractRequiredInt,
  extractRequiredEnum,
  extractOptionalEnum,
  extractBoolean,
} from "../xml-parser.js";

const ENCOUNTER_TYPE_VALUES = ["combat", "event", "social"] as const;
const ABILITY_VALUES = ["STR", "AGI", "WIT", "CON"] as const;
const SURPRISE_VALUES = ["none", "enemies", "party"] as const;
const LIGHTING_VALUES = ["bright", "dim", "dark"] as const;
const TERRAIN_VALUES = ["open", "cramped", "hazardous"] as const;
const ATTITUDE_VALUES = ["hostile", "unfriendly", "neutral", "friendly", "allied"] as const;

/**
 * Parse encounters from XML output.
 *
 * Expected format:
 * ```xml
 * <encounters>
 *   <encounter>
 *     <id>encounter:ambush-at-crossroads</id>
 *     <name>Ambush at the Crossroads</name>
 *     <type>combat</type>
 *     <description>Bandits lurk in the shadows, waiting to spring their trap.</description>
 *     <text>As you round the bend, arrows whistle from the treeline...</text>
 *     <gm_guidance>Let the players spot signs of ambush with a WIT check.</gm_guidance>
 *
 *     <outcomes>
 *       <outcome>Players defeat the bandits and loot their camp</outcome>
 *       <outcome>Players negotiate or intimidate their way out</outcome>
 *       <outcome>Players are captured and must escape</outcome>
 *     </outcomes>
 *
 *     <combat>
 *       <monsters>
 *         <monster>
 *           <monster_id>monster:bandit</monster_id>
 *           <count>1d4+2</count>
 *         </monster>
 *         <monster>
 *           <monster_id>monster:bandit-captain</monster_id>
 *           <count>1</count>
 *         </monster>
 *       </monsters>
 *       <surprise>enemies</surprise>
 *       <environment>
 *         <lighting>dim</lighting>
 *         <terrain>hazardous</terrain>
 *         <hazards>
 *           <hazard>Pit traps along the road</hazard>
 *           <hazard>Fallen logs block retreat</hazard>
 *         </hazards>
 *       </environment>
 *     </combat>
 *   </encounter>
 *
 *   <encounter>
 *     <id>encounter:mysterious-stranger</id>
 *     <name>The Mysterious Stranger</name>
 *     <type>social</type>
 *     <description>A cloaked figure offers cryptic information.</description>
 *     <text>A figure steps from the shadows, face hidden beneath a hood...</text>
 *     <gm_guidance>The stranger knows about the cult but has their own agenda.</gm_guidance>
 *
 *     <outcomes>
 *       <outcome>Players gain valuable information</outcome>
 *       <outcome>Players make an enemy</outcome>
 *     </outcomes>
 *
 *     <social>
 *       <npcs>
 *         <npc_id>npc:mysterious-stranger</npc_id>
 *       </npcs>
 *       <initial_attitude>neutral</initial_attitude>
 *       <negotiable>true</negotiable>
 *     </social>
 *   </encounter>
 *
 *   <encounter>
 *     <id>encounter:collapsing-bridge</id>
 *     <name>The Collapsing Bridge</name>
 *     <type>event</type>
 *     <description>The ancient stone bridge begins to crumble underfoot.</description>
 *     <text>Cracks spider across the stone as the bridge groans ominously...</text>
 *     <gm_guidance>Give players one round to react before collapse.</gm_guidance>
 *
 *     <outcomes>
 *       <outcome>Everyone crosses safely</outcome>
 *       <outcome>Someone falls but is rescued</outcome>
 *       <outcome>Bridge collapses, party separated</outcome>
 *     </outcomes>
 *
 *     <event>
 *       <choices>
 *         <choice>
 *           <text>Sprint across before it collapses</text>
 *           <test>
 *             <ability>AGI</ability>
 *             <difficulty>12</difficulty>
 *           </test>
 *           <success_outcome>You dash across just as stones tumble into the chasm.</success_outcome>
 *           <failure_outcome>You stumble and grab the edge as the bridge falls away.</failure_outcome>
 *         </choice>
 *         <choice>
 *           <text>Find another way around</text>
 *           <success_outcome>You discover a hidden path, but it costs time.</success_outcome>
 *         </choice>
 *       </choices>
 *     </event>
 *   </encounter>
 * </encounters>
 * ```
 */
export function parseEncountersXML(output: string): WorldEncounter[] {
  const encountersBlock = extractRequiredTag(output, "encounters");
  const encounterBlocks = extractAllTags(encountersBlock, "encounter");

  return encounterBlocks.map((block) => {
    const type = extractRequiredEnum(block, "type", ENCOUNTER_TYPE_VALUES);

    // Parse outcomes
    const outcomesBlock = extractRequiredTag(block, "outcomes");
    const outcomes = extractAllTags(outcomesBlock, "outcome");

    // Parse combat setup if present
    const combatBlock = extractTag(block, "combat");
    const combat = combatBlock
      ? {
          monsters: extractAllTags(
            extractRequiredTag(combatBlock, "monsters"),
            "monster"
          ).map((monsterBlock) => ({
            monsterId: extractRequiredTag(monsterBlock, "monster_id"),
            count: (() => {
              const countStr = extractRequiredTag(monsterBlock, "count");
              const num = parseInt(countStr, 10);
              return isNaN(num) ? countStr : num; // Return dice expression or number
            })(),
          })),
          surprise: extractOptionalEnum(combatBlock, "surprise", SURPRISE_VALUES),
          environment: (() => {
            const envBlock = extractTag(combatBlock, "environment");
            if (!envBlock) return undefined;
            const hazardsBlock = extractTag(envBlock, "hazards");
            return {
              lighting: extractRequiredEnum(envBlock, "lighting", LIGHTING_VALUES),
              terrain: extractRequiredEnum(envBlock, "terrain", TERRAIN_VALUES),
              hazards: hazardsBlock
                ? extractAllTags(hazardsBlock, "hazard")
                : undefined,
            };
          })(),
        }
      : undefined;

    // Parse social setup if present
    const socialBlock = extractTag(block, "social");
    const social = socialBlock
      ? {
          npcIds: extractAllTags(
            extractRequiredTag(socialBlock, "npcs"),
            "npc_id"
          ),
          initialAttitude: extractRequiredEnum(
            socialBlock,
            "initial_attitude",
            ATTITUDE_VALUES
          ),
          negotiable: extractBoolean(socialBlock, "negotiable", true),
        }
      : undefined;

    // Parse event setup if present
    const eventBlock = extractTag(block, "event");
    const event = eventBlock
      ? {
          choices: extractAllTags(
            extractRequiredTag(eventBlock, "choices"),
            "choice"
          ).map((choiceBlock) => {
            const testBlock = extractTag(choiceBlock, "test");
            return {
              text: extractRequiredTag(choiceBlock, "text"),
              test: testBlock
                ? {
                    ability: extractRequiredEnum(testBlock, "ability", ABILITY_VALUES),
                    difficulty: extractRequiredInt(testBlock, "difficulty"),
                  }
                : undefined,
              successOutcome: extractRequiredTag(choiceBlock, "success_outcome"),
              failureOutcome: extractTag(choiceBlock, "failure_outcome"),
            };
          }),
        }
      : undefined;

    const encounter: WorldEncounter = {
      id: extractRequiredTag(block, "id"),
      name: extractRequiredTag(block, "name"),
      type,
      description: extractRequiredTag(block, "description"),
      text: extractRequiredTag(block, "text"),
      gmGuidance: extractRequiredTag(block, "gm_guidance"),
      outcomes,
      combat,
      event,
      social,
    };

    // Validate against Zod schema
    return WorldEncounterSchema.parse(encounter);
  });
}
