/**
 * Check Clock Triggers Tool (Shared)
 *
 * Check if any time-based clock stages have triggered based on current game time.
 */

import { z } from "zod";
import {
  defineSharedTool,
  type GameTime,
  gameTimeToMinutes,
  formatDuration,
} from "@rpg-mcp/types";

/**
 * Input schema for check_clock_triggers
 */
export const CheckClockTriggersInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
});

export type CheckClockTriggersInput = z.infer<
  typeof CheckClockTriggersInputSchema
>;

/**
 * Output type for check_clock_triggers
 */
export interface CheckClockTriggersOutput {
  message: string;
  currentTime: string;
  triggered: Array<{
    clockId: string;
    clockName: string;
    stage: number;
    stageName: string;
    stageDescription: string;
  }>;
  approaching: Array<{
    clockId: string;
    clockName: string;
    nextStage: number;
    nextStageName: string;
    minutesUntilTrigger: number;
    timeUntilTrigger: string;
  }>;
  hint?: string;
}

/**
 * Format game time as human-readable string
 */
function formatGameTime(time: GameTime): string {
  const hour12 = time.hour % 12 || 12;
  const ampm = time.hour < 12 ? "AM" : "PM";
  const min = time.minute.toString().padStart(2, "0");
  return `Day ${time.day}, ${hour12}:${min} ${ampm}`;
}

/**
 * Check clock triggers tool definition
 */
export const checkClockTriggersTool = defineSharedTool({
  name: "check_clock_triggers",
  description:
    "Check if any time-based clock stages have triggered based on current game time.",
  inputSchema: CheckClockTriggersInputSchema,

  handler: async (input, ctx): Promise<CheckClockTriggersOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.activeClocks || session.activeClocks.length === 0) {
      return {
        message: "No active clocks",
        currentTime: formatGameTime(session.gameTime),
        triggered: [],
        approaching: [],
      };
    }

    const currentMinutes = gameTimeToMinutes(session.gameTime);
    const triggered: CheckClockTriggersOutput["triggered"] = [];
    const approaching: CheckClockTriggersOutput["approaching"] = [];

    for (const clock of session.activeClocks) {
      if (clock.paused) continue;

      const startMinutes = gameTimeToMinutes(clock.startedAt);
      const elapsedMinutes = currentMinutes - startMinutes;

      // Check stages beyond current
      for (let i = clock.currentStage + 1; i < clock.stages.length; i++) {
        const stage = clock.stages[i];
        const trigger = stage.trigger as {
          type: string;
          minutesFromStart?: number;
        };

        if (
          trigger.type === "time" &&
          trigger.minutesFromStart !== undefined
        ) {
          const minutesUntilTrigger =
            trigger.minutesFromStart - elapsedMinutes;

          if (minutesUntilTrigger <= 0) {
            // This stage has triggered!
            triggered.push({
              clockId: clock.clockId,
              clockName: clock.name,
              stage: i + 1,
              stageName: stage.name,
              stageDescription: stage.description,
            });
          } else if (minutesUntilTrigger <= 60) {
            // Approaching within 1 hour
            approaching.push({
              clockId: clock.clockId,
              clockName: clock.name,
              nextStage: i + 1,
              nextStageName: stage.name,
              minutesUntilTrigger,
              timeUntilTrigger: formatDuration(minutesUntilTrigger),
            });
          }
          // Only check the next time-based stage
          break;
        }
      }
    }

    return {
      message:
        triggered.length > 0
          ? `${triggered.length} clock stage(s) have triggered!`
          : "No clock triggers at current time",
      currentTime: formatGameTime(session.gameTime),
      triggered,
      approaching,
      hint:
        triggered.length > 0
          ? "Use tick_clock to advance these clocks and apply consequences"
          : undefined,
    };
  },
});
