"use client";

import { cn } from "@/lib/utils";
import { pixelSurface, typo } from "@/lib/styles";
import { HPBar } from "./HPBar";
import { StressBarCompact } from "./StressBar";
import { TraumaBadge } from "./TraumaBadge";
import { DeadlineTracker } from "./DeadlineTracker";
import type { CharacterSnapshot, DeadlineSnapshot, TimeSnapshot } from "@mythxengine/types";

export interface HudBarProps {
  character?: CharacterSnapshot;
  time?: TimeSnapshot;
  location?: string;
  deadlines?: DeadlineSnapshot[];
  className?: string;
}

function HudDivider() {
  return (
    <div className="w-px self-stretch flex-shrink-0 bg-[var(--foreground-muted)]/30" aria-hidden />
  );
}

/**
 * HudBar - Player HP/ailments + time + location.
 * Party members live in the side drawer's PARTY tab.
 */
export function HudBar({ character, time, location, deadlines, className }: HudBarProps) {
  return (
    <div
      className={cn(pixelSurface, "flex items-center gap-3 px-3 py-1.5 flex-shrink-0", className)}
    >
      {character && (
        <div className="flex items-center gap-2 min-w-0 flex-shrink-0">
          <span className={cn(typo.heading, "whitespace-nowrap text-[var(--foreground)]")}>
            {character.name}
          </span>
          <HPBar
            current={character.hp}
            max={character.maxHp}
            variant="mini"
            showValue={false}
            className="w-14"
          />
          <span className={cn(typo.secondary, "whitespace-nowrap text-[var(--foreground-muted)]")}>
            {character.hp}/{character.maxHp}
          </span>
          {character.stress && (
            <>
              <HudDivider />
              <StressBarCompact
                current={character.stress.current}
                max={character.stress.max}
                className="w-14"
              />
            </>
          )}
          {character.conditions && character.conditions.length > 0 && (
            <>
              <HudDivider />
              <div className="flex items-center gap-1">
                {character.conditions.map((c) => (
                  <span
                    key={c}
                    className={cn(typo.label, "px-1 py-0.5")}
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
          {character.trauma && character.trauma.length > 0 && (
            <>
              <HudDivider />
              <TraumaBadge trauma={character.trauma} compact />
            </>
          )}
        </div>
      )}

      <div className="flex-1" />

      {deadlines && deadlines.length > 0 && (
        <>
          <HudDivider />
          <DeadlineTracker deadlines={deadlines} />
        </>
      )}

      <HudDivider />

      {time && (
        <span
          className={cn(
            typo.heading,
            "whitespace-nowrap flex-shrink-0 text-[var(--foreground-secondary)]"
          )}
        >
          {time.formatted}
        </span>
      )}

      {location && (
        <span
          className={cn(
            typo.bodyPixel,
            "whitespace-nowrap flex-shrink-0 max-w-[160px] truncate text-[var(--foreground-muted)]"
          )}
          title={location}
        >
          {location}
        </span>
      )}
    </div>
  );
}
