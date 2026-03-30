"use client";

import { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SplashLayoutProps {
  /** Full-bleed background image URL */
  image?: string;
  /** Overlay title text */
  title?: string;
  /** Overlay subtitle or narrative text */
  subtitle?: string;
  /** Tool cards slot */
  tools?: ReactNode;
  /** Whether the AI is currently streaming */
  isStreaming?: boolean;
  /** Whether to render in read-only mode (no interaction, no cursor) */
  isReadOnly?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * SplashLayout — Full-bleed image with centered overlay text.
 *
 * Used for dramatic scene openers, act transitions, and title moments.
 * Image fills the viewport, text overlays at the bottom third.
 */
export function SplashLayout({
  image,
  title,
  subtitle,
  tools,
  isStreaming = false,
  isReadOnly = false,
  className,
}: SplashLayoutProps) {
  return (
    <div
      className={cn(
        "relative h-dvh w-full overflow-hidden flex flex-col",
        className
      )}
    >
      {/* Full-bleed background image */}
      {image ? (
        <img
          src={image}
          alt={title ?? "Scene"}
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 bg-[var(--surface-elevated)]" />
      )}

      {/* Dark gradient overlay for text legibility */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

      {/* Content — pinned to the bottom */}
      <div className="relative mt-auto px-6 py-8 flex flex-col gap-4">
        {/* Title */}
        {title && (
          <h1 className="font-pixel text-2xl uppercase tracking-widest text-white drop-shadow-lg">
            {title}
          </h1>
        )}

        {/* Subtitle / narrative text */}
        {subtitle && (
          <p className="text-sm leading-relaxed text-white/80 max-w-2xl">
            {subtitle}
            {isStreaming && !isReadOnly && (
              <span
                className="inline-block w-2 h-[1em] ml-0.5 align-middle bg-white animate-pulse"
                aria-hidden
              />
            )}
          </p>
        )}

        {/* Tool cards slot */}
        {!isReadOnly && tools && (
          <div className="flex flex-wrap gap-2">{tools}</div>
        )}
      </div>
    </div>
  );
}

export default SplashLayout;
