"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
 * from `name` and rejects unsluggable inputs (pure emoji, etc.) — we
 * surface those errors verbatim from the response. On success the
 * caller navigates the user into the new world's browser to start
 * filling in entities.
 */
export function CreateWorldDialog({ open, onClose, onCreated }: CreateWorldDialogProps) {
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [tier, setTier] = useState<(typeof TIERS)[number]["value"]>("medium");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Reset on open + focus the name field.
  useEffect(() => {
    if (open) {
      setName("");
      setTagline("");
      setTier("medium");
      setError(null);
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
      try {
        const res = await fetch("/api/worlds", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), tagline: tagline.trim(), tier }),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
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
      trapFocus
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
            <div>
              <label
                htmlFor="create-world-name"
                className="block font-pixel text-[9px] uppercase text-(--foreground-muted) tracking-wider mb-1"
              >
                Name
              </label>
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
            </div>

            <div>
              <label
                htmlFor="create-world-tagline"
                className="block font-pixel text-[9px] uppercase text-(--foreground-muted) tracking-wider mb-1"
              >
                Tagline <span className="opacity-50">(optional)</span>
              </label>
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
            </div>

            <div>
              <span className="block font-pixel text-[9px] uppercase text-(--foreground-muted) tracking-wider mb-1">
                Size
              </span>
              <div className="grid grid-cols-3 gap-2">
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
            </div>
          </div>

          {error && (
            <div
              role="alert"
              aria-live="assertive"
              className="mt-4 p-2 bg-(--destructive)/10 border border-(--destructive)/30 rounded-none"
            >
              <p className="font-pixel text-[9px] text-(--destructive)">{error}</p>
            </div>
          )}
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
