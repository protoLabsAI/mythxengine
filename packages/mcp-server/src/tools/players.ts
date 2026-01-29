/**
 * Player management tools - CRUD operations for players
 */

import { z } from "zod";
import type { MCPToolEntry, Player } from "@rpg-mcp/types";
import { createPlayer, createDefaultAIPersona } from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";

// Input schemas
const CreatePlayerInput = z.object({
  sessionId: z.string(),
  id: z.string(),
  name: z.string(),
  role: z.enum(["gm", "pc", "spectator"]),
  controlType: z.enum(["human", "ai"]),
  characterId: z.string().optional(),
  aiPersona: z
    .object({
      playstyle: z.enum(["tactical", "roleplay", "cautious", "reckless"]),
      talkativeness: z.number().min(0).max(10).optional().default(5),
      personalityNotes: z.string().optional(),
    })
    .optional(),
});

const GetPlayerInput = z.object({
  sessionId: z.string(),
  playerId: z.string(),
});

const ListPlayersInput = z.object({
  sessionId: z.string(),
});

const UpdatePlayerInput = z.object({
  sessionId: z.string(),
  playerId: z.string(),
  name: z.string().optional(),
  status: z.enum(["active", "inactive", "waiting_for_input"]).optional(),
  characterId: z.string().nullable().optional(),
  aiPersona: z
    .object({
      playstyle: z.enum(["tactical", "roleplay", "cautious", "reckless"]).optional(),
      talkativeness: z.number().min(0).max(10).optional(),
      personalityNotes: z.string().optional(),
    })
    .optional(),
});

const DeletePlayerInput = z.object({
  sessionId: z.string(),
  playerId: z.string(),
});

const AssignCharacterInput = z.object({
  sessionId: z.string(),
  playerId: z.string(),
  characterId: z.string(),
});

/**
 * Ensure session has players map initialized
 */
function ensurePlayersMap(session: { players?: Record<string, Player> }): Record<string, Player> {
  if (!session.players) {
    session.players = {};
  }
  return session.players;
}

/**
 * create_player tool
 */
export const createPlayerTool: MCPToolEntry = {
  name: "create_player",
  description: "Add a player (human or AI) to the session",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      id: { type: "string", description: "Unique player ID" },
      name: { type: "string", description: "Display name" },
      role: {
        type: "string",
        enum: ["gm", "pc", "spectator"],
        description: "Player role (gm, pc, or spectator)",
      },
      controlType: {
        type: "string",
        enum: ["human", "ai"],
        description: "Human or AI controlled",
      },
      characterId: {
        type: "string",
        description: "Character ID to link (optional)",
      },
      aiPersona: {
        type: "object",
        properties: {
          playstyle: {
            type: "string",
            enum: ["tactical", "roleplay", "cautious", "reckless"],
            description: "AI playstyle",
          },
          talkativeness: {
            type: "number",
            minimum: 0,
            maximum: 10,
            description: "How much the AI talks in-character (0-10)",
          },
          personalityNotes: {
            type: "string",
            description: "Additional personality notes for the AI",
          },
        },
        description: "AI persona configuration (for AI players)",
      },
    },
    required: ["sessionId", "id", "name", "role", "controlType"],
  },
  handler: async (args: unknown) => {
    const input = CreatePlayerInput.parse(args);

    const session = await sessionManager.getOrCreate(input.sessionId);
    const players = ensurePlayersMap(session);

    if (players[input.id]) {
      throw new Error(`Player already exists: ${input.id}`);
    }

    const player = createPlayer(input.id, input.name, input.role, input.controlType);

    // Link character if provided
    if (input.characterId) {
      if (!session.characters[input.characterId]) {
        throw new Error(`Character not found: ${input.characterId}`);
      }
      player.characterId = input.characterId;
    }

    // Add AI persona if AI player
    if (input.controlType === "ai") {
      if (input.aiPersona) {
        player.aiPersona = {
          playstyle: input.aiPersona.playstyle,
          talkativeness: input.aiPersona.talkativeness ?? 5,
          personalityNotes: input.aiPersona.personalityNotes,
        };
      } else {
        player.aiPersona = createDefaultAIPersona();
      }
    }

    // Set GM player ID if this is the GM
    if (input.role === "gm" && !session.gmPlayerId) {
      session.gmPlayerId = input.id;
    }

    players[input.id] = player;
    await sessionManager.save(session);

    return {
      message: `Player '${input.name}' created (${input.controlType}, ${input.role})`,
      player: {
        id: player.id,
        name: player.name,
        role: player.role,
        controlType: player.controlType,
        characterId: player.characterId,
        status: player.status,
      },
    };
  },
};

/**
 * get_player tool
 */
export const getPlayerTool: MCPToolEntry = {
  name: "get_player",
  description: "Get a player's full details",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      playerId: { type: "string", description: "Player ID" },
    },
    required: ["sessionId", "playerId"],
  },
  handler: async (args: unknown) => {
    const input = GetPlayerInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const players = session.players || {};
    const player = players[input.playerId];
    if (!player) {
      throw new Error(`Player not found: ${input.playerId}`);
    }

    // Include linked character info if available
    let character = null;
    if (player.characterId && session.characters[player.characterId]) {
      const c = session.characters[player.characterId];
      character = {
        id: c.id,
        name: c.name,
        hp: c.hp,
        conditions: c.conditions.map((cond) => cond.name),
      };
    }

    return {
      ...player,
      character,
    };
  },
};

/**
 * list_players tool
 */
