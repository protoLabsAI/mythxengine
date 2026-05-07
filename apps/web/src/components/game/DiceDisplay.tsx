"use client";

import { useState, useEffect } from "react";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";

/**
 * Props for DiceDisplay component
 */
export interface DiceDisplayProps {
  /** Dice expression (e.g., "2d6+3") */
  expression: string;
  /** Individual roll results */
  rolls: number[];
  /** Final total */
  total: number;
  /** Whether this was a successful test */
  success?: boolean;
  /** Critical result type */
  critical?: "success" | "failure";
  /** Visual size */
  variant?: "default" | "compact" | "large";
  /** Whether to animate the roll */
  animate?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Individual die display
 */
interface DieProps {
  value: number;
  sides: number;
  delay: number;
  animate: boolean;
}

/**
 * Die colors using CSS variables with semantic meaning
 * Each die type has a distinct color for quick visual identification
 */
const DIE_STYLES: Record<number, { bg: string; border: string }> = {
  4: { bg: "bg-[var(--success)]/80", border: "border-[var(--success)]/40" },
  6: { bg: "bg-[var(--primary)]/80", border: "border-[var(--primary)]/40" },
  8: { bg: "bg-[var(--accent)]/80", border: "border-[var(--accent)]/40" },
  10: { bg: "bg-[var(--warning)]/80", border: "border-[var(--warning)]/40" },
  12: { bg: "bg-[var(--secondary)]/80", border: "border-[var(--secondary)]/40" },
  20: { bg: "bg-[var(--destructive)]/80", border: "border-[var(--destructive)]/40" },
  100: { bg: "bg-[var(--info)]/80", border: "border-[var(--info)]/40" },
};

const DEFAULT_DIE_STYLE = {
  bg: "bg-[var(--foreground-muted)]/80",
  border: "border-[var(--foreground-muted)]/40",
};

function Die({ value, sides, delay, animate }: DieProps) {
  const [rolling, setRolling] = useState(animate);
  const [displayValue, setDisplayValue] = useState(animate ? 1 : value);

  useEffect(() => {
    if (!animate) return;

    // Simulate rolling animation
    const rollDuration = 500 + delay;
    const frameInterval = 50;
    let frame = 0;
    const totalFrames = Math.floor(rollDuration / frameInterval);

    const interval = setInterval(() => {
      frame++;
      if (frame < totalFrames) {
        // Show random values during roll
        setDisplayValue(Math.floor(Math.random() * sides) + 1);
      } else {
        // Show final value
        setDisplayValue(value);
        setRolling(false);
        clearInterval(interval);
      }
    }, frameInterval);

    return () => clearInterval(interval);
  }, [animate, value, sides, delay]);

  const dieStyle = DIE_STYLES[sides] || DEFAULT_DIE_STYLE;

  return (
    <PixelMotion
      steps={4}
      duration="fast"
      initial={animate ? { rotate: 0, scale: 0.8 } : undefined}
      animate={
        rolling
          ? { rotate: [0, 90, 180, 270, 360], scale: [0.8, 1.1, 0.9, 1.0] }
          : { rotate: 0, scale: 1 }
      }
      className={cn(
        "w-8 h-8 rounded-none flex items-center justify-center",
        "text-[var(--foreground)] font-bold font-pixel text-[length:var(--typo-heading)]",
        "border-2",
        dieStyle.bg,
        dieStyle.border
      )}
    >
      {displayValue}
    </PixelMotion>
  );
}

/**
 * DiceDisplay - Shows roll results with tumble animation
 *
 * Features:
 * - Individual dice with rolling animation
 * - Critical hit/miss highlighting
 * - Success/failure indicators
 * - GlyphKit pixel-perfect theming
 *
 * @example
 * ```tsx
 * <DiceDisplay
 *   expression="2d6+3"
 *   rolls={[4, 2]}
 *   total={9}
 *   animate
 * />
 * ```
 */
export function DiceDisplay({
  expression,
  rolls,
  total,
  success,
  critical,
  variant = "default",
  animate = false,
  className,
}: DiceDisplayProps) {
  // Parse dice expression to get sides
  const diceMatch = expression.match(/(\d*)d(\d+)/);
  const sides = diceMatch ? parseInt(diceMatch[2], 10) : 6;

  // Determine result styling using CSS variables
  const resultClasses = cn(
    "font-bold",
    critical === "success" && "text-[var(--warning)] animate-pixel-pulse",
    critical === "failure" && "text-[var(--destructive)]",
    success === true && !critical && "text-[var(--success)]",
    success === false && !critical && "text-[var(--destructive)]",
    success === undefined && !critical && "text-[var(--foreground)]"
  );

  // Size variants
  const containerClasses = {
    default: "p-3 gap-2",
    compact: "p-2 gap-1.5",
    large: "p-4 gap-3",
  };

  const totalClasses = {
    default: "text-[length:var(--typo-title)]",
    compact: "text-[length:var(--typo-title)]",
    large: "text-4xl",
  };

  return (
    <PixelMotion
      initial={animate ? { opacity: 0, y: -10 } : undefined}
      animate={{ opacity: 1, y: 0 }}
      duration="normal"
      className={cn(
        pixelSurface,
        "rounded-none",
        "inline-flex flex-col items-center",
        containerClasses[variant],
        className
      )}
    >
      {/* Expression label */}
      <div className="text-[var(--foreground-secondary)] text-[length:var(--typo-body)] font-pixel">
        {expression}
      </div>

      {/* Dice display */}
      <div className="flex gap-1.5 flex-wrap justify-center">
        {rolls.map((roll, i) => (
          <Die key={i} value={roll} sides={sides} delay={i * 100} animate={animate} />
        ))}
      </div>

      {/* Total - outcome colors use semantic CSS variables */}
      <div className={cn("flex items-center gap-2", resultClasses)}>
        <span className={cn(totalClasses[variant], "font-pixel")}>{total}</span>
        {critical === "success" && (
          <span
            className={cn(
              "text-[8px] font-pixel px-2 py-0.5 rounded-none border",
              "bg-[var(--warning)]/20 text-[var(--warning)] border-[var(--warning)]/30"
            )}
          >
            CRIT!
          </span>
        )}
        {critical === "failure" && (
          <span
            className={cn(
              "text-[8px] font-pixel px-2 py-0.5 rounded-none border",
              "bg-[var(--destructive)]/20 text-[var(--destructive)] border-[var(--destructive)]/30"
            )}
          >
            FUMBLE
          </span>
        )}
        {success !== undefined && !critical && (
          <span
            className={cn(
              "text-[8px] font-pixel px-2 py-0.5 rounded-none border",
              success
                ? "bg-[var(--success)]/20 text-[var(--success)] border-[var(--success)]/30"
                : "bg-[var(--destructive)]/20 text-[var(--destructive)] border-[var(--destructive)]/30"
            )}
          >
            {success ? "SUCCESS" : "FAILURE"}
          </span>
        )}
      </div>
    </PixelMotion>
  );
}

/**
 * DiceRollInline - Compact inline dice result
 */
export function DiceRollInline({
  expression,
  total,
  className,
}: Pick<DiceDisplayProps, "expression" | "total" | "className">) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-1.5 py-0.5 rounded-none",
        "bg-[var(--surface-elevated)] text-[length:var(--typo-body)] font-mono border border-[var(--foreground-muted)]/20",
        className
      )}
    >
      <span className="text-[var(--foreground-secondary)]">{expression}</span>
      <span className="text-[var(--foreground)] font-bold">= {total}</span>
    </span>
  );
}
