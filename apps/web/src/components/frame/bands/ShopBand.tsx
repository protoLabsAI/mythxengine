"use client";

/**
 * Shop band — item grid with rarity coloring, gold badge, keeper
 * flavor. Selection is controlled; purchase/sell flows ride on the
 * parser actions.
 */

import { Badge, Frame, Separator } from "@mythxengine/glyphkit";
import type { FrameShop, FrameShopItem } from "@mythxengine/types";
import { FramePortrait } from "../InitialsAvatar";

const RARITY_COLOR: Record<FrameShopItem["rarity"], string> = {
  common: "var(--foreground-muted)",
  uncommon: "var(--success)",
  rare: "var(--info)",
  epic: "var(--primary)",
  legendary: "var(--accent)",
};

export function ShopBand({
  shop,
  selectedId,
  onSelect,
  disabled = false,
}: {
  shop: FrameShop;
  selectedId?: string | null;
  onSelect?: (itemId: string) => void;
  disabled?: boolean;
}) {
  return (
    <Frame
      variant="ornate"
      title={shop.shopName}
      headerAction={<Badge variant="warning">{shop.playerGold}g</Badge>}
    >
      <div className="grid grid-cols-2 gap-2">
        {shop.items.map((it) => (
          <button
            key={it.id}
            disabled={disabled}
            aria-pressed={selectedId === it.id}
            onClick={() => onSelect?.(it.id)}
            className={`border-pixel p-2 text-left transition-none ${
              selectedId === it.id
                ? "border-[var(--accent)] bg-[var(--surface-elevated)]"
                : "border-[var(--foreground-muted)] bg-[var(--surface)]"
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span
                className="font-pixel text-[9px] uppercase"
                style={{ color: RARITY_COLOR[it.rarity] }}
              >
                {it.name}
              </span>
              <span className="font-pixel text-[9px] text-[var(--accent)]">{it.price}g</span>
            </div>
            {it.blurb && (
              <div className="mt-1 text-[10px] text-[var(--foreground-muted)]">{it.blurb}</div>
            )}
          </button>
        ))}
      </div>
      {shop.flavor && (
        <>
          <Separator className="my-2" />
          <div className="flex items-center gap-2 text-[11px] italic text-[var(--foreground-muted)]">
            <FramePortrait url={shop.keeperPortraitUrl} name={shop.keeperName} size={28} />“
            {shop.flavor}”
          </div>
        </>
      )}
    </Frame>
  );
}
