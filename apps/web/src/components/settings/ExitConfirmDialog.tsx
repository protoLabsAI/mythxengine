"use client";

import * as React from "react";
import { AlertDialog } from "@mythxengine/glyphkit";

export interface ExitConfirmDialogProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Branded confirmation prompt for exiting the active game session.
 *
 * Mounted inside SettingsHotkeyProvider, which sits above DialogProvider in
 * the tree — so we can't use useConfirm() here. GlyphKit's AlertDialog is a
 * self-contained primitive that doesn't depend on any app-level provider,
 * so it works at this level while still matching the brand. It traps focus,
 * lands initial focus on Cancel, owns Escape (→ onCancel) while topmost, and
 * ignores overlay clicks (an explicit choice is required).
 */
export function ExitConfirmDialog({ open, onCancel, onConfirm }: ExitConfirmDialogProps) {
  return (
    <AlertDialog
      open={open}
      title="Exit Game?"
      description="Your progress is saved. You can resume from the home page."
      confirmLabel="Exit"
      cancelLabel="Cancel"
      danger
      size="md"
      motion="scale"
      closeOnOverlayClick={false}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
