/**
 * Item Icons - 8x8 crisp pixel glyphs for inventory items (#863 prototypes C, D)
 *
 * Each glyph is a pixel map of 8 rows x 8 chars: "." is empty, and digits
 * pick a theme palette slot. Every lit pixel renders as one <rect>, filled
 * through a theme CSS variable (never a hex literal), so glyphs follow the
 * active GlyphKit theme. SVGs are aria-hidden — the Icon component supplies
 * the accessible name.
 */

import type { SVGProps } from "react";
import type { IconDefinition } from "./icon-registry.js";

/** Palette slots used by the pixel maps, mapped to theme CSS variables. */
const ITEM_PIXEL_FILLS = {
  "1": "var(--foreground-secondary)",
  "2": "var(--color-accent-500)",
  "3": "var(--color-primary-500)",
  "4": "var(--color-accent-900)",
} as const;

type PixelSlot = keyof typeof ITEM_PIXEL_FILLS;

/** An 8x8 pixel map: 8 rows of 8 chars. */
type PixelMap = readonly [string, string, string, string, string, string, string, string];

function isPixelSlot(char: string): char is PixelSlot {
  return Object.prototype.hasOwnProperty.call(ITEM_PIXEL_FILLS, char);
}

/**
 * Create a crisp 8x8 pixel SVG component from a pixel map.
 */
function createPixelIcon(map: PixelMap) {
  const pixels: { x: number; y: number; fill: string }[] = [];
  map.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const char = row[x];
      if (char !== undefined && isPixelSlot(char)) {
        pixels.push({ x, y, fill: ITEM_PIXEL_FILLS[char] });
      }
    }
  });

  const PixelItemIcon = (props: SVGProps<SVGSVGElement>) => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 8 8"
      shapeRendering="crispEdges"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {pixels.map(({ x, y, fill }) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} style={{ fill }} />
      ))}
    </svg>
  );
  PixelItemIcon.displayName = "PixelItemIcon";
  return PixelItemIcon;
}

/** Pixel maps from Prototype C. */
const ITEM_PIXEL_MAPS = {
  sword: ["......22", ".....221", "....221.", "...221..", "4.221...", ".44.....", ".44.....", "4..4...."],
  axe: ["...222..", "..2222..", "..22.4..", "....4...", "...4....", "..4.....", ".4......", "4......."],
  coat: ["..3..3..", ".333333.", "33333333", "3.3333.3", "3.3333.3", "..3333..", "..3..3..", "..3..3.."],
  tonic: ["...44...", "...11...", "..1..1..", ".122221.", ".122221.", ".122221.", "..1111..", "........"],
  lockpicks: ["1.......", ".1......", "..1.....", "...1..1.", "....11..", "....11..", "...4..4.", "..4....."],
  key: [".444....", "4..4....", "4..4....", ".4444444", ".....4.4", ".....4.4", "........", "........"],
  rope: ["..4444..", ".4....4.", "4..44..4", "4.4..4.4", "4.4..4.4", "4..44..4", ".4....4.", "..4444.."],
  page: ["111111..", "1....11.", "1.22..1.", "1......1", "1.222..1", "1......1", "1.22...1", "11111111"],
  stone: ["........", "..1111..", ".111111.", "11111111", "1111111.", ".11111..", "........", "........"],
  shield: ["11111111", "1......1", "1......1", "1......1", ".1....1.", ".1....1.", "..1..1..", "...11..."],
} as const satisfies Record<string, PixelMap>;

const ItemSwordIcon = createPixelIcon(ITEM_PIXEL_MAPS.sword);
const ItemAxeIcon = createPixelIcon(ITEM_PIXEL_MAPS.axe);
const ItemCoatIcon = createPixelIcon(ITEM_PIXEL_MAPS.coat);
const ItemTonicIcon = createPixelIcon(ITEM_PIXEL_MAPS.tonic);
const ItemLockpicksIcon = createPixelIcon(ITEM_PIXEL_MAPS.lockpicks);
const ItemKeyIcon = createPixelIcon(ITEM_PIXEL_MAPS.key);
const ItemRopeIcon = createPixelIcon(ITEM_PIXEL_MAPS.rope);
const ItemPageIcon = createPixelIcon(ITEM_PIXEL_MAPS.page);
const ItemStoneIcon = createPixelIcon(ITEM_PIXEL_MAPS.stone);
const ItemShieldIcon = createPixelIcon(ITEM_PIXEL_MAPS.shield);

/**
 * Item icon definitions. The six `item-<type>` ids cover every item type
 * (weapon, armor, consumable, key, quest, misc), so any item has a glyph;
 * the rest are specific item glyphs.
 */
const itemIconDefinitions: Record<string, IconDefinition> = {
  // One per item type
  "item-weapon": { name: "weapon", category: "item", svg: ItemSwordIcon, emoji: "⚔️" },
  "item-armor": { name: "armor", category: "item", svg: ItemCoatIcon, emoji: "🛡️" },
  "item-consumable": { name: "consumable", category: "item", svg: ItemTonicIcon, emoji: "🧪" },
  "item-key": { name: "key", category: "item", svg: ItemKeyIcon, emoji: "🔑" },
  "item-quest": { name: "quest item", category: "item", svg: ItemPageIcon, emoji: "📜" },
  "item-misc": { name: "item", category: "item", svg: ItemRopeIcon, emoji: "📦" },

  // Specific items
  "item-sword": { name: "sword", category: "item", svg: ItemSwordIcon, emoji: "🗡️" },
  "item-axe": { name: "axe", category: "item", svg: ItemAxeIcon, emoji: "🪓" },
  "item-shield": { name: "shield", category: "item", svg: ItemShieldIcon, emoji: "🛡️" },
  "item-coat": { name: "coat", category: "item", svg: ItemCoatIcon, emoji: "🧥" },
  "item-tonic": { name: "tonic", category: "item", svg: ItemTonicIcon, emoji: "🧪" },
  "item-lockpicks": { name: "lockpicks", category: "item", svg: ItemLockpicksIcon, emoji: "🔧" },
  "item-rope": { name: "rope", category: "item", svg: ItemRopeIcon, emoji: "🪢" },
  "item-page": { name: "page", category: "item", svg: ItemPageIcon, emoji: "📄" },
  "item-stone": { name: "stone", category: "item", svg: ItemStoneIcon, emoji: "🪨" },
};

export { itemIconDefinitions, ITEM_PIXEL_MAPS, ITEM_PIXEL_FILLS };
