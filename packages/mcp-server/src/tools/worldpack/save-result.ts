/**
 * Save Generation Result Tool
 *
 * Saves LLM-generated content back to the session.
 */

import { z } from "zod";
import type { MCPToolEntry } from "@rpg-mcp/types";
import {
  WorldSeedSchema,
  WorldArchetypeSchema,
  WorldMonsterSchema,
  WorldItemSchema,
  WorldEncounterSchema,
  WorldLocationSchema,
  WorldNPCSchema,
  NarrativeGuidanceSchema,
  ExpandedLocationSchema,
  ExpandedArchetypeSchema,
  ExpandedNPCSchema,
  ExpandedMonsterSchema,
  WorldSituationSchema,
  WorldArcSchema,
} from "@rpg-mcp/worlds";
import {
  sessionManager,
  readManifest,
  writeManifest,
  writeStepFile,
} from "../../state/manager.js";

const SaveGenerationResultInput = z.object({
  sessionId: z.string(),
  stepId: z.string().describe("Step ID from the generation tool response"),
  result: z.unknown().describe("The LLM-generated JSON result"),
});

/**
 * Get the file path for a step type
 */
function getStepFilename(stepType: string, entityId?: string): string {
  if (stepType.startsWith("expand_")) {
    // Expansion steps go to expansions/{type}-{id}.json
    const baseType = stepType.replace("expand_", "");
    return `expansions/${baseType}-${entityId}.json`;
  }
  // Base content steps go to {type}.json
  return `${stepType}.json`;
}

/**
 * save_generation_result tool
 */
