"use client";

import React, { useState, useRef, useCallback } from "react";
/** Props for chat input rendering */
interface InputProps {
  inProgress: boolean;
  onSend: (message: string) => Promise<void>;
  onStop: () => void;
}
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

/**
 * Custom GlyphKit-themed chat input.
 *
 * Pixel-styled input with hard borders and retro button.
 */
export function PixelChatInput({ inProgress, onSend, onStop }: InputProps) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const trimmed = value.trim();
      if (!trimmed || inProgress) return;
      setValue("");
      await onSend(trimmed);
      inputRef.current?.focus();
    },
    [value, inProgress, onSend]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      }
    },
    [handleSubmit]
  );

  return (
    <form
      onSubmit={handleSubmit}
      className="flex-shrink-0 p-2 border-t-2"
      style={{ borderColor: "var(--primary)" }}
    >
      <div className="flex gap-2">
        <Input
          ref={inputRef}
          variant="pixel"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={inProgress ? "Awaiting response..." : "What do you do?"}
          disabled={inProgress}
          className="flex-1 text-[length:var(--typo-body)]"
        />
        {inProgress ? (
          <Button type="button" variant="pixel" size="sm" pixelFont onClick={onStop}>
            Stop
          </Button>
        ) : (
          <Button type="submit" variant="pixel" size="sm" pixelFont disabled={!value.trim()}>
            Act
          </Button>
        )}
      </div>
    </form>
  );
}
