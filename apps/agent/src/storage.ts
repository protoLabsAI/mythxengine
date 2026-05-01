/**
 * File-Based Storage
 *
 * Uses SessionManager and WorldPackManager from @mythxengine/mcp-server
 * for file-based persistence. Data directory is controlled by
 * RPG_MCP_DATA_DIR environment variable.
 *
 * Default: ./data (relative to where the server runs)
 * For development, set RPG_MCP_DATA_DIR to the monorepo's data folder.
 */

import { SessionManager, WorldPackManager } from "@mythxengine/mcp-server/state";

// ============================================================================
// Singleton Instances
// ============================================================================

/**
 * File-based session manager
 * Uses RPG_MCP_DATA_DIR for storage (default: ./data)
 */
export const sessionManager = new SessionManager();

/**
 * File-based world pack manager
 * Uses RPG_MCP_DATA_DIR/worlds for storage
 */
export const worldPackManager = new WorldPackManager();
