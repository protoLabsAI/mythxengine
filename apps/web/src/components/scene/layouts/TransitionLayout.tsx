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
 * TransitionLayout — Atmospheric image with centered text overlay.
 *
 * Used for act transitions, time skips, and dramatic scene changes.
 * The image fills the viewport; title and descriptive text are centered.
 * Intentionally minimal and cinematic.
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
    <div
      className={cn(
        "relative h-dvh w-full overflow-hidden flex items-center justify-center",
        className
      )}
    >
      {/* Atmospheric background */}
      {image ? (
        <img
          src={image}
          alt={title ?? "Transition"}
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 bg-black" />
      )}

      {/* Dark vignette */}
      <div className="absolute inset-0 bg-black/50" />

      {/* Centered content */}
      <div className="relative flex flex-col items-center gap-6 px-8 text-center max-w-2xl">
        {/* Title */}
        {title && (
          <h2 className="font-pixel text-3xl uppercase tracking-[0.2em] text-white drop-shadow-xl">
            {title}
          </h2>
        )}

        {/* Horizontal rule */}
        {(title && text) && (
          <div
            className="w-24 h-px opacity-60"
            style={{ background: "var(--accent)" }}
          />
        )}

        {/* Atmospheric text */}
        {text && (
          <p className="text-base leading-relaxed text-white/75 italic drop-shadow">
            {text}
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
          <div className="flex flex-wrap justify-center gap-2 mt-2">{tools}</div>
        )}
      </div>
    </div>
  );
}

export default TransitionLayout;
