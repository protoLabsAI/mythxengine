"use client";

/**
 * CombatView — Full-screen combat interface
 *
 * Replaces the default scene/event view when combat is active.
 * Layout:
 * ```
 * +-----------------------------------------------+
 * |  TURN ORDER BAR  (round + initiative strip)    |
 * +--------------------+--------------------------+
 * |  COMBATANTS        |  ACTION PANEL            |
 * |  Cards for each    |  Attack / Defend /       |
 * |  participant with  |  Ability / Item buttons  |
 * |  HP, portrait      |                          |
 * |                    |  Target selection        |
 * |                    |                          |
 * |                    |  [Execute]               |
 * +--------------------+--------------------------+
 * |  OUTCOME FEED  (recent dice / damage events)   |
 * +-----------------------------------------------+
 * ```
 *
 * Action selection sends free-text messages via the game loop sendMessage
 * callback (same pattern as ScenePanel navigation).
 *
 * Returns to scene view automatically when combat ends (combat prop becomes null
 * or combat.active becomes false — handled by the parent GameLoopView).
 */

import { useState } from "react";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import type { CombatSnapshot, CombatantSnapshot } from "@rpg-mcp/types";
import { cn } from "@/lib/utils";
import { TurnOrderBar } from "./TurnOrderBar";
import { CombatantCard } from "./CombatantCard";
import { GameEventFeed } from "@/components/game-events/GameEventFeed";

// ============================================================================
// Types
// ============================================================================

export interface CombatViewProps {
  /** Active combat snapshot */
  combat: CombatSnapshot;
  /** Session ID (passed to GameEventFeed) */
  sessionId: string;
  /** The acting player's character ID */
  characterId: string;
  /** Send a free-text action to the game loop agent */
  sendMessage: (
    message?: { text: string; messageId?: string },
    options?: { body?: object }
  ) => Promise<void>;
  /** Additional CSS classes */
  className?: string;
}

// ============================================================================
// Combat action definitions
// ============================================================================

interface CombatAction {
  id: "attack" | "defend" | "ability" | "item";
  label: string;
  description: string;
  emoji: string;
  /** Whether this action requires a target */
  requiresTarget: boolean;
}

const COMBAT_ACTIONS: CombatAction[] = [
  {
    id: "attack",
    label: "Attack",
    description: "Strike an enemy with your weapon",
    emoji: "⚔️",
    requiresTarget: true,
  },
  {
    id: "defend",
    label: "Defend",
    description: "Take a defensive stance (+2 defense)",
    emoji: "🛡️",
    requiresTarget: false,
  },
  {
    id: "ability",
    label: "Use Ability",
    description: "Activate a special ability or spell",
    emoji: "✨",
    requiresTarget: false,
  },
  {
    id: "item",
    label: "Use Item",
    description: "Use a consumable from your inventory",
    emoji: "🧪",
    requiresTarget: false,
  },
];

// ============================================================================
// Sub-components
// ============================================================================

/**
 * Action button for the action selection panel
 */
function ActionButton({
  action,
  isSelected,
  onClick,
}: {
  action: CombatAction;
  isSelected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full text-left px-3 py-2.5 rounded-none",
        "border-2 transition-colors duration-100",
        "flex items-center gap-2",
        isSelected
          ? "bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--foreground)]"
          : "bg-[var(--surface)] border-[var(--foreground-muted)]/30 text-[var(--foreground)] hover:border-[var(--accent)]/50 hover:bg-[var(--accent)]/5"
      )}
    >
      <span className="text-base flex-shrink-0" aria-hidden>
        {action.emoji}
      </span>
      <div className="min-w-0">
        <div className="text-xs font-pixel font-medium">{action.label}</div>
        <div className="text-[9px] text-[var(--foreground-muted)] truncate">
          {action.description}
        </div>
      </div>
    </button>
  );
}

