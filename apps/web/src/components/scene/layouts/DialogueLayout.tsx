"use client";

import { ReactNode } from "react";
import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";

export interface DialogueLayoutProps {
  /** NPC portrait image URL or emoji */
  portrait?: string;
  /** NPC name for the portrait label */
  npcName?: string;
  /** Dialogue/narrative text shown on the right */
  narrative?: string;
  /** Tool cards slot (responses, dice, etc.) */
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
  "[&_em]:text-[var(--foreground-secondary)]"
);

/**
 * DialogueLayout — Portrait on the left, speech/narrative on the right.
 *
 * Classic RPG dialogue format. The NPC portrait (image or emoji fallback)
 * is anchored on the left side; dialogue text flows on the right.
 * Tool cards (response choices, dice) appear below the speech.
 */
export function DialogueLayout({
  portrait,
  npcName,
  narrative,
  tools,
  isStreaming = false,
  isReadOnly = false,
  className,
}: DialogueLayoutProps) {
  const isImagePortrait = portrait && portrait.startsWith("http");

  return (
    <div
      className={cn(
        "h-dvh w-full flex flex-col bg-[var(--background)]",
        className
      )}
    >
      {/* Main area: portrait left + speech right */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left — portrait column */}
        <div
          className="flex-shrink-0 flex flex-col items-center gap-3 px-4 py-6 border-r-2 border-[var(--foreground-muted)]/20 bg-[var(--surface)]"
          style={{ width: "30%", maxWidth: 240, minWidth: 100 }}
        >
          {/* Portrait */}
          <div
            className="w-full aspect-square border-2 border-[var(--primary)] overflow-hidden flex items-center justify-center bg-[var(--surface-elevated)]"
            style={{ maxWidth: 180 }}
          >
            {isImagePortrait ? (
              <img
                src={portrait}
                alt={npcName ?? "NPC"}
                className="w-full h-full object-cover"
              />
            ) : (
              <span
                className="text-5xl select-none"
                role="img"
                aria-label={npcName ?? "NPC"}
              >
                {portrait ?? "💬"}
              </span>
            )}
          </div>

          {/* NPC name */}
          {npcName && (
            <span
              className="font-pixel text-[10px] uppercase tracking-wider text-center"
              style={{ color: "var(--accent)" }}
            >
              {npcName}
            </span>
          )}
        </div>

        {/* Right — speech + tools */}
        <div className="flex-1 flex flex-col overflow-y-auto min-h-0 min-w-0 px-5 py-6 space-y-4">
          {/* Speech box */}
          {narrative && (
            <div className="border-2 border-[var(--accent)]/30 bg-[var(--surface-elevated)] p-4">
              <div
                className="font-pixel text-[9px] uppercase tracking-wider mb-2"
                style={{ color: "var(--accent)" }}
              >
                {npcName ?? "???"}
              </div>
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

          {/* Tool cards (response options, dice, etc.) */}
          {!isReadOnly && tools && (
            <div className="flex flex-col gap-2">{tools}</div>
          )}
        </div>
      </div>
    </div>
  );
}

export default DialogueLayout;
