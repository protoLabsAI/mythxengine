/**
 * AlertDialog / ConfirmDialog — confirmation modal on top of `Dialog`.
 *
 * Wraps the composed `Dialog` primitive with a title/description/
 * confirm/cancel API and alert-dialog semantics per the WAI-ARIA APG:
 * `role="alertdialog"`, labelled by the title, described by the
 * description, focus trapped inside while open, and focus returned to the
 * previously focused element on close. Escape and overlay dismissal are
 * configurable (overlay dismissal is off by default — alert dialogs
 * require an explicit choice).
 *
 * @example
 * <AlertDialog
 *   open={open}
 *   onOpenChange={setOpen}
 *   title="Abandon quest?"
 *   description="Progress in the Sunken Crypt will be lost."
 *   confirmLabel="Abandon"
 *   danger
 *   onConfirm={abandonQuest}
 * />
 */

"use client";

import * as React from "react";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  type DialogProps,
} from "./Dialog.js";
import { Button } from "./Button.js";
// Focus containment lives in the shared internal focus-trap module (one
// trap stack for every modal surface — AlertDialog and Dialog's opt-in
// `trapFocus` compose when stacked).
import { useFocusTrap } from "./focus-trap.js";

export interface AlertDialogProps {
  /** Controlled open state. */
  open: boolean;
  /** Called with the next open state (confirm, cancel, Escape, overlay). */
  onOpenChange?: (open: boolean) => void;
  /** Dialog heading — the accessible name. */
  title: React.ReactNode;
  /** Supporting copy — the accessible description. */
  description?: React.ReactNode;
  /** Confirm button label. Default "Confirm". */
  confirmLabel?: string;
  /** Cancel button label. Default "Cancel"; pass `null` for confirm-only. */
  cancelLabel?: string | null;
  /** Called when the confirm button is pressed (dialog then closes). */
  onConfirm?: () => void;
  /** Called on cancel — button, Escape, or overlay dismissal. */
  onCancel?: () => void;
  /** Destructive framing: error-bordered dialog + destructive confirm. */
  danger?: boolean;
  /** Close on Escape. Default true. */
  closeOnEscape?: boolean;
  /** Close when the overlay is clicked. Default false (explicit choice). */
  closeOnOverlayClick?: boolean;
  /** Dialog width. Default "sm". */
  size?: DialogProps["size"];
  /** Motion preset passthrough (defaults to the Dialog `alert` preset). */
  motion?: DialogProps["motion"];
  /** Extra body content rendered below the description. */
  children?: React.ReactNode;
  className?: string;
}

export function AlertDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
  danger = false,
  closeOnEscape = true,
  closeOnOverlayClick = false,
  size = "sm",
  motion = "alert",
  children,
  className,
}: AlertDialogProps) {
  const titleId = React.useId();
  const descriptionId = React.useId();
  const surfaceRef = React.useRef<HTMLDivElement | null>(null);
  const cancelRef = React.useRef<HTMLButtonElement | null>(null);
  const confirmRef = React.useRef<HTMLButtonElement | null>(null);

  const handleCancel = () => {
    onCancel?.();
    onOpenChange?.(false);
  };

  const handleConfirm = () => {
    onConfirm?.();
    onOpenChange?.(false);
  };

  // Initial focus lands on the least-destructive action (cancel when
  // present, confirm otherwise) per the APG alertdialog pattern.
  useFocusTrap(surfaceRef, open, cancelLabel !== null ? cancelRef : confirmRef);

  return (
    <Dialog
      ref={surfaceRef}
      open={open}
      onClose={handleCancel}
      closeOnEscape={closeOnEscape}
      closeOnOverlayClick={closeOnOverlayClick}
      variant={danger ? "destructive" : "default"}
      size={size}
      motion={motion}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={description !== undefined ? descriptionId : undefined}
      className={className}
    >
      <DialogHeader>
        <DialogTitle id={titleId}>{title}</DialogTitle>
        {description !== undefined && (
          <DialogDescription id={descriptionId}>{description}</DialogDescription>
        )}
      </DialogHeader>
      {children !== undefined && <DialogBody>{children}</DialogBody>}
      <DialogFooter>
        {cancelLabel !== null && (
          <Button ref={cancelRef} variant="ghost" onClick={handleCancel}>
            {cancelLabel}
          </Button>
        )}
        <Button
          ref={confirmRef}
          variant={danger ? "destructive" : "default"}
          onClick={handleConfirm}
        >
          {confirmLabel}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

/**
 * ConfirmDialog — alias of {@link AlertDialog}; use whichever name reads
 * better at the call site.
 */
export const ConfirmDialog = AlertDialog;
export type ConfirmDialogProps = AlertDialogProps;