export const listPlayersTool: MCPToolEntry = {
  name: "list_players",
  description: "List all players in a session",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = ListPlayersInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const players = session.players || {};
    const playerList = Object.values(players).map((p) => {
      const character = p.characterId ? session.characters[p.characterId] : null;
      return {
        id: p.id,
        name: p.name,
        role: p.role,
        controlType: p.controlType,
        status: p.status,
        characterId: p.characterId,
        characterName: character?.name,
      };
    });

    return {
      sessionId: input.sessionId,
      count: playerList.length,
      gmPlayerId: session.gmPlayerId,
      players: playerList,
    };
  },
};

/**
 * update_player tool
 */
export const updatePlayerTool: MCPToolEntry = {
  name: "update_player",
  description: "Update a player's status, name, or AI persona",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      playerId: { type: "string", description: "Player ID" },
      name: { type: "string", description: "New display name" },
      status: {
        type: "string",
        enum: ["active", "inactive", "waiting_for_input"],
        description: "New status",
      },
      characterId: {
        type: "string",
        nullable: true,
        description: "New character ID (or null to unlink)",
      },
      aiPersona: {
        type: "object",
        properties: {
          playstyle: {
            type: "string",
            enum: ["tactical", "roleplay", "cautious", "reckless"],
          },
          talkativeness: { type: "number", minimum: 0, maximum: 10 },
          personalityNotes: { type: "string" },
        },
        description: "Update AI persona (for AI players)",
      },
    },
    required: ["sessionId", "playerId"],
  },
  handler: async (args: unknown) => {
    const input = UpdatePlayerInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const players = session.players || {};
    const player = players[input.playerId];
    if (!player) {
      throw new Error(`Player not found: ${input.playerId}`);
    }

    const changes: string[] = [];

    if (input.name !== undefined) {
      player.name = input.name;
      changes.push(`Name set to '${input.name}'`);
    }

    if (input.status !== undefined) {
      player.status = input.status;
      changes.push(`Status set to '${input.status}'`);
    }

    if (input.characterId !== undefined) {
      if (input.characterId === null) {
        delete player.characterId;
        changes.push("Character unlinked");
      } else {
        if (!session.characters[input.characterId]) {
          throw new Error(`Character not found: ${input.characterId}`);
        }
        player.characterId = input.characterId;
        changes.push(`Linked to character '${input.characterId}'`);
      }
    }

    if (input.aiPersona && player.controlType === "ai") {
      if (!player.aiPersona) {
        player.aiPersona = createDefaultAIPersona();
      }
      if (input.aiPersona.playstyle !== undefined) {
        player.aiPersona.playstyle = input.aiPersona.playstyle;
        changes.push(`AI playstyle set to '${input.aiPersona.playstyle}'`);
      }
      if (input.aiPersona.talkativeness !== undefined) {
        player.aiPersona.talkativeness = input.aiPersona.talkativeness;
        changes.push(`AI talkativeness set to ${input.aiPersona.talkativeness}`);
      }
      if (input.aiPersona.personalityNotes !== undefined) {
        player.aiPersona.personalityNotes = input.aiPersona.personalityNotes;
        changes.push("AI personality notes updated");
      }
    }

    player.lastActiveAt = new Date().toISOString();
    await sessionManager.save(session);

    return {
      player: player.name,
      changes,
      currentState: {
        id: player.id,
        name: player.name,
        status: player.status,
        characterId: player.characterId,
        aiPersona: player.aiPersona,
      },
    };
  },
};

/**
 * delete_player tool
 */
export const deletePlayerTool: MCPToolEntry = {
  name: "delete_player",
  description: "Remove a player from the session",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      playerId: { type: "string", description: "Player ID to delete" },
    },
    required: ["sessionId", "playerId"],
  },
  handler: async (args: unknown) => {
    const input = DeletePlayerInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const players = session.players || {};
    const player = players[input.playerId];
    if (!player) {
      throw new Error(`Player not found: ${input.playerId}`);
    }

    delete players[input.playerId];

    // Update GM if we deleted the GM
    if (session.gmPlayerId === input.playerId) {
      session.gmPlayerId = undefined;
    }

    // Remove from turn order if in turns
    if (session.turns && session.turns.turnOrder.includes(input.playerId)) {
      session.turns.turnOrder = session.turns.turnOrder.filter((id) => id !== input.playerId);
      if (session.turns.currentPlayerId === input.playerId) {
        // Move to next player
        if (session.turns.turnOrder.length > 0) {
          session.turns.turnIndex = session.turns.turnIndex % session.turns.turnOrder.length;
          session.turns.currentPlayerId = session.turns.turnOrder[session.turns.turnIndex];
        } else {
          session.turns.currentPlayerId = null;
        }
      }
    }

    await sessionManager.save(session);

    return {
      message: `Player '${player.name}' deleted`,
      playerId: input.playerId,
    };
  },
};

/**
 * assign_character tool
 */
export const assignCharacterTool: MCPToolEntry = {
  name: "assign_character",
  description: "Link a player to a character",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      playerId: { type: "string", description: "Player ID" },
      characterId: { type: "string", description: "Character ID to assign" },
    },
    required: ["sessionId", "playerId", "characterId"],
  },
  handler: async (args: unknown) => {
    const input = AssignCharacterInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const players = session.players || {};
    const player = players[input.playerId];
    if (!player) {
      throw new Error(`Player not found: ${input.playerId}`);
    }

    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    player.characterId = input.characterId;
    player.lastActiveAt = new Date().toISOString();
    await sessionManager.save(session);

    return {
      message: `Player '${player.name}' now controls character '${character.name}'`,
      player: {
        id: player.id,
        name: player.name,
      },
      character: {
        id: character.id,
        name: character.name,
      },
    };
  },
};

export const playerTools = [
  createPlayerTool,
  getPlayerTool,
  listPlayersTool,
  updatePlayerTool,
  deletePlayerTool,
  assignCharacterTool,
];
