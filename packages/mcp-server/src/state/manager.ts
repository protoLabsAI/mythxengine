/**
 * File-based session state persistence
 * Adapted from rogue-borg shared-mcp-state
 */

import { readFile, writeFile, mkdir, rm, readdir, rename } from "fs/promises";
import { join } from "path";
import { randomUUID } from "crypto";
import { z } from "zod";
import type { SessionState, GenerationManifest, ManifestStep } from "@rpg-mcp/types";
import { createEmptySession } from "@rpg-mcp/types";

// Zod schema for manifest validation
const ManifestStepSchema = z.object({
  type: z.string(),
  stepId: z.string().optional(),
  status: z.enum(["in_progress", "completed", "failed"]),
  file: z.string().optional(),
  completedAt: z.string().optional(),
  error: z.string().optional(),
  generatedIds: z.array(z.string()).optional(),
});

const GenerationManifestSchema = z.object({
  sessionId: z.string(),
  campaignSeed: z.string(),
  tier: z.enum(["small", "medium", "large"]),
  rulesConfig: z.unknown().optional(),
  settings: z.object({
    lethality: z.enum(["low", "medium", "high", "brutal"]).optional(),
    magicLevel: z.enum(["none", "rare", "common", "high"]).optional(),
    technologyLevel: z.enum(["primitive", "medieval", "renaissance", "industrial", "modern", "futuristic"]).optional(),
    supernaturalPresence: z.enum(["subtle", "common", "pervasive"]).optional(),
  }).optional(),
  createdAt: z.string(),
  status: z.enum(["seeding", "generating", "expanding", "assembling", "complete"]),
  steps: z.array(ManifestStepSchema),
});

// Default data directory
const DATA_DIR = process.env.RPG_MCP_DATA_DIR || join(process.cwd(), "data");
const GENERATION_DIR = join(DATA_DIR, "generation");

function getSessionPath(sessionId: string): string {
  return join(DATA_DIR, `${sessionId}.session.json`);
}

// ============================================================================
// Generation Directory Helpers
// ============================================================================

/**
 * Get the generation directory for a session
 */
export function getGenerationDir(sessionId: string): string {
  validateSessionId(sessionId);
  return join(GENERATION_DIR, sessionId);
}

/**
 * Ensure the generation directory exists
 */
export async function ensureGenerationDir(sessionId: string): Promise<string> {
  const dir = getGenerationDir(sessionId);
  await mkdir(dir, { recursive: true });
  await mkdir(join(dir, "expansions"), { recursive: true });
  return dir;
}

/**
 * Write a step file atomically (temp file + rename)
 */
export async function writeStepFile(
  sessionId: string,
  filename: string,
  data: unknown
): Promise<void> {
  const dir = getGenerationDir(sessionId);
  const targetPath = join(dir, filename);
  const tempPath = join(dir, `.${randomUUID()}.tmp`);

  await writeFile(tempPath, JSON.stringify(data, null, 2), "utf-8");
  await rename(tempPath, targetPath);
}

/**
 * Read a step file
 */
