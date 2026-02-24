"use client";

import { useState } from "react";
import { z } from "zod";
import { PixelButton } from "@rpg-mcp/mythx-theme/motion";
import type { InterruptFormProps } from "../InterruptRouter";
import {
  PositionSelector,
  EffectSelector,
} from "@/components/game/PositionSelector";
import { PositionEffectBadge } from "@/components/game/OutcomeBadge";
import type { Position, EffectLevel } from "@rpg-mcp/types";

/**
 * Zod schema for position/effect interrupt context
 */
const PositionEffectContextSchema = z.object({
  action: z.string(),
  characterName: z.string().optional(),
  suggestedPosition: z.enum(["controlled", "risky", "desperate"]).optional(),
  suggestedEffect: z.enum(["limited", "standard", "great"]).optional(),
});

/**
 * Context for position/effect interrupt
 */
type _PositionEffectContext = z.infer<typeof PositionEffectContextSchema>;

/**
 * PositionEffectForm - GM sets position and effect before a roll
 *
 * Allows the GM to frame the stakes and potential impact of
 * an action before the player rolls. This is a key FitD mechanic.
 *
 * @example
 * Context:
 * ```json
 * {
 *   "action": "Sneak past the guards",
 *   "characterName": "Vex",
 *   "suggestedPosition": "risky",
 *   "suggestedEffect": "standard"
 * }
 * ```
 */
export function PositionEffectForm({
  interrupt,
  onSubmit,
  onCancel,
}: InterruptFormProps) {
  // Validate and parse the interrupt context
  const parseResult = PositionEffectContextSchema.safeParse(interrupt.context);
  if (!parseResult.success) {
    console.error("[PositionEffectForm] Invalid context:", parseResult.error);
    return (
      <div className="text-red-400 p-4">
        Invalid interrupt context. Please contact support.
      </div>
    );
  }

  const context = parseResult.data;
  const {
    action = "Perform action",
    characterName,
    suggestedPosition = "risky",
    suggestedEffect = "standard",
  } = context;

  const [position, setPosition] = useState<Position>(suggestedPosition);
  const [effect, setEffect] = useState<EffectLevel>(suggestedEffect);

  const handleSubmit = () => {
    onSubmit({
      position,
      effect,
    });
  };

  return (
    <div className="space-y-4">
      {/* Action being framed */}
      <div className="bg-[var(--surface)] rounded-none p-4 border-2 border-[var(--foreground-muted)]/30">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel uppercase mb-1">
          Framing Action
        </div>
        <div className="text-lg font-medium text-[var(--foreground)]">
          {characterName && (
            <span className="text-blue-400">{characterName}: </span>
          )}
          {action}
        </div>
      </div>

      {/* Position selector */}
      <div>
        <label className="block text-xs text-[var(--foreground-muted)] font-pixel uppercase mb-2">
          Position (Risk Level)
        </label>
        <PositionSelector
          value={position}
          onChange={setPosition}
          showDescriptions
        />
      </div>

      {/* Effect selector */}
      <div>
        <label className="block text-xs text-[var(--foreground-muted)] font-pixel uppercase mb-2">
          Effect (Impact Level)
        </label>
        <EffectSelector
          value={effect}
          onChange={setEffect}
          showDescriptions
        />
      </div>

      {/* Preview */}
      <div className="bg-[var(--background)]/50 rounded-none p-3 border-2 border-[var(--foreground-muted)]/30">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel uppercase mb-2">
          Selected Framing
        </div>
        <div className="flex items-center justify-center">
          <PositionEffectBadge position={position} effect={effect} />
        </div>
      </div>

      {/* Buttons */}
      <div className="flex gap-2 justify-end">
        <PixelButton
          type="button"
          variant="ghost"
          onClick={onCancel}
          className="px-4 py-2"
        >
          Cancel
        </PixelButton>
        <PixelButton
          type="button"
          variant="pixel"
          onClick={handleSubmit}
          className="px-4 py-2 bg-blue-600 text-white"
        >
          Set Position & Effect
        </PixelButton>
      </div>
    </div>
  );
}
