"use client";

import React from "react";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
/** Props for user message rendering */
interface UserMessageProps {
  message?: {
    content?: string | Array<{ type: string; text?: string }>;
  };
}

/**
 * Custom GlyphKit-themed user message.
 *
 * Right-aligned player message with primary color tint.
 */
export function PixelUserMessage({ message }: UserMessageProps) {
  const rawContent = message?.content ?? "";
  const content =
    typeof rawContent === "string"
      ? rawContent
      : rawContent
          .filter((part): part is { type: "text"; text: string } => part.type === "text")
          .map((part) => part.text)
          .join("");

  if (!content.trim()) return null;

  return (
    <PixelMotion
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex justify-end"
    >
      <div className="max-w-[85%] border-2 border-[var(--primary)]/40 bg-[var(--primary)]/15 rounded-none">
        {/* Player label */}
        <div
          className={cn(
            typo.label,
            "px-3 py-1 border-b-2 border-[var(--primary)]/20 tracking-wider text-[var(--primary)]"
          )}
        >
          You
        </div>

        {/* Message content */}
        <div className="px-3 py-2">
          <p className="text-[length:var(--typo-body)] leading-relaxed text-[var(--foreground)] whitespace-pre-wrap">
            {content}
          </p>
        </div>
      </div>
    </PixelMotion>
  );
}
