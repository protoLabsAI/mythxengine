"use client";

import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";

/**
 * Stress tracker configuration
 */
export interface StressTracker {
  current: number;
  max: number;
}

/**
 * Props for StressBar component
 */
export interface StressBarProps {
  /** Current stress value */
  current: number;
  /** Maximum stress value (default: 9) */
  max?: number;
  /** Visual variant */
  variant?: "default" | "compact" | "mini";
  /** Whether stress was just added */
  stressed?: boolean;
  /** Whether trauma threshold was reached */
  traumaTriggered?: boolean;
  /** Show numeric value */
  showValue?: boolean;
  /** Additional CSS classes */
  className?: string;
  /** Click handler for interactive mode */
  onClick?: (index: number) => void;
}

/**
 * Get stress segment color based on fill state and position
 * Colors are semantic - indicate stress danger level
 */
function getSegmentColor(
  index: number,
  current: number,
  max: number,
  traumaTriggered: boolean
): string {
  const isFilled = index < current;
  const isTraumaZone = index >= max - 3; // Last 3 segments are trauma zone

  if (!isFilled) {
    // Empty segments use theme surface or semantic red for trauma zone
    return isTraumaZone ? "bg-red-900/30" : "bg-[var(--surface)]";
  }

  if (traumaTriggered) {
    return "bg-red-500";
  }

  // Color progression is semantic: blue -> purple -> orange -> red
  const fillPercent = current / max;
  if (fillPercent <= 0.33) return "bg-blue-500";
  if (fillPercent <= 0.66) return "bg-purple-500";
  if (fillPercent <= 0.88) return "bg-orange-500";
  return "bg-red-500";
}

/**
 * StressBar - Stress tracker component (FitD-style segmented bar)
 *
 * Displays stress as a segmented track (default 9 segments).
 * The last 3 segments are the "trauma zone" - filling them risks trauma.
 *
 * @example
 * ```tsx
 * <StressBar current={3} max={9} />
 * <StressBar current={8} traumaTriggered={true} />
 * ```
 */
export function StressBar({
  current,
  max = 9,
  variant = "default",
  stressed = false,
  traumaTriggered = false,
  showValue = true,
  className,
  onClick,
}: StressBarProps) {
  // Size variants
  const sizeConfig = {
    default: { segment: "w-4 h-4", gap: "gap-1", text: "text-xs" },
    compact: { segment: "w-3 h-3", gap: "gap-0.5", text: "text-[10px]" },
    mini: { segment: "w-2 h-2", gap: "gap-0.5", text: "text-[8px]" },
  };

  const sizes = sizeConfig[variant];
  const isInteractive = !!onClick;

  return (
    <div className={cn("flex items-center", sizes.gap, className)}>
      {/* Stress segments */}
      <div className={cn("flex", sizes.gap)}>
        {Array.from({ length: max }, (_, index) => {
          const isFilled = index < current;
          const isTraumaZone = index >= max - 3;
          const segmentColor = getSegmentColor(index, current, max, traumaTriggered);

          const shouldPulse = stressed && index === current - 1;
          return (
            <PixelMotion
              key={index}
              animate={shouldPulse ? { scale: [1, 1.1, 1] } : undefined}
              transition={shouldPulse ? { duration: 0.3, repeat: 2 } : undefined}
              className={cn(
                sizes.segment,
                "rounded-none border-2 transition-colors duration-200 [transition-timing-function:steps(1,end)]",
                segmentColor,
                isFilled
                  ? "border-[var(--foreground-muted)]/50"
                  : isTraumaZone
                    ? "border-red-800/50"
                    : "border-[var(--foreground-muted)]/30",
                isInteractive && "cursor-pointer hover:opacity-80",
                traumaTriggered && isFilled && "animate-pixel-pulse"
              )}
              onClick={() => onClick?.(index)}
            />
          );
        })}
      </div>

      {/* Numeric value - colors are semantic for danger level */}
      {showValue && variant !== "mini" && (
        <span
          className={cn(
            sizes.text,
            "font-mono ml-2",
            traumaTriggered
              ? "text-red-400 font-bold"
              : current > max * 0.66
                ? "text-orange-400"
                : "text-[var(--foreground-secondary)]"
          )}
        >
          {current}/{max}
        </span>
      )}
    </div>
  );
}

/**
 * StressBarCompact - Simplified stress display
 */
export function StressBarCompact({
  current,
  max = 9,
  className,
}: Pick<StressBarProps, "current" | "max" | "className">) {
  return (
    <StressBar
      current={current}
      max={max}
      variant="compact"
      showValue={false}
      className={className}
    />
  );
}

/**
 * StressControl - Interactive stress bar for GM
 */
export interface StressControlProps extends Omit<StressBarProps, "onClick"> {
  /** Callback when stress value changes */
  onChange?: (newValue: number) => void;
}

export function StressControl({
  current,
  max = 9,
  onChange,
  ...props
}: StressControlProps) {
  const handleClick = (index: number) => {
    if (!onChange) return;
    // Click on filled segment removes it, click on empty adds up to it
    const newValue = index < current ? index : index + 1;
    onChange(Math.min(newValue, max));
  };

  return (
    <StressBar
      current={current}
      max={max}
      onClick={onChange ? handleClick : undefined}
      {...props}
    />
  );
}
