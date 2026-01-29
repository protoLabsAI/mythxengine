/**
 * Time tools - game time tracking and management
 */

import { z } from "zod";
import type { MCPToolEntry, GameTime } from "@rpg-mcp/types";
import { advanceGameTime, createInitialGameTime } from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";

// Input schemas
const GetTimeInput = z.object({
  sessionId: z.string(),
});

const SetTimeInput = z.object({
  sessionId: z.string(),
  day: z.number().min(1).optional(),
  hour: z.number().min(0).max(23).optional(),
  minute: z.number().min(0).max(59).optional(),
});

const AdvanceTimeInput = z.object({
  sessionId: z.string(),
  minutes: z.number().min(1),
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
 * get_time tool
 */
export const getTimeTool: MCPToolEntry = {
  name: "get_time",
  description: "Returns current game time for session",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GetTimeInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Handle sessions created before gameTime was added
    if (!session.gameTime) {
      session.gameTime = createInitialGameTime();
      await sessionManager.save(session);
    }

    return {
      day: session.gameTime.day,
      hour: session.gameTime.hour,
      minute: session.gameTime.minute,
      formatted: formatGameTime(session.gameTime),
    };
  },
};

/**
 * set_time tool
 */
export const setTimeTool: MCPToolEntry = {
  name: "set_time",
  description: "Sets game time (for initialization/GM override)",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      day: { type: "number", minimum: 1, description: "Day number (1+)" },
      hour: { type: "number", minimum: 0, maximum: 23, description: "Hour (0-23)" },
      minute: { type: "number", minimum: 0, maximum: 59, description: "Minute (0-59)" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = SetTimeInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Handle sessions created before gameTime was added
    if (!session.gameTime) {
      session.gameTime = createInitialGameTime();
    }

    const previous = { ...session.gameTime };

    // Update only provided fields
    if (input.day !== undefined) session.gameTime.day = input.day;
    if (input.hour !== undefined) session.gameTime.hour = input.hour;
    if (input.minute !== undefined) session.gameTime.minute = input.minute;

    await sessionManager.save(session);

    return {
      previous: {
        day: previous.day,
        hour: previous.hour,
        minute: previous.minute,
        formatted: formatGameTime(previous),
      },
      current: {
        day: session.gameTime.day,
        hour: session.gameTime.hour,
        minute: session.gameTime.minute,
        formatted: formatGameTime(session.gameTime),
      },
    };
  },
};

/**
 * advance_time tool
 */
export const advanceTimeTool: MCPToolEntry = {
  name: "advance_time",
  description: "Advances time by N minutes",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      minutes: { type: "number", minimum: 1, description: "Minutes to advance" },
    },
    required: ["sessionId", "minutes"],
  },
  handler: async (args: unknown) => {
    const input = AdvanceTimeInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Handle sessions created before gameTime was added
    if (!session.gameTime) {
      session.gameTime = createInitialGameTime();
    }

    const previous = { ...session.gameTime };
    session.gameTime = advanceGameTime(session.gameTime, input.minutes);

    await sessionManager.save(session);

    return {
      previous: {
        day: previous.day,
        hour: previous.hour,
        minute: previous.minute,
        formatted: formatGameTime(previous),
      },
      current: {
        day: session.gameTime.day,
        hour: session.gameTime.hour,
        minute: session.gameTime.minute,
        formatted: formatGameTime(session.gameTime),
      },
      advanced: input.minutes,
    };
  },
};

export const timeTools = [getTimeTool, setTimeTool, advanceTimeTool];
