"use client";

/**
 * Deterministic initials avatar — fallback portrait wherever the frame
 * contract has no image URL (party members, enemies, NPCs). Color is
 * hashed from the name so the same actor always reads the same.
 */

const PALETTE = ["#5a4632", "#3a5a46", "#46325a", "#6e2222", "#2e4e6e", "#8a6d3b", "#444a52"];

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function InitialsAvatar({
  name,
  size = 36,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <div
      aria-hidden
      className={`flex flex-shrink-0 items-center justify-center font-pixel text-[var(--foreground)] ${className ?? ""}`}
      style={{
        width: size,
        height: size,
        backgroundColor: PALETTE[hash(name) % PALETTE.length],
        fontSize: Math.max(8, Math.floor(size / 4)),
        imageRendering: "pixelated",
      }}
    >
      {initials}
    </div>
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
  if (url) {
    return (
      <img
        src={url}
        alt={name}
        className={`flex-shrink-0 ${className ?? ""}`}
        style={{ width: size, height: size, objectFit: "cover", imageRendering: "pixelated" }}
      />
    );
  }
  return <InitialsAvatar name={name} size={size} className={className} />;
}
