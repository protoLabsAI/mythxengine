"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { typo, pixelSurface } from "@/lib/styles";
import { CharacterDetailPanel } from "./CharacterDetailPanel";
import { TraumaBadge } from "./TraumaBadge";
import { PCControlPanel } from "@/components/multiplayer/PCControlPanel";
import type { CharacterSnapshot } from "@mythxengine/types";

export interface PartyPanelProps {
  /**
   * The current player's character. Always shown first in the tab row
   * with a "★ YOU" affordance so the player has a stable home position.
   */
  currentCharacter?: CharacterSnapshot;
  /** AI / human companions (excluding the current player). */
  partyMembers: CharacterSnapshot[];
  /** Session ID for the AI/player control toggle. */
  sessionId: string;
  /** Additional CSS classes. */
  className?: string;
}

/**
 * PartyPanel — selection-based party view.
 *
 * Top row is a pill-style tab strip listing every member; clicking a
 * pill focuses that character. The main area renders the focused
 * character's `CharacterDetailPanel` (HP, stress, conditions) plus the
 * portrait + trauma list.
 *
 * Replaces the old "everyone in a flat list" layout that buried each
 * member's detail inline. Selected-char-first lets the player drill
 * into one character at a time without scrolling past the others.
 *
 * Lives in the side drawer's PARTY tab.
 */
export function PartyPanel({
  currentCharacter,
  partyMembers,
  sessionId,
  className,
}: PartyPanelProps) {
  // Stable ordered list — current player first, then companions in
  // their incoming order. Filters out duplicates (defensive: caller
  // may include `currentCharacter` in `partyMembers`).
  const allMembers = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<CharacterSnapshot & { isCurrent?: boolean }> = [];
    if (currentCharacter) {
      list.push({ ...currentCharacter, isCurrent: true });
      seen.add(currentCharacter.id);
    }
    for (const m of partyMembers) {
      if (seen.has(m.id)) continue;
      list.push(m);
      seen.add(m.id);
    }
    return list;
  }, [currentCharacter, partyMembers]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const effectiveSelectedId = selectedId ?? allMembers[0]?.id ?? null;
  const selected = allMembers.find((m) => m.id === effectiveSelectedId);

  if (allMembers.length === 0) {
    return (
      <div className={cn("flex flex-col gap-3 p-2", className)}>
        <span
          className={cn(typo.secondary, "text-center py-4")}
          style={{ color: "var(--foreground-muted)" }}
        >
          No party members
        </span>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-3 p-2", className)}>
      {/* ── Tab strip ─────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-1">
        {allMembers.map((m) => {
          const isActive = m.id === effectiveSelectedId;
          const isDown = m.hp <= 0;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedId(m.id)}
              className={cn(
                typo.label,
                "flex items-center gap-1.5 px-2 py-1 cursor-pointer",
                "border whitespace-nowrap"
              )}
              style={{
                background: isActive ? "var(--primary)" : "var(--surface)",
                color: isActive
                  ? "var(--primary-foreground)"
                  : isDown
                    ? "var(--error)"
                    : "var(--foreground)",
                borderColor: isActive
                  ? "var(--primary)"
                  : "color-mix(in srgb, var(--foreground-muted) 30%, transparent)",
              }}
              aria-pressed={isActive}
            >
              <PortraitGlyph name={m.name} size={16} />
              <span className="truncate max-w-[80px]">{m.name}</span>
              {m.isCurrent && <span className="opacity-60">★</span>}
            </button>
          );
        })}
      </div>

      {/* ── Selected character detail ─────────────────────────────────── */}
      {selected && (
        <div className={cn(pixelSurface, "p-3 flex flex-col gap-3")}>
          {/* Portrait + name header */}
          <div className="flex items-center gap-3">
            <PortraitGlyph name={selected.name} size={48} />
            <div className="min-w-0">
              <div
                className={cn(typo.heading, "truncate")}
                style={{ color: selected.hp <= 0 ? "var(--error)" : "var(--foreground)" }}
              >
                {selected.name}
                {selected.isCurrent && (
                  <span className="ml-2 opacity-60 text-[10px] tracking-wider">YOU</span>
                )}
              </div>
              <div className={cn(typo.label, "opacity-70")}>
                {selected.hp}/{selected.maxHp} HP
                {selected.stress && ` · ${selected.stress.current}/${selected.stress.max} stress`}
              </div>
            </div>
          </div>

          {/* Detail panel — composed component already handles HP / stress / conditions */}
          <CharacterDetailPanel
            character={selected}
            showStress={Boolean(selected.stress)}
            variant="compact"
          />

          {/* Trauma — surfaced in detail (always shown even if compact in HUD) */}
          {selected.trauma && selected.trauma.length > 0 && (
            <TraumaBadge trauma={selected.trauma} />
          )}
        </div>
      )}

      {/* ── AI/Player control toggle ──────────────────────────────────── */}
      <div className="border-t border-[var(--foreground-muted)]/20 pt-2 mt-1">
        <span className={cn(typo.label, "block mb-2")} style={{ color: "var(--foreground-muted)" }}>
          Control
        </span>
        <PCControlPanel sessionId={sessionId} onClose={() => {}} />
      </div>
    </div>
  );
}

/**
 * Initial-letter portrait placeholder. World-pack archetype portraits
 * are a follow-up — characters reference `archetypeId`, but the
 * snapshot doesn't currently carry the resolved image URL. Until that
 * lands, this glyph is the visual anchor.
 */
function PortraitGlyph({ name, size }: { name: string; size: number }) {
  return (
    <div
      className="flex items-center justify-center flex-shrink-0 border border-[var(--primary)]/30"
      style={{ background: "var(--surface)", width: size, height: size }}
      aria-hidden
    >
      <span className={typo.heading} style={{ fontSize: Math.max(8, size / 3) }}>
        {name.charAt(0).toUpperCase()}
      </span>
    </div>
  );
}
