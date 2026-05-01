"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { DiceDisplay } from "@/components/game/DiceDisplay";
import { cn } from "@/lib/utils";

/**
 * Props for DiceRollCard component
 */
export interface DiceRollCardProps {
  /** Dice expression (e.g., "2d6+3") */
  expression: string;
  /** Individual roll results */
  rolls: number[];
  /** Final total */
  total: number;
  /** Critical result type */
  critical?: "success" | "failure" | null;
  /** Render status */
  status?: "complete" | "executing" | "inProgress";
  /** Additional CSS classes */
  className?: string;
}

/**
 * DiceRollCard - Rendered by GameEventFeed from WebSocket DICE_ROLLED events
 *
 * Displays a dice roll result with animation. Uses GlyphKit theming
 * and the existing DiceDisplay component.
 */
export function DiceRollCard({
  expression,
  rolls,
  total,
  critical,
  status = "complete",
  className,
}: DiceRollCardProps) {
  const isLoading = status === "executing" || status === "inProgress";

  return (
    <PixelMotion
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("my-2 inline-block", className)}
    >
      {isLoading ? (
        <div className="p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 border-2 border-[var(--accent)] border-t-transparent rounded-none animate-pixel-spin" />
            <span className="text-[length:var(--typo-heading)] font-pixel text-[var(--foreground-muted)]">
              Rolling {expression}...
            </span>
          </div>
        </div>
      ) : (
        <DiceDisplay
          expression={expression}
          rolls={rolls}
          total={total}
          critical={critical ?? undefined}
          animate
          variant="default"
        />
      )}
    </PixelMotion>
  );
}
