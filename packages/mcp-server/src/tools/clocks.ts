/**
 * Situation Clock Runtime Tools
 *
 * Tools for managing situation clocks during gameplay.
 * Clocks track what happens if PCs don't intervene in a situation.
 */

import { z } from "zod";
import type { MCPToolEntry, GameTime, ActiveClock } from "@rpg-mcp/types";
import {
  gameTimeToMinutes,
  formatDuration,
} from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";

// Input schemas
const StartClockInput = z.object({
  sessionId: z.string(),
  situationId: z.string(),
  clockId: z.string().optional().describe("Optional clock ID if situation has multiple clocks"),
});

const TickClockInput = z.object({
  sessionId: z.string(),
  clockId: z.string(),
});

const GetActiveClocksInput = z.object({
  sessionId: z.string(),
});

const PauseClockInput = z.object({
  sessionId: z.string(),
  clockId: z.string(),
});

const CheckClockTriggersInput = z.object({
  sessionId: z.string(),
});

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
 * Get situation from generated content
 */
function getSituation(session: { generation?: { generatedContent: { situations: unknown[] } } }, situationId: string): {
  id: string;
  name: string;
  clock?: {
    id: string;
    name: string;
    doom: string;
    stages: Array<{
      id: string;
      name: string;
      description: string;
      trigger: unknown;
      consequences: unknown;
      reversible: boolean;
    }>;
    currentStage: number | null;
    startedAt: GameTime | null;
    paused: boolean;
  };
} | null {
  if (!session.generation?.generatedContent?.situations) {
    return null;
  }
  const situations = session.generation.generatedContent.situations as Array<{
    id: string;
    name: string;
    clock?: {
      id: string;
      name: string;
      doom: string;
      stages: Array<{
        id: string;
        name: string;
        description: string;
        trigger: unknown;
        consequences: unknown;
        reversible: boolean;
      }>;
      currentStage: number | null;
      startedAt: GameTime | null;
      paused: boolean;
    };
  }>;
  return situations.find(s => s.id === situationId) || null;
}

/**
 * start_situation_clock tool
 */
export const startClockTool: MCPToolEntry = {
  name: "start_situation_clock",
  description: "Start a situation clock. The clock tracks what happens if PCs don't intervene.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      situationId: { type: "string", description: "Situation ID containing the clock" },
      clockId: { type: "string", description: "Optional clock ID if situation has multiple clocks" },
    },
    required: ["sessionId", "situationId"],
  },
  handler: async (args: unknown) => {
    const input = StartClockInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Find the situation
    const situation = getSituation(session, input.situationId);
    if (!situation) {
      throw new Error(`Situation not found: ${input.situationId}`);
    }

    if (!situation.clock) {
      throw new Error(`Situation '${situation.name}' has no clock defined`);
    }

    const clock = situation.clock;

    // Check if clock ID matches (if provided)
    if (input.clockId && clock.id !== input.clockId) {
      throw new Error(`Clock ID mismatch: expected '${input.clockId}', found '${clock.id}'`);
    }

    // Initialize activeClocks if needed
    if (!session.activeClocks) {
      session.activeClocks = [];
    }

    // Check if clock is already active
    const existingClock = session.activeClocks.find(c => c.clockId === clock.id);
    if (existingClock) {
      throw new Error(`Clock '${clock.name}' is already active`);
    }

    // Create active clock
    const activeClock: ActiveClock = {
      clockId: clock.id,
      situationId: input.situationId,
      name: clock.name,
      doom: clock.doom,
      currentStage: 0,
      startedAt: { ...session.gameTime },
      paused: false,
      totalStages: clock.stages.length,
      stages: clock.stages,
    };

    session.activeClocks.push(activeClock);
    await sessionManager.save(session);

    const firstStage = clock.stages[0];

    return {
      message: `Clock '${clock.name}' started`,
      clock: {
        id: clock.id,
        name: clock.name,
        doom: clock.doom,
        startedAt: formatGameTime(session.gameTime),
        currentStage: 0,
        currentStageName: firstStage?.name || "Unknown",
        totalStages: clock.stages.length,
        paused: false,
      },
      warning: `The clock is now ticking toward: ${clock.doom}`,
    };
  },
};

/**
 * tick_clock tool
 */
export const tickClockTool: MCPToolEntry = {
  name: "tick_clock",
  description: "Manually advance a clock to its next stage. Use for event-based triggers or GM override.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      clockId: { type: "string", description: "Clock ID to advance" },
    },
    required: ["sessionId", "clockId"],
  },
  handler: async (args: unknown) => {
    const input = TickClockInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.activeClocks) {
      throw new Error("No active clocks in session");
    }

    const clockIndex = session.activeClocks.findIndex(c => c.clockId === input.clockId);
    if (clockIndex === -1) {
      throw new Error(`Clock not found: ${input.clockId}`);
    }

    const clock = session.activeClocks[clockIndex];

    if (clock.paused) {
      throw new Error(`Clock '${clock.name}' is paused`);
    }

    const previousStage = clock.currentStage;
    const previousStageDef = clock.stages[previousStage];

    // Check if already at final stage
    if (clock.currentStage >= clock.totalStages - 1) {
      // Clock has reached doom
      const finalStage = clock.stages[clock.totalStages - 1];

      // Apply consequences
      const consequences = finalStage.consequences as {
        setFlags?: string[];
        narrative?: string;
      };

      if (consequences.setFlags) {
        for (const flag of consequences.setFlags) {
          if (!session.flags.includes(flag)) {
            session.flags.push(flag);
          }
        }
      }

      // Remove clock from active list
      session.activeClocks.splice(clockIndex, 1);
      await sessionManager.save(session);

      return {
        message: `DOOM: Clock '${clock.name}' has reached its conclusion!`,
        doom: clock.doom,
        finalStage: {
          name: finalStage.name,
          description: finalStage.description,
          narrative: consequences.narrative,
        },
        flagsSet: consequences.setFlags || [],
        clockRemoved: true,
      };
    }

    // Advance to next stage
    clock.currentStage++;
    const newStage = clock.stages[clock.currentStage];

    // Apply consequences of the new stage
    const consequences = newStage.consequences as {
      setFlags?: string[];
      removeFlags?: string[];
      narrative?: string;
    };

    if (consequences.setFlags) {
      for (const flag of consequences.setFlags) {
        if (!session.flags.includes(flag)) {
          session.flags.push(flag);
        }
      }
    }

    if (consequences.removeFlags) {
      session.flags = session.flags.filter(f => !consequences.removeFlags!.includes(f));
    }

    await sessionManager.save(session);

    return {
      message: `Clock '${clock.name}' advanced to stage ${clock.currentStage + 1}/${clock.totalStages}`,
      previousStage: {
        index: previousStage,
        name: previousStageDef.name,
      },
      currentStage: {
        index: clock.currentStage,
        name: newStage.name,
        description: newStage.description,
        narrative: consequences.narrative,
      },
      stagesRemaining: clock.totalStages - clock.currentStage - 1,
      doom: clock.doom,
      flagsSet: consequences.setFlags || [],
    };
  },
};

