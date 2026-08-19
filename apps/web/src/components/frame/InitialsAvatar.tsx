"use client";

/**
 * Deterministic initials avatar — fallback portrait wherever the frame
 * contract has no image URL (party members, enemies, NPCs). The hash +
 * palette now live in GlyphKit's `Avatar` (ported verbatim from this
 * file), so the same actor keeps the same color across surfaces. These
 * wrappers preserve the frame surface's numeric pixel `size` API on top
 * of Avatar's named sizes.
 */

import { Avatar } from "@mythxengine/glyphkit";

export function InitialsAvatar({
  name,
  size = 36,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  return (
    <Avatar
      aria-hidden
      name={name}
      className={className}
      style={{ width: size, height: size, fontSize: Math.max(8, Math.floor(size / 4)) }}
    />
  );
}

/** Portrait that prefers a URL and falls back to initials. */
export function FramePortrait({
  url,
  name,
  size = 36,
  className,
}: {
  url: string | null | undefined;
  name: string;
  size?: number;
  className?: string;
}) {
  return (
    <Avatar
      name={name}
      src={url}
      alt={name}
      className={className}
      style={{ width: size, height: size, fontSize: Math.max(8, Math.floor(size / 4)) }}
    />
  );
}
