/**
 * Image Prompt Template Loader
 *
 * Loads markdown templates from ./templates/, compiles {{VARIABLE}} placeholders,
 * and caches results. Templates follow SDXL prompt best practices:
 * medium/style → subject type → subject → composition → mood → quality.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Where the image prompt templates live, in order:
 *
 * 1. `MYTHX_IMAGEGEN_TEMPLATES_DIR` env var — explicit override. Packaged
 *    hosts must set it: when this module is bundled (e.g. webpack's Next
 *    standalone server in the desktop app), `import.meta.url` — and so
 *    `__dirname` — is baked in as the BUILD machine's path, so the fallback
 *    only resolves while the build tree still exists. The desktop launcher
 *    passes `<server_root>/packages/tools/dist/templates` (#1350).
 * 2. `<__dirname>/templates` — tsup copies `src/imagegen/templates/` to
 *    `dist/templates/`, and dev runs from `src/imagegen/`.
 *
 * Resolved per load (not at import) so the env var is read when it is used.
 */
function resolveTemplatesDir(): string {
  const override = process.env.MYTHX_IMAGEGEN_TEMPLATES_DIR;
  if (override) {
    // Trusted, not fixed up — but a typo'd path would otherwise surface only
    // as an ENOENT per image, so say what we looked at (mirrors skills.ts).
    if (!existsSync(override)) {
      console.warn(`[imagegen] MYTHX_IMAGEGEN_TEMPLATES_DIR is set but no directory at ${override}`);
    }
    return override;
  }
  return resolve(__dirname, "templates");
}

export type ImageType = "portrait" | "scene" | "item";

// ─── Template Cache ─────────────────────────────────────────────────────────

const templateCache = new Map<string, string>();

function loadTemplate(filename: string): string {
  const path = resolve(resolveTemplatesDir(), filename);
  const cached = templateCache.get(path);
  if (cached !== undefined) return cached;

  const content = readFileSync(path, "utf-8").trim();
  templateCache.set(path, content);
  return content;
}

// ─── Public API ─────────────────────────────────────────────────────────────

export interface ImagePromptVariables {
  /** Style prefix (from resolveStylePrefix) */
  STYLE_PREFIX: string;
  /** Entity name */
  SUBJECT: string;
  /** Visual description (first sentence of entity description) */
  DESCRIPTION?: string;
  /** World aesthetic tone keywords */
  TONE_KEYWORDS?: string;
  /** Item rarity glow effect (items only) */
  RARITY_EFFECT?: string;
}

/**
 * Compile an image prompt from a template and variables.
 * Handles empty variables by removing them and cleaning up dangling commas.
 */
export function compileImagePrompt(type: ImageType, variables: ImagePromptVariables): string {
  const template = loadTemplate(`${type}.md`);
  const vars: Record<string, string | undefined> = { ...variables };
  return compileAndClean(template, vars);
}

/**
 * Load the negative prompt for an image type.
 */
export function getImageNegativePrompt(type: ImageType): string {
  return loadTemplate(`negative-${type}.md`);
}

/**
 * Extract the first visual sentence from a description.
 * Strips narrative fluff, keeps concrete visual details.
 */
export function extractVisualDescription(description?: string): string {
  if (!description) return "";
  const firstSentence = description.split(/[.!?]/)[0].trim();
  return firstSentence || "";
}

// ─── Internal ───────────────────────────────────────────────────────────────

// Keys are from ImagePromptVariables (STYLE_PREFIX, SUBJECT, etc.) — always safe alphanumeric/underscore.
function compileAndClean(template: string, variables: Record<string, string | undefined>): string {
  let result = template;

  for (const [key, value] of Object.entries(variables)) {
    result = result.replace(new RegExp(`\\{\\{${key}\\}\\}`, "g"), value?.trim() || "");
  }

  // Remove any remaining unreplaced variables
  result = result.replace(/\{\{[A-Z_]+\}\}/g, "");

  // Clean up dangling commas and whitespace
  result = result
    .replace(/,\s*,/g, ",")
    .replace(/,\s*$/g, "")
    .replace(/^\s*,/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return result;
}
