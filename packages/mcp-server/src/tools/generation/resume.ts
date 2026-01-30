/**
 * Resume Generation Tool
 *
 * Resumes an interrupted world generation session from file-based state.
 */

import { z } from "zod";
import type { MCPToolEntry, GenerationManifest } from "@rpg-mcp/types";
import { createEmptyGenerationSession } from "@rpg-mcp/types";
import {
  sessionManager,
  readManifest,
  readStepFile,
  listStepFiles,
  listExpansionFiles,
  getGenerationDir,
} from "../../state/manager.js";

// Basic validation schema for generated content items (must have id)
const ContentItemSchema = z.object({ id: z.string().min(1) }).passthrough();

// Validation helpers
function isValidContentArray(data: unknown): data is unknown[] {
  if (!Array.isArray(data)) return false;
  // Validate that all items have id field
  for (const item of data) {
    const result = ContentItemSchema.safeParse(item);
    if (!result.success) return false;
  }
  return true;
}

function isValidWorldSeed(data: unknown): boolean {
  // World seed should be an object with meta field at minimum
  if (typeof data !== "object" || data === null) return false;
  return "meta" in data;
}

const ResumeGenerationInput = z.object({
  sessionId: z.string(),
  reconstruct: z.boolean().optional().default(false).describe("If true, reconstruct session.generation from step files"),
});

interface StepStatus {
  type: string;
  status: "completed" | "in_progress" | "failed" | "missing";
  file?: string;
  error?: string;
  generatedIds?: string[];
}

interface ResumeResult {
  sessionId: string;
  generationDir: string;
  manifestStatus: GenerationManifest["status"] | "no_manifest";
  steps: StepStatus[];
  completedSteps: string[];
  incompleteSteps: string[];
  failedSteps: string[];
  missingFiles: string[];
  reconstructed: boolean;
  message: string;
}

/**
 * Analyze step files vs manifest to find discrepancies
 */
async function analyzeGenerationState(
  sessionId: string,
  manifest: GenerationManifest | null
): Promise<{
  steps: StepStatus[];
  completedSteps: string[];
  incompleteSteps: string[];
  failedSteps: string[];
  missingFiles: string[];
}> {
  const steps: StepStatus[] = [];
  const completedSteps: string[] = [];
  const incompleteSteps: string[] = [];
  const failedSteps: string[] = [];
  const missingFiles: string[] = [];

  if (!manifest) {
    return { steps, completedSteps, incompleteSteps, failedSteps, missingFiles };
  }

  // Check each step in manifest
  for (const step of manifest.steps) {
    const stepStatus: StepStatus = {
      type: step.type,
      status: step.status,
      file: step.file,
      error: step.error,
      generatedIds: step.generatedIds,
    };

    if (step.status === "completed") {
      // Verify file exists
      if (step.file) {
        const data = await readStepFile(sessionId, step.file);
        if (data) {
          completedSteps.push(step.type);
        } else {
          stepStatus.status = "missing";
          missingFiles.push(step.file);
        }
      } else {
        completedSteps.push(step.type);
      }
    } else if (step.status === "in_progress") {
      incompleteSteps.push(step.type);
    } else if (step.status === "failed") {
      failedSteps.push(step.type);
    }

    steps.push(stepStatus);
  }

  // Check for orphan files not in manifest
  const stepFiles = await listStepFiles(sessionId);
  const expansionFiles = await listExpansionFiles(sessionId);
  const allFiles = [...stepFiles, ...expansionFiles.map((f) => `expansions/${f}`)];

  for (const file of allFiles) {
    const inManifest = manifest.steps.some((s) => s.file === file);
    if (!inManifest) {
      // Orphan file - has data but not tracked in manifest
      const type = file.replace(".json", "").replace("expansions/", "");
      steps.push({
        type: `orphan:${type}`,
        status: "completed",
        file,
      });
    }
  }

  return { steps, completedSteps, incompleteSteps, failedSteps, missingFiles };
}

/**
 * Reconstruct session.generation from step files
 */
