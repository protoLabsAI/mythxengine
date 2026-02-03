"use client";

import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import type { CombatSnapshot } from "@rpg-mcp/types";
import type { Clock } from "@/contexts/GameStateContext";
import { cn } from "@/lib/utils";
import { CombatStatusCompact, CombatStatus } from "./CombatStatus";
import { ClockList, ClockDisplay } from "./ClockDisplay";
import { Label } from "@/components/ui/label";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * Props for SituationPanel component
 */
export interface SituationPanelProps {
  /** Current combat state (if any) */
  combat?: CombatSnapshot | null;
  /** Active clocks */
  clocks?: Clock[];
  /** Current scene/situation summary */
  sceneSummary?: string;
  /** Scene location name */
  location?: string;
  /** Visual variant */
  variant?: "default" | "compact";
  /** Click handler for combat details */
  onCombatClick?: () => void;
  /** Click handler for clock details */
  onClockClick?: (clock: Clock) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * SituationPanel - Current game situation display for solo mode
 *
 * Shows:
 * - Combat status (if in combat)
 * - Active clocks
 * - Current scene/location summary
 *
 * @example
 * ```tsx
 * <SituationPanel
 *   combat={gameState.combat}
 *   clocks={gameState.clocks}
 *   sceneSummary="You stand at the entrance to the dark cave..."
 *   location="Cave Entrance"
 * />
 * ```
 */
export function SituationPanel({
  combat,
  clocks = [],
  sceneSummary,
  location,
  variant = "default",
  onCombatClick,
  onClockClick,
  className,
}: SituationPanelProps) {
  const hasActiveCombat = combat?.active;
  const hasActiveClocks = clocks.length > 0;
  const hasSceneInfo = sceneSummary || location;

  // If nothing to show, render empty state
  if (!hasActiveCombat && !hasActiveClocks && !hasSceneInfo) {
    return (
      <div
        className={cn(
          "text-[var(--foreground-muted)] text-xs font-pixel text-center py-4",
          pixelSurface,
          "rounded-none",
          className
        )}
      >
        <Icon name="ui-eye" size="md" className="mx-auto mb-2 opacity-50" />
        <p>Exploring...</p>
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div className={cn("flex flex-col gap-2", className)}>
        {/* Compact combat indicator */}
        {hasActiveCombat && combat && (
          <CombatStatusCompact combat={combat} />
        )}

        {/* Compact clocks */}
        {hasActiveClocks && (
          <ClockList
            clocks={clocks}
            variant="compact"
            onClockClick={onClockClick}
          />
        )}

        {/* Location badge */}
        {location && (
          <div
            className={cn(
              "inline-flex items-center gap-1.5 px-2 py-1 rounded-none",
              "bg-[var(--primary)]/10 text-[var(--primary)] text-xs font-pixel",
              "border border-[var(--primary)]/30"
            )}
          >
            <Icon name="ui-home" size="xs" aria-hidden />
            {location}
          </div>
        )}
      </div>
    );
  }

  // Default variant - full panel
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {/* Header */}
      <div
        className={cn(
          "flex items-center justify-between px-3 py-2",
          pixelSurface,
          "rounded-none"
        )}
      >
        <Label variant="pixel" className="text-[var(--foreground)] font-medium">
          Situation
        </Label>
        {hasActiveCombat && (
          <span className="text-[8px] font-pixel text-red-400 bg-red-500/20 px-1.5 py-0.5 rounded-none border border-red-500/30">
            IN COMBAT
          </span>
        )}
      </div>

      {/* Location */}
      {location && (
        <PixelMotion
          steps={4}
          duration="fast"
          className={cn(
            "flex items-center gap-2 px-3 py-2",
            pixelSurface,
            "rounded-none"
          )}
        >
          <Icon name="ui-home" size="sm" className="text-[var(--primary)]" />
          <div>
            <p className="text-xs font-pixel text-[var(--foreground-muted)]">Location</p>
            <p className="text-sm font-pixel text-[var(--foreground)]">{location}</p>
          </div>
        </PixelMotion>
      )}

      {/* Combat Status */}
      {hasActiveCombat && combat && (
        <div
          className={onCombatClick ? "cursor-pointer" : undefined}
          onClick={onCombatClick}
        >
          <CombatStatus
            combat={combat}
            variant="compact"
          />
        </div>
      )}

      {/* Active Clocks */}
      {hasActiveClocks && (
        <div className={cn(pixelSurface, "rounded-none p-3")}>
          <Label variant="pixel" className="text-xs text-[var(--foreground-muted)] mb-2 block">
            Active Clocks
          </Label>
          <div className="flex flex-col gap-2">
            {clocks.map((clock) => (
              <ClockDisplay
                key={clock.id}
                clock={clock}
                variant="compact"
                onClick={onClockClick ? () => onClockClick(clock) : undefined}
              />
            ))}
          </div>
        </div>
      )}

      {/* Scene Summary */}
      {sceneSummary && (
        <div className={cn(pixelSurface, "rounded-none p-3")}>
          <Label variant="pixel" className="text-xs text-[var(--foreground-muted)] mb-2 block">
            Scene
          </Label>
          <p className="text-xs text-[var(--foreground-secondary)] leading-relaxed">
            {sceneSummary}
          </p>
        </div>
      )}

      {/* Empty state for specific missing sections */}
      {!hasActiveCombat && !hasActiveClocks && !sceneSummary && location && (
        <div
          className={cn(
            "text-[var(--foreground-muted)] text-xs text-center py-3",
            pixelSurface,
            "rounded-none"
          )}
        >
          <Icon name="ui-eye" size="sm" className="mx-auto mb-1 opacity-50" />
          <p>All quiet...</p>
        </div>
      )}
    </div>
  );
}

/**
 * SituationPanelCompact - Minimal situation indicator
 */
export function SituationPanelCompact({
  combat,
  clocks = [],
  location,
  className,
}: Pick<SituationPanelProps, "combat" | "clocks" | "location" | "className">) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {/* Combat indicator */}
      {combat?.active && (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2 py-1 rounded-none",
            "bg-red-500/10 text-red-400 text-xs font-pixel",
            "border border-red-500/30"
          )}
        >
          <Icon name="ui-zap" size="xs" aria-hidden />
          Round {combat.round}
        </span>
      )}

      {/* Clock count */}
      {clocks.length > 0 && (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2 py-1 rounded-none",
            "bg-amber-500/10 text-amber-400 text-xs font-pixel",
            "border border-amber-500/30"
          )}
        >
          <Icon name="ui-clock" size="xs" aria-hidden />
          {clocks.length} clock{clocks.length !== 1 ? "s" : ""}
        </span>
      )}

      {/* Location */}
      {location && (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2 py-1 rounded-none",
            "bg-[var(--primary)]/10 text-[var(--primary)] text-xs font-pixel",
            "border border-[var(--primary)]/30"
          )}
        >
          <Icon name="ui-home" size="xs" aria-hidden />
          {location}
        </span>
      )}
    </div>
  );
}
