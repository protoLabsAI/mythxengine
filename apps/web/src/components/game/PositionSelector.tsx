"use client";

import { cn } from "@/lib/utils";
import { Label } from "@mythxengine/glyphkit";
import type { Position, EffectLevel } from "@mythxengine/types";

/**
 * Position configuration with descriptions
 */
const POSITION_OPTIONS: Array<{
  value: Position;
  label: string;
  description: string;
  color: string;
  activeColor: string;
}> = [
  {
    value: "controlled",
    label: "Controlled",
    description: "Safe approach. Failure = reduced effect or minor complication.",
    color: "text-[var(--info)] border-[var(--info)]/30 hover:border-[var(--info)]/60",
    activeColor: "bg-[var(--info)]/30 border-[var(--info)] text-[var(--info)]",
  },
  {
    value: "risky",
    label: "Risky",
    description: "Standard stakes. Failure = consequence + complication.",
    color: "text-[var(--warning)] border-[var(--warning)]/30 hover:border-[var(--warning)]/60",
    activeColor: "bg-[var(--warning)]/30 border-[var(--warning)] text-[var(--warning)]",
  },
  {
    value: "desperate",
    label: "Desperate",
    description: "High stakes. Failure = severe consequence.",
    color: "text-[var(--error)] border-[var(--error)]/30 hover:border-[var(--error)]/60",
    activeColor: "bg-[var(--error)]/30 border-[var(--error)] text-[var(--error)]",
  },
];

/**
 * Props for PositionSelector component
 */
export interface PositionSelectorProps {
  /** Currently selected position */
  value: Position;
  /** Callback when position changes */
  onChange: (position: Position) => void;
  /** Whether selector is disabled */
  disabled?: boolean;
  /** Visual variant */
  variant?: "default" | "compact" | "buttons";
  /** Show descriptions */
  showDescriptions?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * PositionSelector - GM tool to set position before a roll
 *
 * Allows selection of controlled/risky/desperate position.
 * Each option shows the risk level and failure consequences.
 *
 * @example
 * ```tsx
 * <PositionSelector
 *   value={position}
 *   onChange={setPosition}
 *   showDescriptions
 * />
 * ```
 */
export function PositionSelector({
  value,
  onChange,
  disabled = false,
  variant = "default",
  showDescriptions = false,
  className,
}: PositionSelectorProps) {
  if (variant === "buttons") {
    return (
      <div className={cn("flex gap-2", className)}>
        {POSITION_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "px-3 py-1.5 text-[length:var(--typo-body)] rounded-none border border-transparent transition-none",
              value === option.value && option.activeColor,
              disabled && "opacity-50 cursor-not-allowed"
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div className={cn("flex gap-1", className)}>
        {POSITION_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "px-2 py-1 text-[length:var(--typo-body)] font-pixel rounded-none border transition-none",
              value === option.value ? option.activeColor : cn("bg-transparent", option.color),
              disabled && "opacity-50 cursor-not-allowed"
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    );
  }

  // Default: card-style selection
  return (
    <div className={cn("space-y-2", className)}>
      {POSITION_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={cn(
            "w-full text-left p-3 rounded-none border-2 transition-none",
            value === option.value ? option.activeColor : cn("bg-[var(--surface)]", option.color),
            disabled && "opacity-50 cursor-not-allowed"
          )}
        >
          <div className="font-pixel font-medium">{option.label}</div>
          {showDescriptions && (
            <div className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] mt-1">
              {option.description}
            </div>
          )}
        </button>
      ))}
    </div>
  );
}

/**
 * Effect level configuration with descriptions
 */
