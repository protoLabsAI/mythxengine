"use client";

import { PixelHealthBar } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";

/**
 * Color thresholds for HP bar
 */
const HP_COLORS = {
  healthy: "var(--success)",
  warning: "var(--warning)",
  danger: "var(--error)",
} as const;

/**
 * Get HP color based on percentage
 */
function getHPColor(percent: number): string {
  if (percent > 75) return HP_COLORS.healthy;
  if (percent > 25) return HP_COLORS.warning;
  return HP_COLORS.danger;
}

/**
 * Props for HPBar component
 */
export interface HPBarProps {
  /** Current HP value */
  current: number;
  /** Maximum HP value */
  max: number;
  /** Temporary HP (displayed as overlay) */
  temp?: number;
  /** Visual variant */
  variant?: "default" | "compact" | "mini";
  /** Whether damage was just taken */
  damaged?: boolean;
  /** Whether healing was just received */
  healed?: boolean;
  /** Whether critical damage was taken */
  criticalDamage?: boolean;
  /** Whether to show numeric value */
  showValue?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * HPBar - Health bar component with GlyphKit animations
 *
 * Uses PixelHealthBar from mythx-theme for animations:
 * - Fill animation for HP changes
 * - Damage flash on hit
 * - Low health warning pulse
 *
 * @example
 * ```tsx
 * <HPBar current={75} max={100} damaged={justTookDamage} />
 * ```
 */
export function HPBar({
  current,
  max,
  temp = 0,
  variant = "default",
  damaged = false,
  healed = false,
  criticalDamage = false,
  showValue = true,
  className,
}: HPBarProps) {
  // Guard against division by zero
  const percent = max > 0 ? Math.min(100, Math.max(0, (current / max) * 100)) : 0;
  const tempPercent = max > 0 ? Math.min(100, (temp / max) * 100) : 0;
  const fillColor = getHPColor(percent);

  // Size variants
  const sizeClasses = {
    default: "h-4 rounded-none",
    compact: "h-2.5 rounded-none",
    mini: "h-1.5 rounded-none",
  };

  return (
    <div className={cn("relative", healed && "ring-2 ring-[var(--success)]/50", className)}>
      {/* Main HP bar */}
      <PixelHealthBar
        value={current}
        max={max}
        damaged={damaged}
        criticalDamage={criticalDamage}
        fillColor={healed ? "var(--success)" : fillColor}
        backgroundColor="var(--background)"
        className={cn(
          "border border-[var(--foreground-muted)]/30",
          sizeClasses[variant]
        )}
        showLowWarning
        lowThreshold={25}
        criticalThreshold={10}
      />

      {/* Temp HP overlay */}
      {temp > 0 && (
        <div
          className={cn(
            "absolute top-0 left-0 bg-[var(--info)]/50",
            sizeClasses[variant]
          )}
          style={{
            width: `${Math.min(tempPercent, 100 - percent)}%`,
            marginLeft: `${percent}%`,
          }}
        />
      )}

      {/* Numeric value display */}
      {showValue && variant === "default" && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-xs font-pixel font-bold text-[var(--foreground)]" style={{ textShadow: "var(--shadow-hard)" }}>
            {current}/{max}
            {temp > 0 && (
              <span className="text-[var(--info)] ml-1">(+{temp})</span>
            )}
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * HPBarSimple - Simplified version without temp HP
 */
export function HPBarSimple({
  current,
  max,
  className,
}: Pick<HPBarProps, "current" | "max" | "className">) {
  return (
    <HPBar
      current={current}
      max={max}
      variant="compact"
      showValue={false}
      className={className}
    />
  );
}
