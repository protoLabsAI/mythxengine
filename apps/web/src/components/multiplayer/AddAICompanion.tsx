"use client";

/**
 * AddAICompanion — archetype picker + playstyle selector for adding
 * an AI-controlled PC to the party from the lobby.
 */

import { useState, useEffect, useCallback } from "react";
import { PixelButton } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface } from "@/lib/styles";
import { PixelWindow } from "@/components/fantasy";

interface Archetype {
  id: string;
  name: string;
  tagline?: string;
}

const PLAYSTYLES = [
  { id: "roleplay", label: "Roleplay", desc: "In-character, dramatic" },
  { id: "tactical", label: "Tactical", desc: "Optimal decisions" },
  { id: "cautious", label: "Cautious", desc: "Risk-averse, careful" },
  { id: "reckless", label: "Reckless", desc: "Bold, unpredictable" },
] as const;

export interface AddAICompanionProps {
  sessionId: string;
  worldPackId: string;
  takenArchetypeIds: string[];
  onComplete: () => void;
  onCancel: () => void;
}

export function AddAICompanion({
  sessionId,
  worldPackId,
  takenArchetypeIds,
  onComplete,
  onCancel,
}: AddAICompanionProps) {
  const [archetypes, setArchetypes] = useState<Archetype[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [playstyle, setPlaystyle] = useState<string>("roleplay");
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

  const availableArchetypes = archetypes.filter((a) => !takenArchetypeIds.includes(a.id));

  const handleAdd = useCallback(async () => {
    if (!selectedId || creating) return;

    setCreating(true);
    setError(null);

    try {
      const res = await fetch(`/api/sessions/${sessionId}/add-ai-player`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          archetypeId: selectedId,
          name: characterName.trim() || undefined,
          playstyle,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to add AI companion");
      }

      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add AI companion");
    } finally {
      setCreating(false);
    }
  }, [selectedId, characterName, playstyle, sessionId, creating, onComplete]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[var(--primary)] border-t-transparent rounded-none animate-pixel-spin" />
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-3 p-4">
      <PixelWindow title="ADD AI COMPANION" variant="default" className="flex-shrink-0">
        <p className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground-muted)]">
          Pick a class and playstyle for an AI party member.
        </p>
      </PixelWindow>

      {/* Archetype list */}
      <PixelWindow title="CLASS" variant="simple" className="flex-1 min-h-0 overflow-auto">
        <div className="space-y-2 p-1">
          {availableArchetypes.length === 0 ? (
            <p className="font-pixel text-[9px] text-[var(--foreground-muted)] p-2">
              All classes are taken.
            </p>
          ) : (
            availableArchetypes.map((arch) => (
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
            ))
          )}
        </div>
      </PixelWindow>

      {/* Playstyle */}
      <PixelWindow title="PLAYSTYLE" variant="simple" className="flex-shrink-0">
        <div className="flex flex-wrap gap-2 p-1">
          {PLAYSTYLES.map((ps) => (
            <button
              key={ps.id}
              type="button"
              onClick={() => setPlaystyle(ps.id)}
              className={cn(
                "px-3 py-1.5 font-pixel text-[9px] border rounded-none transition-colors",
                playstyle === ps.id
                  ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]"
                  : "border-[var(--foreground-muted)]/30 text-[var(--foreground-muted)] hover:border-[var(--foreground-muted)]/50"
              )}
              title={ps.desc}
            >
              {ps.label}
            </button>
          ))}
        </div>
      </PixelWindow>

      {/* Name + actions */}
      <PixelWindow variant="simple" className="flex-shrink-0">
        <div className="space-y-3">
          <input
            type="text"
            value={characterName}
            onChange={(e) => setCharacterName(e.target.value)}
            placeholder={archetypes.find((a) => a.id === selectedId)?.name ?? "Name (optional)"}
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
          {error && <p className="font-pixel text-[9px] text-[var(--destructive)]">{error}</p>}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onCancel}
              className="font-pixel text-[9px] text-[var(--foreground-muted)] hover:text-[var(--foreground)] uppercase"
            >
              Cancel
            </button>
            <PixelButton
              onClick={handleAdd}
              disabled={!selectedId || creating}
              className={cn(
                "px-6 py-2 font-pixel text-[length:var(--typo-body)]",
                "border-2 rounded-none inline-flex items-center gap-2",
                selectedId && !creating
                  ? "bg-[var(--primary)] text-[var(--primary-foreground)] border-[var(--primary)]"
                  : "bg-[var(--surface)] text-[var(--foreground-muted)] border-[var(--foreground-muted)]/30 cursor-not-allowed"
              )}
            >
              {creating ? "Adding..." : "Add to Party"}
            </PixelButton>
          </div>
        </div>
      </PixelWindow>
    </div>
  );
}
