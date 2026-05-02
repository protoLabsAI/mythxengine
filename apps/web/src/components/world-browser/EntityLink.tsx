"use client";

import { cn } from "@/lib/utils";
import type { EntityType } from "@/lib/world-entities";
import type { ManifestLookup } from "./useWorldManifest";

export interface EntityLinkProps {
  /** The entity id to render. Falls back to plain text when unresolved. */
  id: string;
  /** Display label override (defaults to the id itself). */
  label?: string;
  /** Manifest lookup from useWorldManifest. */
  lookup: ManifestLookup["lookup"];
  /** Called when the user clicks a resolved link. */
  onNavigate?: (target: { type: EntityType; id: string }) => void;
  /** Optional extra classes — applied to the wrapping element. */
  className?: string;
}

/**
 * Renders an entity-id reference as a clickable link when it resolves
 * against the world manifest, or plain text otherwise (a dangling ref —
 * may have been deleted, or the field was authored before the entity
 * existed). Always safe to use even when the manifest is still loading;
 * links degrade to plain text and become live as soon as `lookup` populates.
 *
 * Used inside specialized SourcebookPages (LocationPage's `npcs[]`,
 * NPCPage's `relationships{}`, etc.) so authors can navigate the pack
 * by following the same edges the GM uses at the table.
 */
export function EntityLink({ id, label, lookup, onNavigate, className }: EntityLinkProps) {
  const target = lookup(id);
  const text = label ?? id;

  if (!target || !onNavigate) {
    return (
      <span className={cn("font-mono text-(--foreground-muted)", className)} title={id}>
        {text}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onNavigate(target)}
      className={cn(
        "font-mono text-(--primary) underline decoration-dotted underline-offset-2",
        "hover:text-(--accent) hover:decoration-solid",
        "focus:outline-none focus:ring-1 focus:ring-(--primary)/40 rounded-none",
        className
      )}
      title={`${target.type.replace(/s$/, "")} → ${id}`}
    >
      {text}
    </button>
  );
}

export default EntityLink;
