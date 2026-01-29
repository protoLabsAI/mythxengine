/**
 * Session tools - session management and notes
 */

import { z } from "zod";
import type { MCPToolEntry, SessionNote } from "@rpg-mcp/types";
import { sessionManager, listSessions, deleteSession } from "../state/manager.js";
import { randomUUID } from "crypto";

// Input schemas
const CreateSessionInput = z.object({
  sessionId: z.string(),
  name: z.string(),
  seed: z.number().optional(),
});

const GetSessionInput = z.object({
  sessionId: z.string(),
});

const AddNoteInput = z.object({
  sessionId: z.string(),
  content: z.string(),
  tags: z.array(z.string()).optional().default([]),
});

const SearchNotesInput = z.object({
  sessionId: z.string(),
  query: z.string(),
  tags: z.array(z.string()).optional(),
});

const DeleteSessionInput = z.object({
  sessionId: z.string(),
});

/**
 * create_session tool
 */
export const createSessionTool: MCPToolEntry = {
  name: "create_session",
  description: "Create a new game session",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Unique session ID" },
      name: { type: "string", description: "Session name" },
      seed: { type: "number", description: "RNG seed for determinism (optional)" },
    },
    required: ["sessionId", "name"],
  },
  handler: async (args: unknown) => {
    const input = CreateSessionInput.parse(args);

    // Check if session already exists
    const existing = await sessionManager.get(input.sessionId);
    if (existing) {
      throw new Error(`Session already exists: ${input.sessionId}`);
    }

    const session = await sessionManager.getOrCreate(input.sessionId, input.name);

    // Set custom seed if provided
    if (input.seed !== undefined) {
      session.rng.seed = input.seed;
      session.rng.cursor = 0;
      await sessionManager.save(session);
    }

    return {
      message: `Session '${input.name}' created`,
      sessionId: session.metadata.id,
      name: session.metadata.name,
      createdAt: session.metadata.createdAt,
      rngSeed: session.rng.seed,
    };
  },
};

/**
 * get_session tool
 */
export const getSessionTool: MCPToolEntry = {
  name: "get_session",
  description: "Get session details and summary",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GetSessionInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    return {
      metadata: session.metadata,
      stats: {
        characters: Object.keys(session.characters).length,
        npcs: Object.keys(session.npcs).length,
        enemies: Object.keys(session.enemies).length,
        notes: session.notes.length,
        flags: session.flags.length,
      },
      combat: session.combat
        ? {
            active: session.combat.active,
            round: session.combat.round,
            currentTurn: session.combat.currentTurnId,
          }
        : null,
      rng: {
        seed: session.rng.seed,
        cursor: session.rng.cursor,
      },
    };
  },
};

/**
 * list_sessions tool
 */
export const listSessionsTool: MCPToolEntry = {
  name: "list_sessions",
  description: "List all available sessions",
  inputSchema: {
    type: "object",
    properties: {},
  },
  handler: async () => {
    const sessionIds = await listSessions();

    const sessions = await Promise.all(
      sessionIds.map(async (id) => {
        const session = await sessionManager.get(id);
        return session
          ? {
              id: session.metadata.id,
              name: session.metadata.name,
              createdAt: session.metadata.createdAt,
              updatedAt: session.metadata.updatedAt,
              characterCount: Object.keys(session.characters).length,
            }
          : null;
      })
    );

    return {
      count: sessions.filter(Boolean).length,
      sessions: sessions.filter(Boolean),
    };
  },
};

/**
 * add_note tool
 */
export const addNoteTool: MCPToolEntry = {
  name: "add_note",
  description: "Add a timestamped note to the session",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      content: { type: "string", description: "Note content" },
      tags: { type: "array", items: { type: "string" }, description: "Tags for the note" },
    },
    required: ["sessionId", "content"],
  },
  handler: async (args: unknown) => {
    const input = AddNoteInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const note: SessionNote = {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      content: input.content,
      tags: input.tags,
    };

    session.notes.push(note);
    await sessionManager.save(session);

    return {
      message: "Note added",
      note: {
        id: note.id,
        timestamp: note.timestamp,
        tags: note.tags,
      },
    };
  },
};

/**
 * search_notes tool
 */
export const searchNotesTool: MCPToolEntry = {
  name: "search_notes",
  description: "Search session notes by keyword or tags",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      query: { type: "string", description: "Search query (searches content)" },
      tags: { type: "array", items: { type: "string" }, description: "Filter by tags (optional)" },
    },
    required: ["sessionId", "query"],
  },
  handler: async (args: unknown) => {
    const input = SearchNotesInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const queryLower = input.query.toLowerCase();
    const results = session.notes.filter((note) => {
      const matchesQuery = note.content.toLowerCase().includes(queryLower);
      const matchesTags =
        !input.tags || input.tags.length === 0 || input.tags.some((tag) => note.tags.includes(tag));
      return matchesQuery && matchesTags;
    });

    return {
      query: input.query,
      tags: input.tags,
      count: results.length,
      notes: results.map((n) => ({
        id: n.id,
        timestamp: n.timestamp,
        content: n.content,
        tags: n.tags,
      })),
    };
  },
};

/**
 * delete_session tool
 */
export const deleteSessionTool: MCPToolEntry = {
  name: "delete_session",
  description: "Delete a session and all its data",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID to delete" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = DeleteSessionInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    await deleteSession(input.sessionId);
    sessionManager.clearCache();

    return {
      message: `Session '${session.metadata.name}' deleted`,
      sessionId: input.sessionId,
    };
  },
};

export const sessionTools = [
  createSessionTool,
  getSessionTool,
  listSessionsTool,
  addNoteTool,
  searchNotesTool,
  deleteSessionTool,
];
