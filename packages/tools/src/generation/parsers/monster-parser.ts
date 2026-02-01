/**
 * Monster XML Parser
 *
 * Parses XML output for monsters into WorldMonster schema.
 */

import { WorldMonsterSchema, type WorldMonster } from "@rpg-mcp/worlds";
import {
  extractRequiredTag,
  extractTag,
  extractAllTags,
  extractRequiredInt,
  extractOptionalInt,
  extractRequiredEnum,
  extractClampedInt,
} from "../xml-parser.js";

const THREAT_VALUES = ["minion", "standard", "elite", "boss"] as const;
const ABILITY_VALUES = ["STR", "AGI", "WIT", "CON"] as const;
const MORALE_CHECK_VALUES = ["belowHalfHP", "allyDies", "firstHit", "never"] as const;
const RANGE_VALUES = ["melee", "ranged", "any"] as const;
const TARGET_PRIORITY_VALUES = ["weakest", "strongest", "nearest", "random"] as const;

/**
 * Parse monsters from XML output.
 *
 * Expected format:
 * ```xml
 * <monsters>
 *   <monster>
 *     <id>monster:shadow-hound</id>
 *     <name>Shadow Hound</name>
 *     <description>A beast of living darkness, eyes gleaming with malevolent intelligence.</description>
 *
 *     <hp>12</hp>
 *     <armor>1</armor>
 *     <threat>standard</threat>
 *
 *     <abilities>
 *       <str>1</str>
 *       <agi>2</agi>
 *       <wit>-1</wit>
 *       <con>0</con>
 *     </abilities>
 *
 *     <attacks>
 *       <attack>
 *         <name>Shadow Bite</name>
 *         <ability>AGI</ability>
 *         <damage>1d8</damage>
 *         <properties>
 *           <property>reach</property>
 *         </properties>
 *         <flavor>The hound's jaws phase through armor.</flavor>
 *       </attack>
 *     </attacks>
 *
 *     <special_abilities>
 *       <ability>Shadow Meld: Can hide in any shadow as a bonus action.</ability>
 *       <ability>Pack Tactics: Advantage when ally is adjacent to target.</ability>
 *     </special_abilities>
 *
 *     <morale>
 *       <threshold>6</threshold>
 *       <check_when>belowHalfHP</check_when>
 *       <flees_below_hp>3</flees_below_hp>
 *     </morale>
 *
 *     <tactics>
 *       <preferred_range>melee</preferred_range>
 *       <target_priority>weakest</target_priority>
 *       <special_behavior>Attempts to flank with pack members.</special_behavior>
 *     </tactics>
 *
 *     <lore>Shadow hounds are bound to dark masters through blood rituals...</lore>
 *     <encounter_text>Crimson eyes materialize from the darkness, followed by a low growl...</encounter_text>
 *     <death_text>The hound dissolves into wisps of shadow, its eyes fading last.</death_text>
 *   </monster>
 * </monsters>
 * ```
 */
export function parseMonstersXML(output: string): WorldMonster[] {
  const monstersBlock = extractRequiredTag(output, "monsters");
  const monsterBlocks = extractAllTags(monstersBlock, "monster");

  return monsterBlocks.map((block) => {
    // Parse abilities - clamp to valid range [-3, 3]
    const abilitiesBlock = extractRequiredTag(block, "abilities");
    const abilities = {
      STR: extractClampedInt(abilitiesBlock, "str", -3, 3),
      AGI: extractClampedInt(abilitiesBlock, "agi", -3, 3),
      WIT: extractClampedInt(abilitiesBlock, "wit", -3, 3),
      CON: extractClampedInt(abilitiesBlock, "con", -3, 3),
    };

    // Parse attacks
    const attacksBlock = extractRequiredTag(block, "attacks");
    const attacks = extractAllTags(attacksBlock, "attack").map((attackBlock) => {
      const propsBlock = extractTag(attackBlock, "properties");
      return {
        name: extractRequiredTag(attackBlock, "name"),
        ability: extractRequiredEnum(attackBlock, "ability", ABILITY_VALUES),
        damage: extractRequiredTag(attackBlock, "damage"),
        properties: propsBlock ? extractAllTags(propsBlock, "property") : undefined,
        flavor: extractRequiredTag(attackBlock, "flavor"),
      };
    });

    // Parse special abilities
    const specialAbilitiesBlock = extractTag(block, "special_abilities");
    const specialAbilities = specialAbilitiesBlock
      ? extractAllTags(specialAbilitiesBlock, "ability")
      : [];

    // Parse morale
    const moraleBlock = extractRequiredTag(block, "morale");
    const morale = {
      threshold: extractRequiredInt(moraleBlock, "threshold"),
      checkWhen: extractRequiredEnum(moraleBlock, "check_when", MORALE_CHECK_VALUES),
      fleesBelowHP: extractOptionalInt(moraleBlock, "flees_below_hp"),
    };

    // Parse tactics
    const tacticsBlock = extractRequiredTag(block, "tactics");
    const tactics = {
      preferredRange: extractRequiredEnum(tacticsBlock, "preferred_range", RANGE_VALUES),
      targetPriority: extractRequiredEnum(
        tacticsBlock,
        "target_priority",
        TARGET_PRIORITY_VALUES
      ),
      specialBehavior: extractTag(tacticsBlock, "special_behavior"),
    };

    const monster: WorldMonster = {
      id: extractRequiredTag(block, "id"),
      name: extractRequiredTag(block, "name"),
      description: extractRequiredTag(block, "description"),
      hp: extractRequiredInt(block, "hp"),
      armor: extractRequiredInt(block, "armor"),
      abilities,
      threat: extractRequiredEnum(block, "threat", THREAT_VALUES),
      attacks,
      specialAbilities,
      morale,
      tactics,
      lore: extractRequiredTag(block, "lore"),
      encounterText: extractRequiredTag(block, "encounter_text"),
      deathText: extractRequiredTag(block, "death_text"),
    };

    // Validate against Zod schema
    return WorldMonsterSchema.parse(monster);
  });
}
