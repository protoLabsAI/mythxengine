"use client";

import { useState } from "react";
import { Popover } from "@mythxengine/glyphkit";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";

/**
 * Trauma — scene-warping event accumulated when a stress spend exceeds
 * the character's max. Permanent narrative tag; the engine doesn't
 * enforce mechanical penalties (rulebook §5.6).
 */
export interface TraumaEntry {
  id: string;
  name: string;
  description?: string;
  acquiredAt?: string;
}

export interface TraumaBadgeProps {
  trauma: TraumaEntry[];
  /** Compact mode (for HUD): shows just the count + scar icon. */
  compact?: boolean;
  className?: string;
}

/**
 * TraumaBadge — surfaces accumulated trauma so players see the scars
 * the character carries. In `compact` mode (HUD) shows a count next
 * to a scar glyph; click reveals the full list. In default mode
 * (CharacterDetailPanel / PartyPanel detail) renders inline as a list
 * of named entries.
 *
 * Without this, trauma fires silently inside push_roll / resist /
 * flashback and accumulates in `character.trauma[]` with no visual
 * weight — the player never realizes the character has been changed.
 */
export function TraumaBadge({ trauma, compact = false, className }: TraumaBadgeProps) {
  const [expanded, setExpanded] = useState(false);

  if (!trauma || trauma.length === 0) return null;

  if (compact) {
    return (
      <div className={cn("relative", className)}>
        <Popover
          open={expanded}
          onOpenChange={setExpanded}
          placement="bottom"
          aria-label="Trauma"
          className={cn(
            "left-auto right-0 translate-x-0 mt-1 min-w-[200px] max-w-[320px]",
            "border border-[var(--error)]/40 p-2",
            "bg-[var(--surface)] shadow-none"
          )}
          trigger={
            <button
              type="button"
              className={cn(
                typo.label,
                "flex items-center gap-1 px-1.5 py-0.5 cursor-pointer",
                "border border-[var(--error)]/40 bg-[color-mix(in_srgb,var(--error)_10%,transparent)]"
              )}
              style={{ color: "var(--error)" }}
              aria-label={`${trauma.length} trauma — click to expand`}
            >
              <span aria-hidden>⚱</span>
              <span>{trauma.length}</span>
            </button>
          }
        >
          <div className={cn(typo.label, "mb-1 text-[var(--error)]")}>Trauma</div>
          <ul className="space-y-1">
            {trauma.map((t) => (
              <li key={t.id}>
                <div className={cn(typo.bodyPixel, "text-[var(--foreground)]")}>{t.name}</div>
                {t.description && (
                  <div className={cn(typo.label, "text-[var(--foreground-muted)]")}>
                    {t.description}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Popover>
      </div>
    );
  }

  // Default (full): inline list — for CharacterDetailPanel / PartyPanel detail
  return (
    <div className={cn("space-y-1", className)}>
      <div className={cn(typo.label, "text-[var(--error)]")}>Trauma</div>
      <ul className="space-y-1">
        {trauma.map((t) => (
          <li key={t.id} className="flex items-baseline gap-2">
            <span aria-hidden className="text-[var(--error)]">
              ⚱
            </span>
            <div className="flex-1">
              <div className={cn(typo.bodyPixel, "text-[var(--foreground)]")}>{t.name}</div>
              {t.description && (
                <div className={cn(typo.label, "text-[var(--foreground-muted)]")}>
                  {t.description}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
