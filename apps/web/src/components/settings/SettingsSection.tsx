"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Icon } from "@mythxengine/mythx-theme";

export interface SettingsSectionProps {
  /** Section title */
  title: string;
  /** Optional icon ID from the registry (preferred) */
  iconId?: string;
  /** @deprecated Use iconId instead. Optional icon (emoji or text) for backwards compat */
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
  iconId,
  icon,
  description,
  children,
  className,
}: SettingsSectionProps) {
  return (
    <div className={cn("space-y-3", className)}>
      {/* Header */}
      <div className="flex items-center gap-2">
        {iconId ? (
          <Icon name={iconId} size="xs" aria-hidden />
        ) : icon ? (
          <span className="text-[length:var(--typo-title)]" aria-hidden>
            {icon}
          </span>
        ) : null}
        <h3 className="font-pixel text-[length:var(--typo-body)] uppercase tracking-wider text-[var(--foreground)]">
          {title}
        </h3>
      </div>

      {/* Description */}
      {description && (
        <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] -mt-1">
          {description}
        </p>
      )}

      {/* Controls */}
      <div className="space-y-3 pl-6">{children}</div>
    </div>
  );
}
