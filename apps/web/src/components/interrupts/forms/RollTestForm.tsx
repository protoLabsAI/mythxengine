"use client";

import { useState } from "react";
import { PixelButton, PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import type { InterruptFormProps } from "../InterruptRouter";
import { DiceDisplay } from "@/components/game/DiceDisplay";
import { cn } from "@/lib/utils";

/**
 * RollTestForm - Skill/ability test form with dice rolling
 *
 * Shows the skill being tested, difficulty, and allows player
 * to confirm the roll. Used for ROLL_TEST interrupt type.
 */
export function RollTestForm({
  interrupt,
  onSubmit,
  onCancel,
}: InterruptFormProps) {
  const [hasRolled, setHasRolled] = useState(false);
  const [rollResult, setRollResult] = useState<{
    rolls: number[];
    total: number;
    success: boolean;
  } | null>(null);

  const skill = interrupt.context?.skill ?? "Unknown Skill";
  const difficulty = interrupt.context?.difficulty ?? 10;

  // Simulate rolling dice
  const handleRoll = () => {
    // Roll 1d20 (standard test)
    const roll = Math.floor(Math.random() * 20) + 1;
    const total = roll; // Could add modifiers here
    const success = total >= difficulty;

    setRollResult({ rolls: [roll], total, success });
    setHasRolled(true);
  };

  const handleSubmit = () => {
    if (!rollResult) return;

    onSubmit({
      skill,
      difficulty,
      roll: rollResult.total,
      success: rollResult.success,
      rolls: rollResult.rolls,
    });
  };

  return (
    <div className="space-y-4">
      {/* Test info */}
      <div className="bg-[var(--surface)] rounded-none p-3 border-2 border-[var(--foreground-muted)]/30">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-[var(--foreground-muted)] font-pixel">Skill Test</span>
          <span className="text-xs bg-[var(--accent)]/20 text-[var(--accent)] px-2 py-0.5 rounded-none font-pixel">
            DC {difficulty}
          </span>
        </div>
        <div className="text-lg font-medium text-[var(--foreground)]">{skill}</div>
      </div>

      {/* Roll area */}
      <div className="flex flex-col items-center gap-4 py-4">
        {!hasRolled ? (
          <PixelButton
            type="button"
            variant="pixel"
            onClick={handleRoll}
            className="px-8 py-4 text-lg bg-amber-600 text-white"
          >
            Roll the Dice!
          </PixelButton>
        ) : (
          <PixelMotion
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="flex flex-col items-center gap-4"
          >
            <DiceDisplay
              expression="1d20"
              rolls={rollResult?.rolls ?? []}
              total={rollResult?.total ?? 0}
              success={rollResult?.success}
              critical={
                rollResult?.rolls[0] === 20
                  ? "success"
                  : rollResult?.rolls[0] === 1
                    ? "failure"
                    : undefined
              }
              variant="large"
              animate
            />

            {/* Result label */}
            <div
              className={cn(
                "text-lg font-pixel font-bold px-4 py-2 rounded-none border-2",
                rollResult?.success
                  ? "bg-green-500/20 text-green-400"
                  : "bg-red-500/20 text-red-400"
              )}
            >
              {rollResult?.success ? "SUCCESS!" : "FAILURE"}
            </div>

            {/* Critical result messages */}
            {rollResult?.rolls[0] === 20 && (
              <p className="text-sm text-yellow-400 text-center">
                Natural 20! Critical success!
              </p>
            )}
            {rollResult?.rolls[0] === 1 && (
              <p className="text-sm text-red-400 text-center">
                Natural 1! Critical failure...
              </p>
            )}
          </PixelMotion>
        )}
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
        {hasRolled && (
          <PixelButton
            type="button"
            variant="pixel"
            onClick={handleSubmit}
            className="px-4 py-2 bg-blue-600 text-white"
          >
            Continue
          </PixelButton>
        )}
      </div>
    </div>
  );
}