const EFFECT_OPTIONS: Array<{
  value: EffectLevel;
  label: string;
  description: string;
  color: string;
  activeColor: string;
}> = [
  {
    value: "limited",
    label: "Limited",
    description: "Partial progress. Less impact than expected.",
    color:
      "text-[var(--foreground-muted)] border-[var(--foreground-muted)]/30 hover:border-[var(--foreground-muted)]/60",
    activeColor:
      "bg-[var(--foreground-muted)]/30 border-[var(--foreground-muted)] text-[var(--foreground-secondary)]",
  },
  {
    value: "standard",
    label: "Standard",
    description: "Normal outcome. Expected impact.",
    color: "text-[var(--info)] border-[var(--info)]/30 hover:border-[var(--info)]/60",
    activeColor: "bg-[var(--info)]/30 border-[var(--info)] text-[var(--info)]",
  },
  {
    value: "great",
    label: "Great",
    description: "Exceptional outcome. More impact than expected.",
    color: "text-[var(--success)] border-[var(--success)]/30 hover:border-[var(--success)]/60",
    activeColor: "bg-[var(--success)]/30 border-[var(--success)] text-[var(--success)]",
  },
];

/**
 * Props for EffectSelector component
 */
export interface EffectSelectorProps {
  /** Currently selected effect level */
  value: EffectLevel;
  /** Callback when effect changes */
  onChange: (effect: EffectLevel) => void;
  /** Whether selector is disabled */
  disabled?: boolean;
  /** Visual variant */
  variant?: "default" | "compact" | "buttons";
  /** Show descriptions */
  showDescriptions?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * EffectSelector - GM tool to set effect level before a roll
 *
 * Allows selection of limited/standard/great effect level.
 * Each option shows the impact level and success interpretation.
 *
 * @example
 * ```tsx
 * <EffectSelector
 *   value={effect}
 *   onChange={setEffect}
 *   showDescriptions
 * />
 * ```
 */
export function EffectSelector({
  value,
  onChange,
  disabled = false,
  variant = "default",
  showDescriptions = false,
  className,
}: EffectSelectorProps) {
  if (variant === "buttons") {
    return (
      <div className={cn("flex gap-2", className)}>
        {EFFECT_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "px-3 py-1.5 text-[length:var(--typo-body)] rounded-none border border-transparent transition-none",
              value === option.value && option.activeColor,
              disabled && "opacity-50 cursor-not-allowed"
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div className={cn("flex gap-1", className)}>
        {EFFECT_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              // rounded-none: GlyphKit pixel-perfect — no border-radius
              // transition-none: GlyphKit pixel-step — no smooth transitions
              "px-2 py-1 text-[length:var(--typo-label)] font-medium rounded-none border transition-none",
              value === option.value ? option.activeColor : cn("bg-transparent", option.color),
              disabled && "opacity-50 cursor-not-allowed"
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    );
  }

  // Default: card-style selection
  return (
    <div className={cn("space-y-2", className)}>
      {EFFECT_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={cn(
            // transition-none: GlyphKit pixel-step — no smooth transitions
            "w-full text-left p-3 rounded-none border-2 transition-none",
            value === option.value ? option.activeColor : cn("bg-[var(--surface)]", option.color),
            disabled && "opacity-50 cursor-not-allowed"
          )}
        >
          <div className="font-pixel font-medium">{option.label}</div>
          {showDescriptions && (
            <div className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] mt-1">
              {option.description}
            </div>
          )}
        </button>
      ))}
    </div>
  );
}

/**
 * Combined Position and Effect selector
 */
export interface PositionEffectSelectorProps {
  position: Position;
  effect: EffectLevel;
  onPositionChange: (position: Position) => void;
  onEffectChange: (effect: EffectLevel) => void;
  disabled?: boolean;
  variant?: "default" | "compact";
  className?: string;
}

export function PositionEffectSelector({
  position,
  effect,
  onPositionChange,
  onEffectChange,
  disabled = false,
  variant = "default",
  className,
}: PositionEffectSelectorProps) {
  const selectorVariant = variant === "compact" ? "compact" : "buttons";

  return (
    <div className={cn("space-y-3", className)}>
      <div>
        <Label variant="pixel" className="block mb-1 text-[10px]">
          Position (Risk)
        </Label>
        <PositionSelector
          value={position}
          onChange={onPositionChange}
          disabled={disabled}
          variant={selectorVariant}
        />
      </div>
      <div>
        <Label variant="pixel" className="block mb-1 text-[10px]">
          Effect (Impact)
        </Label>
        <EffectSelector
          value={effect}
          onChange={onEffectChange}
          disabled={disabled}
          variant={selectorVariant}
        />
      </div>
    </div>
  );
}
