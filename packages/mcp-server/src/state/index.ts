/**
 * State management exports
 *
 * File-based persistence for sessions and world packs.
 */

export {
  SessionManager,
  sessionManager,
  loadSession,
  saveSession,
  getOrCreateSession,
  deleteSession,
  listSessions,
} from "./manager.js";

// Generation helpers (used by legacy expansion tools — will be removed
// when expansion tools are migrated to shared tools)
export {
  getGenerationDir,
  ensureGenerationDir,
  writeStepFile,
  readStepFile,
  readManifest,
  writeManifest,
  createManifest,
  addManifestStep,
  findManifestStep,
  updateManifestStep,
  listStepFiles,
  listExpansionFiles,
} from "./generation-helpers.js";

export {
  WorldPackManager,
  worldPackManager,
  loadWorldPack,
  saveWorldPack,
  deleteWorldPack,
  listWorldPacks,
  getWorldBooksDir,
  getRulesDir,
} from "./worldpacks.js";
