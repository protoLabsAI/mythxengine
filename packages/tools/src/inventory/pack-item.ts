/**
 * World-pack items become inventory items
 *
 * A pack describes an item one way (`kind`, `weapon`, `armor`,
 * `consumable` blocks) and a character's inventory another (`type`, flat
 * fields). Nothing converted between them, so a pack item added or bought
 * arrived with no `type` — it couldn't be equipped, and pack armor never
 * reached combat at all (#824).
 *
 * A pack armor's `armor.damageReduction` is its **armor value**: what a
 * hit must meet to get through, and to break it in worlds where armor
 * breaks (#787). It is not the defender's damage reduction from #819,
 * which comes off every hit — feeding it there would count it twice. The
 * pack field's name is misleading and #834 renames it; this is the single
 * place the mapping happens.
 */

import type { Item } from "@mythxengine/types";

/** A world pack's item, as `WorldItemSchema` stores it. */
interface PackItem {
  id?: string;
  name?: string;
  kind?: string;
  description?: string;
  flavor?: string;
  tags?: string[];
  slots?: number;
  weapon?: { damage?: string; ability?: string; properties?: string[]; damageType?: string };
  armor?: { damageReduction?: number; properties?: string[] };
  consumable?: { uses?: number; effect?: string; effectDescription?: string };
  [key: string]: unknown;
}

/** Pack kinds an inventory understands; anything else is `misc`. */
const TYPE_BY_KIND: Record<string, Item["type"]> = {
  weapon: "weapon",
  armor: "armor",
  consumable: "consumable",
  special: "misc",
  misc: "misc",
};

/**
 * Convert a pack item into the inventory's shape. Unknown fields ride
 * along, so a pack that carries more than the schema knows keeps it.
 */
export function packItemToInventoryItem(template: unknown, overrides: Partial<Item> = {}): Item {
  const pack = (template ?? {}) as PackItem;
  const { kind, weapon, armor, consumable, ...rest } = pack;

  const converted: Record<string, unknown> = {
    ...rest,
    type: TYPE_BY_KIND[kind ?? "misc"] ?? "misc",
  };

  if (weapon) {
    if (weapon.damage !== undefined) converted.damage = weapon.damage;
    if (weapon.ability !== undefined) converted.ability = weapon.ability;
    if (weapon.properties !== undefined) converted.properties = weapon.properties;
    if (weapon.damageType !== undefined) converted.damageType = weapon.damageType;
  }

  // The pack's `damageReduction` is the armor value (see the header)
  if (armor) {
    converted.armorValue = armor.damageReduction ?? 0;
    if (armor.properties !== undefined) converted.properties = armor.properties;
  }

  if (consumable) {
    if (consumable.uses !== undefined) {
      converted.uses = consumable.uses;
      converted.maxUses = consumable.uses;
    }
    if (consumable.effect !== undefined) converted.effect = consumable.effect;
  }

  return { ...converted, ...overrides } as Item;
}
