"use client";

import { useState, useRef, useCallback } from "react";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import type { EntityType } from "@/lib/world-entities";

/**
 * Entity types that have a canonical image role. Mirror of the
 * server-side ENTITY_IMAGE_CONFIG keys — kept as a UI-side const to
 * avoid a roundtrip on every render. If this list and the server
 * config drift, the server will reject with a 400 + curated `supported`
 * list and we surface the error to the user, so it's a defensive UX
 * fallback rather than a strict contract.
 */
const IMAGE_BEARING_TYPES = new Set<EntityType>([
  "archetypes",
  "npcs",
  "monsters",
  "locations",
  "items",
  "factions",
]);

export function isImageBearingType(type: EntityType): boolean {
  return IMAGE_BEARING_TYPES.has(type);
}

export interface EntityImageActionsProps {
  worldId: string;
  entityType: EntityType;
  entityId: string;
  /** Called after a successful generate or upload so the parent can refresh. */
  onImageChanged: () => void;
}

/**
 * Compact action surface for setting an entity's image.
 *
 * Renders a single "Image" button. Clicking it expands an inline strip
 * with two options: "Generate" (calls pixelgen via /entity-image) and
 * "Upload" (multipart POST to /entity-image/upload). The dropdown is
 * inline rather than a portal so it doesn't fight z-index with the
 * sourcebook page or modal layer.
 *
 * Errors surface as a one-line message under the buttons. The parent
 * is notified via onImageChanged on success so it can re-fetch the
 * entity (and pick up the new images.<role>.url).
 */
export function EntityImageActions({
  worldId,
  entityType,
  entityId,
  onImageChanged,
}: EntityImageActionsProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"generate" | "upload" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleGenerate = useCallback(async () => {
    setBusy("generate");
    setError(null);
    try {
      const res = await fetch(
        `/api/worlds/${worldId}/entity-image?type=${entityType}&entityId=${encodeURIComponent(entityId)}`,
        { method: "POST" }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error ?? "Generation failed");
      }
      onImageChanged();
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed");
    } finally {
      setBusy(null);
    }
  }, [worldId, entityType, entityId, onImageChanged]);

  const handleUploadFile = useCallback(
    async (file: File) => {
      setBusy("upload");
      setError(null);
      try {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch(
          `/api/worlds/${worldId}/entity-image/upload?type=${entityType}&entityId=${encodeURIComponent(entityId)}`,
          { method: "POST", body: formData }
        );
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error((body as { error?: string }).error ?? "Upload failed");
        }
        onImageChanged();
        setOpen(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Upload failed");
      } finally {
        setBusy(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    },
    [worldId, entityType, entityId, onImageChanged]
  );

  if (!isImageBearingType(entityType)) {
    // No canonical image role for this type — render nothing rather
    // than a disabled button that begs explanation.
    return null;
  }

  if (open) {
    return (
      <div className="flex items-center gap-1">
        <span className="font-pixel text-[8px] text-(--foreground-muted) px-1">Image:</span>
        <button
          onClick={handleGenerate}
          disabled={busy !== null}
          className={cn(
            "px-2 py-1 font-pixel text-[8px] rounded-none",
            "text-(--primary) hover:bg-(--primary)/10",
            "disabled:opacity-50 disabled:cursor-not-allowed"
          )}
          title="Generate via pixelgen"
        >
          {busy === "generate" ? "..." : "Generate"}
        </button>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={busy !== null}
          className={cn(
            "px-2 py-1 font-pixel text-[8px] rounded-none",
            "text-(--primary) hover:bg-(--primary)/10",
            "disabled:opacity-50 disabled:cursor-not-allowed"
          )}
          title="Upload PNG/JPEG/WebP"
        >
          {busy === "upload" ? "..." : "Upload"}
        </button>
        <button
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          disabled={busy !== null}
          className="px-2 py-1 font-pixel text-[8px] text-(--foreground-muted) hover:bg-(--primary)/10 rounded-none disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Cancel
        </button>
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
            className="font-pixel text-[8px] text-(--destructive) max-w-[200px] truncate"
            title={error}
          >
            {error}
          </span>
        )}
      </div>
    );
  }

  return (
    <button
      onClick={() => setOpen(true)}
      className="flex items-center gap-1 px-2 py-1 font-pixel text-[8px] text-(--foreground-muted) hover:text-(--foreground) hover:bg-(--primary)/10 rounded-none"
      title="Generate or upload entity image"
    >
      <Icon name="ui-upload" size="xs" />
      <span className="hidden sm:inline">Image</span>
    </button>
  );
}

export default EntityImageActions;
