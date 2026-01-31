/**
 * Item XML Parser
 *
 * Parses XML output for items into WorldItem schema.
 */

import { WorldItemSchema, type WorldItem } from "@rpg-mcp/worlds";
import {
  extractRequiredTag,
  extractTag,
  extractAllTags,
  extractRequiredInt,
  extractRequiredEnum,
} from "../xml-parser.js";

const ITEM_KIND_VALUES = ["weapon", "armor", "consumable", "special", "misc"] as const;
const ABILITY_VALUES = ["STR", "AGI", "WIT", "CON"] as const;

/**
 * Parse items from XML output.
 *
 * Expected format:
 * ```xml
 * <items>
 *   <item>
 *     <id>item:obsidian-daggers</id>
 *     <name>Obsidian Daggers</name>
 *     <kind>weapon</kind>
 *     <description>Twin blades of volcanic glass, wickedly sharp.</description>
 *     <flavor>Forged in the heart of a dying volcano.</flavor>
 *     <tags>
 *       <tag>melee</tag>
 *       <tag>finesse</tag>
 *     </tags>
 *     <slots>1</slots>
 *
 *     <weapon>
 *       <damage>1d6</damage>
 *       <ability>AGI</ability>
 *       <properties>
 *         <property>light</property>
 *         <property>thrown</property>
 *       </properties>
 *     </weapon>
 *   </item>
 *
 *   <item>
 *     <id>item:leather-armor</id>
 *     <name>Leather Armor</name>
 *     <kind>armor</kind>
 *     <description>Supple leather that offers protection without hindering movement.</description>
 *     <flavor>Battle-worn but well-maintained.</flavor>
 *     <tags>
 *       <tag>light</tag>
 *     </tags>
 *     <slots>2</slots>
 *
 *     <armor>
 *       <damage_reduction>1</damage_reduction>
 *       <properties>
 *         <property>flexible</property>
 *       </properties>
 *     </armor>
 *   </item>
 *
 *   <item>
 *     <id>item:healing-potion</id>
 *     <name>Healing Potion</name>
 *     <kind>consumable</kind>
 *     <description>A ruby-red liquid that mends wounds.</description>
 *     <flavor>Tastes like cherries and regret.</flavor>
 *     <tags>
 *       <tag>healing</tag>
 *     </tags>
 *     <slots>1</slots>
 *
 *     <consumable>
 *       <uses>1</uses>
 *       <effect>heal</effect>
 *       <effect_description>Restore 1d6+2 HP.</effect_description>
 *     </consumable>
 *   </item>
 * </items>
 * ```
 */
export function parseItemsXML(output: string): WorldItem[] {
  const itemsBlock = extractRequiredTag(output, "items");
  const itemBlocks = extractAllTags(itemsBlock, "item");

  return itemBlocks.map((block) => {
    const kind = extractRequiredEnum(block, "kind", ITEM_KIND_VALUES);

    // Parse tags
    const tagsBlock = extractTag(block, "tags");
    const tags = tagsBlock ? extractAllTags(tagsBlock, "tag") : [];

    // Parse weapon properties if present
    const weaponBlock = extractTag(block, "weapon");
    const weapon = weaponBlock
      ? {
          damage: extractRequiredTag(weaponBlock, "damage"),
          ability: extractRequiredEnum(weaponBlock, "ability", ABILITY_VALUES),
          properties: (() => {
            const propsBlock = extractTag(weaponBlock, "properties");
            return propsBlock ? extractAllTags(propsBlock, "property") : undefined;
          })(),
        }
      : undefined;

    // Parse armor properties if present
    const armorBlock = extractTag(block, "armor");
    const armor = armorBlock
      ? {
          damageReduction: extractRequiredInt(armorBlock, "damage_reduction"),
          properties: (() => {
            const propsBlock = extractTag(armorBlock, "properties");
            return propsBlock ? extractAllTags(propsBlock, "property") : undefined;
          })(),
        }
      : undefined;

    // Parse consumable properties if present
    const consumableBlock = extractTag(block, "consumable");
    const consumable = consumableBlock
      ? {
          uses: extractRequiredInt(consumableBlock, "uses"),
          effect: extractRequiredTag(consumableBlock, "effect"),
          effectDescription: extractRequiredTag(consumableBlock, "effect_description"),
        }
      : undefined;

    const item: WorldItem = {
      id: extractRequiredTag(block, "id"),
      name: extractRequiredTag(block, "name"),
      kind,
      description: extractRequiredTag(block, "description"),
      flavor: extractRequiredTag(block, "flavor"),
      tags,
      slots: extractRequiredInt(block, "slots"),
      weapon,
      armor,
      consumable,
    };

    // Validate against Zod schema
    return WorldItemSchema.parse(item);
  });
}
