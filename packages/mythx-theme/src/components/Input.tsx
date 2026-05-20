"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Apply pixel font to input text */
  pixelFont?: boolean;
  /** Visual variant. `pixel` enforces no border-radius + 2px borders. */
  variant?: "default" | "pixel";
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, variant = "default", pixelFont, ...props }, ref) => {
    const isPixel = variant === "pixel";
    return (
      <input
        type={type}
        ref={ref}
        className={cn(
          "flex h-9 w-full px-3 py-1 text-[length:var(--typo-body,14px)]",
          isPixel ? "rounded-none border-pixel" : "rounded-md border",
          "bg-[var(--surface)] text-[var(--foreground)]",
          "border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]",
          "placeholder:text-[var(--foreground-muted)]",
          "transition-none",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]",
          "focus-visible:border-[var(--accent)]",
          "file:border-0 file:bg-transparent file:text-[length:var(--typo-body,14px)] file:font-medium file:text-[var(--foreground)]",
          "disabled:cursor-not-allowed disabled:opacity-50",
          pixelFont && "font-pixel tracking-wider",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";
