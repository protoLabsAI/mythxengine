/**
 * Avatar — square pixel portrait with an initials fallback.
 *
 * Prefers an image URL; when there is none (or the image fails to load) it
 * renders up-to-two initials on a background color deterministically hashed
 * from the name, so the same actor always reads the same across surfaces.
 *
 * The hash + palette are ported from the frame surface's `InitialsAvatar`
 * (apps/web/src/components/frame/InitialsAvatar.tsx) — credit to the
 * DEADBAND frame HUD for the algorithm.
 *
 * @example
 * <Avatar name="Kestrel Vane" />
 * <Avatar name="Kestrel Vane" src="/portraits/kestrel.png" size="lg" />
 * <AvatarGroup max={3}>
 *   <Avatar name="Kestrel Vane" />
 *   <Avatar name="Moss Harrow" />
 *   <Avatar name="Pell" />
 *   <Avatar name="The Lantern Keeper" />
 * </AvatarGroup>
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

/**
 * Deterministic name → color hash, ported verbatim from
 * `apps/web/src/components/frame/InitialsAvatar.tsx` so portraits keep
 * their identity when apps migrate to GlyphKit.
 */
const AVATAR_PALETTE = [
  "#5a4632",
  "#3a5a46",
  "#46325a",
  "#6e2222",
  "#2e4e6e",
  "#8a6d3b",
  "#444a52",
] as const;

function hashName(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Deterministic background color for a name — exported for HUD parity uses. */
export function avatarColor(name: string): string {
  return AVATAR_PALETTE[hashName(name) % AVATAR_PALETTE.length] as string;
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

const avatarSize = {
  xs: "h-6 w-6 text-[8px]",
  sm: "h-8 w-8 text-[9px]",
  md: "h-10 w-10 text-[10px]",
  lg: "h-12 w-12 text-[12px]",
  xl: "h-16 w-16 text-[16px]",
} as const;

export type AvatarSize = keyof typeof avatarSize;

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Actor name — drives the initials and the hashed fallback color. */
  name: string;
  /** Optional portrait URL. Falls back to initials when missing or broken. */
  src?: string | null;
  /** Alt text for the image / accessible label. Defaults to `name`. */
  alt?: string;
  /** Box size. Default "md". */
  size?: AvatarSize;
}

export const Avatar = React.forwardRef<HTMLDivElement, AvatarProps>(
  ({ className, name, src, alt, size = "md", style, ...props }, ref) => {
    const [failed, setFailed] = React.useState(false);
    const showImage = Boolean(src) && !failed;

    return (
      <div
        ref={ref}
        role="img"
        aria-label={alt ?? name}
        className={cn(
          "relative inline-flex flex-shrink-0 select-none items-center justify-center",
          "overflow-hidden rounded-none font-pixel uppercase",
          "text-[var(--foreground)] [image-rendering:pixelated]",
          avatarSize[size],
          className
        )}
        style={showImage ? style : { backgroundColor: avatarColor(name), ...style }}
        {...props}
      >
        {showImage ? (
          <img
            src={src as string}
            alt=""
            aria-hidden="true"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover [image-rendering:pixelated]"
          />
        ) : (
          <span aria-hidden="true">{initialsOf(name)}</span>
        )}
      </div>
    );
  }
);
Avatar.displayName = "Avatar";

export interface AvatarGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Maximum avatars to show; the rest collapse into a "+N" block. */
  max?: number;
  /** Size forwarded to the overflow block (match your avatars). Default "md". */
  size?: AvatarSize;
  children: React.ReactNode;
}

/**
 * AvatarGroup — overlapping strip of avatars with a "+N" overflow block.
 * Each child gets a background-colored pixel border so overlaps read as
 * discrete sprites.
 */
export function AvatarGroup({ className, max, size = "md", children, ...props }: AvatarGroupProps) {
  const items = React.Children.toArray(children);
  const visible = max && max > 0 ? items.slice(0, max) : items;
  const overflow = items.length - visible.length;

  return (
    <div role="group" className={cn("flex items-center", className)} {...props}>
      {visible.map((child, i) => (
        <div
          key={i}
          className={cn("rounded-none border-pixel border-[var(--background)]", i > 0 && "-ml-2")}
        >
          {child}
        </div>
      ))}
      {overflow > 0 && (
        <div
          aria-label={`${overflow} more`}
          className={cn(
            "-ml-2 inline-flex flex-shrink-0 items-center justify-center rounded-none",
            "border-pixel border-[var(--background)] bg-[var(--surface-elevated)]",
            "font-pixel text-[var(--foreground-secondary)]",
            avatarSize[size]
          )}
        >
          +{overflow}
        </div>
      )}
    </div>
  );
}
