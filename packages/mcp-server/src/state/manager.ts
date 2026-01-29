/**
 * File-based session state persistence
 * Adapted from rogue-borg shared-mcp-state
 */

import { readFile, writeFile, mkdir, rm, readdir } from "fs/promises";
import { join } from "path";
import type { SessionState } from "@rpg-mcp/types";
import { createEmptySession } from "@rpg-mcp/types";

// Default data directory
const DATA_DIR = process.env.RPG_MCP_DATA_DIR || join(process.cwd(), "data");

function getSessionPath(sessionId: string): string {
  return join(DATA_DIR, `${sessionId}.session.json`);
}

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
