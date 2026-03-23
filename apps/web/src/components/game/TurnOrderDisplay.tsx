"use client";

import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import type { TurnSnapshot, TurnOrderEntry } from "@/server/game-loop/turns";

// ============================================================================
// Props
// ============================================================================

export interface TurnOrderDisplayProps {
  /** Turn snapshot from the game loop */
  turnSnapshot: TurnSnapshot | null;
  /**
   * The player ID for the local client.
   * Used to highlight the local player's position in the order.
   */
  localPlayerId?: string;
  /**
   * Callback fired when "End Turn" is clicked (only shown on local player's turn).
   * Caller should invoke the `advance_turn` tool via useGameLoop.
   */
  onEndTurn?: () => void;
  /** Whether the "End Turn" action is currently processing */
  isEndingTurn?: boolean;
  /** Visual variant */
  variant?: "default" | "compact";
  /** Additional CSS classes */
  className?: string;
}

// ============================================================================
// PlayerRow sub-component
// ============================================================================

interface PlayerRowProps {
  entry: TurnOrderEntry;
  isCurrentTurn: boolean;
  isLocalPlayer: boolean;
  position: number;
}

function PlayerRow({
  entry,
  isCurrentTurn,
  isLocalPlayer,
  position,
}: PlayerRowProps) {
  return (
    <PixelMotion
      steps={4}
      duration="fast"
      animate={isCurrentTurn ? { x: [0, 3, 0] } : { x: 0 }}
      className={cn(
        "flex items-center gap-2 px-2 py-1.5 rounded-none",
        isCurrentTurn &&
          "bg-[var(--warning)]/10 border-l-4 border-[var(--warning)]",
        !isCurrentTurn && "border-l-4 border-transparent",
        isLocalPlayer && !isCurrentTurn && "bg-[var(--info)]/5"
      )}
    >
      {/* Position number */}
      <span className="w-4 text-center text-[10px] font-mono text-[var(--foreground-muted)] flex-shrink-0">
        {position}
      </span>

      {/* Player name */}
      <span
        className={cn(
          "flex-1 text-xs font-pixel truncate",
          isCurrentTurn && "text-[var(--warning)]",
          !isCurrentTurn && isLocalPlayer && "text-[var(--info)]",
          !isCurrentTurn && !isLocalPlayer && "text-[var(--foreground-secondary)]"
        )}
        title={entry.playerName}
      >
        {entry.playerName}
        {isLocalPlayer && !isCurrentTurn && (
          <span className="ml-1 text-[9px] text-[var(--info)]/60">(you)</span>
        )}
      </span>

      {/* Status badges */}
      <div className="flex items-center gap-1 flex-shrink-0">
        {entry.isAI && (
          <Badge variant="secondary" size="sm">
            AI
          </Badge>
        )}
        {isCurrentTurn && (
          <PixelMotion
            steps={2}
            duration="normal"
            animate={{ opacity: [1, 0.5, 1] }}
          >
            <Badge variant="warning" size="sm">
              Active
            </Badge>
          </PixelMotion>
        )}
        {entry.isWaitingForInput && !isCurrentTurn && (
          <Badge variant="secondary" size="sm">
            Waiting
          </Badge>
        )}
      </div>
    </PixelMotion>
  );
}

// ============================================================================
// TurnOrderDisplay
// ============================================================================

/**
 * TurnOrderDisplay — Full panel showing the multiplayer turn order.
 *
 * Renders all players in their turn order with:
 * - Current player highlighted with warning colour and animation
 * - Local player highlighted with info colour and "(you)" label
 * - AI player badge
 * - Active / Waiting status badges
 * - Optional "End Turn" button for the local player's turn
 *
 * When `turnSnapshot` is null or turns are not active, renders an
 * inactive placeholder.
 *
 * @example
 * ```tsx
 * <TurnOrderDisplay
 *   turnSnapshot={turnSnapshot}
 *   localPlayerId={myPlayerId}
 *   onEndTurn={() => actions.customTool({ toolName: "advance_turn", input: {} })}
 * />
 * ```
 */
