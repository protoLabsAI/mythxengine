import { AbilitiesSchema } from "@mythxengine/types";
import { z } from "zod";

/**
 * Validation schema for one archetype returned by
 * `GET /api/worlds/:worldId/archetypes`. Shared by every solo-wizard step
 * that fetches that endpoint (ArchetypeSelectionStep, PartyConfigStep).
 */
export const ArchetypeApiSchema = z.object({
  id: z.string(),
  name: z.string(),
  tagline: z.string(),
  description: z.string(),
  playstyle: z.string(),
  imageUrl: z.string().optional(),
  starting: z.object({
    /** The world's own abilities, in the world's order (#1245). */
    abilities: AbilitiesSchema,
    hp: z.number(),
    maxHp: z.number(),
  }),
  startingItems: z.array(z.string()),
  features: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string(),
    })
  ),
});

/** Validation schema for the whole archetypes response body. */
export const ArchetypesResponseSchema = z.object({
  archetypes: z.array(ArchetypeApiSchema),
});

export type ArchetypeApi = z.infer<typeof ArchetypeApiSchema>;
export type ArchetypesResponse = z.infer<typeof ArchetypesResponseSchema>;
