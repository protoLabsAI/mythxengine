"use client";

import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";

const CATEGORY_CONFIG = {
  observation: { label: "Observation", color: "var(--primary)" },
  whisper: { label: "Whisper", color: "var(--accent)" },
  memory: { label: "Memory", color: "var(--foreground-muted)" },
  intuition: { label: "Intuition", color: "var(--warning, var(--accent))" },
} as const;

export interface PrivateRevealCardProps {
  targetPlayerId: string;
  targetCharacterName: string;
  info: string;
  category: "observation" | "whisper" | "memory" | "intuition";
  /** Session ID — used to look up the current player's ID from sessionStorage */
  sessionId?: string;
}

export function PrivateRevealCard({
  targetPlayerId,
  targetCharacterName,
  info,
  category,
  sessionId,
}: PrivateRevealCardProps) {
  // Determine whether the viewing player is the target
  const myPlayerId =
    typeof window !== "undefined" && sessionId
      ? sessionStorage.getItem(`session:${sessionId}:playerId`)
      : null;

  // Show full content to the target player, or if we can't identify the viewer
  const isTarget = !myPlayerId || myPlayerId === targetPlayerId;
  const config = CATEGORY_CONFIG[category] ?? CATEGORY_CONFIG.observation;

  if (!isTarget) {
    // Other players see a generic placeholder
    return (
      <div
        className={cn(
          "px-3 py-2 my-1 border-l-2 italic",
          typo.secondary,
          "text-[var(--foreground-muted)]/60"
        )}
        style={{ borderColor: "var(--foreground-muted)" }}
      >
        {targetCharacterName} notices something...
      </div>
    );
  }

  // Target player sees the full content
  return (
    <div
      className={cn("px-3 py-2 my-1 border-l-2 rounded-none", "bg-[var(--surface)]")}
      style={{ borderColor: config.color }}
    >
      <div className="flex items-center gap-1.5 mb-1">
        <span className={cn(typo.label)} style={{ color: config.color }}>
          {config.label}
        </span>
      </div>
      <p className={cn(typo.body, "text-[var(--foreground)]")}>{info}</p>
    </div>
  );
}
