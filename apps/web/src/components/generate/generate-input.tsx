"use client";

import React, { useState, FormEvent, KeyboardEvent } from "react";
import { PixelButton, PixelMotion, PixelSpinner } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";

interface GenerateInputProps {
  onSubmit: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

export function GenerateInput({
  onSubmit,
  disabled = false,
  placeholder = "Describe your world...",
}: GenerateInputProps) {
  const [value, setValue] = useState("");
  const [isFocused, setIsFocused] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (value.trim() && !disabled) {
      onSubmit(value.trim());
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (value.trim() && !disabled) {
        onSubmit(value.trim());
      }
    }
  };

  return (
    <PixelMotion
      as="div"
      steps={4}
      duration="fast"
      animate={isFocused ? { scale: 1.01 } : { scale: 1 }}
      className="relative"
    >
      <form onSubmit={handleSubmit}>
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          disabled={disabled}
          placeholder={placeholder}
          rows={3}
          className={cn(
            "w-full rounded-none border-2 border-[var(--foreground-muted)]/30 bg-[var(--surface)] px-5 py-4",
            "text-lg font-pixel text-[var(--foreground)] placeholder:text-[var(--foreground-muted)]",
            "focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20",
            "resize-none transition-all duration-200",
            disabled && "opacity-60 cursor-not-allowed"
          )}
        />
        <PixelButton
          type="submit"
          variant="pixel"
          disabled={disabled || !value.trim()}
          className={cn(
            "absolute right-3 bottom-3 px-4 py-2",
            "bg-[var(--primary)] text-white font-pixel font-medium",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            "flex items-center gap-2"
          )}
        >
          {disabled ? (
            <>
              <PixelSpinner className="w-5 h-5" />
              Generating...
            </>
          ) : (
            <>
              <SparklesIcon />
              Generate
            </>
          )}
        </PixelButton>
      </form>
    </PixelMotion>
  );
}

function SparklesIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill="currentColor"
      className="w-5 h-5"
      aria-hidden="true"
    >
      <path d="M10.868 2.884c-.321-.772-1.415-.772-1.736 0l-1.83 4.401-4.753.381c-.833.067-1.171 1.107-.536 1.651l3.62 3.102-1.106 4.637c-.194.813.691 1.456 1.405 1.02L10 15.591l4.069 2.485c.713.436 1.598-.207 1.404-1.02l-1.106-4.637 3.62-3.102c.635-.544.297-1.584-.536-1.65l-4.752-.382-1.831-4.401z" />
    </svg>
  );
}
