"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";

/**
 * Props for InventoryChangeCard component
 */
export interface InventoryChangeCardProps {
  /** Character who gained/lost the item */
  characterName: string;
  /** Item name */
  itemName: string;
  /** Whether item was acquired (true) or sold/lost (false) */
  acquired: boolean;
  /** Quantity changed */
  quantity: number;
  /** Gold spent or earned */
  goldChange?: number;
  /** Current gold after transaction */
  currentGold?: number;
  /** Render status */
  status?: "complete" | "executing" | "inProgress";
  /** Additional CSS classes */
  className?: string;
}

/**
 * InventoryChangeCard - Displayed after buy/sell transactions
 *
 * Shows item gained/lost with gold change.
 */
export function InventoryChangeCard({
  characterName,
  itemName,
  acquired,
  quantity,
  goldChange,
  currentGold,
  status = "complete",
  className,
}: InventoryChangeCardProps) {
  const isLoading = status === "executing" || status === "inProgress";

  if (isLoading) {
    return (
      <PixelMotion
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "my-2 p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none",
          className
        )}
      >
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 border-2 border-[var(--accent)] border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[length:var(--typo-heading)] font-pixel text-[var(--foreground-muted)]">
            {acquired ? "Acquiring" : "Selling"} item...
          </span>
        </div>
      </PixelMotion>
    );
  }

  return (
    <PixelMotion
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "my-2 p-4 rounded-none border-2 bg-[var(--surface)]",
        acquired ? "border-[var(--info)]/50" : "border-[var(--warning)]/50",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <span className="text-[length:var(--typo-heading)] font-pixel text-[var(--accent)]">
          {characterName}
        </span>
        <span
          className={cn(
            "text-[length:var(--typo-body)] font-pixel px-2 py-0.5 rounded-none border",
            acquired
              ? "bg-[var(--info)]/20 text-[var(--info)] border-[var(--info)]/30"
              : "bg-[var(--warning)]/20 text-[var(--warning)] border-[var(--warning)]/30"
          )}
        >
          {acquired ? "Acquired" : "Sold"}
        </span>
      </div>

      {/* Item */}
      <div className="flex items-center gap-2 mb-2">
        <span className="text-[length:var(--typo-body)] text-[var(--foreground)]">
          {acquired ? "+" : "-"}
          {quantity > 1 ? `${quantity}x ` : ""}
          {itemName}
        </span>
      </div>

      {/* Gold change */}
      {goldChange !== undefined && goldChange !== 0 && (
        <div className="flex items-center justify-between text-[length:var(--typo-label)]">
          <PixelMotion
            initial={{ scale: 1.5 }}
            animate={{ scale: 1 }}
            className={cn(
              "font-pixel font-bold",
              acquired ? "text-[var(--error)]" : "text-[var(--success)]"
            )}
          >
            {acquired ? `-${goldChange}g` : `+${goldChange}g`}
          </PixelMotion>
          {currentGold !== undefined && (
            <span className="font-pixel text-[var(--foreground-muted)]">
              Balance: <span style={{ color: "var(--accent)" }}>{currentGold}g</span>
            </span>
          )}
        </div>
      )}
    </PixelMotion>
  );
}
