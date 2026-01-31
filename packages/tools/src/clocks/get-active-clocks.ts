/**
 * Get Active Clocks Tool (Shared)
 *
 * List all active situation clocks with their current status.
 */

import { z } from "zod";
import {
  defineSharedTool,
  type GameTime,
  gameTimeToMinutes,
  formatDuration,
} from "@rpg-mcp/types";

/**
 * Input schema for get_active_clocks
 */
export const GetActiveClocksInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
});

export type GetActiveClocksInput = z.infer<typeof GetActiveClocksInputSchema>;

/**
 * Output type for get_active_clocks
 */
export interface GetActiveClocksOutput {
  message: string;
  currentTime?: string;
  clocks: Array<{
    id: string;
    name: string;
    situationId: string;
    doom: string;
    startedAt: string;
    minutesSinceStart: number;
    timeSinceStart: string;
    currentStage: number;
    totalStages: number;
    currentStageName: string;
    stagesRemaining: number;
    paused: boolean;
  }>;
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
 * Get active clocks tool definition
 */
export const getActiveClocksTool = defineSharedTool({
  name: "get_active_clocks",
  description: "List all active situation clocks with their current status.",
  inputSchema: GetActiveClocksInputSchema,

  handler: async (input, ctx): Promise<GetActiveClocksOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.activeClocks || session.activeClocks.length === 0) {
      return {
        message: "No active clocks",
        clocks: [],
      };
    }

    const clocks = session.activeClocks.map((clock) => {
      const currentStageDef = clock.stages[clock.currentStage];
      const minutesSinceStart =
        gameTimeToMinutes(session.gameTime) -
        gameTimeToMinutes(clock.startedAt);

      return {
        id: clock.clockId,
        name: clock.name,
        situationId: clock.situationId,
        doom: clock.doom,
        startedAt: formatGameTime(clock.startedAt),
        minutesSinceStart,
        timeSinceStart: formatDuration(minutesSinceStart),
        currentStage: clock.currentStage + 1,
        totalStages: clock.totalStages,
        currentStageName: currentStageDef?.name || "Unknown",
        stagesRemaining: clock.totalStages - clock.currentStage - 1,
        paused: clock.paused,
      };
    });

    return {
      message: `${clocks.length} active clock(s)`,
      currentTime: formatGameTime(session.gameTime),
      clocks,
    };
  },
});