async function reconstructSessionGeneration(
  sessionId: string,
  manifest: GenerationManifest
): Promise<void> {
  const session = await sessionManager.get(sessionId);
  if (!session) {
    throw new Error(`Session not found: ${sessionId}`);
  }

  // Initialize generation if needed
  if (!session.generation) {
    session.generation = createEmptyGenerationSession();
  }

  // Load world seed with validation
  const seedData = await readStepFile(sessionId, "seed.json");
  if (seedData && isValidWorldSeed(seedData)) {
    session.generation.worldSeed = seedData;
  }

  // Load base content types
  const contentTypes = [
    { file: "archetypes.json", key: "archetypes" },
    { file: "monsters.json", key: "monsters" },
    { file: "items.json", key: "items" },
    { file: "encounters.json", key: "encounters" },
    { file: "locations.json", key: "locations" },
    { file: "npcs.json", key: "npcs" },
    { file: "narrative.json", key: "narrative" },
    { file: "situations.json", key: "situations" },
    { file: "arcs.json", key: "arcs" },
  ] as const;

  for (const { file, key } of contentTypes) {
    const data = await readStepFile(sessionId, file);
    if (data) {
      if (key === "narrative") {
        // Narrative is a plain object, not an array
        if (typeof data === "object" && data !== null) {
          session.generation.generatedContent.narrative = data;
        }
      } else {
        // Handle wrapped arrays (e.g., { archetypes: [...] }) or direct arrays
        const dataObj = data as Record<string, unknown>;
        const unwrapped = dataObj[key] ?? data;
        // Validate array items have id field before assignment
        if (isValidContentArray(unwrapped)) {
          (session.generation.generatedContent as Record<string, unknown[]>)[key] = unwrapped;
        }
      }
    }
  }

  // Load expansion files with validation
  const expansionFiles = await listExpansionFiles(sessionId);
  for (const file of expansionFiles) {
    const data = await readStepFile(sessionId, `expansions/${file}`);
    if (!data) continue;

    // Validate expansion data has id field
    const validationResult = ContentItemSchema.safeParse(data);
    if (!validationResult.success) continue;

    if (file.startsWith("location-")) {
      session.generation.expansions.locations.push(data);
    } else if (file.startsWith("archetype-")) {
      session.generation.expansions.archetypes.push(data);
    } else if (file.startsWith("npc-")) {
      session.generation.expansions.npcs.push(data);
    } else if (file.startsWith("monster-")) {
      session.generation.expansions.monsters.push(data);
    }
  }

  // Reconstruct history from manifest steps
  session.generation.history = manifest.steps.map((step, index) => ({
    id: `reconstructed-${index}`,
    type: step.type,
    startedAt: manifest.createdAt,
    completedAt: step.completedAt || null,
    status: step.status,
    error: step.error,
    generatedIds: step.generatedIds || [],
  }));

  // Update status
  session.generation.status = manifest.status;

  // Save reconstructed session
  await sessionManager.save(session);
}

/**
 * resume_generation tool
 */
export const resumeGenerationTool: MCPToolEntry = {
  name: "resume_generation",
  description:
    "Resume an interrupted world generation session. Reads manifest and step files to report status and optionally reconstruct session state.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      reconstruct: {
        type: "boolean",
        description: "If true, reconstruct session.generation from step files",
      },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = ResumeGenerationInput.parse(args);

    // Check if session exists
    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Read manifest
    const manifest = await readManifest(input.sessionId);
    const generationDir = getGenerationDir(input.sessionId);

    // If no manifest, check if generation dir exists
    if (!manifest) {
      const stepFiles = await listStepFiles(input.sessionId);
      if (stepFiles.length === 0) {
        return {
          sessionId: input.sessionId,
          generationDir,
          manifestStatus: "no_manifest",
          steps: [],
          completedSteps: [],
          incompleteSteps: [],
          failedSteps: [],
          missingFiles: [],
          reconstructed: false,
          message: "No generation manifest found. Start a new world generation with generate_world_seed.",
        } satisfies ResumeResult;
      }

      // Has orphan files but no manifest
      return {
        sessionId: input.sessionId,
        generationDir,
        manifestStatus: "no_manifest",
        steps: stepFiles.map((f) => ({
          type: `orphan:${f.replace(".json", "")}`,
          status: "completed" as const,
          file: f,
        })),
        completedSteps: [],
        incompleteSteps: [],
        failedSteps: [],
        missingFiles: [],
        reconstructed: false,
        message: `Found ${stepFiles.length} orphan step files but no manifest. Manual recovery may be needed.`,
      } satisfies ResumeResult;
    }

    // Analyze current state
    const analysis = await analyzeGenerationState(input.sessionId, manifest);

    // Optionally reconstruct session state
    let reconstructed = false;
    if (input.reconstruct && analysis.completedSteps.length > 0) {
      await reconstructSessionGeneration(input.sessionId, manifest);
      reconstructed = true;
    }

    // Build result message
    let message = "";
    if (analysis.completedSteps.length === 0) {
      message = "Generation not started or no steps completed.";
    } else if (analysis.incompleteSteps.length > 0) {
      message = `Generation interrupted. ${analysis.completedSteps.length} steps completed, ${analysis.incompleteSteps.length} in progress: ${analysis.incompleteSteps.join(", ")}. Re-run the interrupted generation tool.`;
    } else if (analysis.failedSteps.length > 0) {
      message = `Generation has ${analysis.failedSteps.length} failed steps: ${analysis.failedSteps.join(", ")}. Re-run the failed generation tool.`;
    } else if (analysis.missingFiles.length > 0) {
      message = `Warning: ${analysis.missingFiles.length} step files missing. May need to re-run those steps.`;
    } else {
      message = `Generation complete with ${analysis.completedSteps.length} steps. Ready for assemble_world_pack.`;
    }

    if (reconstructed) {
      message += " Session state reconstructed from step files.";
    }

    return {
      sessionId: input.sessionId,
      generationDir,
      manifestStatus: manifest.status,
      steps: analysis.steps,
      completedSteps: analysis.completedSteps,
      incompleteSteps: analysis.incompleteSteps,
      failedSteps: analysis.failedSteps,
      missingFiles: analysis.missingFiles,
      reconstructed,
      message,
    } satisfies ResumeResult;
  },
};

export const resumeTools = [resumeGenerationTool];
