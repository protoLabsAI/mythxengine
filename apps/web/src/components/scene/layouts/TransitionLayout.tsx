"use client";

import { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface TransitionLayoutProps {
  /** Atmospheric background image URL */
  image?: string;
  /** Primary transition text (act title, scene title) */
  title?: string;
  /** Descriptive atmospheric text */
  text?: string;
  /** Optional tool cards slot */
  tools?: ReactNode;
  /** Whether the AI is currently streaming */
  isStreaming?: boolean;
  /** Whether to render in read-only mode */
  isReadOnly?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * TransitionLayout — Atmospheric image header with content below.
 *
 * Used for act transitions, time skips, and dramatic scene changes.
 * Image capped at 40vh with centered title overlay, content flows below.
 */
export function TransitionLayout({
  image,
  title,
  text,
  tools,
  isStreaming = false,
  isReadOnly = false,
  className,
}: TransitionLayoutProps) {
  return (
    <div className={cn("w-full flex flex-col bg-[var(--background)]", className)}>
      {/* Atmospheric image header */}
      <div
        className="relative flex-shrink-0 w-full flex items-center justify-center"
        style={{ maxHeight: "40vh" }}
      >
        {image ? (
          <img
            src={image}
            alt={title ?? "Transition"}
            className="w-full h-full object-cover"
            style={{ maxHeight: "40vh", display: "block" }}
          />
        ) : (
          <div className="h-24 w-full bg-black" />
        )}

        {/* Dark vignette */}
        <div className="absolute inset-0 bg-black/50" />

        {/* Centered content overlay */}
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center">
          {title && (
            <h2 className="font-pixel text-2xl uppercase tracking-[0.2em] text-white drop-shadow-xl">
              {title}
            </h2>
          )}
          {title && text && (
            <div className="w-24 h-px opacity-60" style={{ background: "var(--accent)" }} />
          )}
          {text && (
            <p className="text-sm leading-relaxed text-white/75 italic drop-shadow max-w-2xl">
              {text}
            </p>
          )}
        </div>
      </div>

      {/* Content area — tools/messages flow below */}
      <div className="flex-1 min-h-0 px-2 py-2">
        {tools}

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

export default TransitionLayout;
