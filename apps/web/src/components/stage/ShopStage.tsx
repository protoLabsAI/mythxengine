"use client";

import { useState, useCallback } from "react";
import { PixelWindow } from "@/components/fantasy";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import type { ShopContent, ShopItemDisplay } from "./types";

export interface ShopStageProps {
  content: ShopContent;
  onBuy?: (item: ShopItemDisplay) => void;
  onLeave?: () => void;
  className?: string;
}

const RARITY_COLORS: Record<string, string> = {
  common: "var(--foreground)",
  uncommon: "#4ade80",
  rare: "#60a5fa",
  epic: "#a78bfa",
  legendary: "#fbbf24",
};

export function ShopStage({
  content,
  onBuy,
  onLeave,
  className,
}: ShopStageProps) {
  const { shopName, shopkeeperName, shopkeeperPortrait, items, playerGold, flavor } = content;
  const [selectedItem, setSelectedItem] = useState<ShopItemDisplay | null>(null);

  const handleBuy = useCallback(
    (item: ShopItemDisplay) => {
      onBuy?.(item);
    },
    [onBuy]
  );

  return (
    <div className={cn("flex-1 flex flex-col gap-2 p-4", className)}>
      {/* Shop header */}
      <PixelMotion
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        steps={4}
        duration="fast"
      >
        <PixelWindow variant="simple">
          <div className="flex items-center gap-3 p-2">
            {shopkeeperPortrait && (
              shopkeeperPortrait.startsWith("http") ? (
                <img
                  src={shopkeeperPortrait}
                  alt={shopkeeperName ?? "Shopkeeper"}
                  className="w-12 h-12"
                  style={{ imageRendering: "pixelated" }}
                />
              ) : (
                <span className="text-3xl">{shopkeeperPortrait}</span>
              )
            )}
            <div>
              <div className="font-pixel text-[12px]" style={{ color: "var(--accent)" }}>
                {shopName}
              </div>
              {shopkeeperName && (
                <div className="font-pixel text-[9px]" style={{ color: "var(--muted)" }}>
                  {shopkeeperName}
                </div>
              )}
            </div>
            <div className="ml-auto font-pixel text-[11px]" style={{ color: "#fbbf24" }}>
              {playerGold}g
            </div>
          </div>
          {flavor && (
            <div className="px-2 pb-2 font-pixel text-[8px]" style={{ color: "var(--muted)" }}>
              {flavor}
            </div>
          )}
        </PixelWindow>
      </PixelMotion>

      {/* Items + detail split */}
      <div className="flex-1 flex gap-2 min-h-0">
        {/* Item list */}
        <PixelMotion
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          steps={4}
          duration="fast"
          className="flex-1 min-w-0"
        >
          <PixelWindow variant="simple" className="h-full overflow-y-auto">
            <div className="space-y-0.5">
              {items.map((item) => (
                <PixelMotion
                  key={item.itemId}
                  as="button"
                  steps={4}
                  duration="fast"
                  whileHover={{ x: 2 }}
                  className={cn(
                    "w-full text-left p-2 flex justify-between items-center",
                    "font-pixel text-[9px]",
                    "transition-none",
                    selectedItem?.itemId === item.itemId
                      ? "bg-[var(--surface-elevated)]"
                      : "hover:bg-[var(--surface-elevated)]"
                  )}
                  onClick={() => setSelectedItem(item)}
                >
                  <span style={{ color: RARITY_COLORS[item.rarity] ?? "var(--foreground)" }}>
                    {item.name}
                  </span>
                  <span
                    style={{
                      color: playerGold >= item.price ? "#fbbf24" : "#ef4444",
                    }}
                  >
                    {item.price}g
                  </span>
                </PixelMotion>
              ))}
            </div>
          </PixelWindow>
        </PixelMotion>

        {/* Item detail */}
        <PixelMotion
          initial={{ opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          steps={4}
          duration="fast"
          className="w-2/5 min-w-0"
        >
          <PixelWindow variant="simple" className="h-full">
            {selectedItem ? (
              <div className="p-2 flex flex-col h-full">
                <div
                  className="font-pixel text-[11px] mb-1"
                  style={{ color: RARITY_COLORS[selectedItem.rarity] ?? "var(--foreground)" }}
                >
                  {selectedItem.name}
                </div>
                <div className="font-pixel text-[8px] mb-1" style={{ color: "var(--muted)" }}>
                  {selectedItem.category}
                  {selectedItem.rarity !== "common" && ` / ${selectedItem.rarity}`}
                </div>
                <div
                  className="font-pixel text-[8px] flex-1"
                  style={{ color: "var(--foreground)" }}
                >
                  {selectedItem.description}
                </div>
                <PixelMotion
                  as="button"
                  steps={4}
                  duration="fast"
                  whileHover={{ scale: 1.02 }}
                  className={cn(
                    "w-full p-2 mt-2 font-pixel text-[10px] text-center",
                    playerGold >= selectedItem.price
                      ? "bg-[var(--accent)] cursor-pointer"
                      : "bg-[var(--surface)] cursor-not-allowed opacity-50"
                  )}
                  style={{ color: "var(--background)" }}
                  onClick={() =>
                    playerGold >= selectedItem.price && handleBuy(selectedItem)
                  }
                  disabled={playerGold < selectedItem.price}
                >
                  Buy ({selectedItem.price}g)
                </PixelMotion>
              </div>
            ) : (
              <div className="flex items-center justify-center h-full">
                <span className="font-pixel text-[9px]" style={{ color: "var(--muted)" }}>
                  Select an item
                </span>
              </div>
            )}
          </PixelWindow>
        </PixelMotion>
      </div>

      {/* Leave button */}
      <PixelMotion
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        steps={4}
        duration="fast"
      >
        <PixelMotion
          as="button"
          steps={4}
          duration="fast"
          whileHover={{ x: 4 }}
          className="w-full text-left p-2 font-pixel text-[10px] hover:bg-[var(--surface-elevated)]"
          style={{ color: "var(--foreground)" }}
          onClick={onLeave}
        >
          <span style={{ color: "var(--accent)" }}>▸</span> Leave Shop
        </PixelMotion>
      </PixelMotion>
    </div>
  );
}

export default ShopStage;
