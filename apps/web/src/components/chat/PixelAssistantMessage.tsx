"use client";

import React from "react";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import ReactMarkdown from "react-markdown";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";

/** Props for assistant message rendering */
interface AssistantMessageProps {
  message?: {
    content?: string;
    generativeUI?: () => React.ReactNode;
  };
  isLoading?: boolean;
  isGenerating?: boolean;
  isCurrentMessage?: boolean;
}

/**
 * Custom GlyphKit-themed assistant message.
 *
 * Renders GM narration with pixel borders, accent colors, and
 * inline UI (action cards like dice rolls, combat results).
 */
export function PixelAssistantMessage({
  message,
  isLoading,
  isGenerating,
  isCurrentMessage,
}: AssistantMessageProps) {
  const content = String(message?.content ?? "");
  const generativeUI = message?.generativeUI?.();
  const hasContent = content.trim().length > 0;

  // Loading/generating state — no content yet
  if ((isLoading || isGenerating) && !hasContent && !generativeUI) {
    return (
      <PixelMotion initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex justify-start">
        <div className="bg-[var(--surface-elevated)] border-2 border-[var(--accent)]/30 rounded-none px-3 py-2">
          <div className="flex items-center gap-1.5">
            <span className={cn(typo.label, "text-[var(--accent)] mr-1")}>GM</span>
            <span
              className="inline-block w-1.5 h-1.5 bg-[var(--accent)] animate-pixel-blink"
              style={{ animationDelay: "0ms" }}
            />
            <span
              className="inline-block w-1.5 h-1.5 bg-[var(--accent)] animate-pixel-blink"
              style={{ animationDelay: "250ms" }}
            />
            <span
              className="inline-block w-1.5 h-1.5 bg-[var(--accent)] animate-pixel-blink"
              style={{ animationDelay: "500ms" }}
            />
          </div>
        </div>
      </PixelMotion>
    );
  }

  // Don't render empty messages with no generative UI
  if (!hasContent && !generativeUI) return null;

  return (
    <PixelMotion
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex justify-start"
    >
      <div className="max-w-[85%] border-2 border-[var(--accent)]/30 bg-[var(--surface-elevated)] rounded-none">
        {/* GM label */}
        <div
          className={cn(
            typo.label,
            "px-3 py-1 border-b-2 border-[var(--accent)]/15 tracking-wider text-[var(--accent)]"
          )}
        >
          Game Master
          {isCurrentMessage && isGenerating && (
            <span className="ml-2 animate-pixel-pulse">...</span>
          )}
        </div>

        {/* Message content */}
        <div className="px-3 py-2">
          {hasContent && (
            <div className="text-[length:var(--typo-body)] leading-relaxed text-[var(--foreground)] [&_p]:mb-2 [&_p:last-child]:mb-0 [&_strong]:text-[var(--accent)] [&_em]:text-[var(--foreground-secondary)]">
              <ReactMarkdown>{content}</ReactMarkdown>
            </div>
          )}

          {/* Inline generative UI (action cards: dice, combat, etc.) */}
          {generativeUI && <div className="mt-2">{generativeUI}</div>}
        </div>
      </div>
    </PixelMotion>
  );
}