/**
 * get_active_clocks tool
 */
export const getActiveClocksTool: MCPToolEntry = {
  name: "get_active_clocks",
  description: "List all active situation clocks with their current status.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GetActiveClocksInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.activeClocks || session.activeClocks.length === 0) {
      return {
        message: "No active clocks",
        clocks: [],
      };
    }

    const clocks = session.activeClocks.map(clock => {
      const currentStageDef = clock.stages[clock.currentStage];
      const minutesSinceStart = gameTimeToMinutes(session.gameTime) - gameTimeToMinutes(clock.startedAt);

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
};

/**
 * pause_clock tool
 */
export const pauseClockTool: MCPToolEntry = {
  name: "pause_clock",
  description: "Pause an active clock. Time-based triggers will not fire while paused.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      clockId: { type: "string", description: "Clock ID to pause" },
    },
    required: ["sessionId", "clockId"],
  },
  handler: async (args: unknown) => {
    const input = PauseClockInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.activeClocks) {
      throw new Error("No active clocks in session");
    }

    const clock = session.activeClocks.find(c => c.clockId === input.clockId);
    if (!clock) {
      throw new Error(`Clock not found: ${input.clockId}`);
    }

    clock.paused = true;
    await sessionManager.save(session);

    return {
      message: `Clock '${clock.name}' paused`,
      clock: {
        id: clock.clockId,
        name: clock.name,
        paused: true,
        currentStage: clock.currentStage + 1,
        totalStages: clock.totalStages,
      },
    };
  },
};

/**
 * resume_clock tool
 */
export const resumeClockTool: MCPToolEntry = {
  name: "resume_clock",
  description: "Resume a paused clock.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      clockId: { type: "string", description: "Clock ID to resume" },
    },
    required: ["sessionId", "clockId"],
  },
  handler: async (args: unknown) => {
    const input = PauseClockInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.activeClocks) {
      throw new Error("No active clocks in session");
    }

    const clock = session.activeClocks.find(c => c.clockId === input.clockId);
    if (!clock) {
      throw new Error(`Clock not found: ${input.clockId}`);
    }

    clock.paused = false;
    await sessionManager.save(session);

    return {
      message: `Clock '${clock.name}' resumed`,
      clock: {
        id: clock.clockId,
        name: clock.name,
        paused: false,
        currentStage: clock.currentStage + 1,
        totalStages: clock.totalStages,
        doom: clock.doom,
      },
    };
  },
};

/**
 * check_clock_triggers tool
 */
export const checkClockTriggersTool: MCPToolEntry = {
  name: "check_clock_triggers",
  description: "Check if any time-based clock stages have triggered based on current game time.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = CheckClockTriggersInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.activeClocks || session.activeClocks.length === 0) {
      return {
        message: "No active clocks",
        triggered: [],
        approaching: [],
      };
    }

    const currentMinutes = gameTimeToMinutes(session.gameTime);
    const triggered: Array<{
      clockId: string;
      clockName: string;
      stage: number;
      stageName: string;
      stageDescription: string;
    }> = [];
    const approaching: Array<{
      clockId: string;
      clockName: string;
      nextStage: number;
      nextStageName: string;
      minutesUntilTrigger: number;
      timeUntilTrigger: string;
    }> = [];

    for (const clock of session.activeClocks) {
      if (clock.paused) continue;

      const startMinutes = gameTimeToMinutes(clock.startedAt);
      const elapsedMinutes = currentMinutes - startMinutes;

      // Check stages beyond current
      for (let i = clock.currentStage + 1; i < clock.stages.length; i++) {
        const stage = clock.stages[i];
        const trigger = stage.trigger as { type: string; minutesFromStart?: number };

        if (trigger.type === "time" && trigger.minutesFromStart !== undefined) {
          const minutesUntilTrigger = trigger.minutesFromStart - elapsedMinutes;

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
      message: triggered.length > 0
        ? `${triggered.length} clock stage(s) have triggered!`
        : "No clock triggers at current time",
      currentTime: formatGameTime(session.gameTime),
      triggered,
      approaching,
      hint: triggered.length > 0
        ? "Use tick_clock to advance these clocks and apply consequences"
        : undefined,
    };
  },
};

export const clockTools = [
  startClockTool,
  tickClockTool,
  getActiveClocksTool,
  pauseClockTool,
  resumeClockTool,
  checkClockTriggersTool,
];
