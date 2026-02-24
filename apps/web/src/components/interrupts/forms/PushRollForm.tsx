"use client";

import { useState } from "react";
import { z } from "zod";
import { PixelButton, PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import type { InterruptFormProps } from "../InterruptRouter";
import { StressBar } from "@/components/game/StressBar";
import { OutcomeBadge } from "@/components/game/OutcomeBadge";
import { DiceDisplay } from "@/components/game/DiceDisplay";
import { cn } from "@/lib/utils";
import type { OutcomeType } from "@rpg-mcp/types";

/**
 * Zod schema for push roll interrupt context
 */
const PushRollContextSchema = z.object({
  currentOutcome: z.enum(["critical_success", "success", "partial", "failure", "critical_failure"]),
  originalRoll: z.number(),
  difficulty: z.number(),
  skill: z.string().optional(),
  currentStress: z.number(),
  maxStress: z.number(),
  pushCost: z.number(),
  bonusDice: z.string(),
});

/**
 * Context for push roll interrupt
 */
type _PushRollContext = z.infer<typeof PushRollContextSchema>;

/**
 * PushRollForm - Allows player to push a failed/partial roll
 *
 * Shows the current outcome and offers the option to spend stress
 * for bonus dice. Used when a player wants to push their luck.
 *
 * @example
 * Context:
 * ```json
 * {
 *   "currentOutcome": "partial",
 *   "originalRoll": 12,
 *   "difficulty": 15,
 *   "skill": "Stealth",
 *   "currentStress": 3,
 *   "maxStress": 9,
 *   "pushCost": 2,
 *   "bonusDice": "1d6"
 * }
 * ```
 */
export function PushRollForm({
  interrupt,
  onSubmit,
  onCancel,
}: InterruptFormProps) {
  const [isPushing, setIsPushing] = useState(false);
  const [pushResult, setPushResult] = useState<{
    bonusRoll: number;
    newTotal: number;
    newOutcome: OutcomeType;
    traumaTriggered: boolean;
  } | null>(null);

  // Validate and parse the interrupt context
  const parseResult = PushRollContextSchema.safeParse(interrupt.context);
  if (!parseResult.success) {
    console.error("[PushRollForm] Invalid context:", parseResult.error);
    return (
      <div className="text-red-400 p-4">
        Invalid interrupt context. Please contact support.
      </div>
    );
  }

  const context = parseResult.data;
  const {
    currentOutcome,
    originalRoll,
    difficulty,
    skill = "Test",
    currentStress,
    maxStress = 9,
    pushCost = 2,
    bonusDice = "1d6",
  } = context;

  const newStressLevel = currentStress + pushCost;
  const wouldTriggerTrauma = newStressLevel > maxStress;
  const canAffordPush = currentStress + pushCost <= maxStress + 1; // Can go 1 over to trigger trauma

  // Calculate new outcome based on bonus roll
  const calculateOutcome = (total: number): OutcomeType => {
    const margin = total - difficulty;
    if (margin >= 10) return "critical_success";
    if (margin >= 0) return "success";
    if (margin >= -4) return "partial";
    return "failure";
  };

  const handlePush = () => {
    // Roll bonus dice (simplified d6 roll)
    const diceMatch = bonusDice.match(/(\d+)?d(\d+)/);
    const numDice = diceMatch ? parseInt(diceMatch[1] || "1") : 1;
    const dieSize = diceMatch ? parseInt(diceMatch[2]) : 6;

    let bonusRoll = 0;
    for (let i = 0; i < numDice; i++) {
      bonusRoll += Math.floor(Math.random() * dieSize) + 1;
    }

    const newTotal = originalRoll + bonusRoll;
    const newOutcome = calculateOutcome(newTotal);
    const traumaTriggered = newStressLevel > maxStress;

    setPushResult({
      bonusRoll,
      newTotal,
      newOutcome,
      traumaTriggered,
    });
    setIsPushing(true);
  };

  const handleAccept = () => {
    onSubmit({
      pushed: true,
      bonusRoll: pushResult?.bonusRoll ?? 0,
      newTotal: pushResult?.newTotal ?? originalRoll,
      newOutcome: pushResult?.newOutcome ?? currentOutcome,
      stressSpent: pushCost,
      traumaTriggered: pushResult?.traumaTriggered ?? false,
    });
  };

  const handleDecline = () => {
    onSubmit({
      pushed: false,
      bonusRoll: 0,
      newTotal: originalRoll,
      newOutcome: currentOutcome,
      stressSpent: 0,
      traumaTriggered: false,
    });
  };

  return (
    <div className="space-y-4">
      {/* Current result */}
      <div className="bg-[var(--surface)] rounded-none p-4 border-2 border-[var(--foreground-muted)]/30">
        <div className="flex items-center justify-between mb-3">
          <div>
            <span className="text-xs font-pixel text-[var(--foreground-muted)] uppercase">
              {skill} vs DC {difficulty}
            </span>
            <div className="text-2xl font-pixel font-bold text-[var(--foreground)] mt-1">
              {originalRoll}
            </div>
          </div>
          <OutcomeBadge outcome={currentOutcome} />
        </div>

        <div className="text-sm text-[var(--foreground-muted)]">
          {currentOutcome === "partial"
            ? "Partial success - you can push for a full success"
            : currentOutcome === "failure"
              ? "Failed - you can push to try for success"
              : "You can still push for a better result"}
        </div>
      </div>

      {/* Stress tracker */}
      <div className="bg-[var(--surface)] rounded-none p-3 border-2 border-[var(--foreground-muted)]/30">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-pixel text-[var(--foreground-muted)] uppercase">Current Stress</span>
          <span className="text-xs font-pixel text-[var(--foreground-muted)]">
            Push cost: <span className="text-amber-400">+{pushCost}</span>
          </span>
        </div>
        <StressBar
          current={currentStress}
          max={maxStress}
          variant="default"
        />
        {wouldTriggerTrauma && (
          <div className="mt-2 text-xs font-pixel text-red-400 flex items-center gap-1">
            <span>⚠</span>
            <span>Pushing will trigger trauma!</span>
          </div>
        )}
      </div>

      {/* Push action area */}
      {!isPushing ? (
        <div className="flex flex-col items-center gap-4 py-4">
          <div className="text-center">
            <p className="text-[var(--foreground)] mb-2">
              Spend <span className="text-amber-400 font-bold">{pushCost} stress</span> to roll{" "}
              <span className="text-blue-400 font-bold">{bonusDice}</span> and add to your total?
            </p>
            {wouldTriggerTrauma && (
              <p className="text-red-400 text-sm font-pixel">
                Warning: This will exceed your stress limit!
              </p>
            )}
          </div>

          <div className="flex gap-3">
            <PixelButton
              type="button"
              variant="ghost"
              onClick={handleDecline}
              className="px-6 py-3"
            >
              Accept Result
            </PixelButton>
            <PixelButton
              type="button"
              variant="pixel"
              onClick={handlePush}
              disabled={!canAffordPush}
              className={cn(
                "px-6 py-3",
                wouldTriggerTrauma
                  ? "bg-red-600 hover:bg-red-500"
                  : "bg-amber-600 hover:bg-amber-500"
              )}
            >
              Push It!
            </PixelButton>
          </div>
        </div>
      ) : (
        <PixelMotion
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="flex flex-col items-center gap-4 py-4"
        >
          {/* Bonus dice result */}
          <div className="text-center">
            <span className="text-xs font-pixel text-[var(--foreground-muted)] uppercase mb-2 block">
              Bonus Roll
            </span>
            <DiceDisplay
              expression={bonusDice}
              rolls={[pushResult?.bonusRoll ?? 0]}
              total={pushResult?.bonusRoll ?? 0}
              variant="default"
              animate
            />
          </div>

          {/* New total and outcome */}
          <div className="bg-[var(--background)]/50 rounded-none p-4 border-2 border-[var(--foreground-muted)]/30 w-full">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-pixel text-[var(--foreground-muted)]">New Total</span>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-pixel font-bold text-[var(--foreground)]">
                    {pushResult?.newTotal}
                  </span>
                  <span className="text-sm font-mono text-[var(--foreground-muted)]">
                    ({originalRoll} + {pushResult?.bonusRoll})
                  </span>
                </div>
              </div>
              {pushResult && (
                <OutcomeBadge outcome={pushResult.newOutcome} />
              )}
            </div>
          </div>

          {/* Stress cost display */}
          <div className="text-center">
            <StressBar
              current={newStressLevel > maxStress ? maxStress : newStressLevel}
              max={maxStress}
              stressed
              traumaTriggered={pushResult?.traumaTriggered}
            />
            {pushResult?.traumaTriggered && (
              <p className="text-red-400 text-sm font-pixel mt-2 font-bold">
                TRAUMA TRIGGERED!
              </p>
            )}
          </div>

          {/* Comparison */}
          <div className="flex items-center gap-4 text-sm">
            <div className="text-center">
              <span className="text-[var(--foreground-muted)] font-pixel block">Before</span>
              <OutcomeBadge outcome={currentOutcome} variant="compact" />
            </div>
            <span className="text-[var(--foreground-muted)]">→</span>
            <div className="text-center">
              <span className="text-[var(--foreground-muted)] font-pixel block">After</span>
              {pushResult && (
                <OutcomeBadge outcome={pushResult.newOutcome} variant="compact" />
              )}
            </div>
          </div>

          {/* Accept button */}
          <PixelButton
            type="button"
            variant="pixel"
            onClick={handleAccept}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-500"
          >
            Continue
          </PixelButton>
        </PixelMotion>
      )}

      {/* Cancel button */}
      {!isPushing && (
        <div className="flex justify-end">
          <PixelButton
            type="button"
            variant="ghost"
            onClick={onCancel}
            className="text-sm"
          >
            Cancel
          </PixelButton>
        </div>
      )}
    </div>
  );
}
