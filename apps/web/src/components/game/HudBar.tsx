"use client";

import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";
import { HPBar } from "./HPBar";
import type { CharacterSnapshot, TimeSnapshot } from "@rpg-mcp/types";

export interface HudBarProps {
  character?: CharacterSnapshot;
  time?: TimeSnapshot;
  location?: string;
  className?: string;
}

function HudDivider() {
  return (
    <div
      className="w-px self-stretch flex-shrink-0"
      style={{ background: "var(--foreground-muted)", opacity: 0.3 }}
      aria-hidden
    />
  );
}

/**
 * HudBar - Player HP/ailments + time + location.
 * Party members live in the side drawer's PARTY tab.
 */
export function HudBar({ character, time, location, className }: HudBarProps) {
  return (
    <div
      className={cn(pixelSurface, "flex items-center gap-3 px-3 py-1.5 flex-shrink-0", className)}
    >
      {character && (
        <div className="flex items-center gap-2 min-w-0 flex-shrink-0">
          <span
            className="font-pixel text-[10px] uppercase tracking-wider whitespace-nowrap"
            style={{ color: "var(--foreground)" }}
          >
            {character.name}
          </span>
          <HPBar
            current={character.hp}
            max={character.maxHp}
            variant="mini"
            showValue={false}
            className="w-14"
          />
          <span
            className="font-pixel text-[9px] whitespace-nowrap"
            style={{ color: "var(--foreground-muted)" }}
          >
            {character.hp}/{character.maxHp}
          </span>
          {character.conditions && character.conditions.length > 0 && (
            <>
              <HudDivider />
              <div className="flex items-center gap-1">
                {character.conditions.map((c) => (
                  <span
                    key={c}
                    className="font-pixel text-[8px] uppercase px-1 py-0.5"
                    style={{
                      color: "var(--error)",
                      background: "var(--error-bg, rgba(255,0,0,0.1))",
                    }}
                  >
                    {c}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <div className="flex-1" />
      <HudDivider />

      {time && (
        <span
          className="font-pixel text-[10px] uppercase tracking-wider whitespace-nowrap flex-shrink-0"
          style={{ color: "var(--foreground-secondary)" }}
        >
          {time.formatted}
        </span>
      )}

      {location && (
        <span
          className="font-pixel text-[10px] whitespace-nowrap flex-shrink-0 max-w-[160px] truncate"
          style={{ color: "var(--foreground-muted)" }}
          title={location}
        >
          {location}
        </span>
      )}
    </div>
  );
}
