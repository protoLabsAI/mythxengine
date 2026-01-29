/**
 * Turn management tools - coordinate multi-player turn taking
 */

import { z } from "zod";
import type { MCPToolEntry, Player } from "@rpg-mcp/types";
import { createTurnState } from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";

// Input schemas
const StartTurnsInput = z.object({
  sessionId: z.string(),
  strategy: z.enum(["round_robin", "gm_directed", "free_form"]).optional().default("round_robin"),
  playerIds: z.array(z.string()).optional(),
});

const GetCurrentTurnInput = z.object({
  sessionId: z.string(),
});

const AdvanceTurnInput = z.object({
  sessionId: z.string(),
});

const EndTurnsInput = z.object({
  sessionId: z.string(),
});

const RequestPlayerInputInput = z.object({
  sessionId: z.string(),
  playerId: z.string(),
  prompt: z.string(),
  choices: z.array(z.string()).optional(),
  context: z.string().optional(),
});

const SubmitPlayerActionInput = z.object({
  sessionId: z.string(),
  playerId: z.string(),
  action: z.string(),
});

const GetAIPlayerContextInput = z.object({
  sessionId: z.string(),
  playerId: z.string(),
});

const SubmitAIPlayerActionInput = z.object({
  sessionId: z.string(),
  playerId: z.string(),
  action: z.string(),
  reasoning: z.string().optional(),
});

/**
 * Get PC players (excluding GM and spectators)
 */
function getPCPlayers(players: Record<string, Player>): Player[] {
  return Object.values(players).filter((p) => p.role === "pc" && p.status === "active");
}

/**
 * start_turns tool
 */
export const startTurnsTool: MCPToolEntry = {
  name: "start_turns",
  description: "Begin turn-based coordination for multi-player gameplay",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      strategy: {
        type: "string",
        enum: ["round_robin", "gm_directed", "free_form"],
        description: "Turn strategy (default: round_robin)",
      },
      playerIds: {
        type: "array",
        items: { type: "string" },
        description: "Specific player IDs for turn order (default: all PC players)",
      },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = StartTurnsInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (session.turns) {
      throw new Error("Turns already active. Call end_turns first.");
    }

    const players = session.players || {};

    // Determine turn order
    let turnOrder: string[];
    if (input.playerIds && input.playerIds.length > 0) {
      // Validate all player IDs exist
      for (const id of input.playerIds) {
        if (!players[id]) {
          throw new Error(`Player not found: ${id}`);
        }
      }
      turnOrder = input.playerIds;
    } else {
      // Default to all PC players
      turnOrder = getPCPlayers(players).map((p) => p.id);
    }

    if (turnOrder.length === 0) {
      throw new Error("No players available for turn order. Create players first.");
    }

    session.turns = createTurnState(input.strategy, turnOrder);
    await sessionManager.save(session);

    const currentPlayer = players[session.turns.currentPlayerId!];

    return {
      message: `Turns started with ${input.strategy} strategy`,
      turns: {
        strategy: session.turns.strategy,
        round: session.turns.round,
        turnOrder: turnOrder.map((id) => ({
          playerId: id,
          playerName: players[id].name,
          controlType: players[id].controlType,
        })),
        currentPlayer: {
          id: currentPlayer.id,
          name: currentPlayer.name,
          controlType: currentPlayer.controlType,
        },
      },
    };
  },
};

/**
 * get_current_turn tool
 */
export const getCurrentTurnTool: MCPToolEntry = {
  name: "get_current_turn",
  description: "Get the current turn state and active player",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GetCurrentTurnInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.turns) {
      return {
        active: false,
        message: "No turn coordination active",
      };
    }

    const players = session.players || {};
    const currentPlayer = session.turns.currentPlayerId
      ? players[session.turns.currentPlayerId]
      : null;

    let character = null;
    if (currentPlayer?.characterId && session.characters[currentPlayer.characterId]) {
      const c = session.characters[currentPlayer.characterId];
      character = {
        id: c.id,
        name: c.name,
        hp: c.hp,
        conditions: c.conditions.map((cond) => cond.name),
      };
    }

    return {
      active: true,
      strategy: session.turns.strategy,
      round: session.turns.round,
      turnIndex: session.turns.turnIndex,
      totalPlayers: session.turns.turnOrder.length,
      waitingForHumanInput: session.turns.waitingForHumanInput,
      currentPlayer: currentPlayer
        ? {
            id: currentPlayer.id,
            name: currentPlayer.name,
            controlType: currentPlayer.controlType,
            status: currentPlayer.status,
            pendingAction: currentPlayer.pendingAction,
            character,
          }
        : null,
      turnOrder: session.turns.turnOrder.map((id, idx) => ({
        playerId: id,
        playerName: players[id]?.name || "Unknown",
        controlType: players[id]?.controlType || "unknown",
        isCurrent: idx === session.turns!.turnIndex,
      })),
    };
  },
};

