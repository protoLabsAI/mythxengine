"use client";

import { useState } from "react";
import { PixelButton, PixelCard, PixelMotion } from "@mythxengine/mythx-theme/motion";
import type { InterruptFormProps } from "../types";
import { cn } from "@/lib/utils";

/**
 * Default combat actions if none provided
 */
const DEFAULT_COMBAT_ACTIONS = [
  {
    id: "attack",
    label: "Attack",
    description: "Make a melee or ranged attack against an enemy",
    icon: "swords",
  },
  {
    id: "defend",
    label: "Defend",
    description: "Take a defensive stance, gaining +2 to defense",
    icon: "shield",
  },
  {
    id: "move",
    label: "Move",
    description: "Move up to your speed to a new position",
    icon: "run",
  },
  {
    id: "ability",
    label: "Use Ability",
    description: "Activate a special ability or spell",
    icon: "sparkles",
  },
  {
    id: "item",
    label: "Use Item",
    description: "Use a consumable item from your inventory",
    icon: "potion",
  },
  {
    id: "help",
    label: "Help",
    description: "Assist an ally, giving them advantage on their next action",
    icon: "hands",
  },
];

/**
 * Simple icon component for action cards
 */
function ActionIcon({ type }: { type: string }) {
  const iconMap: Record<string, string> = {
    swords: "swords",
    shield: "shield",
    run: "run",
    sparkles: "sparkles",
    potion: "potion",
    hands: "hands",
  };

  return <span className="text-[length:var(--typo-title)]">{iconMap[type] || type}</span>;
}

/**
 * CombatActionForm - Combat action selection for battle turns
 *
 * Shows available combat actions as selectable cards.
 * Used for CHOOSE_COMBAT_ACTION interrupt type.
 */
export function CombatActionForm({ interrupt, onSubmit, onCancel }: InterruptFormProps) {
  const [selectedAction, setSelectedAction] = useState<string | null>(null);
  const [targetInfo, setTargetInfo] = useState("");

  // Get actions from context or use defaults
  const availableActions =
    interrupt.context?.actions?.map((action) => {
      const defaultAction = DEFAULT_COMBAT_ACTIONS.find(
        (a) => a.id === action.toLowerCase() || a.label.toLowerCase() === action.toLowerCase()
      );
      return defaultAction ?? { id: action, label: action, description: "", icon: "sparkles" };
    }) ?? DEFAULT_COMBAT_ACTIONS;

  const handleSubmit = () => {
    if (!selectedAction) return;

    onSubmit({
      action: selectedAction,
      target: targetInfo.trim() || undefined,
    });
  };

  return (
    <div className="space-y-4">
      {/* Action grid */}
      <div className="grid grid-cols-2 gap-2">
        {availableActions.map((action) => (
          <PixelCard
            key={action.id}
            variant="selectable"
            selected={selectedAction === action.id}
            onClick={() => setSelectedAction(action.id)}
            className={cn(
              "p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none cursor-pointer",
              selectedAction === action.id && "ring-2 ring-[var(--accent)]"
            )}
          >
            <div className="flex items-center gap-2 mb-1">
              <ActionIcon type={action.icon} />
              <span className="font-medium text-[var(--foreground)] font-pixel">
                {action.label}
              </span>
            </div>
            {action.description && (
              <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
                {action.description}
              </p>
            )}
          </PixelCard>
        ))}
      </div>

      {/* Target input (shown when action selected) */}
      {selectedAction && (
        <PixelMotion
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          className="overflow-hidden"
        >
          <label className="block text-[length:var(--typo-heading)] font-pixel text-[var(--foreground-muted)] mb-1">
            Target (optional)
          </label>
          <input
            type="text"
            value={targetInfo}
            onChange={(e) => setTargetInfo(e.target.value)}
            placeholder="Who or what are you targeting?"
            className={cn(
              "w-full px-3 py-2 rounded-none border-2",
              "bg-[var(--surface)] border-[var(--foreground-muted)]/30",
              "text-[var(--foreground)] placeholder:text-[var(--foreground-muted)]",
              "focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            )}
          />
        </PixelMotion>
      )}

      {/* Buttons */}
      <div className="flex gap-2 justify-end">
        <PixelButton type="button" variant="ghost" onClick={onCancel} className="px-4 py-2">
          Cancel
        </PixelButton>
        <PixelButton
          type="button"
          variant="pixel"
          disabled={!selectedAction}
          onClick={handleSubmit}
          className="px-4 py-2 bg-[var(--error)] text-[var(--foreground)]"
        >
          Execute Action
        </PixelButton>
      </div>
    </div>
  );
}
