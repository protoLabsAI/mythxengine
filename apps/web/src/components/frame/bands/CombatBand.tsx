"use client";

/**
 * Combat band — initiative strip + targetable enemy row, rendered in
 * the terminal column during combat frames. Target selection is
 * controlled: the play surface owns `targetId` and forwards it with
 * the next attack action.
 */

import { Badge } from "@mythxengine/glyphkit";
import { PixelHealthBar } from "@mythxengine/glyphkit/motion";
import type { FrameCombat, FrameEnemy } from "@mythxengine/types";
import { FramePortrait } from "../InitialsAvatar";

const TIER_BADGE: Record<FrameEnemy["tier"], "secondary" | "info" | "warning" | "error"> = {
  minion: "secondary",
  standard: "info",
  elite: "warning",
  boss: "error",
};

export function CombatBand({
  combat,
  targetId,
  onTarget,
  disabled = false,
}: {
  combat: FrameCombat;
  targetId?: string | null;
  onTarget?: (enemyId: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1 overflow-x-auto">
        <span className="mr-1 font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
          Round {combat.round}
        </span>
        {combat.initiative.map((s) => (
          <span
            key={s.id}
            className={`whitespace-nowrap border-pixel px-1.5 py-0.5 font-pixel text-[8px] uppercase ${
              s.active
                ? "border-[var(--accent)] bg-[var(--primary)] text-[var(--primary-foreground)]"
                : s.isEnemy
                  ? "border-[var(--error)] text-[var(--error)]"
                  : "border-[var(--foreground-muted)] text-[var(--foreground-muted)]"
            }`}
          >
            {s.name}
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        {combat.enemies.map((e) => {
          const targeted = targetId === e.id;
          const down = e.hp <= 0;
          return (
            <button
              key={e.id}
              onClick={() => onTarget?.(e.id)}
              disabled={down || disabled}
              aria-pressed={targeted}
              className={`flex flex-1 items-center gap-2 border-pixel p-2 text-left transition-none ${
                targeted
                  ? "border-[var(--error)] bg-[var(--surface-elevated)]"
                  : "border-[var(--foreground-muted)] bg-[var(--surface)]"
              } ${down ? "opacity-40" : ""}`}
            >
              <FramePortrait url={e.portraitUrl} name={e.name} size={36} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-pixel text-[9px] uppercase text-[var(--foreground)]">
                    {e.name}
                  </span>
                  <Badge variant={TIER_BADGE[e.tier]} className="!px-1 !py-0 !text-[8px]">
                    {e.tier}
                  </Badge>
                </div>
                <PixelHealthBar
                  value={e.hp}
                  max={e.maxHp}
                  fillColor="var(--error)"
                  className="mt-1 h-2 border border-black/50"
                />
                {e.conditions.length > 0 && (
                  <div className="mt-1 text-[8px] text-[var(--foreground-muted)]">
                    {e.conditions.join(" · ")}
                  </div>
                )}
              </div>
              {targeted && <span className="font-pixel text-[10px] text-[var(--error)]">◎</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
