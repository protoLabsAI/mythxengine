"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface SettingsRowProps {
  /** Row label */
  label?: string;
  /** Optional description below control */
  description?: string;
  /** Make label and control stack vertically */
  stacked?: boolean;
  /** Control element */
  children: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

/**
 * SettingsRow - Layout for a single settings control
 *
 * Supports horizontal (default) and vertical (stacked) layouts.
 *
 * @example
 * ```tsx
 * // Horizontal layout (label left, control right)
 * <SettingsRow label="Theme">
 *   <Select>...</Select>
 * </SettingsRow>
 *
 * // With checkbox inline
 * <SettingsRow>
 *   <PixelCheckbox label="Enable sound" checked onChange={...} />
 * </SettingsRow>
 *
 * // Stacked layout (label above control)
 * <SettingsRow label="System Prompt" stacked>
 *   <Textarea>...</Textarea>
 * </SettingsRow>
 * ```
 */
export function SettingsRow({
  label,
  description,
  stacked = false,
  children,
  className,
}: SettingsRowProps) {
  const id = React.useId();

  if (stacked) {
    return (
      <div className={cn("space-y-2", className)}>
        {label && (
          <label
            htmlFor={id}
            className="block text-[length:var(--typo-body)] text-[var(--foreground-secondary)]"
          >
            {label}
          </label>
        )}
        <div className="w-full">{children}</div>
        {description && (
          <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
            {description}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={cn("flex items-center justify-between gap-4", className)}>
      {label && (
        <label
          htmlFor={id}
          className="text-[length:var(--typo-body)] text-[var(--foreground-secondary)] shrink-0"
        >
          {label}
        </label>
      )}
      <div className="flex items-center gap-3 flex-1 justify-end">{children}</div>
      {description && (
        <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] w-full mt-1">
          {description}
        </p>
      )}
    </div>
  );
}

/**
 * SettingsGroup - Groups multiple controls in a row
 *
 * @example
 * ```tsx
 * <SettingsGroup>
 *   <Select>...</Select>
 *   <PixelCheckbox label="Enabled" />
 * </SettingsGroup>
 * ```
 */
export function SettingsGroup({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn("flex items-center gap-3", className)}>{children}</div>;
}