/**
 * advance_turn tool
 */
export const advanceTurnTool: MCPToolEntry = {
  name: "advance_turn",
  description: "Move to the next player in turn order",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = AdvanceTurnInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.turns) {
      throw new Error("No turn coordination active. Call start_turns first.");
    }

    const players = session.players || {};

    // Clear any pending action from current player
    const currentPlayerId = session.turns.currentPlayerId;
    if (currentPlayerId && players[currentPlayerId]) {
      delete players[currentPlayerId].pendingAction;
      players[currentPlayerId].status = "active";
    }

    // Advance to next player
    session.turns.turnIndex = (session.turns.turnIndex + 1) % session.turns.turnOrder.length;

    // Check if we've completed a round
    const newRound = session.turns.turnIndex === 0;
    if (newRound) {
      session.turns.round++;
    }

    session.turns.currentPlayerId = session.turns.turnOrder[session.turns.turnIndex];
    session.turns.waitingForHumanInput = false;

    const newPlayer = players[session.turns.currentPlayerId];

    let character = null;
    if (newPlayer?.characterId && session.characters[newPlayer.characterId]) {
      const c = session.characters[newPlayer.characterId];
      character = {
        id: c.id,
        name: c.name,
        hp: c.hp,
      };
    }

    await sessionManager.save(session);

    return {
      message: newRound
        ? `Round ${session.turns.round} begins. ${newPlayer.name}'s turn.`
        : `${newPlayer.name}'s turn.`,
      newRound,
      round: session.turns.round,
      currentPlayer: {
        id: newPlayer.id,
        name: newPlayer.name,
        controlType: newPlayer.controlType,
        character,
      },
    };
  },
};

/**
 * end_turns tool
 */
export const endTurnsTool: MCPToolEntry = {
  name: "end_turns",
  description: "End turn-based coordination and return to free-form play",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = EndTurnsInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.turns) {
      return {
        message: "No turn coordination was active",
      };
    }

    const summary = {
      totalRounds: session.turns.round,
      strategy: session.turns.strategy,
    };

    // Clear pending actions from all players
    const players = session.players || {};
    for (const player of Object.values(players)) {
      delete player.pendingAction;
      if (player.status === "waiting_for_input") {
        player.status = "active";
      }
    }

    session.turns = null;
    await sessionManager.save(session);

    return {
      message: `Turns ended after ${summary.totalRounds} rounds`,
      ...summary,
    };
  },
};

/**
 * request_player_input tool
 */
export const requestPlayerInputTool: MCPToolEntry = {
  name: "request_player_input",
  description: "Mark a human player as awaiting input for their turn",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      playerId: { type: "string", description: "Player ID" },
      prompt: { type: "string", description: "What we're asking the player to decide" },
      choices: {
        type: "array",
        items: { type: "string" },
        description: "Optional preset choices",
      },
      context: {
        type: "string",
        description: "Additional context (scene, situation)",
      },
    },
    required: ["sessionId", "playerId", "prompt"],
  },
  handler: async (args: unknown) => {
    const input = RequestPlayerInputInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const players = session.players || {};
    const player = players[input.playerId];
    if (!player) {
      throw new Error(`Player not found: ${input.playerId}`);
    }

    if (player.controlType !== "human") {
      throw new Error(`Player '${player.name}' is AI-controlled, not human`);
    }

    player.status = "waiting_for_input";
    player.pendingAction = {
      prompt: input.prompt,
      choices: input.choices,
      context: input.context,
      requestedAt: new Date().toISOString(),
    };

    if (session.turns) {
      session.turns.waitingForHumanInput = true;
    }

    await sessionManager.save(session);

    return {
      message: `Awaiting input from ${player.name}`,
      player: {
        id: player.id,
        name: player.name,
      },
      pendingAction: player.pendingAction,
    };
  },
};

/**
 * submit_player_action tool
 */
