/**
 * Alert — inline banner for statuses and warnings.
 *
 * Uses the theme status tokens (`--info`, `--success`, `--warning`,
 * `--error`) with the Badge-style color-mix treatment. Ships a default
 * glyph per variant from the icon registry; pass `icon` to override or
 * `icon={null}` to hide. `onDismiss` renders a keyboard-operable × button.
 *
 * Error/warning render `role="alert"` (assertive); info/success render
 * `role="status"` (polite).
 *
 * `density="compact"` is the one-line inline failure inside a panel: tighter
 * padding, a 16px (`xs`) icon, body text at `--typo-label` in
 * `--foreground-primary` (border and icon keep the variant colour, since
 * status-coloured body text fails 4.5:1 in some themes). Compact renders no
 * title; a `title` passed with compact is ignored.
 *
 * @example
 * <Alert variant="warning" title="Low torch">The light is fading.</Alert>
 * <Alert variant="error" onDismiss={ack}>The ritual failed.</Alert>
 * <Alert variant="error" density="compact">That choice didn't reach the table.</Alert>
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import { Icon } from "./Icon.js";

const alertVariantClasses = {
  info: "border-[color-mix(in_srgb,var(--info)_50%,transparent)] bg-[color-mix(in_srgb,var(--info)_10%,transparent)] text-[var(--info)]",
  success:
    "border-[color-mix(in_srgb,var(--success)_50%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,transparent)] text-[var(--success)]",
  warning:
    "border-[color-mix(in_srgb,var(--warning)_50%,transparent)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] text-[var(--warning)]",
  error:
    "border-[color-mix(in_srgb,var(--error)_50%,transparent)] bg-[color-mix(in_srgb,var(--error)_10%,transparent)] text-[var(--error)]",
} as const;

export type AlertVariant = keyof typeof alertVariantClasses;

export type AlertDensity = "default" | "compact";

const defaultIconName: Record<AlertVariant, string> = {
  info: "ui-info",
  success: "ui-check",
  warning: "ui-warning",
  error: "ui-warning",
};

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Status variant. Default "info". */
  variant?: AlertVariant;
  /** Optional heading line. Ignored when `density="compact"`. */
  title?: string;
  /**
   * Layout density. Default "default". "compact" is a one-line inline
   * message: `px-2 py-1`, 16px icon, `--typo-label` body in
   * `--foreground-primary`, no title.
   */
  density?: AlertDensity;
  /** Icon slot. Defaults to the variant glyph; pass `null` to hide. */
  icon?: React.ReactNode;
  /** When set, renders a dismiss (×) button that calls this handler. */
  onDismiss?: () => void;
  /** Accessible label for the dismiss button. Default "Dismiss". */
  dismissLabel?: string;
}

export const Alert = React.forwardRef<HTMLDivElement, AlertProps>(
  (
    {
      className,
      variant = "info",
      title: titleProp,
      density = "default",
      icon,
      onDismiss,
      dismissLabel = "Dismiss",
      children,
      ...props
    },
    ref
  ) => {
    const compact = density === "compact";
    const title = compact ? undefined : titleProp;
    const resolvedIcon =
      icon === undefined ? (
        <Icon name={defaultIconName[variant]} size={compact ? "xs" : "sm"} aria-hidden />
      ) : (
        icon
      );

    return (
      <div
        ref={ref}
        role={variant === "error" || variant === "warning" ? "alert" : "status"}
        className={cn(
          compact
            ? "flex items-center gap-2 rounded-none border-pixel px-2 py-1"
            : "flex items-start gap-3 rounded-none border-pixel p-3",
          alertVariantClasses[variant],
          className
        )}
        {...props}
      >
        {resolvedIcon && (
          <span className={compact ? "flex-shrink-0" : "mt-0.5 flex-shrink-0"}>{resolvedIcon}</span>
        )}
        <div className="min-w-0 flex-1">
          {title && (
            <div className="font-pixel text-[length:var(--typo-label,11px)] uppercase tracking-wider">
              {title}
            </div>
          )}
          {children && (
            <div
              className={cn(
                compact
                  ? "text-[length:var(--typo-label)] text-[var(--foreground-primary)]"
                  : "text-[length:var(--typo-body,14px)] text-[var(--foreground-secondary)]",
                title && "mt-1"
              )}
            >
              {children}
            </div>
          )}
        </div>
        {onDismiss && (
          <button
            type="button"
            aria-label={dismissLabel}
            onClick={onDismiss}
            className={cn(
              "-mr-1 -mt-1 flex-shrink-0 rounded-none p-1 text-current opacity-70 hover:opacity-100",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
              "transition-opacity duration-100 [transition-timing-function:steps(1,end)]"
            )}
          >
            <Icon name="ui-close" size="xs" aria-hidden />
          </button>
        )}
      </div>
    );
  }
);
Alert.displayName = "Alert";
