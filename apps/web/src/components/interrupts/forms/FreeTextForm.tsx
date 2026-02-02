"use client";

import { useState } from "react";
import { PixelButton } from "@rpg-mcp/mythx-theme/motion";
import type { InterruptFormProps } from "../InterruptRouter";
import { Textarea } from "@/components/ui/textarea";

/**
 * FreeTextForm - Free-form text input
 *
 * Generic text input form for any open-ended response.
 * Used for FREE_TEXT interrupt type and as fallback.
 */
export function FreeTextForm({
  onSubmit,
  onCancel,
}: InterruptFormProps) {
  const [text, setText] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;

    onSubmit({
      text: text.trim(),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Text input */}
      <div>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type your response..."
          autoFocus
          rows={4}
          variant="pixel"
          className="resize-none"
        />
      </div>

      {/* Character count */}
      <div className="text-xs font-mono text-[var(--foreground-muted)] text-right">
        {text.length} characters
      </div>

      {/* Buttons */}
      <div className="flex gap-2 justify-end">
        <PixelButton
          type="button"
          variant="ghost"
          onClick={onCancel}
          className="px-4 py-2"
        >
          Cancel
        </PixelButton>
        <PixelButton
          type="submit"
          variant="pixel"
          disabled={!text.trim()}
          className="px-4 py-2 bg-[var(--primary)] text-white"
        >
          Submit
        </PixelButton>
      </div>
    </form>
  );
}
