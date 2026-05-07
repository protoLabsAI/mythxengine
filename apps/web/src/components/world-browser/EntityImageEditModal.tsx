"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { PixelDialog } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { EntityType } from "@/lib/world-entities";
import { isImageBearingType } from "./image-bearing-types";

// Zod schemas for the pending/promote endpoints. Validating at the
// boundary (per repo convention) so a malformed server payload fails
// loudly here rather than as a silent UI bug downstream.
const PendingPreviewResponseSchema = z.object({
  imageUrl: z.string().min(1),
  mediaId: z.string().min(1),
});
const PromoteResponseSchema = z.object({
  imageUrl: z.string().min(1),
  mediaId: z.string().min(1),
  role: z.string().min(1),
});
const ApiErrorSchema = z.object({ error: z.string().optional() });

/**
 * Pending preview state — what the server returned from a `?pending=true`
 * generate or upload. Held locally on the modal so the user can compare
 * with the canonical image before promoting (committing) or discarding.
 *
 * `imageUrl` carries a cache-buster suffix so re-generations land on
 * the same role tuple (filename collision is rare but possible) refresh
 * the <img>.
 */
interface PendingPreview {
  imageUrl: string;
  mediaId: string;
}

export interface EntityImageEditModalProps {
  open: boolean;
  onClose: () => void;
  worldId: string;
  entityType: EntityType;
  entityId: string;
  /** Display name for the modal header. Falls back to entityId if blank. */
  entityName?: string;
  /**
   * URL of the canonical image as the editor currently sees it.
   * Undefined means the entity has no image yet — the "Current" panel
   * shows an empty state.
   */
  currentImageUrl?: string;
  /**
   * Called after a successful promote so the parent can refresh the
   * entity (and pick up the new images.<role>.url). Receives the
   * promoted media's URL + id when known — callers that hold their
   * own local image state (eg. ArchetypePortrait) can adopt the URL
   * directly without re-fetching the entire entity.
   *
   * Not called on discard or plain close where nothing was committed.
   */
  onCommit?: (promoted?: { imageUrl: string; mediaId: string; role: string }) => void;
}

type BusyState = "generate" | "upload" | "promote" | "discard" | null;

/**
 * Modal-driven entity image editor. Generates and uploads land as
 * PENDING previews on the server (see PR #297) so the canonical image
 * stays visible in the editor until the user accepts.
 *
 * Flow:
 *   1. Open modal — shows current canonical image (left), empty preview
 *      pane (right) with Generate / Upload buttons
 *   2. User clicks Generate or Upload — POST with `?pending=true`,
 *      preview pane fills with the staged image
 *   3. User can Generate again / Upload again to replace the preview
 *      (server's saveAsPending sweeps the prior pending file)
 *   4. User clicks "Use This" — POST /entity-image/pending → promote.
 *      Server atomically swaps pending into canonical and sweeps the
 *      prior canonical file. Modal closes, parent re-fetches.
 *   5. User clicks "Discard" — DELETE /entity-image/pending → drops
 *      the preview, canonical untouched. Modal stays open.
 *   6. User closes the modal (X / backdrop / ESC) with an unaccepted
 *      preview — modal silently discards before closing so pending
 *      entries don't pile up across edit sessions.
 *
 * Renders nothing when `entityType` has no canonical image role
 * (encounters/conditions/situations/arcs).
 */