/**
 * Section header label
 */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <span
      className="block text-[8px] font-pixel uppercase tracking-wider mb-1.5"
      style={{ color: "var(--accent)" }}
    >
      {children}
    </span>
  );
}

// ============================================================================
// Main component
// ============================================================================

/**
 * CombatView — Full combat interface driven by CombatSnapshot.
 *
 * Shows turn order bar, combatant cards with HP, action selection panel,
 * target selection, and the live outcome event feed.
 *
 * Sends actions via sendMessage as natural-language instructions so the
 * game loop agent can resolve them with full narrative context.
 */
export function CombatView({
  combat,
  sessionId,
  characterId,
  sendMessage,
  className,
}: CombatViewProps) {
  const [selectedActionId, setSelectedActionId] = useState<CombatAction["id"] | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { combatants, currentTurnId, round } = combat;

  // Separate allies and enemies for display
  const allies = combatants.filter((c) => !c.isEnemy);
  const enemies = combatants.filter((c) => c.isEnemy);

  const selectedAction = COMBAT_ACTIONS.find((a) => a.id === selectedActionId) ?? null;
  const selectedTarget = combatants.find((c) => c.id === selectedTargetId) ?? null;

  // Only allow the player to act on their own turn
  const isMyTurn = currentTurnId === characterId;
  const myCharacter = combatants.find((c) => c.id === characterId);

  /**
   * Build natural-language action text and submit to game loop.
   * The agent interprets free-text and resolves via attack/defend tools.
   */
  const handleExecute = async () => {
    if (!selectedActionId) return;

    const action = COMBAT_ACTIONS.find((a) => a.id === selectedActionId);
    if (!action) return;
    if (action.requiresTarget && !selectedTargetId) return;

    let text: string;
    if (selectedTarget && action.requiresTarget) {
      text = `I ${action.label.toLowerCase()} ${selectedTarget.name}.`;
    } else {
      text = `I ${action.label.toLowerCase()}.`;
    }

    setIsSubmitting(true);
    try {
      await sendMessage({ text });
      // Reset selection after submission
      setSelectedActionId(null);
      setSelectedTargetId(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const canExecute =
    isMyTurn &&
    selectedActionId !== null &&
    (!selectedAction?.requiresTarget || selectedTargetId !== null) &&
    !isSubmitting;

  return (
    <div className={cn("h-full flex flex-col", className)}>
      {/* Turn order bar */}
      <TurnOrderBar
        combatants={combatants}
        currentTurnId={currentTurnId}
        round={round}
        className="flex-shrink-0"
      />

      {/* Main area: combatants (left) + action panel (right) */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left: combatant cards */}
        <div
          className="flex flex-col gap-3 p-3 overflow-y-auto"
          style={{ width: "55%", minWidth: 0 }}
        >
          {/* Allies */}
          {allies.length > 0 && (
            <div>
              <SectionLabel>Allies</SectionLabel>
              <div className="flex flex-col gap-1.5">
                {allies.map((c) => (
                  <CombatantCard
                    key={c.id}
                    combatant={c}
                    isCurrentTurn={c.id === currentTurnId}
                    isSelected={c.id === selectedTargetId}
                    isTargetable={false}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Enemies */}
          {enemies.length > 0 && (
            <div>
              <SectionLabel>Enemies</SectionLabel>
              <div className="flex flex-col gap-1.5">
                {enemies.map((c) => (
                  <CombatantCard
                    key={c.id}
                    combatant={c}
                    isCurrentTurn={c.id === currentTurnId}
                    isSelected={c.id === selectedTargetId}
                    isTargetable={
                      isMyTurn &&
                      selectedAction?.requiresTarget === true &&
                      c.hp > 0
                    }
                    onClick={() => setSelectedTargetId(c.id)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Vertical divider */}
        <div
          className="flex-shrink-0 w-px self-stretch"
          style={{ background: "var(--foreground-muted)", opacity: 0.2 }}
        />

        {/* Right: action panel */}
        <div
          className="flex flex-col p-3 gap-3 overflow-y-auto"
          style={{ width: "45%", minWidth: 0 }}
        >
          {/* Turn indicator */}
          <div>
            {isMyTurn ? (
              <PixelMotion
                steps={4}
                duration="slow"
                animate={{ opacity: [1, 0.6, 1] }}
                className={cn(
                  "px-3 py-2 text-center rounded-none",
                  "bg-[var(--warning)]/15 border border-[var(--warning)]/40"
                )}
              >
                <span className="text-xs font-pixel text-[var(--warning)] font-medium">
                  Your turn — choose an action
                </span>
              </PixelMotion>
            ) : (
              <div
                className={cn(
                  "px-3 py-2 text-center rounded-none",
                  "bg-[var(--surface-elevated)] border border-[var(--foreground-muted)]/20"
                )}
              >
                <span className="text-xs font-pixel text-[var(--foreground-muted)]">
                  {combatants.find((c) => c.id === currentTurnId)?.name ?? "Unknown"}&apos;s turn
                </span>
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div>
            <SectionLabel>Action</SectionLabel>
            <div className="flex flex-col gap-1.5">
              {COMBAT_ACTIONS.map((action) => (
                <ActionButton
                  key={action.id}
                  action={action}
                  isSelected={selectedActionId === action.id}
                  onClick={() => {
                    setSelectedActionId(action.id);
                    // Clear target if new action doesn't require one
                    if (!action.requiresTarget) {
                      setSelectedTargetId(null);
                    }
                  }}
                />
              ))}
            </div>
          </div>

          {/* Target selection hint */}
          {selectedAction?.requiresTarget && (
            <div>
              <SectionLabel>Target</SectionLabel>
              <div
                className={cn(
                  "px-3 py-2 rounded-none border",
                  selectedTargetId
                    ? "bg-[var(--accent)]/10 border-[var(--accent)]/40 text-[var(--accent)]"
                    : "bg-[var(--surface)] border-[var(--foreground-muted)]/20 text-[var(--foreground-muted)]"
                )}
              >
                <span className="text-[10px] font-pixel">
                  {selectedTarget
                    ? `⟶ ${selectedTarget.name}`
                    : "Click an enemy to select target"}
                </span>
              </div>
            </div>
          )}

          {/* Execute button */}
          <button
            type="button"
            disabled={!canExecute}
            onClick={handleExecute}
            className={cn(
              "w-full px-4 py-3 rounded-none border-2 font-pixel text-sm transition-colors duration-100",
              canExecute
                ? "bg-[var(--error)]/80 border-[var(--error)] text-white hover:bg-[var(--error)] cursor-pointer"
                : "bg-[var(--surface)] border-[var(--foreground-muted)]/20 text-[var(--foreground-muted)] cursor-not-allowed opacity-50"
            )}
          >
            {isSubmitting ? "Executing..." : "Execute Action"}
          </button>

          {/* My character status (compact) */}
          {myCharacter && (
            <div className="mt-auto pt-2 border-t border-[var(--foreground-muted)]/20">
              <SectionLabel>You</SectionLabel>
              <div className="text-[9px] font-pixel text-[var(--foreground-muted)]">
                {myCharacter.name} — {myCharacter.hp}/{myCharacter.maxHp} HP
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom: recent combat events */}
      <div
        className="flex-shrink-0 border-t-2 border-[var(--foreground-muted)]/20"
        style={{ maxHeight: "30%", overflow: "hidden" }}
      >
        <div className="px-3 pt-2 pb-0.5">
          <SectionLabel>Combat Log</SectionLabel>
        </div>
        <div className="overflow-y-auto" style={{ maxHeight: "calc(30vh - 36px)" }}>
          <GameEventFeed sessionId={sessionId} />
        </div>
      </div>
    </div>
  );
}
