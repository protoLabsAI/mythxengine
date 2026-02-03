"use client";

import { useCallback } from "react";
import { useGameState } from "@/contexts/GameStateContext";
import { PixelWindow, StatBar } from "@/components/fantasy";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";

export interface CombatStageProps {
  /** Callback when a combat command is selected */
  onCommand?: (command: string) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Combat command presets
 */
const COMBAT_COMMANDS = [
  { id: "attack", label: "ATTACK" },
  { id: "defend", label: "DEFEND" },
  { id: "skill", label: "SKILL" },
  { id: "item", label: "ITEM" },
  { id: "flee", label: "FLEE" },
] as const;

type CombatCommand = (typeof COMBAT_COMMANDS)[number]["id"];

/**
 * CombatStage - Battle HUD layout
 *
 * Classic RPG battle interface with party status, enemy display area,
 * and command menu. Uses GameState for actual combat data.
 *
 * @example
 * ```tsx
 * <CombatStage onCommand={(cmd) => handleCombatCommand(cmd)} />
 * ```
 */
export function CombatStage({ onCommand, className }: CombatStageProps) {
  const { state } = useGameState();
  const { combat, characters } = state;

  const handleCommand = useCallback(
    (command: CombatCommand) => {
      onCommand?.(command);
    },
    [onCommand]
  );

  // Get party members (characters that are players)
  const partyMembers = characters.filter((c) => c.isPlayer);

  // Get enemies from combat state (combatants marked as enemies)
  const enemies = combat?.combatants?.filter((c) => c.isEnemy) ?? [];

  // Current turn info
  const currentTurnId = combat?.currentTurnId;
  const currentTurnChar = characters.find((c) => c.id === currentTurnId);
  const roundNumber = combat?.round ?? 1;

  return (
    <div className={cn("flex-1 flex flex-col p-2", className)}>
      {/* Round indicator */}
      <div className="text-center mb-2">
        <span
          className="font-pixel text-[10px]"
          style={{ color: "var(--foreground-muted)" }}
        >
          ROUND {roundNumber}
        </span>
      </div>

      {/* Enemy display area */}
      <PixelMotion
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        steps={4}
        duration="fast"
        className="flex-1 flex items-center justify-center min-h-32"
      >
        <div className="flex gap-4">
          {enemies.length > 0 ? (
            enemies.map((enemy) => {
              const char = characters.find((c) => c.id === enemy.id);
              return (
                <div key={enemy.id} className="text-center">
                  <span className="text-4xl">
                    {char?.name?.charAt(0)?.toUpperCase() ?? "?"}
                  </span>
                  <p
                    className="font-pixel text-[10px] mt-1"
                    style={{ color: "var(--foreground-muted)" }}
                  >
                    {char?.name ?? "Unknown"}
                  </p>
                </div>
              );
            })
          ) : (
            <span
              className="font-pixel text-xs"
              style={{ color: "var(--foreground-muted)" }}
            >
              No enemies
            </span>
          )}
        </div>
      </PixelMotion>

      {/* Bottom HUD */}
      <div className="grid grid-cols-12 gap-2">
        {/* Party status - left side */}
        <div className="col-span-5">
          <PixelWindow title="PARTY" variant="simple">
            <div className="space-y-2">
              {partyMembers.map((member) => (
                <div
                  key={member.id}
                  className={cn(
                    "flex items-center gap-2",
                    currentTurnId === member.id && "bg-[var(--surface-elevated)] -mx-2 px-2 py-1"
                  )}
                >
                  <span
                    className="font-pixel text-[10px] w-16 truncate"
                    style={{
                      color:
                        currentTurnId === member.id
                          ? "var(--accent)"
                          : "var(--foreground)",
                    }}
                  >
                    {member.name}
                  </span>
                  <StatBar
                    current={member.hp}
                    max={member.maxHp}
                    variant="health"
                    className="flex-1"
                  />
                </div>
              ))}
              {partyMembers.length === 0 && (
                <p
                  className="font-pixel text-[10px]"
                  style={{ color: "var(--foreground-muted)" }}
                >
                  No party members
                </p>
              )}
            </div>
          </PixelWindow>
        </div>

        {/* Commands - right side */}
        <div className="col-span-7">
          <PixelWindow title="COMMANDS" variant="simple">
            <div className="grid grid-cols-2 gap-1">
              {COMBAT_COMMANDS.map((cmd) => (
                <PixelMotion
                  key={cmd.id}
                  as="button"
                  steps={4}
                  duration="fast"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className={cn(
                    "p-2 font-pixel text-[10px]",
                    "border-2 transition-none",
                    "hover:bg-[var(--surface-elevated)]"
                  )}
                  style={{
                    borderColor: "var(--primary)",
                    color: "var(--foreground)",
                  }}
                  onClick={() => handleCommand(cmd.id)}
                >
                  {cmd.label}
                </PixelMotion>
              ))}
            </div>
          </PixelWindow>
        </div>
      </div>

      {/* Turn indicator */}
      {currentTurnChar && (
        <PixelMotion
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          steps={4}
          duration="fast"
          className="mt-2 text-center"
        >
          <span
            className="font-pixel text-[10px]"
            style={{ color: "var(--accent)" }}
          >
            {currentTurnChar.name.toUpperCase()}'S TURN
          </span>
        </PixelMotion>
      )}
    </div>
  );
}

export default CombatStage;