export function EntityImageEditModal({
  open,
  onClose,
  worldId,
  entityType,
  entityId,
  entityName,
  currentImageUrl,
  onCommit,
}: EntityImageEditModalProps) {
  const [pending, setPending] = useState<PendingPreview | null>(null);
  const [busy, setBusy] = useState<BusyState>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset local state every time the modal opens so we don't carry a
  // stale preview from a prior entity into a new edit session.
  useEffect(() => {
    if (open) {
      setPending(null);
      setError(null);
      setBusy(null);
    }
  }, [open, entityType, entityId]);

  // Stable ref to the latest close handler so the ESC-listener effect
  // can call into "current pending" semantics without re-binding the
  // window listener every render. Keeps the keydown subscription tied
  // to `open` only — the closure inside reads the freshest handler.
  const closeRef = useRef<() => void | Promise<void>>(() => onClose());

  // ESC key — mirror the SettingsOverlay pattern. PixelDialog already
  // supports backdrop close; keyboard close needs to go through the
  // same handleClose path so we silent-discard any unaccepted preview.
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") void closeRef.current();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open]);

  const qs = `type=${entityType}&entityId=${encodeURIComponent(entityId)}`;

  // Pull the human-readable error string out of a non-OK response,
  // falling back to a caller-supplied default. Tolerates non-JSON
  // bodies and missing `error` fields.
  async function readErrorMessage(res: Response, fallback: string): Promise<string> {
    const json = await res.json().catch(() => ({}));
    return ApiErrorSchema.safeParse(json).data?.error ?? fallback;
  }

  const handleGenerate = useCallback(async () => {
    setBusy("generate");
    setError(null);
    try {
      const res = await fetch(`/api/worlds/${worldId}/entity-image?${qs}&pending=true`, {
        method: "POST",
      });
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, "Generation failed"));
      }
      const data = PendingPreviewResponseSchema.parse(await res.json());
      // Cache-bust so re-generations on the same role tuple re-fetch
      // even if pixelgen hands back an identical filename.
      setPending({
        imageUrl: `${data.imageUrl}?t=${Date.now()}`,
        mediaId: data.mediaId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed");
    } finally {
      setBusy(null);
    }
  }, [worldId, qs]);

  const handleUploadFile = useCallback(
    async (file: File) => {
      setBusy("upload");
      setError(null);
      try {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch(`/api/worlds/${worldId}/entity-image/upload?${qs}&pending=true`, {
          method: "POST",
          body: formData,
        });
        if (!res.ok) {
          throw new Error(await readErrorMessage(res, "Upload failed"));
        }
        const data = PendingPreviewResponseSchema.parse(await res.json());
        setPending({
          imageUrl: `${data.imageUrl}?t=${Date.now()}`,
          mediaId: data.mediaId,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Upload failed");
      } finally {
        setBusy(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    },
    [worldId, qs]
  );

  const handlePromote = useCallback(async () => {
    if (!pending) return;
    setBusy("promote");
    setError(null);
    try {
      const res = await fetch(`/api/worlds/${worldId}/entity-image/pending?${qs}`, {
        method: "POST",
      });
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, "Approve failed"));
      }
      // Promote succeeded — pull the new canonical URL/id off the
      // response and pass it to onCommit. Callers that re-fetch the
      // whole entity ignore the arg; callers with local image state
      // can adopt the URL directly. Append a cache-buster so the
      // <img> swaps even if the canonical filename happens to match
      // the prior canonical (rare but possible on re-promote loops).
      const data = PromoteResponseSchema.safeParse(await res.json()).data;
      setPending(null);
      onCommit?.(
        data
          ? {
              imageUrl: `${data.imageUrl}?t=${Date.now()}`,
              mediaId: data.mediaId,
              role: data.role,
            }
          : undefined
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approve failed");
    } finally {
      setBusy(null);
    }
  }, [pending, worldId, qs, onCommit, onClose]);

  const handleDiscard = useCallback(async () => {
    if (!pending) return;
    setBusy("discard");
    setError(null);
    try {
      const res = await fetch(`/api/worlds/${worldId}/entity-image/pending?${qs}`, {
        method: "DELETE",
      });
      // 404 is fine — pending might already have been swept (eg. by a
      // canonical regen mid-modal). Treat as success.
      if (!res.ok && res.status !== 404) {
        throw new Error(await readErrorMessage(res, "Discard failed"));
      }
      setPending(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Discard failed");
    } finally {
      setBusy(null);
    }
  }, [pending, worldId, qs]);

  const handleClose = useCallback(async () => {
    // Don't allow close while a request is in flight — without this
    // gate, an ESC press during generate/upload would skip the silent
    // discard (pending is still null at that point) and leave the
    // staged file orphaned on the server.
    if (busy !== null) return;
    // Silent best-effort discard of any unaccepted preview before
    // closing. Don't surface errors here — the user is leaving and
    // a stale pending entry is recoverable on the next edit session
    // (saveAsPending sweeps prior pendings for the same role tuple).
    if (pending) {
      try {
        await fetch(`/api/worlds/${worldId}/entity-image/pending?${qs}`, { method: "DELETE" });
      } catch {
        // ignore
      }
    }
    onClose();
  }, [busy, pending, worldId, qs, onClose]);

  // Keep the ref pointed at the freshest handleClose so the ESC-key
  // effect (which only depends on `open`) always invokes the version
  // that sees the latest `pending` state.
  closeRef.current = handleClose;

  if (!isImageBearingType(entityType)) {
    // Defensive — callers should gate via isImageBearingType before
    // even rendering the modal trigger, but if they don't, render
    // nothing rather than a confused dialog with no actions.
    return null;
  }

  const displayName = entityName?.trim() || entityId;
  const actionsDisabled = busy !== null;

  return (
    <PixelDialog
      open={open}
      onClose={() => void handleClose()}
      variant="scale"
      showOverlay
      closeOnOverlayClick={false}
      className={cn("top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2", "w-full max-w-2xl mx-4")}
    >
      <div className="bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3 border-b-2 border-[var(--foreground-muted)]/30 flex items-center justify-between">
          <h2 className="font-pixel text-[length:var(--typo-heading)] uppercase tracking-wider text-[var(--foreground)] truncate">
            Edit Image — {displayName}
          </h2>
          <button
            onClick={() => void handleClose()}
            disabled={actionsDisabled}
            aria-label="Close"
            className={cn(
              "p-1 rounded-none text-[var(--foreground-muted)]",
              "hover:text-[var(--foreground)] hover:bg-[var(--primary)]/10",
              "disabled:opacity-50 disabled:cursor-not-allowed"
            )}
          >
            <Icon name="ui-close" size="xs" />
          </button>
        </div>

        {/* Body — current vs preview side-by-side */}
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <ImagePane
            label="Current"
            imageUrl={currentImageUrl}
            emptyHint="No image yet"
            altText={`${displayName} (current)`}
          />
          <ImagePane
            label="Preview"
            imageUrl={pending?.imageUrl}
            emptyHint="Generate or upload to preview"
            altText={`${displayName} (preview)`}
            busy={busy === "generate" || busy === "upload"}
          />
        </div>

        {/* Action row — generate / upload */}
        <div className="px-4 pb-2 flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleGenerate()}
            disabled={actionsDisabled}
            pixelFont
          >
            <Icon name="ui-refresh" size="xs" className="mr-1" />
            {busy === "generate" ? "Generating..." : pending ? "Regenerate" : "Generate"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={actionsDisabled}
            pixelFont
          >
            <Icon name="ui-upload" size="xs" className="mr-1" />
            {busy === "upload" ? "Uploading..." : "Upload"}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadFile(f);
            }}
          />
          {error && (
            <span
              role="alert"
              className="ml-auto font-pixel text-[10px] text-[var(--destructive)] flex items-center gap-1"
              title={error}
            >
              <Icon name="ui-warning" size="xs" />
              <span className="max-w-[240px] truncate">{error}</span>
            </span>
          )}
        </div>

        {/* Footer — discard / cancel / promote */}
        <div className="px-4 py-3 border-t-2 border-[var(--foreground-muted)]/30 flex items-center justify-between bg-[var(--background)]/50">
          <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] font-pixel">
            {pending ? "Preview ready — accept to replace current" : "ESC to close"}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleDiscard()}
              disabled={actionsDisabled || !pending}
              pixelFont
            >
              <Icon name="ui-trash" size="xs" className="mr-1" />
              {busy === "discard" ? "Discarding..." : "Discard"}
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={() => void handlePromote()}
              disabled={actionsDisabled || !pending}
              pixelFont
            >
              <Icon name="ui-check" size="xs" className="mr-1" />
              {busy === "promote" ? "Approving..." : "Use This"}
            </Button>
          </div>
        </div>
      </div>
    </PixelDialog>
  );
}

