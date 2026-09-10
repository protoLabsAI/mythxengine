"use client";

import { PixelButton } from "@mythxengine/glyphkit/motion";
import { Icon } from "@mythxengine/glyphkit";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface } from "@/lib/styles";
import { describeSoloSetupFailure, type SoloSetupFailure } from "./setup";

export interface SetupFailureNoticeProps {
  failure: SoloSetupFailure;
  /** Resume the same setup attempt. */
  onRetry: () => void;
  onDismiss: () => void;
  className?: string;
}

/**
 * Why "Start Adventure" didn't reach play, what is already saved, and the
 * way forward. Copy comes from fixed categories — the server's own error
 * text is never shown.
 */
export function SetupFailureNotice({
  failure,
  onRetry,
  onDismiss,
  className,
}: SetupFailureNoticeProps) {
  const copy = describeSoloSetupFailure(failure);

  return (
    <div
      role="alert"
      className={cn(
        pixelSurface,
        "rounded-none p-3",
        "border-(--destructive) bg-(--destructive)/10",
        className
      )}
    >
      <div className="flex items-start gap-3">
        <Icon name="ui-warning" size="md" className="text-(--destructive) shrink-0" aria-hidden />
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <p className="font-pixel text-[length:var(--typo-heading)] text-(--destructive)">
            {copy.title}
          </p>
          <p className="text-[length:var(--typo-body)] text-(--foreground)">{copy.detail}</p>
          <p className="text-[length:var(--typo-body)] text-(--foreground-muted)">{copy.kept}</p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <PixelButton
              onClick={onRetry}
              className={cn(
                "px-4 py-2 font-pixel text-[length:var(--typo-body)]",
                "bg-(--primary) text-(--primary-foreground) border-2 border-(--primary)",
                "rounded-none inline-flex items-center gap-2"
              )}
            >
              <Icon name="ui-refresh" size="xs" aria-hidden />
              Try again
            </PixelButton>
            <span className="font-mono text-[length:var(--typo-caption)] text-(--foreground-muted)">
              {copy.diagnostic}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="text-(--destructive) hover:text-(--destructive)/70 shrink-0"
          aria-label="Dismiss error"
        >
          <Icon name="ui-close" size="sm" />
        </button>
      </div>
    </div>
  );
}