export const saveGenerationResultTool: MCPToolEntry = {
  name: "save_generation_result",
  description: "Save LLM-generated content back to the session. Call this after executing a generation prompt.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      stepId: { type: "string", description: "Step ID from the generation tool response" },
      result: { description: "The LLM-generated JSON result" },
    },
    required: ["sessionId", "stepId", "result"],
  },
  handler: async (args: unknown) => {
    const input = SaveGenerationResultInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.generation) {
      throw new Error("No generation session found");
    }

    // Find the step
    const step = session.generation.history.find(s => s.id === input.stepId);
    if (!step) {
      throw new Error(`Step not found: ${input.stepId}`);
    }

    if (step.status === "completed") {
      throw new Error(`Step already completed: ${input.stepId}`);
    }

    // Parse result based on step type
    let parsedResult: unknown;
    const result = input.result as Record<string, unknown>;

    try {
      switch (step.type) {
        case "seed": {
          parsedResult = WorldSeedSchema.parse(result);
          session.generation.worldSeed = parsedResult;
          step.generatedIds = [(parsedResult as { id: string }).id];
          break;
        }

        case "archetypes": {
          const archetypes = z.array(WorldArchetypeSchema).parse(
            (result as { archetypes: unknown }).archetypes || result
          );
          session.generation.generatedContent.archetypes.push(...archetypes);
          step.generatedIds = archetypes.map(a => a.id);
          break;
        }

        case "monsters": {
          const monsters = z.array(WorldMonsterSchema).parse(
            (result as { monsters: unknown }).monsters || result
          );
          session.generation.generatedContent.monsters.push(...monsters);
          step.generatedIds = monsters.map(m => m.id);
          break;
        }

        case "items": {
          const items = z.array(WorldItemSchema).parse(
            (result as { items: unknown }).items || result
          );
          session.generation.generatedContent.items.push(...items);
          step.generatedIds = items.map(i => i.id);
          break;
        }

        case "encounters": {
          const encounters = z.array(WorldEncounterSchema).parse(
            (result as { encounters: unknown }).encounters || result
          );
          session.generation.generatedContent.encounters.push(...encounters);
          step.generatedIds = encounters.map(e => e.id);
          break;
        }

        case "locations": {
          const locations = z.array(WorldLocationSchema).parse(
            (result as { locations: unknown }).locations || result
          );
          session.generation.generatedContent.locations.push(...locations);
          step.generatedIds = locations.map(l => l.id);
          break;
        }

        case "npcs": {
          const npcs = z.array(WorldNPCSchema).parse(
            (result as { npcs: unknown }).npcs || result
          );
          session.generation.generatedContent.npcs.push(...npcs);
          step.generatedIds = npcs.map(n => n.id);
          break;
        }

        case "narrative": {
          const narrative = NarrativeGuidanceSchema.parse(
            (result as { narrative: unknown }).narrative || result
          );
          session.generation.generatedContent.narrative = narrative;
          step.generatedIds = ["narrative"];
          break;
        }

        case "situations": {
          const situations = z.array(WorldSituationSchema).parse(
            (result as { situations: unknown }).situations || result
          );
          session.generation.generatedContent.situations.push(...situations);
          step.generatedIds = situations.map(s => s.id);
          break;
        }

        case "arcs": {
          const arcs = z.array(WorldArcSchema).parse(
            (result as { arcs: unknown }).arcs || result
          );
          session.generation.generatedContent.arcs.push(...arcs);
          step.generatedIds = arcs.map(a => a.id);
          break;
        }

        case "expand_location": {
          const expanded = ExpandedLocationSchema.parse(
            (result as { expandedLocation: unknown }).expandedLocation || result
          );
          session.generation.expansions.locations.push(expanded);
          step.generatedIds = [expanded.id];
          break;
        }

        case "expand_archetype": {
          const expanded = ExpandedArchetypeSchema.parse(
            (result as { expandedArchetype: unknown }).expandedArchetype || result
          );
          session.generation.expansions.archetypes.push(expanded);
          step.generatedIds = [expanded.id];
          break;
        }

        case "expand_npc": {
          const expanded = ExpandedNPCSchema.parse(
            (result as { expandedNPC: unknown }).expandedNPC || result
          );
          session.generation.expansions.npcs.push(expanded);
          step.generatedIds = [expanded.id];
          break;
        }

        case "expand_monster": {
          const expanded = ExpandedMonsterSchema.parse(
            (result as { expandedMonster: unknown }).expandedMonster || result
          );
          session.generation.expansions.monsters.push(expanded);
          step.generatedIds = [expanded.id];
          break;
        }

        default:
          throw new Error(`Unknown step type: ${step.type}`);
      }
    } catch (error) {
      step.status = "failed";
      step.error = error instanceof Error ? error.message : String(error);
      step.completedAt = new Date().toISOString();
      await sessionManager.save(session);

      // Also update manifest if it exists
      const manifest = await readManifest(input.sessionId);
      if (manifest) {
        // Match by stepId to handle duplicate step types correctly
        const manifestStep = manifest.steps.find(
          (s) => s.stepId === step.id || (s.type === step.type && !s.stepId)
        );
        if (manifestStep) {
          manifestStep.stepId = step.id; // Ensure stepId is persisted
          manifestStep.status = "failed";
          manifestStep.error = step.error;
          manifestStep.completedAt = step.completedAt;
          await writeManifest(input.sessionId, manifest);
        }
      }

      throw error;
    }

    // Mark step complete
    step.status = "completed";
    step.completedAt = new Date().toISOString();

    // Update overall status
    const hasInProgress = session.generation.history.some(s => s.status === "in_progress");
    if (!hasInProgress) {
      if (session.generation.status === "seeding") {
        session.generation.status = "generating";
      } else if (session.generation.status === "expanding") {
        // Check if we have all expansions
        const allExpanded = true; // Could add more sophisticated checking
        if (allExpanded) {
          session.generation.status = "generating";
        }
      }
    }

    await sessionManager.save(session);

    // Write step file and update manifest
    const entityId = step.generatedIds?.[0];
    const filename = getStepFilename(step.type, entityId);

    // Write the parsed result to step file
    await writeStepFile(input.sessionId, filename, parsedResult);

    // Update manifest
    const manifest = await readManifest(input.sessionId);
    if (manifest) {
      // Match by stepId to handle duplicate step types correctly
      const manifestStep = manifest.steps.find(
        (s) => s.stepId === step.id || (s.type === step.type && !s.stepId)
      );
      if (manifestStep) {
        manifestStep.stepId = step.id; // Ensure stepId is persisted
        manifestStep.status = "completed";
        manifestStep.completedAt = step.completedAt;
        manifestStep.generatedIds = step.generatedIds;
        manifestStep.file = filename;
      }

      // Update manifest status to match session status (except idle which isn't valid for manifest)
      if (session.generation.status !== "idle") {
        manifest.status = session.generation.status;
      }
      await writeManifest(input.sessionId, manifest);
    }

    return {
      message: `Saved ${step.type} result`,
      stepId: step.id,
      generatedIds: step.generatedIds,
      status: session.generation.status,
      file: filename,
    };
  },
};

export const saveResultTools = [saveGenerationResultTool];
