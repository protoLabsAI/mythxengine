"use client";

import { PixelWindow } from "@/components/fantasy";
import { OutcomeBadge, DiceDisplay } from "@/components/game";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import type { RollContent } from "./types";

export interface RollStageProps {
  /** Roll content */
  content: RollContent;
  /** Additional CSS classes */
  className?: string;
}

/**
 * RollStage - Dice roll outcome display
 *
 * Shows dice roll results with expression, individual dice, total,
 * and outcome badge. Uses step-based animation for dramatic reveal.
 *
 * @example
 * ```tsx
 * <RollStage
 *   content={{
 *     expression: "2d6+3",
 *     rolls: [4, 5],
 *     total: 12,
 *     outcome: "success",
 *     context: "Attack roll vs. Goblin"
 *   }}
 * />
 * ```
 */
export function RollStage({ content, className }: RollStageProps) {
  const { expression, rolls, total, outcome, context } = content;

  return (
    <div className={cn("flex-1 flex items-center justify-center p-4", className)}>
      <PixelMotion
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        steps={4}
        duration="fast"
      >
        <PixelWindow variant="ornate" className="min-w-[280px]">
          <div className="text-center space-y-4">
            {/* Context */}
            {context && (
              <p
                className="font-pixel text-[10px]"
                style={{ color: "var(--foreground-muted)" }}
              >
                {context}
              </p>
            )}

            {/* Dice expression */}
            <div
              className="font-pixel text-xs"
              style={{ color: "var(--foreground)" }}
            >
              {expression}
            </div>

            {/* Individual dice results */}
            <div className="flex justify-center gap-2">
              <DiceDisplay
                expression={expression}
                rolls={rolls}
                total={total}
              />
            </div>

            {/* Total */}
            <PixelMotion
              initial={{ scale: 1 }}
              animate={{ scale: [1, 1.1, 1] }}
              transition={{ delay: 0.3, duration: 0.3 }}
            >
              <div
                className="font-pixel text-lg"
                style={{ color: "var(--accent)" }}
              >
                {total}
              </div>
            </PixelMotion>

            {/* Outcome badge */}
            <PixelMotion
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5 }}
            >
              <div className="flex justify-center">
                <OutcomeBadge outcome={outcome} variant="large" />
              </div>
            </PixelMotion>
          </div>
        </PixelWindow>
      </PixelMotion>
    </div>
  );
}

export default RollStage;
