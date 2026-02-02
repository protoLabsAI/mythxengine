"use client";

import { useState, useEffect } from "react";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";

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

  // Die colors based on sides
  const dieColors: Record<number, string> = {
    4: "bg-emerald-600",
    6: "bg-blue-600",
    8: "bg-purple-600",
    10: "bg-orange-600",
    12: "bg-pink-600",
    20: "bg-red-600",
    100: "bg-yellow-600",
  };

  return (
    <PixelMotion
      steps={4}
      duration="fast"
      initial={animate ? { rotate: 0, scale: 0.8 } : undefined}
      animate={rolling
        ? { rotate: [0, 90, 180, 270, 360], scale: [0.8, 1.1, 0.9, 1.0] }
        : { rotate: 0, scale: 1 }
      }
      className={cn(
        "w-8 h-8 rounded-none flex items-center justify-center",
        "text-white font-bold font-mono text-sm",
        "border-2 border-white/20",
        // Die colors are semantic - indicate die type
        dieColors[sides] || "bg-[var(--foreground-muted)]"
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

  // Determine result styling
  const resultClasses = cn(
    "font-bold",
    critical === "success" && "text-yellow-400 animate-pulse",
    critical === "failure" && "text-red-500",
    success === true && !critical && "text-green-400",
    success === false && !critical && "text-red-400",
    success === undefined && !critical && "text-white"
  );

  // Size variants
  const containerClasses = {
    default: "p-3 gap-2",
    compact: "p-2 gap-1.5",
    large: "p-4 gap-3",
  };

  const totalClasses = {
    default: "text-2xl",
    compact: "text-lg",
    large: "text-4xl",
  };

  return (
    <PixelMotion
      initial={animate ? { opacity: 0, y: -10 } : undefined}
      animate={{ opacity: 1, y: 0 }}
      duration="normal"
      className={cn(
        "bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30",
        "inline-flex flex-col items-center",
        containerClasses[variant],
        className
      )}
    >
      {/* Expression label */}
      <div className="text-[var(--foreground-secondary)] text-xs font-mono">{expression}</div>

      {/* Dice display */}
      <div className="flex gap-1.5 flex-wrap justify-center">
        {rolls.map((roll, i) => (
          <Die
            key={i}
            value={roll}
            sides={sides}
            delay={i * 100}
            animate={animate}
          />
        ))}
      </div>

      {/* Total - outcome colors are semantic */}
      <div className={cn("flex items-center gap-2", resultClasses)}>
        <span className={cn(totalClasses[variant], "font-mono")}>{total}</span>
        {critical === "success" && (
          <span className="text-xs font-pixel bg-yellow-500/20 text-yellow-400 px-2 py-0.5 rounded-none border border-yellow-500/30">
            CRIT!
          </span>
        )}
        {critical === "failure" && (
          <span className="text-xs font-pixel bg-red-500/20 text-red-400 px-2 py-0.5 rounded-none border border-red-500/30">
            FUMBLE
          </span>
        )}
        {success !== undefined && !critical && (
          <span
            className={cn(
              "text-xs font-pixel px-2 py-0.5 rounded-none border",
              success ? "bg-green-500/20 text-green-400 border-green-500/30" : "bg-red-500/20 text-red-400 border-red-500/30"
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
        "bg-[var(--surface-elevated)] text-sm font-mono border border-[var(--foreground-muted)]/20",
        className
      )}
    >
      <span className="text-[var(--foreground-secondary)]">{expression}</span>
      <span className="text-[var(--foreground)] font-bold">= {total}</span>
    </span>
  );
}
