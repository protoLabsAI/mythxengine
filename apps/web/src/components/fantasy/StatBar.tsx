import React from "react";
import { cn } from "@/lib/utils";

export interface StatBarProps {
  /** Current value */
  current: number;
  /** Maximum value */
  max: number;
  /** Label for the stat */
  label?: string;
  /** Color variant */
  variant?: "health" | "mana" | "stamina" | "xp" | "custom";
  /** Custom color (hex) */
  customColor?: string;
  /** Show numeric values */
  showValues?: boolean;
  /** Additional class names */
  className?: string;
  /** Animation on change */
  animated?: boolean;
}

/**
 * StatBar - Health/Mana/Stamina bar with pixel styling
 *
 * A classic RPG stat bar with chunky segments and pixel-perfect rendering.
 * Supports health, mana, stamina, and XP variants with theme-appropriate colors.
 *
 * @example
 * ```tsx
 * <StatBar label="HP" current={75} max={100} variant="health" showValues />
 * <StatBar label="MP" current={20} max={50} variant="mana" />
 * <StatBar current={450} max={1000} variant="xp" label="XP" />
 * ```
 */
export function StatBar({
  current,
  max,
  label,
  variant = "health",
  customColor,
  showValues = false,
  className,
  animated = true,
}: StatBarProps) {
  const percentage = Math.min(100, Math.max(0, (current / max) * 100));

  const variantColors: Record<string, string> = {
    health: "var(--success)",
    mana: "var(--info)",
    stamina: "var(--warning)",
    xp: "var(--accent)",
    custom: customColor || "var(--primary)",
  };

  const fillColor = variantColors[variant];

  // Calculate segment count (8px per segment)
  const segmentCount = 10;
  const filledSegments = Math.round((percentage / 100) * segmentCount);

  return (
    <div className={cn("flex items-center gap-2", className)}>
      {label && (
        <span
          className="font-pixel text-[8px] uppercase w-8"
          style={{ color: "var(--foreground-muted)" }}
        >
          {label}
        </span>
      )}

      <div className="flex-1">
        {/* Segmented bar */}
        <div
          className="flex gap-px p-px shadow-pixel-inset"
          style={{
            background: "var(--background)",
            border: "2px solid var(--foreground-muted)",
          }}
        >
          {Array.from({ length: segmentCount }).map((_, i) => (
            <div
              key={i}
              className={cn(
                "h-3 flex-1",
                animated && "transition-all duration-100"
              )}
              style={{
                background: i < filledSegments ? fillColor : "var(--surface)",
                transitionTimingFunction: "steps(1, end)",
              }}
            />
          ))}
        </div>
      </div>

      {showValues && (
        <span
          className="font-pixel text-[8px] w-16 text-right"
          style={{ color: fillColor }}
        >
          {current}/{max}
        </span>
      )}
    </div>
  );
}

export default StatBar;