export function TurnOrderDisplay({
  turnSnapshot,
  localPlayerId,
  onEndTurn,
  isEndingTurn = false,
  variant = "default",
  className,
}: TurnOrderDisplayProps) {
  // Inactive state
  if (!turnSnapshot || !turnSnapshot.active) {
    return (
      <div
        className={cn(
          "text-[var(--foreground-muted)] text-xs font-pixel text-center py-4",
          "border-2 border-dashed border-[var(--foreground-muted)]/30 rounded-none",
          className
        )}
      >
        Turn order not active
      </div>
    );
  }

  const isLocalPlayerTurn =
    localPlayerId != null &&
    turnSnapshot.currentPlayerId === localPlayerId;

  return (
    <div
      className={cn(
        "bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30",
        variant === "default" ? "p-3" : "p-2",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-2 pb-2">
        <Label variant="pixel" className="text-[var(--foreground)] font-medium">
          Turn Order
        </Label>
        <div className="flex items-center gap-1.5">
          <Badge variant="error" size="sm">
            Round {turnSnapshot.round}
          </Badge>
          {turnSnapshot.strategy !== "round_robin" && (
            <Badge variant="secondary" size="sm">
              {turnSnapshot.strategy.replace("_", " ")}
            </Badge>
          )}
        </div>
      </div>
      <Separator className="mb-2" />

      {/* Player rows */}
      <div className="flex flex-col gap-0.5">
        {turnSnapshot.turnOrder.map((entry: TurnOrderEntry, index: number) => (
          <PlayerRow
            key={entry.playerId}
            entry={entry}
            isCurrentTurn={entry.playerId === turnSnapshot.currentPlayerId}
            isLocalPlayer={entry.playerId === localPlayerId}
            position={index + 1}
          />
        ))}
      </div>

      {/* Footer: current turn info + optional End Turn button */}
      {turnSnapshot.currentPlayerId && (
        <>
          <Separator className="mt-2" />
          <div className="pt-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Label variant="pixel" className="text-[10px] flex-shrink-0">
                Current:
              </Label>
              <span
                className="text-xs font-pixel text-[var(--warning)] font-medium truncate"
                title={turnSnapshot.currentPlayerName ?? "Unknown"}
              >
                {turnSnapshot.currentPlayerName ?? "Unknown"}
              </span>
            </div>

            {/* End Turn button — only for local player's turn */}
            {isLocalPlayerTurn && onEndTurn && (
              <button
                onClick={onEndTurn}
                disabled={isEndingTurn}
                className={cn(
                  "flex-shrink-0 px-2 py-0.5 rounded-none text-[10px] font-pixel uppercase tracking-wide",
                  "border transition-colors",
                  isEndingTurn
                    ? "border-[var(--foreground-muted)]/30 text-[var(--foreground-muted)] cursor-not-allowed"
                    : "border-[var(--warning)]/50 text-[var(--warning)] hover:bg-[var(--warning)]/10 cursor-pointer"
                )}
              >
                {isEndingTurn ? "Ending…" : "End Turn"}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================================
// TurnOrderBar — Compact horizontal strip variant
// ============================================================================

export interface TurnOrderBarMultiplayerProps {
  /** Turn snapshot from the game loop */
  turnSnapshot: TurnSnapshot | null;
  /** The local player's ID */
  localPlayerId?: string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * TurnOrderBarMultiplayer — Horizontal strip showing multiplayer turn order.
 *
 * Distinct from the combat TurnOrderBar (which uses CombatantSnapshot).
 * This component uses TurnSnapshot/TurnOrderEntry for the multiplayer layer.
 */
export function TurnOrderBarMultiplayer({
  turnSnapshot,
  localPlayerId,
  className,
}: TurnOrderBarMultiplayerProps) {
  if (!turnSnapshot || !turnSnapshot.active) return null;

  return (
    <div
      className={cn(
        "flex items-center gap-1 px-3 py-2 overflow-x-auto",
        "bg-[var(--surface)] border-b-2 border-[var(--foreground-muted)]/30",
        className
      )}
      style={{ scrollbarWidth: "none" }}
    >
      {/* Round indicator */}
      <div
        className={cn(
          "flex-shrink-0 flex flex-col items-center justify-center px-2 py-1 mr-2",
          "bg-[var(--error)]/15 border border-[var(--error)]/40"
        )}
      >
        <span className="text-[8px] font-pixel text-[var(--error)] uppercase tracking-wide">
          Round
        </span>
        <span className="text-sm font-pixel font-bold text-[var(--error)]">
          {turnSnapshot.round}
        </span>
      </div>

      {/* Divider */}
      <div
        className="flex-shrink-0 w-px self-stretch"
        style={{ background: "var(--foreground-muted)", opacity: 0.3 }}
      />

      {/* Player pips */}
      <div className="flex items-center gap-1 flex-nowrap pl-1">
        {turnSnapshot.turnOrder.map((entry: TurnOrderEntry) => {
          const isCurrent = entry.playerId === turnSnapshot.currentPlayerId;
          const isLocal = entry.playerId === localPlayerId;

          return (
            <PixelMotion
              key={entry.playerId}
              steps={4}
              duration="fast"
              animate={isCurrent ? { y: [0, -3, 0] } : { y: 0 }}
              className={cn(
                "flex flex-col items-center gap-0.5 px-2 py-1 rounded-none min-w-[48px]",
                isCurrent &&
                  "bg-[var(--warning)]/15 border border-[var(--warning)]/50",
                !isCurrent && "border border-[var(--foreground-muted)]/20"
              )}
            >
              {/* Name */}
              <span
                className={cn(
                  "text-[9px] font-pixel truncate max-w-[56px] text-center",
                  isCurrent && "text-[var(--warning)]",
                  !isCurrent && isLocal && "text-[var(--info)]",
                  !isCurrent && !isLocal && "text-[var(--foreground-secondary)]"
                )}
                title={entry.playerName}
              >
                {entry.playerName}
              </span>

              {/* AI label */}
              {entry.isAI && (
                <span className="text-[7px] font-pixel text-[var(--foreground-muted)] uppercase">
                  AI
                </span>
              )}

              {/* Active arrow */}
              {isCurrent && (
                <span className="text-[8px] text-[var(--warning)]">&#9650;</span>
              )}
            </PixelMotion>
          );
        })}
      </div>
    </div>
  );
}
