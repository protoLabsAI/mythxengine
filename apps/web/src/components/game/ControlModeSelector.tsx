/**
 * ControlModeSelector - Toggle between Manual/Assist/Auto control modes
 *
 * Every participant (GM and each player) can be set to one of three modes:
 * - Manual: Human only, no AI involvement
 * - Assist: Human decides, AI suggests options
 * - Auto: AI controls fully, human can take over
 */

import { cn } from "@/lib/utils";
import { Icon } from "@mythxengine/mythx-theme";

/**
 * Control mode types
 */
export type ControlMode = "manual" | "assist" | "auto";

/**
 * Props for ControlModeSelector
 */
export interface ControlModeSelectorProps {
  /** Current control mode */
  currentMode: ControlMode;
  /** Callback when mode changes */
  onChange: (mode: ControlMode) => void;
  /** Whether mode can be changed (GM can change others, players can change own) */
  canChangeMode?: boolean;
  /** Compact variant for tight spaces */
  variant?: "default" | "compact";
  /** Additional CSS classes */
  className?: string;
}

/**
 * Mode configuration
 */
const MODES: Array<{
  value: ControlMode;
  label: string;
  shortLabel: string;
  iconId: string;
  description: string;
  color: string;
}> = [
  {
    value: "manual",
    label: "Manual",
    shortLabel: "Man",
    iconId: "ui-control-manual",
    description: "Human control only",
    color: "blue",
  },
  {
    value: "assist",
    label: "Assist",
    shortLabel: "Ast",
    iconId: "ui-control-assist",
    description: "AI suggests, you decide",
    color: "purple",
  },
  {
    value: "auto",
    label: "Auto",
    shortLabel: "Auto",
    iconId: "ui-control-auto",
    description: "AI controls fully",
    color: "amber",
  },
];

/**
 * Get color classes for a mode
 */
function getModeColorClasses(mode: ControlMode, isActive: boolean): string {
  const colors = {
    manual: isActive
      ? "bg-[var(--info)]/20 border-[var(--info)]/50 text-[var(--info)]"
      : "border-[var(--foreground-muted)]/30 text-[var(--foreground-muted)] hover:border-[var(--info)]/30 hover:text-[var(--info)]/70",
    assist: isActive
      ? "bg-[var(--primary)]/20 border-[var(--primary)]/50 text-[var(--primary)]"
      : "border-[var(--foreground-muted)]/30 text-[var(--foreground-muted)] hover:border-[var(--primary)]/30 hover:text-[var(--primary)]/70",
    auto: isActive
      ? "bg-[var(--warning)]/20 border-[var(--warning)]/50 text-[var(--warning)]"
      : "border-[var(--foreground-muted)]/30 text-[var(--foreground-muted)] hover:border-[var(--warning)]/30 hover:text-[var(--warning)]/70",
  };
  return colors[mode];
}

/**
 * ControlModeSelector component
 */
export function ControlModeSelector({
  currentMode,
  onChange,
  canChangeMode = true,
  variant = "default",
  className,
}: ControlModeSelectorProps) {
  const isCompact = variant === "compact";

  return (
    <div className={cn("flex gap-1", className)}>
      {MODES.map((mode) => {
        const isActive = currentMode === mode.value;
        const colorClasses = getModeColorClasses(mode.value, isActive);

        return (
          <button
            key={mode.value}
            type="button"
            onClick={() => canChangeMode && onChange(mode.value)}
            disabled={!canChangeMode}
            title={`${mode.label}: ${mode.description}`}
            className={cn(
              "flex items-center gap-1 rounded-none border transition-none font-pixel",
              isCompact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-1 text-[length:var(--typo-label)]",
              colorClasses,
              !canChangeMode && "opacity-50 cursor-not-allowed"
            )}
          >
            <Icon name={mode.iconId} size="xs" aria-hidden />
            <span>{isCompact ? mode.shortLabel : mode.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Inline badge showing current mode
 */
export interface ControlModeBadgeProps {
  mode: ControlMode;
  className?: string;
}

export function ControlModeBadge({ mode, className }: ControlModeBadgeProps) {
  const modeConfig = MODES.find((m) => m.value === mode);
  if (!modeConfig) return null;

  const colorClasses = getModeColorClasses(mode, true);

  return (
    <span
      className={cn(
        // rounded-none: GlyphKit pixel-perfect — no border-radius
        "inline-flex items-center gap-1 px-1.5 py-0.5 rounded-none text-[10px] border",
        colorClasses,
        className
      )}
      title={`${modeConfig.label}: ${modeConfig.description}`}
    >
      <Icon name={modeConfig.iconId} size="xs" aria-hidden />
      <span>{modeConfig.shortLabel}</span>
    </span>
  );
}
