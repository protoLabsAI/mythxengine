"use client";

import { ReactNode } from "react";
import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";

export interface ExplorationLayoutProps {
  /** Scene image shown at the top */
  image?: string;
  /** Location or scene title */
  title?: string;
  /** Narrative text shown below the image */
  narrative?: string;
  /** Tool cards slot */
  tools?: ReactNode;
  /** Whether the AI is currently streaming */
  isStreaming?: boolean;
  /** Whether to render in read-only mode */
  isReadOnly?: boolean;
  /** Additional CSS classes */
  className?: string;
}

const narrativeMarkdownStyles = cn(
  "text-sm leading-relaxed text-[var(--foreground)]",
  "[&_p]:mb-2 [&_p:last-child]:mb-0",
  "[&_strong]:text-[var(--accent)]",
  "[&_em]:text-[var(--foreground-secondary)]",
  "[&_h1]:text-base [&_h1]:font-pixel [&_h1]:text-[var(--accent)] [&_h1]:mb-2",
  "[&_h2]:text-sm [&_h2]:font-pixel [&_h2]:text-[var(--accent)] [&_h2]:mb-1",
  "[&_h3]:text-xs [&_h3]:font-pixel [&_h3]:text-[var(--accent)]",
  "[&_hr]:border-[var(--primary)]/30 [&_hr]:my-3",
  "[&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_li]:mb-1",
  "[&_blockquote]:border-l-2 [&_blockquote]:border-[var(--accent)]/40 [&_blockquote]:pl-3 [&_blockquote]:italic"
);

/**
 * ExplorationLayout — Scene image at the top, narrative text below.
 *
 * Standard exploration scene: the location is shown visually at the top,
 * with the narrative description flowing downward beneath it.
 * Tool cards appear below the narrative.
 */
export function ExplorationLayout({
  image,
  title,
  narrative,
  tools,
  isStreaming = false,
  isReadOnly = false,
  className,
}: ExplorationLayoutProps) {
  return (
    <div
      className={cn(
        "h-dvh w-full flex flex-col bg-[var(--background)]",
        className
      )}
    >
      {/* Scene image — top section */}
      <div
        className="flex-shrink-0 w-full relative"
        style={{ maxHeight: "45vh" }}
      >
        {image ? (
          <img
            src={image}
            alt={title ?? "Scene"}
            className="w-full h-full object-cover"
            style={{ maxHeight: "45vh", display: "block" }}
          />
        ) : (
          <div
            className="w-full flex items-center justify-center bg-[var(--surface-elevated)]"
            style={{ height: "30vh" }}
          >
            <div className="text-center opacity-40">
              <div className="text-4xl mb-2">&#127759;</div>
              <span className="font-pixel text-[9px] uppercase tracking-wider text-[var(--foreground-muted)]">
                {title ?? "Scene"}
              </span>
            </div>
          </div>
        )}

        {/* Location name overlay at the bottom of the image */}
        {title && (
          <div className="absolute bottom-0 left-0 right-0 px-4 py-2 bg-gradient-to-t from-black/70 to-transparent">
            <span className="font-pixel text-sm uppercase tracking-wider text-white">
              {title}
            </span>
          </div>
        )}
      </div>

      {/* Narrative — below image, flows top-down */}
      <div className="flex-1 overflow-y-auto min-h-0 px-4 py-4 space-y-4">
        {narrative && (
          <div
            className="border-2 border-[var(--accent)]/30 bg-[var(--surface-elevated)] p-4"
          >
            <div className={narrativeMarkdownStyles}>
              <ReactMarkdown>{narrative}</ReactMarkdown>
              {isStreaming && !isReadOnly && (
                <span
                  className="inline-block w-2 h-[1em] ml-0.5 align-middle bg-[var(--foreground)] animate-pulse"
                  aria-hidden
                />
              )}
            </div>
          </div>
        )}

        {/* Tool cards slot */}
        {!isReadOnly && tools && (
          <div className="flex flex-wrap gap-3">{tools}</div>
        )}
      </div>
    </div>
  );
}

export default ExplorationLayout;