export async function readStepFile(
  sessionId: string,
  filename: string
): Promise<unknown | null> {
  const dir = getGenerationDir(sessionId);
  const path = join(dir, filename);

  try {
    const content = await readFile(path, "utf-8");
    return JSON.parse(content);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

/**
 * Read the generation manifest with validation
 */
export async function readManifest(sessionId: string): Promise<GenerationManifest | null> {
  const result = await readStepFile(sessionId, "manifest.json");
  if (result === null) {
    return null;
  }

  // Validate manifest structure
  const parsed = GenerationManifestSchema.safeParse(result);
  if (!parsed.success) {
    throw new Error(`Invalid manifest format: ${parsed.error.message}`);
  }

  return parsed.data;
}

/**
 * Write the generation manifest atomically
 */
export async function writeManifest(
  sessionId: string,
  manifest: GenerationManifest
): Promise<void> {
  await writeStepFile(sessionId, "manifest.json", manifest);
}

/**
 * Create initial manifest for a new generation session
 */
export function createManifest(
  sessionId: string,
  campaignSeed: string,
  tier: "small" | "medium" | "large",
  settings?: GenerationManifest["settings"],
  rulesConfig?: unknown
): GenerationManifest {
  return {
    sessionId,
    campaignSeed,
    tier,
    rulesConfig,
    settings,
    createdAt: new Date().toISOString(),
    status: "seeding",
    steps: [],
  };
}

/**
 * Add a step to the manifest
 */
export function addManifestStep(
  manifest: GenerationManifest,
  type: string,
  file?: string
): ManifestStep {
  const step: ManifestStep = {
    type,
    status: "in_progress",
    file,
  };
  manifest.steps.push(step);
  return step;
}

/**
 * Find a step in the manifest by type
 */
export function findManifestStep(
  manifest: GenerationManifest,
  type: string
): ManifestStep | undefined {
  return manifest.steps.find((s) => s.type === type);
}

/**
 * Update a step's status in the manifest
 * @returns true if step was found and updated, false otherwise
 */
export function updateManifestStep(
  manifest: GenerationManifest,
  type: string,
  updates: Partial<ManifestStep>
): boolean {
  const step = manifest.steps.find((s) => s.type === type);
  if (step) {
    Object.assign(step, updates);
    return true;
  }
  return false;
}

/**
 * List all step files in the generation directory
 */
export async function listStepFiles(sessionId: string): Promise<string[]> {
  const dir = getGenerationDir(sessionId);
  try {
    const files = await readdir(dir);
    return files.filter((f) => f.endsWith(".json") && f !== "manifest.json");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

/**
 * List all expansion files in the generation directory
 */
export async function listExpansionFiles(sessionId: string): Promise<string[]> {
  const dir = join(getGenerationDir(sessionId), "expansions");
  try {
    const files = await readdir(dir);
    return files.filter((f) => f.endsWith(".json"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

// ============================================================================
// Session State Persistence
// ============================================================================

/**
 * Validate session ID format
 */
function validateSessionId(sessionId: string): void {
  if (!/^[a-z0-9-_]+$/i.test(sessionId)) {
    throw new Error(
      `Invalid session ID: ${sessionId}. Must contain only alphanumeric characters, hyphens, and underscores`
    );
  }
}

/**
 * Load a session from disk
 */
export async function loadSession(sessionId: string): Promise<SessionState | null> {
  validateSessionId(sessionId);

  try {
    const path = getSessionPath(sessionId);
    const content = await readFile(path, "utf-8");
    return JSON.parse(content) as SessionState;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

/**
 * Save a session to disk
 */
export async function saveSession(state: SessionState): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });

  const path = getSessionPath(state.metadata.id);
  const updated: SessionState = {
    ...state,
    metadata: {
      ...state.metadata,
      updatedAt: new Date().toISOString(),
    },
  };

  await writeFile(path, JSON.stringify(updated, null, 2), "utf-8");
}

/**
 * Get or create a session
 */
export async function getOrCreateSession(
  sessionId: string,
  name?: string
): Promise<SessionState> {
  validateSessionId(sessionId);

  const existing = await loadSession(sessionId);
  if (existing) {
    return existing;
  }

  const newSession = createEmptySession(sessionId, name || sessionId);
  await saveSession(newSession);
  return newSession;
}

/**
 * Delete a session
 */
export async function deleteSession(sessionId: string): Promise<void> {
  validateSessionId(sessionId);

  try {
    const path = getSessionPath(sessionId);
    await rm(path, { force: true });
  } catch {
    // Ignore errors (file may not exist)
  }
}

/**
 * List all sessions
 */
export async function listSessions(): Promise<string[]> {
  try {
    await mkdir(DATA_DIR, { recursive: true });
    const files = await readdir(DATA_DIR);
    return files
      .filter((f) => f.endsWith(".session.json"))
      .map((f) => f.replace(".session.json", ""));
  } catch {
    return [];
  }
}

/**
 * Session state manager class for convenient access
 */
export class SessionManager {
  private cache: Map<string, SessionState> = new Map();

  async get(sessionId: string): Promise<SessionState | null> {
    // Check cache first
    const cached = this.cache.get(sessionId);
    if (cached) {
      return cached;
    }

    const session = await loadSession(sessionId);
    if (session) {
      this.cache.set(sessionId, session);
    }
    return session;
  }

  async getOrCreate(sessionId: string, name?: string): Promise<SessionState> {
    const session = await getOrCreateSession(sessionId, name);
    this.cache.set(sessionId, session);
    return session;
  }

  async save(state: SessionState): Promise<void> {
    await saveSession(state);
    this.cache.set(state.metadata.id, state);
  }

  async delete(sessionId: string): Promise<void> {
    await deleteSession(sessionId);
    this.cache.delete(sessionId);
  }

  async list(): Promise<string[]> {
    return listSessions();
  }

  clearCache(): void {
    this.cache.clear();
  }
}

// Singleton instance
export const sessionManager = new SessionManager();
