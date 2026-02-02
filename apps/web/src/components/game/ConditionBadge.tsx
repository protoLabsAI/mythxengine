"use client";

import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";

/**
 * Common condition types and their styling
 */
const CONDITION_STYLES: Record<string, { color: string; icon: string }> = {
  // Negative conditions
  poisoned: { color: "bg-green-700", icon: "💀" },
  stunned: { color: "bg-yellow-700", icon: "⚡" },
  paralyzed: { color: "bg-purple-700", icon: "🔒" },
  frightened: { color: "bg-indigo-700", icon: "😱" },
  blinded: { color: "bg-gray-700", icon: "👁️" },
  deafened: { color: "bg-gray-600", icon: "👂" },
  prone: { color: "bg-orange-700", icon: "⬇️" },
  restrained: { color: "bg-red-700", icon: "⛓️" },
  grappled: { color: "bg-red-600", icon: "✊" },
  incapacitated: { color: "bg-red-800", icon: "💫" },
  unconscious: { color: "bg-gray-800", icon: "😵" },
  exhausted: { color: "bg-amber-800", icon: "😴" },
  burning: { color: "bg-orange-600", icon: "🔥" },
  frozen: { color: "bg-cyan-700", icon: "❄️" },
  bleeding: { color: "bg-red-700", icon: "🩸" },

  // Positive conditions
  blessed: { color: "bg-yellow-600", icon: "✨" },
  hasted: { color: "bg-blue-600", icon: "💨" },
  invisible: { color: "bg-slate-600", icon: "👻" },
  protected: { color: "bg-blue-700", icon: "🛡️" },
  empowered: { color: "bg-purple-600", icon: "⚔️" },
  regenerating: { color: "bg-green-600", icon: "💚" },
  inspired: { color: "bg-pink-600", icon: "🌟" },

  // Neutral conditions
  concentrating: { color: "bg-indigo-600", icon: "🎯" },
  hidden: { color: "bg-slate-700", icon: "🫥" },
  dodging: { color: "bg-cyan-600", icon: "🏃" },
};

/**
 * Get default styling for unknown conditions
 */
function getConditionStyle(condition: string): { color: string; icon: string } {
  const normalized = condition.toLowerCase();
  return CONDITION_STYLES[normalized] ?? { color: "bg-gray-600", icon: "❓" };
}

/**
 * Props for ConditionBadge component
 */
export interface ConditionBadgeProps {
  /** Condition name */
  name: string;
  /** Remaining duration (rounds or other unit) */
  duration?: number;
  /** Duration unit */
  durationUnit?: string;
  /** Visual size */
  variant?: "default" | "compact" | "icon-only";
  /** Whether the condition is being removed */
  removing?: boolean;
  /** Whether the condition is new */
  entering?: boolean;
  /** Click handler */
  onClick?: () => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * ConditionBadge - Status effect badge with animations
 *
 * Uses PixelMotion for pop in/out animations.
 * Automatically styles based on condition name.
 *
 * @example
 * ```tsx
 * <ConditionBadge name="poisoned" duration={3} entering />
 * ```
 */
export function ConditionBadge({
  name,
  duration,
  durationUnit = "rounds",
  variant = "default",
  removing = false,
  entering = false,
  onClick,
  className,
}: ConditionBadgeProps) {
  const { color, icon } = getConditionStyle(name);

  // Animation states
  const initial = entering ? { scale: 0, opacity: 0 } : undefined;
  const animate = removing
    ? { scale: 0, opacity: 0 }
    : { scale: 1, opacity: 1 };
  const exit = { scale: 0, opacity: 0 };

  // Format display name
  const displayName = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();

  if (variant === "icon-only") {
    return (
      <span title={`${displayName}${duration ? ` (${duration} ${durationUnit})` : ""}`}>
        <PixelMotion
          steps={4}
          duration="fast"
          initial={initial}
          animate={animate}
          exit={exit}
          whileHover={{ scale: 1.1 }}
          onClick={onClick}
          className={cn(
            "w-6 h-6 rounded flex items-center justify-center",
            "cursor-pointer",
            color,
            className
          )}
        >
          <span className="text-sm">{icon}</span>
        </PixelMotion>
      </span>
    );
  }

  return (
    <PixelMotion
      steps={4}
      duration="fast"
      initial={initial}
      animate={animate}
      exit={exit}
      whileHover={onClick ? { scale: 1.05 } : undefined}
      whileTap={onClick ? { scale: 0.95 } : undefined}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1 rounded",
        "text-white text-xs font-medium",
        onClick && "cursor-pointer",
        color,
        variant === "default" ? "px-2 py-1" : "px-1.5 py-0.5",
        className
      )}
    >
      <span>{icon}</span>
      <span>{displayName}</span>
      {duration !== undefined && (
        <span className="text-white/70 text-[10px] ml-0.5">
          ({duration})
        </span>
      )}
    </PixelMotion>
  );
}

/**
 * ConditionList - Display multiple conditions
 */
export interface ConditionListProps {
  /** Array of condition names or objects */
  conditions: Array<string | { name: string; duration?: number }>;
  /** Visual variant for all badges */
  variant?: ConditionBadgeProps["variant"];
  /** Click handler for individual conditions */
  onConditionClick?: (name: string) => void;
  /** Additional CSS classes */
  className?: string;
}

export function ConditionList({
  conditions,
  variant = "default",
  onConditionClick,
  className,
}: ConditionListProps) {
  if (conditions.length === 0) return null;

  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {conditions.map((condition, i) => {
        const name = typeof condition === "string" ? condition : condition.name;
        const duration =
          typeof condition === "object" ? condition.duration : undefined;

        return (
          <ConditionBadge
            key={`${name}-${i}`}
            name={name}
            duration={duration}
            variant={variant}
            onClick={onConditionClick ? () => onConditionClick(name) : undefined}
          />
        );
      })}
    </div>
  );
}
