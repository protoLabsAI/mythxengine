/**
 * ConditionBadge — a status effect (poisoned, blessed, hidden…) as a small
 * tinted badge, plus `ConditionList` for a row of them.
 *
 * Promoted from `apps/web/src/components/game/ConditionBadge.tsx` (#998).
 * The app version hand-picked ~40 palette hues by condition name; here the
 * colour carries one thing only — polarity — through theme tokens:
 *
 * - negative → `--error`
 * - positive → `--success`
 * - neutral  → `--foreground-muted`
 *
 * using Badge's color-mix treatment (50% border, 10% fill). The label text
 * is `--foreground`. Identity comes from the condition icon
 * (`getConditionIconId`), not the hue.
 *
 * Structural props only — no `@mythxengine/types` import, the design system
 * stays dependency-free (same rule as StakesChips).
 */

"use client";

import { cn } from "../lib/cn.js";
import { Icon } from "./Icon.js";
import { getConditionIconId } from "../icons/condition-icons.js";
import { useReducedMotion } from "../motion/hooks/useReducedMotion.js";
import { useMotionRuntime } from "../motion-runtime/index.js";

export const CONDITION_POLARITIES = ["negative", "positive", "neutral"] as const;
/** Whether a condition hurts, helps, or is merely a state. */
export type ConditionPolarity = (typeof CONDITION_POLARITIES)[number];

export type ConditionBadgeSize = "default" | "compact" | "icon";

const NEGATIVE_CONDITIONS = [
  "poisoned",
  "stunned",
  "paralyzed",
  "frightened",
  "blinded",
  "deafened",
  "prone",
  "restrained",
  "grappled",
  "incapacitated",
  "unconscious",
  "exhausted",
  "burning",
  "frozen",
  "bleeding",
  "charmed",
  "confused",
  "cursed",
  "petrified",
  "silenced",
  "slowed",
  "weakened",
] as const;

const POSITIVE_CONDITIONS = [
  "blessed",
  "hasted",
  "invisible",
  "protected",
  "empowered",
  "regenerating",
  "inspired",
  "flying",
  "shielded",
  "focused",
] as const;

/**
 * Known condition name → polarity, ported from the app badge's
 * negative/positive grouping. Names not listed (including the app's
 * "neutral" group: concentrating, hidden, dodging, raging, transformed)
 * read as neutral.
 */
export const CONDITION_POLARITY_BY_NAME: Readonly<Record<string, ConditionPolarity>> =
  Object.freeze({
    ...Object.fromEntries(NEGATIVE_CONDITIONS.map((n) => [n, "negative" as const])),
    ...Object.fromEntries(POSITIVE_CONDITIONS.map((n) => [n, "positive" as const])),
  });

/** Look up a condition's polarity by name (case/whitespace-insensitive); unknown → neutral. */
export function getConditionPolarity(name: string): ConditionPolarity {
  return CONDITION_POLARITY_BY_NAME[name.trim().toLowerCase()] ?? "neutral";
}

/** Polarity → the theme token it is coloured with. */
export const CONDITION_POLARITY_TOKENS: Record<ConditionPolarity, string> = {
  negative: "--error",
  positive: "--success",
  neutral: "--foreground-muted",
};

/**
 * Polarity → badge classes: Badge's color-mix treatment (50% border, 10%
 * fill) of the polarity token. Text colour is set separately
 * (`--foreground`), so it is not part of these.
 */
export const CONDITION_POLARITY_CLASSES: Record<ConditionPolarity, string> = {
  negative:
    "border-[color-mix(in_srgb,var(--error)_50%,transparent)] bg-[color-mix(in_srgb,var(--error)_10%,transparent)]",
  positive:
    "border-[color-mix(in_srgb,var(--success)_50%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,transparent)]",
  neutral:
    "border-[color-mix(in_srgb,var(--foreground-muted)_50%,transparent)] bg-[color-mix(in_srgb,var(--foreground-muted)_10%,transparent)]",
};

/** Polarity → icon colour (the token itself, so the glyph reads at a glance). */
const POLARITY_ICON_CLASSES: Record<ConditionPolarity, string> = {
  negative: "text-[var(--error)]",
  positive: "text-[var(--success)]",
  neutral: "text-[var(--foreground-muted)]",
};

export interface ConditionBadgeProps {
  /** Condition name, e.g. "poisoned". */
  name: string;
  /** Colour polarity. Default: looked up by name, else "neutral". */
  polarity?: ConditionPolarity;
  /** Remaining duration. */
  duration?: number;
  /** Duration unit. @default "rounds" */
  durationUnit?: string;
  /** Visual size. `icon` renders the glyph only, with an accessible name. */
  size?: ConditionBadgeSize;
  /** The condition was just applied (pops in when a motion runtime is mounted). */
  entering?: boolean;
  /** The condition is being removed (pops out when a motion runtime is mounted). */
  removing?: boolean;
  /** Click handler — the badge renders as a button when set. */
  onClick?: () => void;
  /** Additional CSS classes. */
  className?: string;
}

