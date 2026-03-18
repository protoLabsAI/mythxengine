/**
 * Session Routes
 *
 * GET    /api/sessions              — List sessions
 * POST   /api/sessions              — Create session
 * GET    /api/sessions/:id          — Get session state
 * GET    /api/sessions/:id/characters — List characters
 * POST   /api/sessions/:id/characters — Create character
 */

import { Router, type Request, type Response } from "express";
import { z } from "zod";
import type { StorageRoot } from "@rpg-mcp/storage";
import { createEmptySession, type Character, type Player } from "@rpg-mcp/types";

const CreateSessionSchema = z.object({
  sessionId: z.string().uuid(),
  name: z.string().min(1).max(100),
  worldPackId: z.string().min(1),
});

const CreateCharacterSchema = z.object({
  name: z.string().min(1).max(100),
  archetypeId: z.string().min(1),
  isPlayer: z.boolean().default(true),
});

function formatRelativeTime(dateString?: string): string {
  if (!dateString) return "Unknown";
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  return date.toLocaleDateString();
}

export function createSessionsRouter(storage: StorageRoot): Router {
  const router = Router();

  // GET /api/sessions — List all sessions
  router.get("/sessions", async (_req: Request, res: Response) => {
    try {
      const sessionIds = await storage.sessions.list();
      const sessions = [];

      for (const id of sessionIds) {
        const state = await storage.sessions.get(id);
        if (!state) continue;

        const players = state.players ?? {};
        const playerCount = Object.keys(players).length;

        sessions.push({
          id: state.metadata.id,
          name: state.metadata.name ?? `Session ${id.slice(0, 8)}`,
          worldName: state.worldPackId ?? "Unknown World",
          worldPackId: state.worldPackId,
          playerCount,
          maxPlayers: 5,
          status: "active",
          lastActivity: formatRelativeTime(state.metadata.updatedAt),
          joinable: playerCount < 5,
        });
      }

      res.json({ sessions, total: sessions.length });
    } catch (err) {
      console.error("[/api/sessions] Error:", err);
      res.status(500).json({ error: "Failed to fetch sessions", sessions: [] });
    }
  });

  // POST /api/sessions — Create a new session
  router.post("/sessions", async (req: Request, res: Response) => {
    try {
      const parseResult = CreateSessionSchema.safeParse(req.body);
      if (!parseResult.success) {
        res.status(400).json({
          error: "Invalid request body",
          details: parseResult.error.issues,
        });
        return;
      }

      const { sessionId, name, worldPackId } = parseResult.data;

      const existing = await storage.sessions.get(sessionId);
      if (existing) {
        res.status(409).json({ error: "Session already exists" });
        return;
      }

      const newState = createEmptySession(sessionId, name);
      newState.worldPackId = worldPackId;
      await storage.sessions.save(newState);

      res.json({ sessionId, name, worldPackId });
    } catch (err) {
      console.error("[/api/sessions POST] Error:", err);
      res.status(500).json({ error: "Failed to create session" });
    }
  });

  // GET /api/sessions/:sessionId — Get session state
  router.get("/sessions/:sessionId", async (req: Request<{ sessionId: string }>, res: Response) => {
    const { sessionId } = req.params;

    try {
      const state = await storage.sessions.get(sessionId);

      if (!state) {
        res.json({ session: null, gameSnapshot: null });
        return;
      }

      const characters = Object.values(state.characters).map((char) => ({
        id: char.id,
        name: char.name,
        hp: char.hp.current,
        maxHp: char.hp.max,
        conditions: char.conditions.map((c) => c.name),
        isPlayer: Object.values(state.players ?? {}).some((p) => p.characterId === char.id),
      }));

      const combat = state.combat?.active
        ? {
            active: true,
            round: state.combat.round,
            currentTurnId: state.combat.currentTurnId ?? null,
            combatants: (state.combat.turnOrder ?? []).map((id, index) => {
              const char = state.characters[id] ?? state.enemies[id];
              const isEnemy = id in state.enemies;
              return {
                id,
                name: char?.name ?? id,
                hp: char?.hp?.current ?? 0,
                maxHp: char?.hp?.max ?? 10,
                initiative: (state.combat!.turnOrder?.length ?? 0) - index,
                isEnemy,
              };
            }),
          }
        : null;

      const gameTime = state.gameTime;

      const gameSnapshot = {
        sessionId: state.metadata.id,
        worldPackId: state.worldPackId ?? null,
        characters,
        combat,
        time: {
          day: gameTime.day,
          hour: gameTime.hour,
          minute: gameTime.minute,
          formatted: `Day ${gameTime.day}, ${String(gameTime.hour).padStart(2, "0")}:${String(gameTime.minute).padStart(2, "0")}`,
        },
        lastUpdated: state.metadata.updatedAt ?? new Date().toISOString(),
      };

      res.json({
        session: {
          id: state.metadata.id,
          name: state.metadata.name,
          worldPackId: state.worldPackId,
        },
        gameSnapshot,
      });
    } catch (err) {
      console.error(`[/api/sessions/${sessionId}] Error:`, err);
      res.json({ session: null, gameSnapshot: null });
    }
  });

  // GET /api/sessions/:sessionId/characters — List characters
  router.get(
    "/sessions/:sessionId/characters",
    async (req: Request<{ sessionId: string }>, res: Response) => {
      const { sessionId } = req.params;

      try {
        const state = await storage.sessions.get(sessionId);
        if (!state) {
          res.json({ characters: [] });
          return;
        }

        const characters = Object.entries(state.characters).map(([id, char]) => ({
          characterId: id,
          sessionId,
          name: char.name,
          archetypeId: char.archetypeId,
          isPlayer: Object.values(state.players ?? {}).some((p) => p.characterId === id),
        }));

        res.json({ characters });
      } catch (err) {
        console.error(`[/api/sessions/${sessionId}/characters GET] Error:`, err);
        res.status(500).json({ error: "Failed to fetch characters", characters: [] });
      }
    }
  );

  // POST /api/sessions/:sessionId/characters — Create character
  router.post(
    "/sessions/:sessionId/characters",
    async (req: Request<{ sessionId: string }>, res: Response) => {
      const { sessionId } = req.params;

      try {
        const parseResult = CreateCharacterSchema.safeParse(req.body);
        if (!parseResult.success) {
          res.status(400).json({
            error: "Invalid request body",
            details: parseResult.error.issues,
          });
          return;
        }

        const { name, archetypeId, isPlayer } = parseResult.data;
        const state = await storage.sessions.get(sessionId);

        if (!state) {
          res.status(404).json({ error: "Session not found" });
          return;
        }

        // Try to fetch archetype data from the world pack
        let abilities = { STR: 0, AGI: 0, WIT: 0, CON: 0 };
        let hp = 10;
        let maxHp = 10;

        if (state.worldPackId) {
          const pack = (await storage.worldPacks.get(state.worldPackId)) as {
            archetypes?: Record<
              string,
              {
                starting?: {
                  abilities?: {
                    STR?: number;
                    AGI?: number;
                    WIT?: number;
                    CON?: number;
                  };
                  hp?: number;
                  maxHp?: number;
                };
              }
            >;
          } | null;

          if (pack?.archetypes?.[archetypeId]) {
            const starting = pack.archetypes[archetypeId].starting;
            if (starting) {
              abilities = {
                STR: starting.abilities?.STR ?? 0,
                AGI: starting.abilities?.AGI ?? 0,
                WIT: starting.abilities?.WIT ?? 0,
                CON: starting.abilities?.CON ?? 0,
              };
              hp = starting.hp ?? 10;
              maxHp = starting.maxHp ?? hp;
            }
          }
        }

        const characterId = crypto.randomUUID();

        // Create a minimal character that satisfies the Character type
        state.characters[characterId] = {
          id: characterId,
          name,
          archetypeId,
          hp: { current: hp, max: maxHp },
          abilities,
          skills: [],
          specialAbilities: [],
          equipment: { weapons: [], armor: null, gear: [] },
          conditions: [],
          flags: [],
          stress: { current: 0, max: 9 },
          inventory: { items: [], gold: 0 },
        } as unknown as Character;

        if (isPlayer) {
          if (!state.players) state.players = {};
          state.players[characterId] = {
            characterId,
            type: "human",
          } as unknown as Player;
        }

        await storage.sessions.save(state);

        res.json({
          characterId,
          sessionId,
          name,
          archetypeId,
          isPlayer,
        });
      } catch (err) {
        console.error(`[/api/sessions/${sessionId}/characters POST] Error:`, err);
        res.status(500).json({ error: "Failed to create character" });
      }
    }
  );

  return router;
}