// ─── Image pane ──────────────────────────────────────────────────────────────

interface ImagePaneProps {
  label: string;
  imageUrl?: string;
  emptyHint: string;
  altText: string;
  busy?: boolean;
}

/**
 * Shared "labelled image well" used for both the Current and Preview
 * panels. Keeps the two visually consistent so the user reads the
 * comparison rather than the chrome around it.
 */
function ImagePane({ label, imageUrl, emptyHint, altText, busy = false }: ImagePaneProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className="font-pixel text-[10px] uppercase tracking-wider text-[var(--foreground-muted)]">
        {label}
      </div>
      <div
        className={cn(
          "relative aspect-square w-full overflow-hidden",
          "border-2 border-[var(--foreground-muted)]/30 bg-[var(--surface-elevated)]"
        )}
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={altText}
            className="w-full h-full object-cover"
            style={{ imageRendering: "pixelated" }}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="font-pixel text-[10px] text-[var(--foreground-muted)]/70 text-center px-2">
              {emptyHint}
            </span>
          </div>
        )}
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center bg-[var(--background)]/80">
            <div className="w-6 h-6 border-2 border-[var(--primary)] border-t-transparent animate-pixel-spin" />
          </div>
        )}
      </div>
    </div>
  );
}

export default EntityImageEditModal;
