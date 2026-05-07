"use client";

import * as React from "react";
import { PixelDialog } from "@mythxengine/mythx-theme/motion";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ExitConfirmDialogProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Branded confirmation prompt for exiting the active game session.
 *
 * Mounted inside SettingsHotkeyProvider, which sits above DialogProvider in
 * the tree — so we can't use useConfirm() here. PixelDialog is a portal-based
 * primitive from mythx-theme that doesn't depend on any app-level provider,
 * so it works at this level while still matching the brand.
 */
export function ExitConfirmDialog({ open, onCancel, onConfirm }: ExitConfirmDialogProps) {
  return (
    <PixelDialog
      open={open}
      onClose={onCancel}
      variant="scale"
      showOverlay
      closeOnOverlayClick={false}
      className={cn("top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2", "w-full max-w-md mx-4")}
    >
      <div className="bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none shadow-2xl">
        <div className="px-4 py-3 border-b-2 border-[var(--foreground-muted)]/30">
          <h2 className="text-center font-pixel text-[length:var(--typo-heading)] uppercase tracking-wider text-[var(--foreground)]">
            Exit Game?
          </h2>
        </div>

        <div className="px-6 py-5">
          <p className="font-pixel text-[length:var(--typo-body)] text-center text-[var(--foreground-muted)]">
            Your progress is saved. You can resume from the home page.
          </p>
        </div>

        <div className="px-4 py-3 border-t-2 border-[var(--foreground-muted)]/30 flex items-center justify-end gap-2 bg-[var(--background)]/50">
          <Button variant="secondary" size="sm" onClick={onCancel} pixelFont>
            Cancel
          </Button>
          <Button variant="destructive" size="sm" onClick={onConfirm} pixelFont>
            Exit
          </Button>
        </div>
      </div>
    </PixelDialog>
  );
}