export const submitPlayerActionTool: MCPToolEntry = {
  name: "submit_player_action",
  description: "Record a human player's chosen action",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      playerId: { type: "string", description: "Player ID" },
      action: { type: "string", description: "The action the player chose" },
    },
    required: ["sessionId", "playerId", "action"],
  },
  handler: async (args: unknown) => {
    const input = SubmitPlayerActionInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const players = session.players || {};
    const player = players[input.playerId];
    if (!player) {
      throw new Error(`Player not found: ${input.playerId}`);
    }

    // Clear pending action and update status
    const previousPrompt = player.pendingAction?.prompt;
    delete player.pendingAction;
    player.status = "active";
    player.lastActiveAt = new Date().toISOString();

    if (session.turns) {
      session.turns.waitingForHumanInput = false;
    }

    await sessionManager.save(session);

    return {
      message: `${player.name} chose: ${input.action}`,
      player: {
        id: player.id,
        name: player.name,
      },
      action: input.action,
      previousPrompt,
    };
  },
};

/**
 * get_ai_player_context tool
 */
export const getAIPlayerContextTool: MCPToolEntry = {
  name: "get_ai_player_context",
  description: "Get full context for an AI player to make a decision",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      playerId: { type: "string", description: "AI player ID" },
    },
    required: ["sessionId", "playerId"],
  },
  handler: async (args: unknown) => {
    const input = GetAIPlayerContextInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const players = session.players || {};
    const player = players[input.playerId];
    if (!player) {
      throw new Error(`Player not found: ${input.playerId}`);
    }

    if (player.controlType !== "ai") {
      throw new Error(`Player '${player.name}' is human-controlled, not AI`);
    }

    // Get linked character
    let character = null;
    if (player.characterId && session.characters[player.characterId]) {
      character = session.characters[player.characterId];
    }

    // Get other party members
    const partyMembers = Object.values(players)
      .filter((p) => p.id !== player.id && p.role === "pc" && p.characterId)
      .map((p) => {
        const c = session.characters[p.characterId!];
        return c
          ? {
              playerId: p.id,
              playerName: p.name,
              characterId: c.id,
              characterName: c.name,
              hp: c.hp,
              conditions: c.conditions.map((cond) => cond.name),
            }
          : null;
      })
      .filter(Boolean);

    // Get combat state if active
    let combat = null;
    if (session.combat?.active) {
      const enemies = session.combat.turnOrder
        .filter((id) => session.enemies[id])
        .map((id) => {
          const e = session.enemies[id];
          return {
            id: e.id,
            name: e.name,
            hp: e.hp,
            conditions: e.conditions.map((c) => c.name),
          };
        });

      combat = {
        active: true,
        round: session.combat.round,
        currentTurnId: session.combat.currentTurnId,
        enemies,
      };
    }

    // Get recent notes for context
    const recentNotes = session.notes.slice(-5).map((n) => ({
      content: n.content,
      tags: n.tags,
    }));

    return {
      player: {
        id: player.id,
        name: player.name,
        aiPersona: player.aiPersona,
      },
      character,
      partyMembers,
      combat,
      gameTime: session.gameTime,
      recentNotes,
      turnState: session.turns
        ? {
            round: session.turns.round,
            strategy: session.turns.strategy,
          }
        : null,
    };
  },
};

/**
 * submit_ai_player_action tool
 */
export const submitAIPlayerActionTool: MCPToolEntry = {
  name: "submit_ai_player_action",
  description: "Record an AI player's decided action",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      playerId: { type: "string", description: "AI player ID" },
      action: { type: "string", description: "The action the AI decided on" },
      reasoning: {
        type: "string",
        description: "Brief reasoning for the choice (optional)",
      },
    },
    required: ["sessionId", "playerId", "action"],
  },
  handler: async (args: unknown) => {
    const input = SubmitAIPlayerActionInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const players = session.players || {};
    const player = players[input.playerId];
    if (!player) {
      throw new Error(`Player not found: ${input.playerId}`);
    }

    if (player.controlType !== "ai") {
      throw new Error(`Player '${player.name}' is human-controlled, not AI`);
    }

    player.status = "active";
    player.lastActiveAt = new Date().toISOString();

    await sessionManager.save(session);

    // Get character name for the response
    const characterName = player.characterId
      ? session.characters[player.characterId]?.name || "Unknown"
      : player.name;

    return {
      message: `${characterName} (AI: ${player.name}) acts: ${input.action}`,
      player: {
        id: player.id,
        name: player.name,
        characterName,
        aiPersona: player.aiPersona,
      },
      action: input.action,
      reasoning: input.reasoning,
    };
  },
};

export const turnTools = [
  startTurnsTool,
  getCurrentTurnTool,
  advanceTurnTool,
  endTurnsTool,
  requestPlayerInputTool,
  submitPlayerActionTool,
  getAIPlayerContextTool,
  submitAIPlayerActionTool,
];
