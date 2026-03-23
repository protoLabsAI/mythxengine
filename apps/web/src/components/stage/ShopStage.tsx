"use client";

import { useState, useCallback } from "react";
import { PixelWindow } from "@/components/fantasy";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import type { ShopContent, ShopItemDisplay, PlayerInventoryItem } from "./types";

export interface ShopStageProps {
  content: ShopContent;
  onBuy?: (item: ShopItemDisplay) => void;
  onSell?: (item: PlayerInventoryItem) => void;
  onLeave?: () => void;
  className?: string;
}

const RARITY_COLORS: Record<string, string> = {
  common: "var(--foreground)",
  uncommon: "var(--success)",
  rare: "var(--info)",
  epic: "var(--primary)",
  legendary: "var(--accent)",
};

type ShopTab = "buy" | "sell";

export function ShopStage({
  content,
  onBuy,
  onSell,
  onLeave,
  className,
}: ShopStageProps) {
  const { shopName, shopkeeperName, shopkeeperPortrait, items, playerGold, flavor, playerInventory } = content;
  const [selectedItem, setSelectedItem] = useState<ShopItemDisplay | null>(null);
  const [selectedInventoryItem, setSelectedInventoryItem] = useState<PlayerInventoryItem | null>(null);
  const [tab, setTab] = useState<ShopTab>("buy");
  const hasSellTab = playerInventory && playerInventory.length > 0;

  const handleBuy = useCallback(
    (item: ShopItemDisplay) => {
      onBuy?.(item);
    },
    [onBuy]
  );

  const handleSell = useCallback(
    (item: PlayerInventoryItem) => {
      onSell?.(item);
    },
    [onSell]
  );

  const switchTab = useCallback((newTab: ShopTab) => {
    setTab(newTab);
    setSelectedItem(null);
    setSelectedInventoryItem(null);
  }, []);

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
            <div className="ml-auto font-pixel text-[11px]" style={{ color: "var(--accent)" }}>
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

      {/* Buy/Sell tabs */}
      {hasSellTab && (
        <div className="flex gap-1">
          <PixelMotion
            as="button"
            steps={4}
            duration="fast"
            className={cn(
              "flex-1 p-1.5 font-pixel text-[10px] text-center transition-none",
              tab === "buy"
                ? "bg-[var(--accent)]"
                : "bg-[var(--surface)] hover:bg-[var(--surface-elevated)]"
            )}
            style={{ color: tab === "buy" ? "var(--background)" : "var(--foreground)" }}
            onClick={() => switchTab("buy")}
          >
            Buy
          </PixelMotion>
          <PixelMotion
            as="button"
            steps={4}
            duration="fast"
            className={cn(
              "flex-1 p-1.5 font-pixel text-[10px] text-center transition-none",
              tab === "sell"
                ? "bg-[var(--accent)]"
                : "bg-[var(--surface)] hover:bg-[var(--surface-elevated)]"
            )}
            style={{ color: tab === "sell" ? "var(--background)" : "var(--foreground)" }}
            onClick={() => switchTab("sell")}
          >
            Sell
          </PixelMotion>
        </div>
      )}

      {/* Items + detail split */}
      <div className="flex-1 flex gap-2 min-h-0">
        {tab === "buy" ? (
          <BuyPanel
            items={items}
            playerGold={playerGold}
            selectedItem={selectedItem}
            onSelectItem={setSelectedItem}
            onBuy={handleBuy}
          />
        ) : (
          <SellPanel
            inventory={playerInventory ?? []}
            selectedItem={selectedInventoryItem}
            onSelectItem={setSelectedInventoryItem}
            onSell={handleSell}
          />
        )}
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
          <span style={{ color: "var(--accent)" }}>&#9656;</span> Leave Shop
        </PixelMotion>
      </PixelMotion>
    </div>
  );
}

