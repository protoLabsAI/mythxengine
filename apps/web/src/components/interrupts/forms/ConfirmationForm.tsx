"use client";

import { PixelButton } from "@mythxengine/mythx-theme/motion";
import type { InterruptFormProps } from "../types";

/**
 * ConfirmationForm - Simple yes/no confirmation
 *
 * Used for CONFIRMATION interrupt type.
 * Shows the prompt with Yes/No buttons.
 */
export function ConfirmationForm({ interrupt, onSubmit, onCancel }: InterruptFormProps) {
  const defaultAnswer = interrupt.context?.defaultAnswer ?? false;

  const handleYes = () => {
    onSubmit({ confirmed: true });
  };

  const handleNo = () => {
    onSubmit({ confirmed: false });
  };

  return (
    <div className="space-y-4">
      {/* The prompt is shown in the overlay header */}

      {/* Buttons */}
      <div className="flex gap-3 justify-center">
        <PixelButton
          type="button"
          variant={defaultAnswer ? "ghost" : "pixel"}
          onClick={handleNo}
          className={
            defaultAnswer
              ? "px-6 py-3 text-[var(--foreground-secondary)]"
              : "px-6 py-3 bg-[var(--error)] text-[var(--foreground)]"
          }
        >
          No
        </PixelButton>
        <PixelButton
          type="button"
          variant={defaultAnswer ? "pixel" : "ghost"}
          onClick={handleYes}
          className={
            defaultAnswer
              ? "px-6 py-3 bg-[var(--success)] text-[var(--foreground)]"
              : "px-6 py-3 text-[var(--foreground-secondary)]"
          }
        >
          Yes
        </PixelButton>
      </div>

      {/* Cancel hint */}
      <div className="text-center">
        <button
          type="button"
          onClick={onCancel}
          className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)] hover:text-[var(--foreground-secondary)]"
        >
          or press ESC to cancel
        </button>
      </div>
    </div>
  );
}
