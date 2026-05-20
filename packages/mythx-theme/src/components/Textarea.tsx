"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  pixelFont?: boolean;
  variant?: "default" | "pixel";
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, variant = "default", pixelFont, ...props }, ref) => {
    const isPixel = variant === "pixel";
    return (
      <textarea
        ref={ref}
        className={cn(
          "flex min-h-[80px] w-full px-3 py-2 text-[length:var(--typo-body,14px)]",
          isPixel ? "rounded-none border-pixel" : "rounded-md border",
          "bg-[var(--surface)] text-[var(--foreground)]",
          "border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]",
          "placeholder:text-[var(--foreground-muted)]",
          "transition-none",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]",
          "focus-visible:border-[var(--accent)]",
          "disabled:cursor-not-allowed disabled:opacity-50",
          pixelFont && "font-pixel tracking-wider",
          className
        )}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";
