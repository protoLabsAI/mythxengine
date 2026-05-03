"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";

/**
 * Props for RelationshipChangeCard component
 */
export interface RelationshipChangeCardProps {
  /** Name of the NPC the relationship is with */
  npcName: string;
  /** Brief description of the interaction (eg. "shared a drink", "lied about the cargo") */
  interaction: string;
  /** Reputation impact (positive / neutral / negative) */
  impact: string;
  /** Attitude shift, when the impact crossed a level threshold. Null when attitude didn't change */
  attitudeChange?: {
    from: string;
    to: string;
    summary: string;
  } | null;
  /** Current attitude after the interaction */
  currentAttitude?: {
    level: string;
    summary: string;
  };
  /** Total interactions in the relationship's history */
  totalInteractions?: number;
  /** Render status */
  status?: "complete" | "executing" | "inProgress";
  className?: string;
}

const ATTITUDE_TONE: Record<string, string> = {
  hostile: "text-(--destructive) border-(--destructive)/50",
  unfriendly: "text-(--destructive) border-(--destructive)/40",
  neutral: "text-(--foreground-muted) border-(--foreground-muted)/40",
  friendly: "text-(--success) border-(--success)/40",
  helpful: "text-(--success) border-(--success)/50",
  loyal: "text-(--success) border-(--success)/60",
};

function attitudeTone(level: string | undefined): string {
  if (!level) return ATTITUDE_TONE.neutral;
  return ATTITUDE_TONE[level.toLowerCase()] ?? ATTITUDE_TONE.neutral;
}

/**
 * RelationshipChangeCard - Auto-rendered from update_relationship
 * server tool output.
 *
 * Surfaces NPC reputation shifts inline. The card emphasizes attitude
 * THRESHOLD changes (neutral → friendly) over individual impact ticks
 * since those are the moments players actually feel a relationship
 * arc bend.
 */
export function RelationshipChangeCard({
  npcName,
  interaction,
  impact,
  attitudeChange,
  currentAttitude,
  totalInteractions,
  status = "complete",
  className,
}: RelationshipChangeCardProps) {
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
            Updating relationship...
          </span>
        </div>
      </PixelMotion>
    );
  }

  // Border color reflects the resulting attitude (or destructive when
  // no threshold was crossed but the impact was negative).
  const tone = attitudeTone(attitudeChange?.to ?? currentAttitude?.level);

  return (
    <PixelMotion
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn("my-2 p-4 rounded-none border-2 bg-(--surface)", tone, className)}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Icon name="ui-user" size="xs" />
          <span className="text-[length:var(--typo-heading)] font-pixel">{npcName}</span>
        </div>
        <span className="text-[length:var(--typo-secondary)] font-pixel uppercase tracking-wider">
          {impact}
        </span>
      </div>

      <p className="text-[length:var(--typo-body)] text-(--foreground) italic mb-2">
        {interaction}
      </p>

      {attitudeChange && (
        <div className="flex items-center gap-2 mt-2 pt-2 border-t border-current/20 text-[length:var(--typo-body)] font-pixel">
          <span className="text-(--foreground-muted)">{attitudeChange.from}</span>
          <Icon name="ui-arrow-right" size="xs" />
          <span className="text-(--foreground)">{attitudeChange.to}</span>
          <span className="text-(--foreground-muted) italic ml-auto truncate max-w-[60%]">
            {attitudeChange.summary}
          </span>
        </div>
      )}

      {!attitudeChange && currentAttitude && (
        <div className="text-[length:var(--typo-secondary)] font-pixel text-(--foreground-muted) mt-2 pt-2 border-t border-current/20">
          Attitude: <span className="text-(--foreground)">{currentAttitude.level}</span> ·{" "}
          {currentAttitude.summary}
          {totalInteractions !== undefined && (
            <span className="float-right">
              {totalInteractions} interaction{totalInteractions === 1 ? "" : "s"}
            </span>
          )}
        </div>
      )}
    </PixelMotion>
  );
}
