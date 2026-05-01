"use client";

/**
 * CharacterSelect — pick an archetype and name your character in the lobby.
 *
 * Used by ALL players (host + joiners) in the multiplayer lobby.
 * Calls POST /api/sessions/[id]/claim-character which atomically creates
 * the character, links it to the player, and re-issues the session cookie.
 */

import { useState, useEffect, useCallback } from "react";
import { Icon } from "@mythxengine/mythx-theme";
import { PixelButton } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface } from "@/lib/styles";
import { PixelWindow } from "@/components/fantasy";

interface Archetype {
  id: string;
  name: string;
  tagline?: string;
}

export interface CharacterSelectProps {
  sessionId: string;
  worldPackId: string;
  onComplete: () => void;
}

export function CharacterSelect({ sessionId, worldPackId, onComplete }: CharacterSelectProps) {
  const [archetypes, setArchetypes] = useState<Archetype[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [characterName, setCharacterName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/worlds/${worldPackId}/archetypes`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setArchetypes(data?.archetypes ?? []))
      .catch(() => setError("Failed to load character classes"))
      .finally(() => setLoading(false));
  }, [worldPackId]);

  const handleCreate = useCallback(async () => {
    if (!selectedId || creating) return;

    const name =
      characterName.trim() || archetypes.find((a) => a.id === selectedId)?.name || "Adventurer";

    setCreating(true);
    setError(null);

    try {
      const res = await fetch(`/api/sessions/${sessionId}/claim-character`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, archetypeId: selectedId }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to create character");
      }

      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create character");
    } finally {
      setCreating(false);
    }
  }, [selectedId, characterName, archetypes, sessionId, creating, onComplete]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-[var(--primary)] border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[var(--foreground-muted)] text-[length:var(--typo-heading)] font-pixel">
            Loading classes...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-4 p-4">
      <PixelWindow title="CHOOSE YOUR CHARACTER" variant="default" className="flex-shrink-0">
        <p className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground-muted)]">
          Pick a class and name your character to join the adventure.
        </p>
      </PixelWindow>

      <PixelWindow title="CLASS" variant="simple" className="flex-1 min-h-0 overflow-auto">
        <div className="space-y-2 p-1">
          {archetypes.map((arch) => (
            <button
              key={arch.id}
              type="button"
              onClick={() => setSelectedId(arch.id)}
              className={cn(
                pixelSurface,
                "w-full text-left p-3 transition-colors",
                selectedId === arch.id
                  ? "border-[var(--primary)] bg-[var(--primary)]/10"
                  : "hover:border-[var(--foreground-muted)]/40"
              )}
            >
              <span className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground)]">
                {arch.name}
              </span>
              {arch.tagline && (
                <span className="block font-pixel text-[9px] text-[var(--foreground-muted)] mt-0.5">
                  {arch.tagline}
                </span>
              )}
            </button>
          ))}
        </div>
      </PixelWindow>

      <PixelWindow title="NAME" variant="simple" className="flex-shrink-0">
        <div className="space-y-3">
          <input
            type="text"
            value={characterName}
            onChange={(e) => setCharacterName(e.target.value)}
            placeholder={archetypes.find((a) => a.id === selectedId)?.name ?? "Character name"}
            maxLength={50}
            className={cn(
              "w-full px-3 py-2",
              pixelSurface,
              "font-pixel text-[length:var(--typo-body)]",
              "text-[var(--foreground)] placeholder-[var(--foreground-muted)]",
              "bg-[var(--surface-elevated)]",
              "focus:outline-none focus:border-[var(--primary)]/60"
            )}
          />
          {error && (
            <p className="font-pixel text-[9px] text-[var(--destructive)]">
              <Icon name="ui-warning" size="xs" aria-hidden /> {error}
            </p>
          )}
          <div className="flex justify-end">
            <PixelButton
              onClick={handleCreate}
              disabled={!selectedId || creating}
              className={cn(
                "px-6 py-2 font-pixel text-[length:var(--typo-body)]",
                "border-2 rounded-none inline-flex items-center gap-2",
                selectedId && !creating
                  ? "bg-[var(--primary)] text-[var(--primary-foreground)] border-[var(--primary)]"
                  : "bg-[var(--surface)] text-[var(--foreground-muted)] border-[var(--foreground-muted)]/30 cursor-not-allowed"
              )}
            >
              {creating ? "Creating..." : "Join Adventure"}
            </PixelButton>
          </div>
        </div>
      </PixelWindow>
    </div>
  );
}
