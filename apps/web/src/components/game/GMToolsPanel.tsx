"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { PositionEffectSelector } from "./PositionSelector";
import { GMGuidancePanel } from "./GMMovesSuggestion";
import type { TestOutcome } from "./OutcomeDisplay";
import type { Position, EffectLevel } from "@mythxengine/types";

/**
 * Props for GMToolsPanel component
 */
export interface GMToolsPanelProps {
  /** Latest outcome for GM guidance display */
  latestOutcome?: TestOutcome;
  /** Current position selection */
  position?: Position;
  /** Current effect selection */
  effect?: EffectLevel;
  /** Callback when position changes */
  onPositionChange?: (position: Position) => void;
  /** Callback when effect changes */
  onEffectChange?: (effect: EffectLevel) => void;
  /** Callback for quick actions */
  onQuickAction?: (action: GMQuickAction) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Quick action types
 */
export type GMQuickAction = "add_stress" | "tick_clock" | "add_condition" | "inflict_harm";

/**
 * Quick action button configuration
 */
interface QuickActionConfig {
  action: GMQuickAction;
  label: string;
  icon: string;
  color: string;
}

const QUICK_ACTIONS: QuickActionConfig[] = [
  {
    action: "add_stress",
    label: "Add Stress",
    icon: "+S",
    color: "text-[var(--primary)] hover:bg-[var(--primary)]/20",
  },
  {
    action: "tick_clock",
    label: "Tick Clock",
    icon: "C+",
    color: "text-[var(--warning)] hover:bg-[var(--warning)]/20",
  },
  {
    action: "add_condition",
    label: "Add Condition",
    icon: "+C",
    color: "text-[var(--info)] hover:bg-[var(--info)]/20",
  },
  {
    action: "inflict_harm",
    label: "Inflict Harm",
    icon: "-HP",
    color: "text-[var(--error)] hover:bg-[var(--error)]/20",
  },
];

/**
 * GMToolsPanel - GM tools sidebar component
 *
 * Contains Position/Effect selector for framing rolls,
 * quick action buttons, and GM guidance for outcomes.
 *
 * @example
 * ```tsx
 * <GMToolsPanel
 *   latestOutcome={lastRollResult}
 *   position={selectedPosition}
 *   effect={selectedEffect}
 *   onPositionChange={setPosition}
 *   onEffectChange={setEffect}
 *   onQuickAction={handleQuickAction}
 * />
 * ```
 */
export function GMToolsPanel({
  latestOutcome,
  position: controlledPosition,
  effect: controlledEffect,
  onPositionChange,
  onEffectChange,
  onQuickAction,
  className,
}: GMToolsPanelProps) {
  // Internal state for uncontrolled usage
  const [internalPosition, setInternalPosition] = useState<Position>("risky");
  const [internalEffect, setInternalEffect] = useState<EffectLevel>("standard");

  // Use controlled or internal state
  const position = controlledPosition ?? internalPosition;
  const effect = controlledEffect ?? internalEffect;

  const handlePositionChange = (newPosition: Position) => {
    if (onPositionChange) {
      onPositionChange(newPosition);
    } else {
      setInternalPosition(newPosition);
    }
  };

  const handleEffectChange = (newEffect: EffectLevel) => {
    if (onEffectChange) {
      onEffectChange(newEffect);
    } else {
      setInternalEffect(newEffect);
    }
  };

  // Show guidance for failure/partial outcomes
  const showGuidance =
    latestOutcome &&
    (latestOutcome.outcome === "partial" ||
      latestOutcome.outcome === "failure" ||
      latestOutcome.outcome === "critical_failure");

  return (
    <div className={cn("flex flex-col", className)}>
      {/* Header */}
      <div className={cn("px-3 py-2 border-b-2 border-[var(--foreground-muted)]/30")}>
        <h3 className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)] uppercase tracking-wider">
          GM Tools
        </h3>
      </div>

      {/* Position/Effect Selector */}
      <div className={cn("px-3 py-3 border-b-2 border-[var(--foreground-muted)]/30")}>
        <h4 className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-secondary)] mb-2">
          Next Roll Framing
        </h4>
        <PositionEffectSelector
          position={position}
          effect={effect}
          onPositionChange={handlePositionChange}
          onEffectChange={handleEffectChange}
          variant="compact"
        />
      </div>

      {/* Quick Actions - keep semantic colors for action types */}
      <div className={cn("px-3 py-3 border-b-2 border-[var(--foreground-muted)]/30")}>
        <h4 className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-secondary)] mb-2">
          Quick Actions
        </h4>
        <div className="grid grid-cols-2 gap-2">
          {QUICK_ACTIONS.map((config) => (
            <button
              key={config.action}
              type="button"
              onClick={() => onQuickAction?.(config.action)}
              className={cn(
                "flex items-center gap-2 px-2 py-1.5 rounded-none",
                "border-2 border-[var(--foreground-muted)]/30 text-[length:var(--typo-body)] font-pixel",
                config.color
              )}
              title={config.label}
            >
              <span className="font-mono text-[10px]">{config.icon}</span>
              <span className="truncate">{config.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* GM Guidance (when outcome needs response) */}
      {showGuidance && latestOutcome.position && (
        <div className="px-3 py-3 flex-1 overflow-y-auto">
          <h4 className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-secondary)] mb-2">
            GM Guidance
          </h4>
          <GMGuidancePanel outcome={latestOutcome.outcome} position={latestOutcome.position} />
        </div>
      )}

      {/* Empty state when no guidance needed */}
      {!showGuidance && (
        <div className="px-3 py-3 flex-1 text-center text-[var(--foreground-muted)] text-[length:var(--typo-body)] font-pixel">
          <p className="mt-4">GM guidance will appear here when rolls need resolution.</p>
        </div>
      )}
    </div>
  );
}
