"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Badge variant */
  variant?: "default" | "secondary" | "success" | "warning" | "error" | "info" | "outline";
  /** Size variant */
  size?: "sm" | "default" | "lg";
  /** Apply pixel font styling */
  pixelFont?: boolean;
}

/**
 * Badge — small inline label.
 *
 * Reads theme tokens (`--primary`, `--success`, `--warning`, etc.) so
 * variants follow the active theme automatically.
 */
export function Badge({
  className,
  variant = "default",
  size = "default",
  pixelFont = true,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-none border-pixel font-medium",
        size === "sm" && "px-1.5 py-0.5 text-[length:var(--typo-label,11px)]",
        size === "default" && "px-2 py-0.5 text-[length:var(--typo-label,11px)]",
        size === "lg" && "px-2.5 py-1 text-[length:var(--typo-body,14px)]",
        variant === "default" &&
          "border-[color-mix(in_srgb,var(--accent)_50%,transparent)] bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] text-[var(--accent)]",
        variant === "secondary" &&
          "border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)] bg-[var(--surface)] text-[var(--foreground-secondary)]",
        variant === "success" &&
          "border-[color-mix(in_srgb,var(--success)_50%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,transparent)] text-[var(--success)]",
        variant === "warning" &&
          "border-[color-mix(in_srgb,var(--warning)_50%,transparent)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] text-[var(--warning)]",
        variant === "error" &&
          "border-[color-mix(in_srgb,var(--error)_50%,transparent)] bg-[color-mix(in_srgb,var(--error)_10%,transparent)] text-[var(--error)]",
        variant === "info" &&
          "border-[color-mix(in_srgb,var(--info)_50%,transparent)] bg-[color-mix(in_srgb,var(--info)_10%,transparent)] text-[var(--info)]",
        variant === "outline" &&
          "border-[color-mix(in_srgb,var(--foreground-muted)_50%,transparent)] bg-transparent text-[var(--foreground)]",
        pixelFont && "font-pixel uppercase tracking-wider",
        className
      )}
      {...props}
    />
  );
}
