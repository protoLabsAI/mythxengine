/**
 * HTTP-Based Storage
 *
 * Uses the web app's Payload CMS HTTP API for session persistence.
 * This ensures the agent sees the same data as the UI (characters, players, etc.)
 *
 * Falls back to file-based storage if HTTP is unavailable (dev mode).
 */

import type { SessionState } from "@rpg-mcp/types";
import { sessionManager as fileSessionManager, worldPackManager } from "./storage.js";

// Web server base URL (default: localhost:3000)
const WEB_API_BASE_URL = process.env.WEB_API_BASE_URL || "http://localhost:3000";

/**
 * HTTP-based session manager that talks to the web app's API
 */
class HTTPSessionManager {
  /**
   * Fetch full session state from Payload CMS via direct MongoDB query API
   */
  async get(sessionId: string): Promise<SessionState | null> {
    try {
      // Use Payload's REST API to get the full session document
      const response = await fetch(
        `${WEB_API_BASE_URL}/api/sessions?where[sessionId][equals]=${sessionId}&limit=1`,
        {
          headers: {
            "Accept": "application/json",
          },
        }
      );

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();

      if (!data.docs || data.docs.length === 0) {
        console.log(`[HTTPSessionManager] Session ${sessionId} not found in Payload CMS`);
        return null;
      }

      // Extract the full SessionState from the state field
      const doc = data.docs[0];
      const state = doc.state as SessionState;

      if (!state || !state.metadata) {
        console.warn(`[HTTPSessionManager] Session ${sessionId} has invalid state structure`);
        return null;
      }

      console.log(`[HTTPSessionManager] Loaded session ${sessionId} from Payload CMS`);
      console.log(`[HTTPSessionManager] Characters: ${Object.keys(state.characters || {}).length}, Players: ${Object.keys(state.players || {}).length}`);

      return state;
    } catch (error) {
      console.error(`[HTTPSessionManager] Failed to fetch from Payload CMS:`, error);
      console.log(`[HTTPSessionManager] Falling back to file-based storage`);
      return await fileSessionManager.get(sessionId);
    }
  }

  /**
   * Get or create session
   * Creates in file storage and syncs to web app
   */
  async getOrCreate(sessionId: string, name?: string): Promise<SessionState> {
    // Try to get from web app first
    const existing = await this.get(sessionId);
    if (existing) {
      return existing;
    }

    // Create in file storage (this is the source of truth for now)
    console.log(`[HTTPSessionManager] Creating new session in file storage: ${sessionId}`);
    const newState = await fileSessionManager.getOrCreate(sessionId, name);

    // TODO: Sync to web app via POST /api/sessions
    // For now, the web app will create the session when it first polls

    return newState;
  }

  /**
   * Save session state to Payload CMS
   */
  async save(state: SessionState): Promise<void> {
    const sessionId = state.metadata.id;

    try {
      // First, fetch the existing document to get its Payload ID
      const response = await fetch(
        `${WEB_API_BASE_URL}/api/sessions?where[sessionId][equals]=${sessionId}&limit=1`,
        {
          headers: {
            "Accept": "application/json",
          },
        }
      );

      if (!response.ok) {
        throw new Error(`Failed to fetch session: HTTP ${response.status}`);
      }

      const data = await response.json();

      if (!data.docs || data.docs.length === 0) {
        // Session doesn't exist in Payload, create it
        console.log(`[HTTPSessionManager] Creating new session in Payload CMS: ${sessionId}`);

        const createResponse = await fetch(
          `${WEB_API_BASE_URL}/api/sessions`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Accept": "application/json",
            },
            body: JSON.stringify({
              sessionId,
              name: state.metadata.name || `Session ${sessionId.slice(0, 8)}`,
              worldPackId: state.worldPackId,
              status: "active",
              seq: state.seq || 1,
              state,
              gameTime: state.gameTime,
            }),
          }
        );

        if (!createResponse.ok) {
          throw new Error(`Failed to create session: HTTP ${createResponse.status}`);
        }

        console.log(`[HTTPSessionManager] Created session ${sessionId} in Payload CMS`);
      } else {
        // Update existing session
        const doc = data.docs[0];
        const payloadId = doc.id;

        const updateResponse = await fetch(
          `${WEB_API_BASE_URL}/api/sessions/${payloadId}`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Accept": "application/json",
            },
            body: JSON.stringify({
              state,
              worldPackId: state.worldPackId,
              gameTime: state.gameTime,
              seq: (doc.seq || 0) + 1,
            }),
          }
        );

        if (!updateResponse.ok) {
          throw new Error(`Failed to update session: HTTP ${updateResponse.status}`);
        }

        console.log(`[HTTPSessionManager] Updated session ${sessionId} in Payload CMS`);
      }
    } catch (error) {
      console.error(`[HTTPSessionManager] Failed to save to Payload CMS:`, error);
      console.log(`[HTTPSessionManager] Falling back to file-based storage`);
      await fileSessionManager.save(state);
    }
  }

  /**
   * Delete session
   */
  async delete(sessionId: string): Promise<void> {
    await fileSessionManager.delete(sessionId);

    // TODO: Also delete from web app via DELETE /api/sessions/{sessionId}
  }

  /**
   * List all sessions
   */
  async list(): Promise<string[]> {
    // Fall back to file-based list
    return await fileSessionManager.list();
  }
}

// Export singleton instance
export const sessionManager = new HTTPSessionManager();

// Re-export world pack manager unchanged (file-based is fine for worlds)
export { worldPackManager };
