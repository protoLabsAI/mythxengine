"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";
import { HPBar } from "./HPBar";
import { PCControlPanel } from "@/components/multiplayer/PCControlPanel";
import type { CharacterSnapshot, TimeSnapshot } from "@rpg-mcp/types";

/**
 * Props for HudBar component
 */
export interface HudBarProps {
  /** Player character snapshot (from GameStateContext for real-time updates) */
  character?: CharacterSnapshot;
  /** AI party member snapshots (from GameStateContext for real-time HP updates) */
  partyMembers?: CharacterSnapshot[];
  /** Current game time (from GameStateContext) */
  time?: TimeSnapshot;
  /** Current location name */
  location?: string;
  /** Play mode — shows AUTO badge when "auto" */
  playMode?: "interactive" | "auto";
  /** Toggle play mode callback — makes the mode indicator clickable */
  onTogglePlayMode?: () => void;
  /** Session ID — enables party control panel */
  sessionId?: string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Vertical divider between HUD sections
 */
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
 * HudBar - Compact horizontal HUD bar at the top of the game viewport
 *
 * Replaces the left sidebar panel with a minimal top bar showing:
 * - Player character: name + HP bar (e.g., 'Roz 11/11')
 * - Party members: compact HP bars with names
 * - Game time and location
 * - AUTO mode badge (when playMode is "auto")
 * - Settings gear icon
 *
 * Real-time updates come from GameStateContext via the parent component.
 * Uses GlyphKit pixel styling: pixelSurface, font-pixel, CSS variable colors,
 * and pixel-style HP bars with no border-radius on the HUD container.
 *
 * @example
 * ```tsx
 * <HudBar
 *   character={myCharacter}
 *   partyMembers={partySnapshots}
 *   time={state.time}
 *   location="The Rusty Tap"
 *   playMode={state.playMode}
 * />
 * ```
 */
export function HudBar({
  character,
  partyMembers = [],
  time,
  location,
  playMode = "interactive",
  onTogglePlayMode,
  sessionId,
  className,
}: HudBarProps) {
  const [showPCPanel, setShowPCPanel] = useState(false);

  return (
    <div
      className={cn(
        pixelSurface,
        "relative flex items-center gap-3 px-3 py-1.5 flex-shrink-0 overflow-hidden",
        className
      )}
    >
      {/* ── Player Character ─────────────────────────────────── */}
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
        </div>
      )}

      {/* ── Party Members ─────────────────────────────────────── */}
      {partyMembers.length > 0 && (
        <>
          {character && <HudDivider />}
          <div className="flex items-center gap-3 min-w-0 overflow-hidden">
            {partyMembers.map((member, i) => (
              <div key={member.id} className="flex items-center gap-1.5 flex-shrink-0">
                {i > 0 && (
                  <span
                    className="font-pixel text-[10px]"
                    style={{ color: "var(--foreground-muted)", opacity: 0.4 }}
                  >
                    |
                  </span>
                )}
                <span
                  className="font-pixel text-[10px] uppercase tracking-wider whitespace-nowrap"
                  style={{
                    color: member.hp <= 0 ? "var(--error)" : "var(--foreground-secondary)",
                  }}
                >
                  {member.name}
                </span>
                <HPBar
                  current={member.hp}
                  max={member.maxHp}
                  variant="mini"
                  showValue={false}
                  className="w-10"
                />
                <span
                  className="font-pixel text-[9px] whitespace-nowrap"
                  style={{ color: "var(--foreground-muted)" }}
                >
                  {member.hp}/{member.maxHp}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ── Spacer ───────────────────────────────────────────── */}
      <div className="flex-1" />

      {/* ── Divider ──────────────────────────────────────────── */}
      <HudDivider />

      {/* ── Game Time ────────────────────────────────────────── */}
      {time && (
        <span
          className="font-pixel text-[10px] uppercase tracking-wider whitespace-nowrap flex-shrink-0"
          style={{ color: "var(--foreground-secondary)" }}
        >
          {time.formatted}
        </span>
      )}

      {/* ── Location ─────────────────────────────────────────── */}
      {location && (
        <span
          className="font-pixel text-[10px] whitespace-nowrap flex-shrink-0 max-w-[160px] truncate"
          style={{ color: "var(--foreground-muted)" }}
          title={location}
        >
          {location}
        </span>
      )}

      {/* ── Divider ──────────────────────────────────────────── */}
      <HudDivider />

      {/* ── AUTO Badge ───────────────────────────────────────── */}
      <button
        type="button"
        onClick={onTogglePlayMode}
        disabled={!onTogglePlayMode}
        className="font-pixel text-[8px] uppercase px-1.5 py-0.5 flex-shrink-0 transition-opacity hover:opacity-80"
        style={{
          background:
            playMode === "auto" ? "var(--accent)" : "var(--surface-elevated, var(--surface))",
          color:
            playMode === "auto"
              ? "var(--accent-foreground, var(--primary))"
              : "var(--foreground-muted)",
          border: playMode === "auto" ? "none" : "1px solid var(--foreground-muted)",
          cursor: onTogglePlayMode ? "pointer" : "default",
        }}
        title={playMode === "auto" ? "Switch to interactive mode" : "Switch to auto mode"}
        aria-label={playMode === "auto" ? "Switch to interactive mode" : "Switch to auto mode"}
      >
        {playMode === "auto" ? "AUTO" : "PLAY"}
      </button>

      {/* ── Party Control Button ─────────────────────────────── */}
      {sessionId && (
        <button
          type="button"
          onClick={() => setShowPCPanel((v) => !v)}
          className="flex-shrink-0 font-pixel text-[10px] px-1.5 py-0.5 transition-opacity hover:opacity-80"
          style={{
            background: showPCPanel ? "var(--accent)" : "var(--surface-elevated, var(--surface))",
            color: showPCPanel
              ? "var(--accent-foreground, var(--primary))"
              : "var(--foreground-muted)",
            border: showPCPanel ? "none" : "1px solid var(--foreground-muted)",
          }}
          title="Party control"
          aria-label="Open party control panel"
          aria-expanded={showPCPanel}
        >
          ⚔
        </button>
      )}

      {/* ── Settings Gear ────────────────────────────────────── */}
      <button
        type="button"
        className="flex-shrink-0 font-pixel text-[14px] leading-none"
        style={{ color: "var(--foreground-muted)" }}
        title="Settings"
        aria-label="Settings"
      >
        ⚙
      </button>

      {/* ── PC Control Panel (dropdown) ──────────────────────── */}
      {showPCPanel && sessionId && (
        <div className="absolute top-full right-0 z-50 mt-1 mr-2">
          <PCControlPanel sessionId={sessionId} onClose={() => setShowPCPanel(false)} />
        </div>
      )}
    </div>
  );
}
