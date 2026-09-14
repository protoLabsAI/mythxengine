import { join } from "node:path";
import {
  readImageGenSettings,
  resolveImageGenConfig,
} from "../../packages/tools/src/imagegen/config.js";

/** Shell environment wins over optional repo-local .env entries. */
export function loadOfflineEnvironment(repoRoot: string): void {
  try {
    process.loadEnvFile(join(repoRoot, "apps/web/.env"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  process.env.RPG_LLM_CONFIG ??= join(repoRoot, "apps/web/llm-config.json");
}

export function offlineDataDir(repoRoot: string): string {
  return process.env.RPG_MCP_DATA_DIR || join(repoRoot, "data");
}

/** Fail before model work or file publication, without selecting a default host. */
export function offlineImageGenConfig(repoRoot: string) {
  const config = resolveImageGenConfig(
    readImageGenSettings(join(offlineDataDir(repoRoot), "imagegen-config.json"))
  );
  if (!config.imagesApi && !config.pixelgenUrl) {
    throw new Error(
      "No image provider configured. Set PIXELGEN_URL or IMAGE_API_URL " +
        "(with IMAGE_API_KEY / IMAGE_MODEL), or save Image Gen settings in " +
        "RPG_MCP_DATA_DIR/imagegen-config.json."
    );
  }
  return config;
}
