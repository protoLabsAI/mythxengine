"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import {
  Alert,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Icon,
} from "@mythxengine/glyphkit";
import { PixelButton } from "@mythxengine/glyphkit/motion";
import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";

const TIERS = [
  { value: "small", label: "Small", hint: "Solo / one-shot" },
  { value: "medium", label: "Medium", hint: "Short campaign" },
  { value: "large", label: "Large", hint: "Long campaign" },
] as const;

/** Error body from POST /api/worlds; `issues` is present on validation failures. */
interface CreateWorldErrorBody {
  error?: string;
  issues?: { path: string; message: string }[];
}

export interface CreateWorldDialogProps {
  open: boolean;
  onClose: () => void;
  /** Called with the new world's id on successful create. */
  onCreated: (worldId: string) => void;
}

/**
 * Modal form for creating an empty world pack via POST /api/worlds.
 *
 * Body: `{ name, tagline?, tier? }`. The server derives the slug-id
 * from `name` and rejects unsluggable inputs (pure emoji, etc.). A 400
 * whose `issues` name the `name` path is shown as the Name field's error;
 * every other failure (network, 5xx, other validation) is a dialog-level
 * alert, so Name isn't marked invalid for a problem it didn't cause. On
 * success the
 * caller navigates the user into the new world's browser to start
 * filling in entities.
 */
export function CreateWorldDialog({ open, onClose, onCreated }: CreateWorldDialogProps) {
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [tier, setTier] = useState<(typeof TIERS)[number]["value"]>("medium");
  const [busy, setBusy] = useState(false);
  /** A name-validation rejection, shown on the Name field. */
  const [nameError, setNameError] = useState<string | null>(null);
  /** Any other create failure, shown as a dialog-level alert. */
  const [error, setError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Reset on open + focus the name field.
  useEffect(() => {
    if (open) {
      setName("");
      setTagline("");
      setTier("medium");
      setError(null);
      setNameError(null);
      setBusy(false);
      // Microtask so the input exists in the DOM before .focus().
      queueMicrotask(() => nameInputRef.current?.focus());
    }
  }, [open]);

  // Overlay click, Escape and the close buttons are all no-ops while a
  // create is in flight — the dialog can't be dismissed mid-submit.
  const handleClose = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (busy) return;
      setBusy(true);
      setError(null);
      setNameError(null);
      try {
        const res = await fetch("/api/worlds", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), tagline: tagline.trim(), tier }),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as CreateWorldErrorBody;
          const nameIssue =
            res.status === 400 ? data.issues?.find((issue) => issue.path === "name") : undefined;
          if (nameIssue) {
            setNameError(nameIssue.message);
            return;
          }
          throw new Error(data.error ?? "Create failed");
        }
        const data = (await res.json()) as { id: string };
        onCreated(data.id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Create failed");
      } finally {
        setBusy(false);
      }
    },
    [name, tagline, tier, busy, onCreated]
  );

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      closeOnOverlayClick={!busy}
      closeOnEscape={!busy}
      aria-labelledby="create-world-title"
      className={cn(pixelSurface, "rounded-none")}
    >
      <form onSubmit={handleSubmit} className="flex flex-col min-h-0">
        <DialogHeader className="flex-row items-center justify-between px-6 pt-6 pb-3 border-b-2 border-(--accent)/40">
          <DialogTitle
            id="create-world-title"
            className="text-[length:var(--typo-heading)] font-normal leading-normal text-(--accent) uppercase tracking-wider"
          >
            New World
          </DialogTitle>
          <button
            type="button"
            onClick={handleClose}
            disabled={busy}
            className="p-1 hover:bg-(--foreground-muted)/10 rounded-none disabled:opacity-50"
            aria-label="Close"
          >
            <Icon name="ui-x" size="sm" className="text-(--foreground-muted)" />
          </button>
        </DialogHeader>

        <DialogBody className="px-6 pt-4 pb-0">
          <div className="space-y-4">
            {error && (
              <Alert variant="error" density="compact">
                {error}
              </Alert>
            )}
            <Field label="Name" required error={nameError}>
              <input
                ref={nameInputRef}
                id="create-world-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={1}
                maxLength={100}
                disabled={busy}
                placeholder="e.g. The Ravensbridge Chronicles"
                className={cn(
                  "w-full px-2 py-1.5 bg-(--surface) border-2 border-(--foreground-muted)/30",
                  "font-pixel text-[length:var(--typo-body)] text-(--foreground)",
                  "rounded-none focus:outline-none focus:border-(--primary)/60",
                  "disabled:opacity-50"
                )}
              />
            </Field>

            <Field
              label={
                <>
                  Tagline <span className="opacity-50">(optional)</span>
                </>
              }
            >
              <input
                id="create-world-tagline"
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                maxLength={200}
                disabled={busy}
                placeholder="A one-line hook for the world"
                className={cn(
                  "w-full px-2 py-1.5 bg-(--surface) border-2 border-(--foreground-muted)/30",
                  "font-pixel text-[length:var(--typo-body)] text-(--foreground)",
                  "rounded-none focus:outline-none focus:border-(--primary)/60",
                  "disabled:opacity-50"
                )}
              />
            </Field>

            <Field label="Size" id="create-world-size">
              <div role="group" aria-label="Size" className="grid grid-cols-3 gap-2">
                {TIERS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTier(opt.value)}
                    disabled={busy}
                    className={cn(
                      "px-2 py-2 border-2 rounded-none text-left",
                      "font-pixel text-[length:var(--typo-body)]",
                      "disabled:opacity-50",
                      tier === opt.value
                        ? "border-(--primary) bg-(--primary)/10 text-(--primary)"
                        : "border-(--foreground-muted)/30 text-(--foreground-muted) hover:border-(--foreground-muted)/60"
                    )}
                  >
                    <span className="block uppercase">{opt.label}</span>
                    <span className="block text-[8px] opacity-70 mt-0.5">{opt.hint}</span>
                  </button>
                ))}
              </div>
            </Field>
          </div>
        </DialogBody>

        <DialogFooter className="mx-6 mt-5 px-0 pt-4 pb-6 border-t border-(--foreground-muted)/20">
          <PixelButton
            onClick={handleClose}
            type="button"
            disabled={busy}
            variant="pixel"
            className="px-4 py-1.5 font-pixel text-[10px]"
          >
            Cancel
          </PixelButton>
          <PixelButton
            type="submit"
            disabled={busy || name.trim().length === 0}
            variant="pixel"
            className="px-4 py-1.5 font-pixel text-[10px] bg-(--primary) text-(--primary-foreground)"
          >
            {busy ? "Creating..." : "Create World"}
          </PixelButton>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
