/**
 * Time tools - game time tracking, deadlines, and condition expiration
 */

import { z } from "zod";
import type { MCPToolEntry, GameTime, Deadline } from "@rpg-mcp/types";
import {
  advanceGameTime,
  createInitialGameTime,
  minutesUntil,
  formatDuration,
  compareGameTime,
} from "@rpg-mcp/types";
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

const AddDeadlineInput = z.object({
  sessionId: z.string(),
  id: z.string(),
  name: z.string(),
  description: z.string(),
  expiresIn: z.number().min(1).optional(),
  expiresAt: z
    .object({
      day: z.number().min(1),
      hour: z.number().min(0).max(23),
      minute: z.number().min(0).max(59),
    })
    .optional(),
  onExpireFlag: z.string().optional(),
  warnOnApproach: z.boolean().default(true),
});

const RemoveDeadlineInput = z.object({
  sessionId: z.string(),
  deadlineId: z.string(),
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
 * Get deadline status info
 */
function getDeadlineStatus(
  deadline: Deadline,
  currentTime: GameTime
): {
  id: string;
  name: string;
  description: string;
  expiresAt: string;
  minutesRemaining: number;
  timeRemaining: string;
  isExpired: boolean;
  isApproaching: boolean;
} {
  const remaining = minutesUntil(currentTime, deadline.expiresAt);
  return {
    id: deadline.id,
    name: deadline.name,
    description: deadline.description,
    expiresAt: formatGameTime(deadline.expiresAt),
    minutesRemaining: remaining,
    timeRemaining: formatDuration(remaining),
    isExpired: remaining <= 0,
    isApproaching: remaining > 0 && remaining <= 60 && deadline.warnOnApproach,
  };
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

    // Handle sessions created before deadlines was added
    if (!session.deadlines) {
      session.deadlines = [];
    }

    // Get deadline statuses
    const deadlines = session.deadlines.map((d) =>
      getDeadlineStatus(d, session.gameTime)
    );

    return {
      day: session.gameTime.day,
      hour: session.gameTime.hour,
      minute: session.gameTime.minute,
      formatted: formatGameTime(session.gameTime),
      deadlines,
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
      hour: {
        type: "number",
        minimum: 0,
        maximum: 23,
        description: "Hour (0-23)",
      },
      minute: {
        type: "number",
        minimum: 0,
        maximum: 59,
        description: "Minute (0-59)",
      },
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
      minutes: {
        type: "number",
        minimum: 1,
        description: "Minutes to advance",
      },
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

    // Handle sessions created before deadlines was added
    if (!session.deadlines) {
      session.deadlines = [];
    }

    const previous = { ...session.gameTime };
    session.gameTime = advanceGameTime(session.gameTime, input.minutes);

    // Check for expired deadlines
    const expiredDeadlines: Array<{
      id: string;
      name: string;
      flagSet?: string;
    }> = [];
    const remainingDeadlines: Deadline[] = [];

    for (const deadline of session.deadlines) {
      if (compareGameTime(session.gameTime, deadline.expiresAt) >= 0) {
        // Deadline expired
        expiredDeadlines.push({
          id: deadline.id,
          name: deadline.name,
          flagSet: deadline.onExpireFlag,
        });
        // Set flag if specified
        if (deadline.onExpireFlag) {
          if (!session.flags.includes(deadline.onExpireFlag)) {
            session.flags.push(deadline.onExpireFlag);
          }
        }
      } else {
        remainingDeadlines.push(deadline);
      }
    }

    session.deadlines = remainingDeadlines;

    // Check for approaching deadlines (within 1 hour)
    const approachingDeadlines = remainingDeadlines
      .filter((d) => {
        const remaining = minutesUntil(session.gameTime, d.expiresAt);
        return remaining > 0 && remaining <= 60 && d.warnOnApproach;
      })
      .map((d) => ({
        id: d.id,
        name: d.name,
        minutesRemaining: minutesUntil(session.gameTime, d.expiresAt),
        timeRemaining: formatDuration(
          minutesUntil(session.gameTime, d.expiresAt)
        ),
      }));

    // Check for expired conditions on characters
    const expiredConditions: Array<{
      characterId: string;
      characterName: string;
      conditionId: string;
      conditionName: string;
    }> = [];

    for (const [charId, character] of Object.entries(session.characters)) {
      const remainingConditions = character.conditions.filter((c) => {
        if (c.expiresAtGameTime) {
          if (compareGameTime(session.gameTime, c.expiresAtGameTime) >= 0) {
            expiredConditions.push({
              characterId: charId,
              characterName: character.name,
              conditionId: c.id,
              conditionName: c.name,
            });
            return false;
          }
        }
        return true;
      });
      character.conditions = remainingConditions;
    }

    // Also check enemies
    for (const [enemyId, enemy] of Object.entries(session.enemies)) {
      const remainingConditions = enemy.conditions.filter((c) => {
        if (c.expiresAtGameTime) {
          if (compareGameTime(session.gameTime, c.expiresAtGameTime) >= 0) {
            expiredConditions.push({
              characterId: enemyId,
              characterName: enemy.name,
              conditionId: c.id,
              conditionName: c.name,
            });
            return false;
          }
        }
        return true;
      });
      enemy.conditions = remainingConditions;
    }

    await sessionManager.save(session);

    const result: Record<string, unknown> = {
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

    if (expiredDeadlines.length > 0) {
      result.expiredDeadlines = expiredDeadlines;
    }

    if (approachingDeadlines.length > 0) {
      result.approachingDeadlines = approachingDeadlines;
    }

    if (expiredConditions.length > 0) {
      result.expiredConditions = expiredConditions;
    }

    return result;
  },
};

/**
 * add_deadline tool
 */
export const addDeadlineTool: MCPToolEntry = {
  name: "add_deadline",
  description:
    "Add a deadline/countdown to track. Specify either expiresIn (minutes from now) or expiresAt (specific time).",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      id: { type: "string", description: "Unique deadline ID" },
      name: { type: "string", description: "Deadline name (e.g., 'Midnight')" },
      description: {
        type: "string",
        description: "What happens when deadline expires",
      },
      expiresIn: {
        type: "number",
        minimum: 1,
        description: "Minutes from now until expiration",
      },
      expiresAt: {
        type: "object",
        properties: {
          day: { type: "number", minimum: 1 },
          hour: { type: "number", minimum: 0, maximum: 23 },
          minute: { type: "number", minimum: 0, maximum: 59 },
        },
        description: "Specific game time when deadline expires",
      },
      onExpireFlag: {
        type: "string",
        description: "Flag to set when deadline expires",
      },
      warnOnApproach: {
        type: "boolean",
        description: "Warn when within 1 hour (default: true)",
      },
    },
    required: ["sessionId", "id", "name", "description"],
  },
  handler: async (args: unknown) => {
    const input = AddDeadlineInput.parse(args);

    if (!input.expiresIn && !input.expiresAt) {
      throw new Error("Must specify either expiresIn or expiresAt");
    }

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Handle sessions created before gameTime/deadlines was added
    if (!session.gameTime) {
      session.gameTime = createInitialGameTime();
    }
    if (!session.deadlines) {
      session.deadlines = [];
    }

    // Check for duplicate ID
    if (session.deadlines.some((d) => d.id === input.id)) {
      throw new Error(`Deadline with ID '${input.id}' already exists`);
    }

    // Calculate expiration time
    let expiresAt: GameTime;
    if (input.expiresAt) {
      expiresAt = input.expiresAt;
    } else {
      expiresAt = advanceGameTime(session.gameTime, input.expiresIn!);
    }

    const deadline: Deadline = {
      id: input.id,
      name: input.name,
      description: input.description,
      expiresAt,
      onExpireFlag: input.onExpireFlag,
      warnOnApproach: input.warnOnApproach ?? true,
    };

    session.deadlines.push(deadline);
    await sessionManager.save(session);

    const remaining = minutesUntil(session.gameTime, expiresAt);

    return {
      message: `Deadline '${input.name}' added`,
      deadline: {
        id: deadline.id,
        name: deadline.name,
        description: deadline.description,
        expiresAt: formatGameTime(expiresAt),
        minutesRemaining: remaining,
        timeRemaining: formatDuration(remaining),
      },
    };
  },
};

/**
 * remove_deadline tool
 */
export const removeDeadlineTool: MCPToolEntry = {
  name: "remove_deadline",
  description: "Remove a deadline by ID",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      deadlineId: { type: "string", description: "Deadline ID to remove" },
    },
    required: ["sessionId", "deadlineId"],
  },
  handler: async (args: unknown) => {
    const input = RemoveDeadlineInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.deadlines) {
      session.deadlines = [];
    }

    const deadline = session.deadlines.find((d) => d.id === input.deadlineId);
    if (!deadline) {
      throw new Error(`Deadline not found: ${input.deadlineId}`);
    }

    session.deadlines = session.deadlines.filter(
      (d) => d.id !== input.deadlineId
    );
    await sessionManager.save(session);

    return {
      message: `Deadline '${deadline.name}' removed`,
      removedDeadline: {
        id: deadline.id,
        name: deadline.name,
      },
    };
  },
};

export const timeTools = [
  getTimeTool,
  setTimeTool,
  advanceTimeTool,
  addDeadlineTool,
  removeDeadlineTool,
];
