"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface SettingsSectionProps {
  /** Section title */
  title: string;
  /** Optional icon (emoji or text) */
  icon?: string;
  /** Section description */
  description?: string;
  /** Child controls */
  children: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

/**
 * SettingsSection - Groups related settings with a title and icon
 *
 * @example
 * ```tsx
 * <SettingsSection icon="🎨" title="Theme">
 *   <SettingsRow label="Color scheme">
 *     <Select>...</Select>
 *   </SettingsRow>
 * </SettingsSection>
 * ```
 */
export function SettingsSection({
  title,
  icon,
  description,
  children,
  className,
}: SettingsSectionProps) {
  return (
    <div className={cn("space-y-3", className)}>
      {/* Header */}
      <div className="flex items-center gap-2">
        {icon && (
          <span className="text-base" aria-hidden>
            {icon}
          </span>
        )}
        <h3 className="font-pixel text-xs uppercase tracking-wider text-[var(--foreground)]">
          {title}
        </h3>
      </div>

      {/* Description */}
      {description && (
        <p className="text-xs text-[var(--foreground-muted)] -mt-1">
          {description}
        </p>
      )}

      {/* Controls */}
      <div className="space-y-3 pl-6">{children}</div>
    </div>
  );
}
