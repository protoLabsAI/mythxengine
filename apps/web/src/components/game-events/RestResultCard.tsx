"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { HPBar } from "@/components/game/HPBar";
import { StressBar } from "@/components/game/StressBar";
import { cn } from "@/lib/utils";

/**
 * Per-character rest recovery result
 */
export interface CharacterRestDisplay {
  characterName: string;
  hpRecovered: number;
  hpBefore: number;
  hpAfter: number;
  hpMax: number;
  stressRecovered: number;
  stressBefore: number;
  stressAfter: number;
  conditionsCleared: string[];
}

/**
 * Props for RestResultCard component
 */
export interface RestResultCardProps {
  /** Type of rest taken */
  restType: "short" | "long" | "camp";
  /** Duration in hours */
  durationHours: number;
  /** Per-character recovery results */
  results: CharacterRestDisplay[];
  /** Time advanced in minutes */
  timeAdvanced: number;
  /** Flavor message from the tool */
  message?: string;
  /** Render status */
  status?: "complete" | "executing" | "inProgress";
  /** Additional CSS classes */
  className?: string;
}

const REST_LABELS: Record<string, string> = {
  short: "Short Rest",
  long: "Long Rest",
  camp: "Camp Rest",
};

/**
 * RestResultCard - Displayed after a take_rest tool call
 *
 * Shows per-character HP and stress recovery with bar visualizations.
 */
export function RestResultCard({
  restType,
  durationHours,
  results,
  timeAdvanced,
  message,
  status = "complete",
  className,
}: RestResultCardProps) {
  const isLoading = status === "executing" || status === "inProgress";

  if (isLoading) {
    return (
      <PixelMotion
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "my-2 p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none",
          className
        )}
      >
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 border-2 border-[var(--info)] border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[length:var(--typo-heading)] font-pixel text-[var(--foreground-muted)]">
            Resting...
          </span>
        </div>
      </PixelMotion>
    );
  }

  return (
    <PixelMotion
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "my-2 p-4 rounded-none border-2 bg-[var(--surface)] border-[var(--info)]/50",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <span className="text-[length:var(--typo-heading)] font-pixel text-[var(--accent)]">
          {REST_LABELS[restType] ?? restType}
        </span>
        <span className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]">
          {durationHours}h &middot; {timeAdvanced}m advanced
        </span>
      </div>

      {/* Flavor message */}
      {message && (
        <div className="text-[length:var(--typo-body)] text-[var(--foreground-secondary)] mb-3 italic">
          {message}
        </div>
      )}

      {/* Per-character results */}
      <div className="space-y-3">
        {results.map((result) => (
          <CharacterResult key={result.characterName} result={result} />
        ))}
      </div>
    </PixelMotion>
  );
}

function CharacterResult({ result }: { result: CharacterRestDisplay }) {
  const hasHpRecovery = result.hpRecovered > 0;
  const hasStressRecovery = result.stressRecovered > 0;
  const hasConditionsCleared = result.conditionsCleared.length > 0;
  const hasAnyRecovery = hasHpRecovery || hasStressRecovery || hasConditionsCleared;

  return (
    <div className="p-2 bg-[var(--background)]/50 rounded-none border-2 border-[var(--foreground-muted)]/20">
      {/* Character name */}
      <div className="flex items-center justify-between mb-2">
        <span className="text-[length:var(--typo-heading)] font-pixel text-[var(--foreground)]">
          {result.characterName}
        </span>
        {!hasAnyRecovery && (
          <span className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]">
            fully rested
          </span>
        )}
      </div>

      {/* HP Recovery */}
      {hasHpRecovery && (
        <div className="mb-2">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]">
              HP
            </span>
            <PixelMotion
              initial={{ scale: 1.5 }}
              animate={{ scale: 1 }}
              className="text-[length:var(--typo-heading)] font-pixel font-bold text-[var(--success)]"
            >
              +{result.hpRecovered}
            </PixelMotion>
          </div>
          <HPBar current={result.hpAfter} max={result.hpMax} variant="default" healed />
        </div>
      )}

      {/* Stress Recovery */}
      {hasStressRecovery && (
        <div className="mb-2">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]">
              Stress
            </span>
            <PixelMotion
              initial={{ scale: 1.5 }}
              animate={{ scale: 1 }}
              className="text-[length:var(--typo-heading)] font-pixel font-bold text-[var(--info)]"
            >
              -{result.stressRecovered}
            </PixelMotion>
          </div>
          <StressBar current={result.stressAfter} max={9} variant="default" />
        </div>
      )}

      {/* Conditions Cleared */}
      {hasConditionsCleared && (
        <div className="flex flex-wrap gap-1">
          {result.conditionsCleared.map((condition) => (
            <span
              key={condition}
              className="text-[length:var(--typo-body)] font-pixel px-2 py-0.5 rounded-none bg-[var(--success)]/20 text-[var(--success)] border border-[var(--success)]/30 line-through"
            >
              {condition}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
