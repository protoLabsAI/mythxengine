"use client";

import { forwardRef } from "react";
import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";
import { PixelCard } from "@mythxengine/mythx-theme/motion";
import type {
  Item,
  ItemRarity,
  WeaponItem,
  ArmorItem,
  ConsumableItem,
  ItemStatModifier,
} from "@mythxengine/types";

/**
 * Rarity color mapping
 */
const rarityColors: Record<ItemRarity, string> = {
  common: "var(--foreground-muted)",
  uncommon: "var(--success)",
  rare: "var(--info)",
  epic: "var(--primary)",
  legendary: "var(--warning)",
};

/**
 * Rarity text classes
 */
const rarityTextClasses: Record<ItemRarity, string> = {
  common: "text-[var(--foreground-muted)]",
  uncommon: "text-[var(--success)]",
  rare: "text-[var(--info)]",
  epic: "text-[var(--primary)]",
  legendary: "text-[var(--warning)]",
};

/**
 * Rarity display names
 */
const rarityNames: Record<ItemRarity, string> = {
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
  epic: "Epic",
  legendary: "Legendary",
};

/**
 * Item type display names
 */
const typeNames: Record<string, string> = {
  weapon: "Weapon",
  armor: "Armor",
  consumable: "Consumable",
  key: "Key Item",
  quest: "Quest Item",
  misc: "Miscellaneous",
  material: "Material",
  accessory: "Accessory",
};

/**
 * Card variant types
 */
export type ItemCardVariant = "tooltip" | "compact" | "detailed";

/**
 * Props for ItemCard component
 */
export interface ItemCardProps {
  /** Item to display */
  item: Item;
  /** Visual variant */
  variant?: ItemCardVariant;
  /** Whether the card is selected */
  isSelected?: boolean;
  /** Show comparison arrows (for equipment) */
  comparison?: {
    stat: string;
    current: number;
    equipped: number;
  }[];
  /** Click handler */
  onClick?: () => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Stat modifier display component
 */
function StatModifier({ stat, value, type }: ItemStatModifier) {
  const isPositive = value > 0;
  const displayValue = type === "percent" ? `${value}%` : value;

  return (
    <span
      className={cn(
        "font-mono text-[length:var(--typo-label)]",
        isPositive ? "text-[var(--success)]" : "text-[var(--error)]"
      )}
    >
      {isPositive ? "+" : ""}
      {displayValue} {stat}
    </span>
  );
}

/**
 * Comparison arrow indicator
 */
function ComparisonArrow({ current, equipped }: { current: number; equipped: number }) {
  if (current === equipped) return null;
  const isUpgrade = current > equipped;

  return (
    <span
      className={cn(
        "text-[length:var(--typo-body)] font-pixel",
        isUpgrade ? "text-[var(--success)]" : "text-[var(--error)]"
      )}
    >
      {isUpgrade ? "▲" : "▼"}
    </span>
  );
}

/**
 * ItemCard - Display item details in various formats
 *
 * Three variants:
 * - `tooltip`: Minimal info for hover states
 * - `compact`: Single-line for lists
 * - `detailed`: Full stats for inspection panel
 *
 * @example
 * ```tsx
 * // Tooltip on hover
 * <ItemCard item={sword} variant="tooltip" />
 *
 * // Compact list item
 * <ItemCard item={potion} variant="compact" onClick={() => select(potion)} />
 *
 * // Full detail panel
 * <ItemCard item={armor} variant="detailed" />
 * ```
 */
export const ItemCard = forwardRef<HTMLDivElement, ItemCardProps>(function ItemCard(
  { item, variant = "detailed", isSelected = false, comparison, onClick, className },
  ref
) {
  const rarity = item.rarity ?? "common";
  const isWeapon = item.type === "weapon";
  const isArmor = item.type === "armor";
  const isConsumable = item.type === "consumable";

  // Tooltip variant - minimal
  if (variant === "tooltip") {
    return (
      <div
        ref={ref}
        className={cn(pixelSurface, "p-2 max-w-[200px]", className)}
        style={{ borderColor: rarityColors[rarity] }}
      >
        <div className="flex items-center gap-2 mb-1">
          <span className="text-[length:var(--typo-title)]">{item.icon ?? "📦"}</span>
          <span
            className={cn(
              "font-pixel text-[length:var(--typo-heading)]",
              rarityTextClasses[rarity]
            )}
          >
            {item.name}
          </span>
        </div>
        <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] line-clamp-2">
          {item.description}
        </p>
      </div>
    );
  }

  // Compact variant - single line
  if (variant === "compact") {
    return (
      <PixelCard
        ref={ref}
        variant="selectable"
        selected={isSelected}
        onClick={onClick}
        className={cn("p-2 rounded-none", pixelSurface, onClick && "cursor-pointer", className)}
        style={{ borderColor: rarityColors[rarity] }}
      >
        <div className="flex items-center gap-2">
          <span className="text-[length:var(--typo-title)] shrink-0">{item.icon ?? "📦"}</span>
          <span
            className={cn(
              "font-pixel text-[length:var(--typo-heading)] truncate flex-1",
              rarityTextClasses[rarity]
            )}
          >
            {item.name}
          </span>
          {item.quantity > 1 && (
            <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] font-mono">
              x{item.quantity}
            </span>
          )}
          {isWeapon && (
            <span className="text-[length:var(--typo-label)] text-[var(--foreground-secondary)] font-mono">
              {(item as WeaponItem).damage}
            </span>
          )}
          {isArmor && (
            <span className="text-[length:var(--typo-label)] text-[var(--foreground-secondary)] font-mono">
              🛡 {(item as ArmorItem).armorValue}
            </span>
          )}
        </div>
      </PixelCard>
    );
  }