function formatConditionName(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

/** The accessible name: "Poisoned, 3 rounds" / "Blessed". */
export function conditionAccessibleName(
  name: string,
  duration?: number,
  durationUnit = "rounds"
): string {
  const display = formatConditionName(name);
  return duration !== undefined ? `${display}, ${duration} ${durationUnit}` : display;
}

/**
 * ConditionBadge — polarity-coloured status effect badge.
 *
 * @example
 * <ConditionBadge name="poisoned" duration={3} />
 * <ConditionBadge name="blessed" size="icon" />
 */
export function ConditionBadge({
  name,
  polarity,
  duration,
  durationUnit = "rounds",
  size = "default",
  entering = false,
  removing = false,
  onClick,
  className,
}: ConditionBadgeProps) {
  const shouldReduceMotion = useReducedMotion();
  const runtime = useMotionRuntime();

  const resolvedPolarity = polarity ?? getConditionPolarity(name);
  const iconId = getConditionIconId(name);
  const displayName = formatConditionName(name);
  const accessibleName = conditionAccessibleName(name, duration, durationUnit);
  const isIcon = size === "icon";

  const classes = cn(
    // rounded-none: GlyphKit pixel-perfect — no border-radius
    "inline-flex items-center rounded-none border-pixel font-medium",
    "text-[var(--foreground)] text-[length:var(--typo-label)]",
    CONDITION_POLARITY_CLASSES[resolvedPolarity],
    isIcon && "w-6 h-6 justify-center",
    size === "default" && "gap-1 px-2 py-1",
    size === "compact" && "gap-1 px-1.5 py-0.5",
    onClick && "cursor-pointer",
    className
  );

  const icon = (
    <Icon name={iconId} size="xs" className={POLARITY_ICON_CLASSES[resolvedPolarity]} aria-hidden />
  );

  const children = isIcon ? (
    icon
  ) : (
    <>
      {icon}
      <span>{displayName}</span>
      {duration !== undefined && (
        <>
          <span aria-hidden className="ml-0.5 text-[var(--foreground-muted)]">
            ({duration})
          </span>
          <span className="sr-only">
            , {duration} {durationUnit}
          </span>
        </>
      )}
    </>
  );

  const shared = {
    className: classes,
    "data-condition": name,
    "data-polarity": resolvedPolarity,
    "data-size": size,
    "data-entering": entering || undefined,
    "data-removing": removing || undefined,
  };
  // The icon size has no visible text; give it a name (WCAG 4.1.2).
  const a11y = isIcon
    ? { "aria-label": accessibleName, title: accessibleName, ...(onClick ? {} : { role: "img" }) }
    : {};

  const animated = runtime !== null && !shouldReduceMotion;
  const motionProps = animated
    ? {
        initial: entering ? { scale: 0, opacity: 0 } : false,
        animate: removing ? { scale: 0, opacity: 0 } : { scale: 1, opacity: 1 },
        exit: { scale: 0, opacity: 0 },
        transition: { duration: 0.15 },
      }
    : {};

  if (onClick) {
    const ButtonEl = animated ? runtime.motion.button : "button";
    return (
      <ButtonEl type="button" onClick={onClick} {...shared} {...a11y} {...motionProps}>
        {children}
      </ButtonEl>
    );
  }

  const SpanEl = animated ? runtime.motion.span : "span";
  return (
    <SpanEl {...shared} {...a11y} {...motionProps}>
      {children}
    </SpanEl>
  );
}

export interface ConditionListProps {
  /** Condition names, or objects with an optional duration / polarity. */
  conditions: ReadonlyArray<
    string | { name: string; duration?: number; polarity?: ConditionPolarity }
  >;
  /** Size for every badge. */
  size?: ConditionBadgeSize;
  /** Duration unit for every badge. */
  durationUnit?: string;
  /** Click handler for an individual condition. */
  onConditionClick?: (name: string) => void;
  /** Additional CSS classes. */
  className?: string;
}

/** ConditionList — a wrapping row of ConditionBadges; renders nothing when empty. */
export function ConditionList({
  conditions,
  size = "default",
  durationUnit,
  onConditionClick,
  className,
}: ConditionListProps) {
  if (conditions.length === 0) return null;

  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {conditions.map((condition, i) => {
        const entry = typeof condition === "string" ? { name: condition } : condition;
        return (
          <ConditionBadge
            key={`${entry.name}-${i}`}
            name={entry.name}
            polarity={entry.polarity}
            duration={entry.duration}
            durationUnit={durationUnit}
            size={size}
            onClick={onConditionClick ? () => onConditionClick(entry.name) : undefined}
          />
        );
      })}
    </div>
  );
}
