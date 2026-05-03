"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";

/**
 * Props for LeadRevealCard component
 */
export interface LeadRevealCardProps {
  /** What the lead reveals */
  information: string;
  /** Name of the situation/mystery the lead points toward */
  targetSituationName: string;
  /** How the player discovered it (e.g. "investigated the body", "asked the bartender") */
  discoveryMethod?: string;
  /** Game-time stamp the discovery was made at */
  discoveredAt?: string;
  /** Total leads discovered so far in this session */
  totalDiscovered?: number;
  /** Render status */
  status?: "complete" | "executing" | "inProgress";
  className?: string;
}

/**
 * LeadRevealCard - Auto-rendered from reveal_lead server tool output.
 *
 * Surfaces a discovered clue inline in the chat so the player can
 * see what they just learned and how it connects to a tracked
 * situation. Previously these reveals only appeared post-hoc in the
 * GameLogDrawer, easy to miss in mid-conversation.
 */
export function LeadRevealCard({
  information,
  targetSituationName,
  discoveryMethod,
  discoveredAt,
  totalDiscovered,
  status = "complete",
  className,
}: LeadRevealCardProps) {
  const isLoading = status === "executing" || status === "inProgress";

  if (isLoading) {
    return (
      <PixelMotion
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "my-2 p-4 bg-(--surface) border-2 border-(--foreground-muted)/30 rounded-none",
          className
        )}
      >
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 border-2 border-(--accent) border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[length:var(--typo-heading)] font-pixel text-(--foreground-muted)">
            Revealing lead...
          </span>
        </div>
      </PixelMotion>
    );
  }

  return (
    <PixelMotion
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "my-2 p-4 rounded-none border-2 bg-(--surface)",
        // Yellow-gold border — matches the "you found a clue!" feeling
        "border-(--accent)/60",
        className
      )}
    >
      <div className="flex items-center gap-2 mb-2">
        <Icon name="ui-search" size="xs" className="text-(--accent)" />
        <span className="text-[length:var(--typo-heading)] font-pixel uppercase tracking-wider text-(--accent)">
          Lead Discovered
        </span>
      </div>

      <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed mb-3">
        {information}
      </p>

      <div className="flex items-center justify-between text-[length:var(--typo-secondary)] font-pixel text-(--foreground-muted) gap-2 flex-wrap">
        <span>
          → <span className="text-(--accent)">{targetSituationName}</span>
        </span>
        {discoveryMethod && (
          <span className="italic truncate max-w-[60%]">via {discoveryMethod}</span>
        )}
      </div>

      {(discoveredAt || totalDiscovered !== undefined) && (
        <div className="flex items-center justify-between mt-2 pt-2 border-t border-(--foreground-muted)/20 text-[length:var(--typo-secondary)] font-pixel text-(--foreground-muted)/70">
          {discoveredAt && <span>{discoveredAt}</span>}
          {totalDiscovered !== undefined && <span>{totalDiscovered} leads found</span>}
        </div>
      )}
    </PixelMotion>
  );
}