function BuyPanel({
  items,
  playerGold,
  selectedItem,
  onSelectItem,
  onBuy,
}: {
  items: ShopItemDisplay[];
  playerGold: number;
  selectedItem: ShopItemDisplay | null;
  onSelectItem: (item: ShopItemDisplay) => void;
  onBuy: (item: ShopItemDisplay) => void;
}) {
  return (
    <>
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
                onClick={() => onSelectItem(item)}
              >
                <span style={{ color: RARITY_COLORS[item.rarity] ?? "var(--foreground)" }}>
                  {item.name}
                </span>
                <span
                  style={{
                    color: playerGold >= item.price ? "var(--accent)" : "var(--error)",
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
                  playerGold >= selectedItem.price && onBuy(selectedItem)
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
    </>
  );
}

function SellPanel({
  inventory,
  selectedItem,
  onSelectItem,
  onSell,
}: {
  inventory: PlayerInventoryItem[];
  selectedItem: PlayerInventoryItem | null;
  onSelectItem: (item: PlayerInventoryItem) => void;
  onSell: (item: PlayerInventoryItem) => void;
}) {
  const sellableItems = inventory.filter((i) => !i.equipped);
  const equippedItems = inventory.filter((i) => i.equipped);

  return (
    <>
      {/* Inventory list */}
      <PixelMotion
        initial={{ opacity: 0, x: -8 }}
        animate={{ opacity: 1, x: 0 }}
        steps={4}
        duration="fast"
        className="flex-1 min-w-0"
      >
        <PixelWindow variant="simple" className="h-full overflow-y-auto">
          <div className="space-y-0.5">
            {sellableItems.map((item) => (
              <PixelMotion
                key={item.inventoryItemId}
                as="button"
                steps={4}
                duration="fast"
                whileHover={{ x: 2 }}
                className={cn(
                  "w-full text-left p-2 flex justify-between items-center",
                  "font-pixel text-[9px]",
                  "transition-none",
                  selectedItem?.inventoryItemId === item.inventoryItemId
                    ? "bg-[var(--surface-elevated)]"
                    : "hover:bg-[var(--surface-elevated)]"
                )}
                onClick={() => onSelectItem(item)}
              >
                <span style={{ color: RARITY_COLORS[item.rarity] ?? "var(--foreground)" }}>
                  {item.name}
                  {item.quantity > 1 && ` x${item.quantity}`}
                </span>
                <span style={{ color: "var(--accent)" }}>
                  {item.sellPrice}g
                </span>
              </PixelMotion>
            ))}
            {equippedItems.map((item) => (
              <div
                key={item.inventoryItemId}
                className="w-full text-left p-2 flex justify-between items-center font-pixel text-[9px] opacity-40"
              >
                <span style={{ color: RARITY_COLORS[item.rarity] ?? "var(--foreground)" }}>
                  {item.name}
                  <span className="ml-1 text-[7px]" style={{ color: "var(--muted)" }}>[E]</span>
                </span>
                <span style={{ color: "var(--muted)" }}>equipped</span>
              </div>
            ))}
            {inventory.length === 0 && (
              <div className="p-4 text-center font-pixel text-[9px]" style={{ color: "var(--muted)" }}>
                No items to sell
              </div>
            )}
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
          {selectedItem && !selectedItem.equipped ? (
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
                className="w-full p-2 mt-2 font-pixel text-[10px] text-center bg-[var(--warning)]/80 cursor-pointer"
                style={{ color: "var(--background)" }}
                onClick={() => onSell(selectedItem)}
              >
                Sell ({selectedItem.sellPrice}g)
              </PixelMotion>
            </div>
          ) : (
            <div className="flex items-center justify-center h-full">
              <span className="font-pixel text-[9px]" style={{ color: "var(--muted)" }}>
                {selectedItem?.equipped ? "Cannot sell equipped items" : "Select an item"}
              </span>
            </div>
          )}
        </PixelWindow>
      </PixelMotion>
    </>
  );
}

export default ShopStage;
