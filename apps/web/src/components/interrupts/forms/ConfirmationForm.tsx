"use client";

import { Button } from "@mythxengine/glyphkit";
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
        <Button
          type="button"
          variant={defaultAnswer ? "ghost" : "destructive"}
          size="lg"
          onClick={handleNo}
          className={defaultAnswer ? "text-[var(--foreground-secondary)]" : undefined}
        >
          No
        </Button>
        <Button
          type="button"
          variant={defaultAnswer ? "default" : "ghost"}
          size="lg"
          onClick={handleYes}
          className={
            defaultAnswer
              ? "bg-[var(--success)] text-[var(--foreground)]"
              : "text-[var(--foreground-secondary)]"
          }
        >
          Yes
        </Button>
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
