/**
 * @rpg-mcp/storage
 *
 * File-based storage layer for MythxEngine.
 * Provides managers for sessions, world packs, config, chat history, and media.
 */

// Schemas
export * from "./schemas/index.js";

// Managers
export { FileSessionManager } from "./managers/session-manager.js";
export { FileWorldPackManager } from "./managers/worldpack-manager.js";
export { FileGenerationManager } from "./managers/generation-manager.js";
export { FileConfigManager } from "./managers/config-manager.js";
export { FileChatHistoryManager } from "./managers/chat-history-manager.js";
export { FileMediaManager } from "./managers/media-manager.js";

// StorageRoot
export { createStorageRoot, type StorageRoot } from "./storage-root.js";

// Migration
export { needsMigration, migrateV0ToV1, type MigrationResult } from "./migrate-v0-to-v1.js";

// Utilities
export {
  atomicWriteFile,
  atomicWriteJSON,
  appendJSONL,
  readJSONL,
  readRecentJSONL,
  countJSONL,
  clearJSONL,
  ensureDir,
} from "./utils/index.js";