  // Detailed variant - full info
  return (
    <PixelCard
      ref={ref}
      variant="selectable"
      selected={isSelected}
      onClick={onClick}
      className={cn("p-3 rounded-none", pixelSurface, onClick && "cursor-pointer", className)}
      style={{ borderColor: rarityColors[rarity] }}
    >
      {/* Header */}
      <div className="flex items-start gap-3 mb-2">
        <span className="text-[length:var(--typo-title)] shrink-0">{item.icon ?? "📦"}</span>
        <div className="flex-1 min-w-0">
          <h3
            className={cn(
              "font-pixel text-[length:var(--typo-heading)] mb-0.5",
              rarityTextClasses[rarity]
            )}
          >
            {item.name}
          </h3>
          <div className="flex items-center gap-2 text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
            <span className={rarityTextClasses[rarity]}>{rarityNames[rarity]}</span>
            <span>•</span>
            <span>{typeNames[item.type]}</span>
          </div>
        </div>
        {item.quantity > 1 && (
          <span className="text-[length:var(--typo-body)] text-[var(--foreground-muted)] font-mono">
            x{item.quantity}
          </span>
        )}
      </div>

      {/* Description */}
      <p className="text-[length:var(--typo-body)] text-[var(--foreground-secondary)] mb-3">
        {item.description}
      </p>

      {/* Weapon stats */}
      {isWeapon && (
        <div className="space-y-1 mb-3">
          <div className="flex items-center justify-between">
            <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
              Damage
            </span>
            <span className="font-mono text-[length:var(--typo-body)] text-[var(--error)]">
              {(item as WeaponItem).damage}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
              Type
            </span>
            <span className="text-[length:var(--typo-label)] capitalize">
              {(item as WeaponItem).damageType}
            </span>
          </div>
          {(item as WeaponItem).twoHanded && (
            <span className="text-[length:var(--typo-label)] text-[var(--warning)]">
              Two-Handed
            </span>
          )}
        </div>
      )}

      {/* Armor stats */}
      {isArmor && (
        <div className="space-y-1 mb-3">
          <div className="flex items-center justify-between">
            <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
              Armor
            </span>
            <span className="font-mono text-[length:var(--typo-body)] text-[var(--info)]">
              🛡 {(item as ArmorItem).armorValue}
            </span>
          </div>
        </div>
      )}

      {/* Consumable stats */}
      {isConsumable && (
        <div className="space-y-1 mb-3">
          {(item as ConsumableItem).healAmount && (
            <div className="flex items-center justify-between">
              <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
                Heals
              </span>
              <span className="font-mono text-[length:var(--typo-body)] text-[var(--success)]">
                +{(item as ConsumableItem).healAmount} HP
              </span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
              Uses
            </span>
            <span className="font-mono text-[length:var(--typo-label)]">
              {(item as ConsumableItem).uses}/{(item as ConsumableItem).maxUses}
            </span>
          </div>
        </div>
      )}

      {/* Stat modifiers */}
      {(isWeapon || isArmor || item.type === "accessory") &&
        "stats" in item &&
        item.stats &&
        item.stats.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-3">
            {item.stats.map((stat, i) => (
              <StatModifier key={i} {...stat} />
            ))}
          </div>
        )}

      {/* Comparison arrows */}
      {comparison && comparison.length > 0 && (
        <div className="border-t border-[var(--foreground-muted)]/20 pt-2 mt-2">
          <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] mb-1">
            vs. Equipped:
          </p>
          <div className="flex flex-wrap gap-3">
            {comparison.map((c) => (
              <div key={c.stat} className="flex items-center gap-1">
                <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
                  {c.stat}:
                </span>
                <ComparisonArrow current={c.current} equipped={c.equipped} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Footer - value & weight */}
      <div className="flex items-center justify-between mt-3 pt-2 border-t border-[var(--foreground-muted)]/20">
        {item.value > 0 && (
          <span className="text-[length:var(--typo-label)] text-[var(--warning)] font-mono">
            💰 {item.value}g
          </span>
        )}
        {item.weight > 0 && (
          <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] font-mono">
            ⚖ {item.weight}lb
          </span>
        )}
      </div>
    </PixelCard>
  );
});

export default ItemCard;
