"use client";

import { useState } from "react";
import { z } from "zod";
import { PixelButton, PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import type { InterruptFormProps } from "../InterruptRouter";
import { StressBar } from "@/components/game/StressBar";
import { cn } from "@/lib/utils";

/**
 * Zod schema for resist consequence interrupt context
 */
const ResistConsequenceContextSchema = z.object({
  consequence: z.string(),
  severity: z.enum(["minor", "moderate", "severe"]),
  resistAbility: z.enum(["body", "mind", "resolve", "reflexes"]),
  currentStress: z.number(),
  maxStress: z.number(),
  resistCost: z.number(),
  abilityModifier: z.number(),
});

/**
 * Context for resist consequence interrupt
 */
type _ResistConsequenceContext = z.infer<typeof ResistConsequenceContextSchema>;

/**
 * Ability options for resistance rolls
 */
type ResistAbility = "body" | "mind" | "resolve" | "reflexes";

const ABILITY_CONFIG: Record<ResistAbility, { label: string; iconId: string }> = {
  body: { label: "Body", iconId: "ui-ability-body" },
  mind: { label: "Mind", iconId: "ui-ability-mind" },
  resolve: { label: "Resolve", iconId: "ui-ability-resolve" },
  reflexes: { label: "Reflexes", iconId: "ui-ability-reflexes" },
};

const SEVERITY_CONFIG = {
  minor: {
    label: "Minor",
    color: "text-blue-400 bg-blue-500/20 border-blue-500/30",
    baseCost: 1,
  },
  moderate: {
    label: "Moderate",
    color: "text-amber-400 bg-amber-500/20 border-amber-500/30",
    baseCost: 2,
  },
  severe: {
    label: "Severe",
    color: "text-red-400 bg-red-500/20 border-red-500/30",
    baseCost: 3,
  },
};

/**
 * ResistConsequenceForm - Allows player to resist a consequence
 *
 * Shows the incoming consequence and allows spending stress to
 * reduce or avoid it. Uses an ability roll to potentially reduce cost.
 */
export function ResistConsequenceForm({
  interrupt,
  onSubmit,
  onCancel,
}: InterruptFormProps) {
  const [isResisting, setIsResisting] = useState(false);
  const [resistResult, setResistResult] = useState<{
    roll: number;
    reduced: boolean;
    finalCost: number;
    traumaTriggered: boolean;
  } | null>(null);

  // Validate and parse the interrupt context
  const parseResult = ResistConsequenceContextSchema.safeParse(interrupt.context);
  if (!parseResult.success) {
    console.error("[ResistConsequenceForm] Invalid context:", parseResult.error);
    return (
      <div className="text-red-400 p-4">
        Invalid interrupt context. Please contact support.
      </div>
    );
  }

  const context = parseResult.data;
  const {
    consequence = "Unknown consequence",
    severity = "moderate",
    resistAbility = "body",
    currentStress = 0,
    maxStress = 9,
    resistCost: baseCost,
    abilityModifier = 0,
  } = context;

  const severityConfig = SEVERITY_CONFIG[severity];
  const abilityConfig = ABILITY_CONFIG[resistAbility];
  const actualBaseCost = baseCost ?? severityConfig.baseCost;

  const handleResist = () => {
    // Roll d6 + ability modifier to try to reduce cost
    const roll = Math.floor(Math.random() * 6) + 1;
    const total = roll + abilityModifier;
    const reduced = total >= 5; // Success on 5+

    const finalCost = reduced ? Math.max(1, actualBaseCost - 1) : actualBaseCost;
    const newStress = currentStress + finalCost;
    const traumaTriggered = newStress > maxStress;

    setResistResult({
      roll,
      reduced,
      finalCost,
      traumaTriggered,
    });
    setIsResisting(true);
  };

  const handleAcceptResist = () => {
    onSubmit({
      resisted: true,
      roll: resistResult?.roll ?? 0,
      abilityUsed: resistAbility,
      reduced: resistResult?.reduced ?? false,
      stressSpent: resistResult?.finalCost ?? actualBaseCost,
      traumaTriggered: resistResult?.traumaTriggered ?? false,
    });
  };

  const handleAcceptConsequence = () => {
    onSubmit({
      resisted: false,
      roll: 0,
      abilityUsed: null,
      reduced: false,
      stressSpent: 0,
      traumaTriggered: false,
    });
  };

  return (
    <div className="space-y-4">
      {/* Consequence display */}
      <div className={cn(
        "rounded-none p-4 border-2",
        severityConfig.color
      )}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs uppercase font-medium">
            Incoming Consequence
          </span>
          <span className={cn(
            "px-2 py-0.5 rounded-none text-xs font-bold",
            severityConfig.color
          )}>
            {severityConfig.label}
          </span>
        </div>
        <p className="text-lg font-medium">{consequence}</p>
      </div>

      {/* Resist option */}
      <div className="bg-[var(--surface)] rounded-none p-4 border-2 border-[var(--foreground-muted)]/30">
        <div className="flex items-center justify-between mb-3">
          <div>
            <span className="text-xs text-[var(--foreground-muted)] uppercase font-pixel">Resist with</span>
            <div className="flex items-center gap-2 mt-1">
              <Icon name={abilityConfig.iconId} size="md" aria-hidden />
              <span className="font-medium">{abilityConfig.label}</span>
              {abilityModifier !== 0 && (
                <span className="text-sm text-[var(--foreground-muted)]">
                  ({abilityModifier >= 0 ? "+" : ""}{abilityModifier})
                </span>
              )}
            </div>
          </div>
          <div className="text-right">
            <span className="text-xs text-[var(--foreground-muted)] uppercase font-pixel">Base Cost</span>
            <div className="text-lg font-bold text-amber-400">
              {actualBaseCost} stress
            </div>
          </div>
        </div>

        {/* Stress tracker */}
        <div className="mb-3">
          <span className="text-xs text-[var(--foreground-muted)] font-pixel">Current Stress</span>
          <StressBar
            current={currentStress}
            max={maxStress}
            variant="default"
          />
        </div>

        <p className="text-sm text-[var(--foreground-muted)]">
          Roll d6 + {abilityConfig.label} (5+ reduces cost by 1)
        </p>
      </div>

      {/* Action area */}
      {!isResisting ? (
        <div className="flex flex-col gap-3">
          <PixelButton
            type="button"
            variant="pixel"
            onClick={handleResist}
            className="w-full py-3 bg-amber-600 hover:bg-amber-500"
          >
            Resist ({actualBaseCost} stress)
          </PixelButton>
          <PixelButton
            type="button"
            variant="ghost"
            onClick={handleAcceptConsequence}
            className="w-full py-3"
          >
            Accept Consequence
          </PixelButton>
        </div>
      ) : (
        <PixelMotion
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="space-y-4"
        >
          {/* Roll result */}
          <div className="bg-[var(--background)]/50 rounded-none p-4 border-2 border-[var(--foreground-muted)]/30">
            <div className="flex items-center justify-center gap-4 mb-3">
              <div className="text-center">
                <span className="text-xs text-[var(--foreground-muted)] block font-pixel">Roll</span>
                <span className="text-3xl font-bold text-[var(--foreground)]">
                  {resistResult?.roll}
                </span>
              </div>
              {abilityModifier !== 0 && (
                <>
                  <span className="text-[var(--foreground-muted)]">+</span>
                  <div className="text-center">
                    <span className="text-xs text-[var(--foreground-muted)] block font-pixel">Mod</span>
                    <span className="text-2xl font-bold text-[var(--foreground-secondary)]">
                      {abilityModifier}
                    </span>
                  </div>
                </>
              )}
              <span className="text-[var(--foreground-muted)]">=</span>
              <div className="text-center">
                <span className="text-xs text-[var(--foreground-muted)] block font-pixel">Total</span>
                <span className={cn(
                  "text-3xl font-bold",
                  (resistResult?.roll ?? 0) + abilityModifier >= 5
                    ? "text-green-400"
                    : "text-[var(--foreground-secondary)]"
                )}>
                  {(resistResult?.roll ?? 0) + abilityModifier}
                </span>
              </div>
            </div>

            {resistResult?.reduced ? (
              <div className="text-center text-green-400 font-medium">
                Cost reduced! (-1 stress)
              </div>
            ) : (
              <div className="text-center text-[var(--foreground-muted)]">
                Full cost applies
              </div>
            )}
          </div>

          {/* Final cost */}
          <div className="bg-[var(--surface)] rounded-none p-3 border-2 border-[var(--foreground-muted)]/30">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-[var(--foreground-muted)] font-pixel">Stress cost</span>
              <span className={cn(
                "text-lg font-bold",
                resistResult?.traumaTriggered ? "text-red-400" : "text-amber-400"
              )}>
                {resistResult?.finalCost}
              </span>
            </div>
            <StressBar
              current={currentStress + (resistResult?.finalCost ?? 0)}
              max={maxStress}
              stressed
              traumaTriggered={resistResult?.traumaTriggered}
            />
            {resistResult?.traumaTriggered && (
              <p className="text-red-400 text-sm mt-2 font-bold text-center">
                TRAUMA TRIGGERED!
              </p>
            )}
          </div>

          {/* Confirm button */}
          <PixelButton
            type="button"
            variant="pixel"
            onClick={handleAcceptResist}
            className="w-full py-3 bg-blue-600 hover:bg-blue-500"
          >
            Resist Consequence
          </PixelButton>
        </PixelMotion>
      )}

      {/* Cancel */}
      {!isResisting && (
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
