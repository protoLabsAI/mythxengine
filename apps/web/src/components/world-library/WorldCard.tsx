"use client";

import Link from "next/link";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { getGenreIconId } from "@mythxengine/mythx-theme/icons";
import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";

/**
 * World tier types
 */
export type WorldTier = "starter" | "community" | "premium" | "custom";

/**
 * Props for WorldCard component
 */
export interface WorldCardProps {
  /** World ID */
  id: string;
  /** World display name */
  name: string;
  /** Brief description */
  description?: string;
  /** Genre (fantasy, scifi, horror, etc.) */
  genre: string;
  /** World tier */
  tier?: WorldTier;
  /** Number of sessions using this world */
  sessionsCount?: number;
  /** Author name */
  author?: string;
  /** Whether this world is owned by the current user */
  isOwned?: boolean;
  /** Tags for filtering */
  tags?: string[];
  /** Click handler - attached to Link for keyboard accessibility */
  onClick?: () => void;
  /**
   * Optional action buttons (eg. Duplicate / Delete overflow menu)
   * rendered absolutely in the card's top-right. The slot is responsible
   * for preventing event bubbling to the wrapping Link — otherwise
   * clicks on action buttons would also navigate to /world/[id].
   */
  actions?: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Tier badge styles
 */
const tierStyles: Record<WorldTier, { bg: string; text: string; label: string }> = {
  starter: {
    bg: "bg-(--success)/20",
    text: "text-(--success)",
    label: "STARTER",
  },
  community: {
    bg: "bg-(--info)/20",
    text: "text-(--info)",
    label: "COMMUNITY",
  },
  premium: {
    bg: "bg-(--warning)/20",
    text: "text-(--warning)",
    label: "PREMIUM",
  },
  custom: {
    bg: "bg-(--accent)/20",
    text: "text-(--accent)",
    label: "CUSTOM",
  },
};

/**
 * WorldCard - Preview card for a world pack
 *
 * Shows world name, genre, tier, and basic stats.
 * onClick is attached to Link for keyboard accessibility (Enter/Space).
 *
 * @example
 * ```tsx
 * <WorldCard
 *   id="world-123"
 *   name="Fantasy Realms"
 *   description="A classic fantasy setting..."
 *   genre="fantasy"
 *   tier="starter"
 *   sessionsCount={42}
 * />
 * ```
 */
export function WorldCard({
  id,
  name,
  description,
  genre,
  tier = "community",
  sessionsCount = 0,
  author,
  isOwned = false,
  tags = [],
  onClick,
  actions,
  className,
}: WorldCardProps) {
  // Fallback to community tier if tier value is not recognized
  const tierStyle = tierStyles[tier] ?? tierStyles.community;
  const genreIconId = getGenreIconId(genre);

  return (
    <Link href={`/world/${id}`} className="block group relative" onClick={onClick}>
      <PixelMotion
        steps={4}
        duration="fast"
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.99 }}
        className={cn(
          pixelSurface,
          "rounded-none p-4",
          "cursor-pointer",
          "hover:border-(--primary)/50",
          "transition-none",
          className
        )}
      >
        {/* Action overlay (Duplicate / Delete menu, etc.). The slot
            handler is responsible for stopPropagation so clicks don't
            navigate via the wrapping Link. */}
        {actions && <div className="absolute top-2 right-2 z-10">{actions}</div>}

        {/* Header */}
        <div className="flex items-start gap-3 mb-3">
          {/* Genre icon */}
          <div
            className={cn(
              "w-10 h-10 flex items-center justify-center",
              "bg-(--surface-elevated) border border-(--foreground-muted)/20",
              "rounded-none"
            )}
          >
            <Icon name={genreIconId} size="md" className="text-(--primary)" />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <h3 className="font-pixel text-[length:var(--typo-heading)] text-(--foreground) truncate">
                {name}
              </h3>
              {isOwned && (
                <Icon
                  name="ui-check"
                  size="xs"
                  className="text-(--success) flex-shrink-0"
                  aria-label="Owned"
                />
              )}
            </div>

            {/* Tier badge */}
            <span
              className={cn(
                "text-[8px] font-pixel px-2 py-0.5 rounded-none border",
                tierStyle.bg,
                tierStyle.text,
                "border-current/30"
              )}
            >
              {tierStyle.label}
            </span>
          </div>
        </div>

        {/* Description */}
        {description && (
          <p className="text-[10px] text-(--foreground-secondary) mb-3 line-clamp-2">
            {description}
          </p>
        )}

        {/* Tags - use composite key (tag + index) to handle duplicates */}
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-3">
            {tags.slice(0, 3).map((tag, index) => (
              <span
                key={`${tag}-${index}`}
                className="text-[8px] font-pixel px-1.5 py-0.5 bg-(--surface-elevated) text-(--foreground-muted) rounded-none"
              >
                {tag}
              </span>
            ))}
            {tags.length > 3 && (
              <span className="text-[8px] font-pixel text-(--foreground-muted)">
                +{tags.length - 3}
              </span>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between text-[10px] font-pixel text-(--foreground-muted)">
          <div className="flex items-center gap-3">
            {/* Sessions count */}
            <span className="flex items-center gap-1">
              <Icon name="ui-play" size="xs" aria-hidden />
              {sessionsCount} session{sessionsCount !== 1 ? "s" : ""}
            </span>

            {/* Author */}
            {author && (
              <span className="flex items-center gap-1">
                <Icon name="ui-user" size="xs" aria-hidden />
                {author}
              </span>
            )}
          </div>

          {/* View indicator */}
          <Icon
            name="ui-arrow-right"
            size="xs"
            className="text-(--primary) opacity-0 group-hover:opacity-100"
            aria-hidden
          />
        </div>
      </PixelMotion>
    </Link>
  );
}

/**
 * WorldCardSkeleton - Loading placeholder for WorldCard
 */
export function WorldCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn(pixelSurface, "rounded-none p-4 animate-pixel-pulse", className)}>
      <div className="flex items-start gap-3 mb-3">
        <div className="w-10 h-10 bg-(--foreground-muted)/20 rounded-none" />
        <div className="flex-1">
          <div className="h-4 bg-(--foreground-muted)/20 rounded-none w-3/4 mb-2" />
          <div className="h-4 w-16 bg-(--foreground-muted)/10 rounded-none" />
        </div>
      </div>
      <div className="h-3 bg-(--foreground-muted)/10 rounded-none w-full mb-2" />
      <div className="h-3 bg-(--foreground-muted)/10 rounded-none w-2/3" />
    </div>
  );
}
