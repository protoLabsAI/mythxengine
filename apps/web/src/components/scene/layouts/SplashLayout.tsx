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
 * SplashLayout — Dramatic image header with content flowing below.
 *
 * Image fills 50vh max as a header with overlay title, then content
 * flows naturally below. No forced viewport height — works for both
 * live streaming pages and read-only history.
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
    <div className={cn("w-full flex flex-col bg-[var(--background)]", className)}>
      {/* Hero image section — capped at 50vh */}
      <div className="relative flex-shrink-0 w-full" style={{ maxHeight: "50vh" }}>
        {image ? (
          <img
            src={image}
            alt={title ?? "Scene"}
            className="w-full h-full object-cover"
            style={{ maxHeight: "50vh", display: "block" }}
          />
        ) : (
          <div className="h-32 bg-[var(--surface-elevated)]" />
        )}

        {/* Dark gradient overlay for text legibility */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

        {/* Title overlay — pinned to the bottom of the image */}
        <div className="absolute bottom-0 left-0 right-0 px-6 py-4">
          {title && (
            <h1 className="font-pixel text-xl uppercase tracking-widest text-white drop-shadow-lg">
              {title}
            </h1>
          )}
          {subtitle && (
            <p className="text-sm leading-relaxed text-white/80 max-w-2xl mt-1">{subtitle}</p>
          )}
        </div>
      </div>

      {/* Content area — tools/messages flow naturally below the image */}
      <div className="flex-1 min-h-0 px-2 py-2">
        {tools}

        {/* Streaming cursor */}
        {isStreaming && !isReadOnly && (
          <span
            className="inline-block w-2 h-3 ml-1 bg-[var(--primary)] animate-pulse"
            aria-hidden
          />
        )}
      </div>
    </div>
  );
}

export default SplashLayout;
