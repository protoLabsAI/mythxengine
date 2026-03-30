"use client";

import { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface ExplorationLayoutProps {
  /** Scene image shown at the top */
  image?: string;
  /** Location or scene title */
  title?: string;
  /** Narrative text — shown only if no tools slot provides rendered messages */
  narrative?: string;
  /** Tool cards / rendered messages slot */
  tools?: ReactNode;
  /** Whether the AI is currently streaming */
  isStreaming?: boolean;
  /** Whether to render in read-only mode */
  isReadOnly?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * ExplorationLayout — Scene image at the top, content flows below.
 *
 * When `tools` is provided (rendered GameChatMessages), it takes priority
 * over the raw `narrative` string to avoid double-rendering text.
 * The layout grows with content — no forced viewport height.
 */
export function ExplorationLayout({
  image,
  title,
  tools,
  isStreaming = false,
  isReadOnly = false,
  className,
}: ExplorationLayoutProps) {
  return (
    <div className={cn("w-full flex flex-col bg-[var(--background)]", className)}>
      {/* Scene image — only if we have one */}
      {image && (
        <div className="flex-shrink-0 w-full relative" style={{ maxHeight: "40vh" }}>
          <img
            src={image}
            alt={title ?? "Scene"}
            className="w-full h-full object-cover"
            style={{ maxHeight: "40vh", display: "block" }}
          />
          {title && (
            <div className="absolute bottom-0 left-0 right-0 px-4 py-2 bg-gradient-to-t from-black/70 to-transparent">
              <span className="font-pixel text-sm uppercase tracking-wider text-white">
                {title}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Title bar — shown when no image but we have a title */}
      {!image && title && (
        <div className="flex-shrink-0 px-4 py-2 border-b border-[var(--accent)]/20">
          <span className="font-pixel text-xs uppercase tracking-wider text-[var(--accent)]">
            {title}
          </span>
        </div>
      )}

      {/* Content: rendered messages and tool cards */}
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

export default ExplorationLayout;
