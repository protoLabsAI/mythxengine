"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";

export interface WorldCardActionsProps {
  worldId: string;
  worldName: string;
  /** Called after a successful Duplicate or Delete so the parent can refetch. */
  onMutated: () => void;
}

/**
 * Per-card action menu (⋮ → Duplicate / Delete) for the worlds grid.
 *
 * Wired to the world-pack-level CRUD endpoints from PR #277:
 *   - POST /api/worlds/[worldId]/duplicate
 *   - DELETE /api/worlds/[worldId][?cascade=true]
 *
 * Click handlers stopPropagation so the wrapping <Link> doesn't navigate
 * to /world/[id] when the user hits an action button.
 *
 * Delete UX:
 *   - First click on Delete fires the API. If the pack has sessions,
 *     server returns 409 with a session preview and the menu switches
 *     to "Delete pack + N sessions?" — second click adds ?cascade=true.
 *   - The session preview text comes from the 409 body (`sessionCount`)
 *     so the user sees the real total, not a guess.
 */
export function WorldCardActions({ worldId, worldName, onMutated }: WorldCardActionsProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingCascade, setPendingCascade] = useState<{ count: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Click-outside to close.
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setPendingCascade(null);
        setError(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const stop = useCallback((e: React.MouseEvent | React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDuplicate = useCallback(
    async (e: React.MouseEvent) => {
      stop(e);
      if (busy) return;
      setBusy(true);
      setError(null);
      try {
        const res = await fetch(`/api/worlds/${worldId}/duplicate`, { method: "POST" });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error((data as Record<string, string>).error ?? "Duplicate failed");
        }
        onMutated();
        setOpen(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Duplicate failed");
      } finally {
        setBusy(false);
      }
    },
    [worldId, busy, onMutated, stop]
  );

  const handleDelete = useCallback(
    async (e: React.MouseEvent, cascade: boolean) => {
      stop(e);
      if (busy) return;
      setBusy(true);
      setError(null);
      try {
        const res = await fetch(`/api/worlds/${worldId}${cascade ? "?cascade=true" : ""}`, {
          method: "DELETE",
        });
        if (res.status === 409) {
          const data = (await res.json()) as { sessionCount?: number };
          // Switch to cascade-confirm UX. Second click on Delete will
          // pass cascade=true and remove the pack + its sessions.
          setPendingCascade({ count: data.sessionCount ?? 0 });
          return;
        }
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error((data as Record<string, string>).error ?? "Delete failed");
        }
        onMutated();
        setOpen(false);
        setPendingCascade(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Delete failed");
      } finally {
        setBusy(false);
      }
    },
    [worldId, busy, onMutated, stop]
  );

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={(e) => {
          stop(e);
          setOpen((v) => !v);
        }}
        title="World actions"
        aria-label={`Actions for ${worldName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "p-1 rounded-none border border-(--foreground-muted)/30",
          "bg-(--surface)/90 backdrop-blur-sm",
          "text-(--foreground-muted) hover:text-(--foreground) hover:bg-(--primary)/10",
          "transition-none"
        )}
      >
        <Icon name="ui-more-vertical" size="xs" />
      </button>

      {open && (
        <div
          role="menu"
          className={cn(
            "absolute top-full right-0 mt-1 min-w-[180px]",
            "bg-(--surface) border-2 border-(--foreground-muted)/30",
            "shadow-lg z-20"
          )}
          onClick={stop}
        >
          {error && (
            <p
              role="alert"
              className="px-3 py-2 font-pixel text-[8px] text-(--destructive) border-b border-(--destructive)/30"
            >
              {error}
            </p>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={handleDuplicate}
            disabled={busy || !!pendingCascade}
            className={cn(
              "w-full flex items-center gap-2 px-3 py-2",
              "font-pixel text-[9px] text-(--foreground) text-left",
              "hover:bg-(--primary)/10 disabled:opacity-50 disabled:cursor-not-allowed"
            )}
          >
            <Icon name="ui-copy" size="xs" />
            Duplicate
          </button>

          {pendingCascade ? (
            <>
              <p className="px-3 py-2 font-pixel text-[8px] text-(--destructive) border-t border-(--foreground-muted)/20">
                Has {pendingCascade.count} session{pendingCascade.count === 1 ? "" : "s"}
              </p>
              <button
                type="button"
                role="menuitem"
                onClick={(e) => handleDelete(e, true)}
                disabled={busy}
                className={cn(
                  "w-full flex items-center gap-2 px-3 py-2",
                  "font-pixel text-[9px] text-white bg-(--destructive)",
                  "hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                )}
              >
                <Icon name="ui-x" size="xs" />
                Delete pack + sessions
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={(e) => {
                  stop(e);
                  setPendingCascade(null);
                }}
                disabled={busy}
                className={cn(
                  "w-full flex items-center gap-2 px-3 py-2",
                  "font-pixel text-[9px] text-(--foreground-muted)",
                  "hover:bg-(--foreground-muted)/10"
                )}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              role="menuitem"
              onClick={(e) => handleDelete(e, false)}
              disabled={busy}
              className={cn(
                "w-full flex items-center gap-2 px-3 py-2 border-t border-(--foreground-muted)/20",
                "font-pixel text-[9px] text-(--destructive) text-left",
                "hover:bg-(--destructive)/10 disabled:opacity-50 disabled:cursor-not-allowed"
              )}
            >
              <Icon name="ui-x" size="xs" />
              Delete
            </button>
          )}
        </div>
      )}
    </div>
  );
}
