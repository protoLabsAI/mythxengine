/**
 * StorageRoot — single entry point for all file-based storage.
 *
 * Usage:
 *   const storage = createStorageRoot('/path/to/data');
 *   const session = await storage.sessions.get('my-session');
 *   const ctx = storage.toToolContext(getRules, eventBus);
 */

import type { ToolContext, IEventBus, GetRulesFunction } from "@rpg-mcp/types";
import { nullEventBus } from "@rpg-mcp/types";
import { FileSessionManager } from "./managers/session-manager.js";
import { FileWorldPackManager } from "./managers/worldpack-manager.js";
import { FileGenerationManager } from "./managers/generation-manager.js";
import { FileConfigManager } from "./managers/config-manager.js";
import { FileChatHistoryManager } from "./managers/chat-history-manager.js";
import { FileMediaManager } from "./managers/media-manager.js";

export interface StorageRoot {
  /** Root data directory */
  readonly rootDir: string;

  /** Session state manager */
  readonly sessions: FileSessionManager;

  /** World pack manager */
  readonly worldPacks: FileWorldPackManager;

  /** World generation manager */
  readonly generation: FileGenerationManager;

  /** Application config manager */
  readonly config: FileConfigManager;

  /** Chat history manager (per-session JSONL) */
  readonly chatHistory: FileChatHistoryManager;

  /** Media file manager (per-session) */
  readonly media: FileMediaManager;

  /**
   * Create a ToolContext for shared tools.
   * @param getRules - Function to resolve rules for a session
   * @param eventBus - Optional event bus (defaults to nullEventBus)
   */
  toToolContext(getRules: GetRulesFunction, eventBus?: IEventBus): ToolContext;
}

/**
 * Create a StorageRoot from a data directory path.
 */
export function createStorageRoot(rootDir: string): StorageRoot {
  const sessions = new FileSessionManager(rootDir);
  const worldPacks = new FileWorldPackManager(rootDir);
  const generation = new FileGenerationManager(rootDir);
  const config = new FileConfigManager(rootDir);
  const chatHistory = new FileChatHistoryManager(rootDir);
  const media = new FileMediaManager(rootDir);

  return {
    rootDir,
    sessions,
    worldPacks,
    generation,
    config,
    chatHistory,
    media,

    toToolContext(getRules: GetRulesFunction, eventBus?: IEventBus): ToolContext {
      return {
        sessions,
        worldPacks,
        getRules,
        eventBus: eventBus ?? nullEventBus,
      };
    },
  };
}
