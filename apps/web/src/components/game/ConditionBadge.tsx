"use client";

import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon, getConditionIconId } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";

/**
 * Common condition types and their background colors
 */
/**
 * Condition colors use hardcoded Tailwind classes intentionally.
 * Each condition type needs a visually distinct hue for quick identification.
 * These are decorative/cosmetic colors, not semantic (success/error/warning).
 * Genre themes override the semantic palette, but condition badges maintain
 * consistent visual identity across themes.
 */
const CONDITION_COLORS: Record<string, string> = {
  // Negative conditions
  poisoned: "bg-green-700",
  stunned: "bg-yellow-700",
  paralyzed: "bg-purple-700",
  frightened: "bg-indigo-700",
  blinded: "bg-gray-700",
  deafened: "bg-gray-600",
  prone: "bg-orange-700",
  restrained: "bg-red-700",
  grappled: "bg-red-600",
  incapacitated: "bg-red-800",
  unconscious: "bg-gray-800",
  exhausted: "bg-amber-800",
  burning: "bg-orange-600",
  frozen: "bg-cyan-700",
  bleeding: "bg-red-700",
  charmed: "bg-pink-700",
  confused: "bg-purple-600",
  cursed: "bg-red-900",
  petrified: "bg-stone-600",
  silenced: "bg-gray-500",
  slowed: "bg-blue-800",
  weakened: "bg-amber-700",

  // Positive conditions
  blessed: "bg-yellow-600",
  hasted: "bg-blue-600",
  invisible: "bg-slate-600",
  protected: "bg-blue-700",
  empowered: "bg-purple-600",
  regenerating: "bg-green-600",
  inspired: "bg-pink-600",
  flying: "bg-sky-600",
  shielded: "bg-blue-700",
  focused: "bg-indigo-600",

  // Neutral conditions
  concentrating: "bg-indigo-600",
  hidden: "bg-slate-700",
  dodging: "bg-cyan-600",
  raging: "bg-red-600",
  transformed: "bg-violet-600",
};

/**
 * Get the background color for a condition
 */
function getConditionColor(condition: string): string {
  const normalized = condition.toLowerCase();
  return CONDITION_COLORS[normalized] ?? "bg-gray-600";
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
  const color = getConditionColor(name);
  const iconId = getConditionIconId(name);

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
            // rounded-none: GlyphKit pixel-perfect — no border-radius
            "w-6 h-6 rounded-none flex items-center justify-center",
            "cursor-pointer",
            color,
            className
          )}
        >
          <Icon name={iconId} size="xs" aria-hidden />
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
        // rounded-none: GlyphKit pixel-perfect — no border-radius
        "inline-flex items-center gap-1 rounded-none",
        "text-white text-xs font-medium",
        onClick && "cursor-pointer",
        color,
        variant === "default" ? "px-2 py-1" : "px-1.5 py-0.5",
        className
      )}
    >
      <Icon name={iconId} size="xs" aria-hidden />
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
