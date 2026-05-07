"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { HPBar } from "@/components/game/HPBar";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";

/**
 * Props for CharacterUpdateCard component
 */
export interface CharacterUpdateCardProps {
  /** Name of the character */
  characterName: string;
  /** List of changes that occurred */
  changes: string[];
  /** HP change amount (negative for damage, positive for healing) */
  hpChange?: number;
  /** Current HP after change */
  currentHp?: number;
  /** Maximum HP */
  maxHp?: number;
  /** Conditions added */
  conditionsAdded?: string[];
  /** Conditions removed */
  conditionsRemoved?: string[];
  /** Items added */
  itemsAdded?: string[];
  /** Items removed */
  itemsRemoved?: string[];
  /** Render status */
  status?: "complete" | "executing" | "inProgress";
  /** Additional CSS classes */
  className?: string;
}

/**
 * CharacterUpdateCard - Rendered by GameEventFeed from WebSocket CHARACTER_UPDATED events
 *
 * Displays changes to a character's state (HP, conditions, items).
 */
export function CharacterUpdateCard({
  characterName,
  changes,
  hpChange,
  currentHp,
  maxHp,
  conditionsAdded,
  conditionsRemoved,
  itemsAdded,
  itemsRemoved,
  status = "complete",
  className,
}: CharacterUpdateCardProps) {
  const isLoading = status === "executing" || status === "inProgress";
  const isHealing = hpChange !== undefined && hpChange > 0;
  const isDamage = hpChange !== undefined && hpChange < 0;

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
            Updating {characterName}...
          </span>
        </div>
      </PixelMotion>
    );
  }

  return (
    <PixelMotion
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      className={cn(
        "my-2 p-4 rounded-none border-2 bg-[var(--surface)]",
        isHealing && "border-[var(--success)]/50",
        isDamage && "border-[var(--destructive)]/50",
        !isHealing && !isDamage && "border-[var(--foreground-muted)]/30",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center gap-2 mb-3">
        <span className="text-[length:var(--typo-heading)] font-pixel text-[var(--accent)]">
          {characterName}
        </span>
        <span className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]">
          updated
        </span>
      </div>

      {/* HP Change */}
      {hpChange !== undefined &&
        hpChange !== 0 &&
        currentHp !== undefined &&
        maxHp !== undefined && (
          <div className="mb-3 p-2 bg-[var(--background)]/50 rounded-none border-2 border-[var(--foreground-muted)]/20">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]">
                HP
              </span>
              <PixelMotion
                initial={{ scale: 1.5 }}
                animate={{ scale: 1 }}
                className={cn(
                  "text-[length:var(--typo-heading)] font-pixel font-bold",
                  isHealing && "text-[var(--success)]",
                  isDamage && "text-[var(--destructive)]"
                )}
              >
                {hpChange > 0 ? "+" : ""}
                {hpChange}
              </PixelMotion>
            </div>
            <HPBar
              current={currentHp}
              max={maxHp}
              variant="default"
              healed={isHealing}
              damaged={isDamage}
            />
          </div>
        )}

      {/* Changes list */}
      {changes.length > 0 && (
        <div className="mb-2">
          <ul className="space-y-1">
            {changes.map((change) => (
              <li
                key={change}
                className={cn(
                  typo.body,
                  "text-[var(--foreground-secondary)] flex items-start gap-2"
                )}
              >
                <span className="text-[var(--accent)]">&bull;</span>
                {change}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Conditions */}
      {((conditionsAdded && conditionsAdded.length > 0) ||
        (conditionsRemoved && conditionsRemoved.length > 0)) && (
        <div className="flex flex-wrap gap-1 mb-2">
          {conditionsAdded?.map((condition) => (
            <span
              key={`add-${condition}`}
              className="text-[length:var(--typo-body)] font-pixel px-2 py-0.5 rounded-none bg-[var(--warning)]/20 text-[var(--warning)] border border-[var(--warning)]/30"
            >
              +{condition}
            </span>
          ))}
          {conditionsRemoved?.map((condition) => (
            <span
              key={`rem-${condition}`}
              className="text-[length:var(--typo-body)] font-pixel px-2 py-0.5 rounded-none bg-[var(--success)]/20 text-[var(--success)] border border-[var(--success)]/30 line-through"
            >
              {condition}
            </span>
          ))}
        </div>
      )}

      {/* Items */}
      {((itemsAdded && itemsAdded.length > 0) || (itemsRemoved && itemsRemoved.length > 0)) && (
        <div className="flex flex-wrap gap-1">
          {itemsAdded?.map((item) => (
            <span
              key={`add-${item}`}
              className="text-[length:var(--typo-body)] font-pixel px-2 py-0.5 rounded-none bg-[var(--info)]/20 text-[var(--info)] border border-[var(--info)]/30"
            >
              +{item}
            </span>
          ))}
          {itemsRemoved?.map((item) => (
            <span
              key={`rem-${item}`}
              className="text-[length:var(--typo-body)] font-pixel px-2 py-0.5 rounded-none bg-[var(--foreground-muted)]/20 text-[var(--foreground-muted)] border border-[var(--foreground-muted)]/30 line-through"
            >
              {item}
            </span>
          ))}
        </div>
      )}
    </PixelMotion>
  );
}
