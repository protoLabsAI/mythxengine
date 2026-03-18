/**
 * World Pack Routes
 *
 * GET    /api/worlds                     — List worlds
 * POST   /api/worlds/import              — Import world pack JSON
 * GET    /api/worlds/:id/archetypes      — Get archetypes
 * GET    /api/worlds/:id/name-suggestions — Get name suggestions
 * GET    /api/worlds/:id/sessions        — Get sessions for a world
 */

import { Router, type Request, type Response } from "express";
import type { StorageRoot } from "@rpg-mcp/storage";

interface ArchetypeResponse {
  id: string;
  name: string;
  tagline: string;
  description: string;
  playstyle: string;
  starting: {
    abilities: { STR: number; AGI: number; WIT: number; CON: number };
    hp: number;
    maxHp: number;
  };
  startingItems: string[];
  features: Array<{ id: string; name: string; description: string }>;
}

export function createWorldsRouter(storage: StorageRoot): Router {
  const router = Router();

  // GET /api/worlds — List all completed worlds
  router.get("/worlds", async (_req: Request, res: Response) => {
    try {
      const packIds = await storage.worldPacks.list();
      const worlds = [];

      for (const packId of packIds) {
        const pack = (await storage.worldPacks.get(packId)) as {
          meta?: {
            id?: string;
            name?: string;
            tagline?: string;
            settings?: { lethality?: string };
          };
        } | null;

        if (!pack) continue;

        worlds.push({
          id: packId,
          name: pack.meta?.name ?? packId,
          description: pack.meta?.tagline ?? undefined,
          tier: pack.meta?.settings?.lethality,
        });
      }

      res.json({ worlds });
    } catch (error) {
      console.error("Failed to list worlds:", error);
      res.status(500).json({ worlds: [], error: "Failed to list worlds" });
    }
  });

  // POST /api/worlds/import — Import a world pack JSON
  router.post("/worlds/import", async (req: Request, res: Response) => {
    try {
      const upsert = req.query.upsert === "true";
      const overridePackId = req.query.packId as string | undefined;

      let data: Record<string, unknown>;
      try {
        data = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      } catch {
        res.status(400).json({ error: "Invalid JSON" });
        return;
      }

      if (!data || !data.meta || typeof data.meta !== "object") {
        res.status(400).json({ error: 'Missing or invalid "meta" field' });
        return;
      }

      const meta = data.meta as { id?: string; name?: string };
      if (!meta.id || !meta.name) {
        res.status(400).json({
          error: 'Missing "meta.id" or "meta.name"',
        });
        return;
      }

      const packId = overridePackId || meta.id;

      // Check if it already exists
      const existing = await storage.worldPacks.get(packId);
      if (existing && !upsert) {
        res.json({
          success: true,
          packId,
          action: "skipped",
          message: `World pack "${packId}" already exists (use ?upsert=true to update)`,
        });
        return;
      }

      await storage.worldPacks.save(packId, data);

      const action = existing ? "updated" : "created";
      res.json({
        success: true,
        packId,
        action,
        message: `World pack "${packId}" ${action} successfully`,
      });
    } catch (err) {
      console.error("World pack import error:", err);
      res.status(500).json({
        error: err instanceof Error ? err.message : "Import failed",
      });
    }
  });

  // GET /api/worlds/:worldId/archetypes — Get archetypes
  router.get(
    "/worlds/:worldId/archetypes",
    async (req: Request<{ worldId: string }>, res: Response) => {
      const { worldId } = req.params;

      try {
        const pack = (await storage.worldPacks.get(worldId)) as {
          archetypes?: Record<
            string,
            {
              id?: string;
              name?: string;
              tagline?: string;
              description?: string;
              playstyle?: string;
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
              startingItems?: string[];
              features?: Array<{
                id?: string;
                name?: string;
                description?: string;
              }>;
            }
          >;
        } | null;

        if (!pack) {
          res.status(404).json({ error: "World not found", archetypes: [] });
          return;
        }

        const archetypesRecord = pack.archetypes ?? {};
        const archetypes: ArchetypeResponse[] = [];

        for (const [id, archetype] of Object.entries(archetypesRecord)) {
          if (!archetype || typeof archetype !== "object") continue;

          const starting = archetype.starting ?? {};
          const abilities = starting.abilities ?? {};

          archetypes.push({
            id: archetype.id ?? id,
            name: archetype.name ?? id,
            tagline: archetype.tagline ?? "",
            description: archetype.description ?? "",
            playstyle: archetype.playstyle ?? "",
            starting: {
              abilities: {
                STR: abilities.STR ?? 0,
                AGI: abilities.AGI ?? 0,
                WIT: abilities.WIT ?? 0,
                CON: abilities.CON ?? 0,
              },
              hp: starting.hp ?? 10,
              maxHp: starting.maxHp ?? starting.hp ?? 10,
            },
            startingItems: archetype.startingItems ?? [],
            features: (archetype.features ?? []).map((f, index) => ({
              id: f?.id ?? `feature-${index}`,
              name: f?.name ?? "Unknown Feature",
              description: f?.description ?? "",
            })),
          });
        }

        res.json({ archetypes });
      } catch (err) {
        console.error(`[/api/worlds/${worldId}/archetypes] Error:`, err);
        res.status(500).json({ error: "Failed to fetch archetypes", archetypes: [] });
      }
    }
  );

  // GET /api/worlds/:worldId/name-suggestions — Get name suggestions from NPCs
  router.get(
    "/worlds/:worldId/name-suggestions",
    async (req: Request<{ worldId: string }>, res: Response) => {
      const { worldId } = req.params;

      try {
        const pack = (await storage.worldPacks.get(worldId)) as {
          npcs?: Record<string, { name?: string }>;
        } | null;

        if (!pack) {
          res.json({ suggestions: [] });
          return;
        }

        const npcNames = Object.values(pack.npcs ?? {})
          .map((npc) => {
            const name = npc.name ?? "";
            return name.split(" ")[0];
          })
          .filter((name) => name.length >= 2);

        const uniqueNames = [...new Set(npcNames)];
        const shuffled = uniqueNames.sort(() => Math.random() - 0.5);
        const suggestions = shuffled.slice(0, 6);

        res.json({ suggestions });
      } catch (err) {
        console.error(`[/api/worlds/${worldId}/name-suggestions] Error:`, err);
        res.json({ suggestions: [] });
      }
    }
  );

  // GET /api/worlds/:worldId/sessions — Get sessions for this world
  router.get(
    "/worlds/:worldId/sessions",
    async (req: Request<{ worldId: string }>, res: Response) => {
      const { worldId } = req.params;

      try {
        // Get world info
        const pack = (await storage.worldPacks.get(worldId)) as {
          meta?: { name?: string; tagline?: string };
        } | null;

        const world = {
          id: worldId,
          name: pack?.meta?.name ?? worldId,
          description: pack?.meta?.tagline,
          exists: !!pack,
        };

        // Find sessions with this worldPackId
        const allSessionIds = await storage.sessions.list();
        const sessions = [];

        for (const id of allSessionIds) {
          const state = await storage.sessions.get(id);
          if (!state || state.worldPackId !== worldId) continue;

          sessions.push({
            id: state.metadata?.id ?? id,
            name: state.metadata?.name ?? `Session ${id.slice(0, 8)}`,
            createdAt: state.metadata?.createdAt,
            lastPlayed: state.metadata.updatedAt,
          });
        }

        res.json({ world, sessions });
      } catch (error) {
        console.error("Failed to list sessions:", error);
        res.status(500).json({
          world: { id: worldId, name: worldId, exists: false },
          sessions: [],
          error: "Failed to list sessions",
        });
      }
    }
  );

  return router;
}
