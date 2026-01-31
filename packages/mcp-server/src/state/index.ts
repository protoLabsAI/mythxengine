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
  // Generation helpers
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
} from "./manager.js";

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
