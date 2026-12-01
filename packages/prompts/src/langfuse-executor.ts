/**
 * Langfuse prompt executor with local markdown fallback
 *
 * This module provides:
 * - executeTrackedPrompt: Run prompts with Langfuse tracking or local fallback
 * - prefetchPrompts: Validate prompts exist at startup
 * - compileTemplate: Simple variable injection
 */

import { resolve, dirname, relative, join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { Langfuse } from "langfuse";
import type { PromptNameType } from "./generated/prompt-names.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Map of Langfuse prompt names to local markdown file paths
 * Used for development and as fallback when Langfuse is unavailable
 */
const FILE_MAP: Record<string, string> = {
  "RPG MCP World Creator System": resolve(__dirname, "./raw/world-creator/system.md"),
  "RPG MCP Seed Review": resolve(__dirname, "./raw/world-creator/seed-review.md"),
  "RPG MCP Game Master System": resolve(__dirname, "./raw/game-master/system.md"),
  "RPG MCP Action Resolution": resolve(__dirname, "./raw/game-master/action-resolution.md"),
  "RPG MCP Combat Narration": resolve(__dirname, "./raw/game-master/combat-narration.md"),
  "RPG MCP Tone Guide": resolve(__dirname, "./raw/shared/tone-guide.md"),
  // World generation prompts (LangGraph world-gen pipeline)
  "RPG MCP World Generator": resolve(__dirname, "./raw/deep-agent/world-generator.md"),
  "RPG MCP World Gen Coordinator": resolve(__dirname, "./raw/deep-agent/world-gen-coordinator.md"),
  // Phase-specific prompt — session selection is the only phase prompt the
  // pinned slab still layers; gameplay runs on the Frame GM base below.
  "RPG MCP Phase Session Selection": resolve(
    __dirname,
    "./raw/deep-agent/phase-session-selection.md"
  ),
  // Tone guidance template (shared by the frame turn and world-gen)
  "RPG MCP Tone Guidance": resolve(__dirname, "./raw/deep-agent/tone-guidance.md"),
  // Auto-mode (play all characters autonomously)
  "RPG MCP Auto Mode": resolve(__dirname, "./raw/deep-agent/auto-mode.md"),
  // Frame GM — the purpose-built prompt for the frame turn (the only GM
  // turn path, #863 §10.5). The GM narrates directly: one beat of 2–5
  // sentences after the engine tools run. Replaces the retired chat-era
  // deep-agent orchestration slab for frame turns.
  "RPG MCP Frame GM": resolve(__dirname, "./raw/frame/gm.md"),
  // Image generation, Player Interaction, Engine Flows, and Companion
  // Intelligence used to live here as inline-loaded prompt slabs in
  // the orchestrator's pinned slab. They were migrated to the skills
  // system (cc-2.18 lock-in pattern: load on demand via load_skill
  // when the conversation actually needs them, instead of paying for
  // them on every turn). See `packages/prompts/src/skills/` for the
  // current home of this content.
};

/**
 * Lazy-initialized Langfuse client
 */
let langfuseClient: Langfuse | null = null;

/**
 * Get or create the Langfuse client
 */
function getLangfuseClient(): Langfuse | null {
  if (langfuseClient) return langfuseClient;

  const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
  const secretKey = process.env.LANGFUSE_SECRET_KEY;
  const baseUrl = process.env.LANGFUSE_BASE_URL || "https://cloud.langfuse.com";

  if (!publicKey || !secretKey) {
    return null;
  }

  langfuseClient = new Langfuse({
    publicKey,
    secretKey,
    baseUrl,
  });

  return langfuseClient;
}

/**
 * Escape regex metacharacters so a string can be used as a literal match
 * inside a RegExp. Without this a variable name containing a metacharacter
 * (e.g. "A.B" or "X+") would match the wrong text or throw a syntax error.
 */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Matches a `{{#if VAR}}...{{/if}}` conditional block. Non-greedy body so
 * a run of sibling blocks (e.g. the five per-tone sections in
 * tone-guidance.md) each match the nearest `{{/if}}`. Blocks are not
 * nested in any template we ship, so a flat matcher is sufficient.
 */
const CONDITIONAL_BLOCK = /\{\{#if\s+(\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g;

/**
 * Resolve `{{#if VAR}}...{{/if}}` conditionals: keep the block body when
 * `variables[VAR]` is truthy, drop the whole block otherwise. Templates
 * with no conditional markers are returned untouched (byte-identical), so
 * this is a no-op for every prompt except the per-tone tone-guidance file.
 */
function resolveConditionals(
  template: string,
  variables: Record<string, string | number | boolean>
): string {
  if (!template.includes("{{#if")) return template;
  const resolved = template.replace(CONDITIONAL_BLOCK, (_match, name: string, body: string) =>
    variables[name] ? body : ""
  );
  // Dropping the inactive branches leaves ragged blank-line runs where the
  // blocks used to sit; collapse 3+ newlines back to a single blank line.
  return resolved.replace(/\n{3,}/g, "\n\n");
}

/**
 * Simple template compiler: resolves `{{#if VAR}}...{{/if}}` conditionals,
 * then replaces `{{VARIABLE_NAME}}` with provided values.
 */
export function compileTemplate(
  template: string,
  variables: Record<string, string | number | boolean>
): string {
  const compiled = resolveConditionals(template, variables);

  const keys = Object.keys(variables);
  if (keys.length === 0) return compiled;

  // One pass over the template with a single regex matching any provided
  // `{{KEY}}`, so a substituted value is never scanned again — a value that
  // itself contains `{{OTHER}}` is inserted verbatim. Keys are escaped (their
  // metacharacters are literal) and ordered longest-first so the alternation
  // never prefers a shorter key. Placeholders with no matching key are left
  // untouched. The function replacement also keeps "$&", "$1", etc. literal.
  const alternation = [...keys]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join("|");
  const placeholder = new RegExp(`\\{\\{(${alternation})\\}\\}`, "g");
  return compiled.replace(placeholder, (_match, key: string) => String(variables[key]));
}

/**
 * Load a local markdown file
 */
/**
 * Where a prompt's markdown lives. FILE_MAP paths resolve from
 * `import.meta.url`, which a bundler (webpack's Next standalone server in the
 * desktop app) bakes in as the BUILD machine's path, so they only work while
 * the build tree exists. Packaged hosts set `MYTHX_PROMPTS_DIR` to the staged
 * `raw/` directory and each path is rebased onto it (the desktop launcher
 * passes `<server_root>/packages/prompts/dist/raw`). Read per load, like
 * MYTHX_SKILLS_DIR and MYTHX_IMAGEGEN_TEMPLATES_DIR.
 */
export function resolvePromptPath(promptName: string): string | undefined {
  const filePath = FILE_MAP[promptName];
  if (!filePath) return undefined;
  const override = process.env.MYTHX_PROMPTS_DIR;
  if (!override) return filePath;
  if (!existsSync(override)) {
    console.warn(`[prompts] MYTHX_PROMPTS_DIR is set but no directory at ${override}`);
  }
  return join(override, relative(resolve(__dirname, "./raw"), filePath));
}

function loadLocalPrompt(promptName: string): string {
  const filePath = resolvePromptPath(promptName);
  if (!filePath) {
    throw new Error(`No local fallback for prompt: ${promptName}`);
  }

  try {
    return readFileSync(filePath, "utf-8");
  } catch (error) {
    throw new Error(`Failed to load local prompt ${promptName}: ${error}`);
  }
}

/**
 * Options for executeTrackedPrompt
 */
export interface ExecutePromptOptions<T = string> {
  /** Name of the prompt in Langfuse (type-safe from generated enum) */
  promptName: PromptNameType | string;

  /** Variables to inject into the template */
  variables: Record<string, string | number | boolean>;

  /** The LLM model to use for execution */
  model: BaseChatModel;

  /** Optional trace name for Langfuse (defaults to promptName) */
  traceName?: string;

  /** Optional parser to transform the output */
  parser?: (output: string) => T;

  /** Additional metadata for the trace */
  metadata?: Record<string, unknown>;

  /** Custom Langfuse client (for testing) */
  langfuseClient?: Langfuse;

  /** Force use of local markdown (skip Langfuse lookup) */
  useLocalFallback?: boolean;
}

/**
 * Flush the Langfuse client, logging (never throwing) a flush failure, so
 * tracing problems can't mask the model's result or error.
 */
async function flushSafely(client: Langfuse | null | undefined): Promise<void> {
  if (!client) return;
  try {
    await client.flushAsync();
  } catch (flushError) {
    console.warn(`Failed to flush Langfuse client: ${flushError}`);
  }
}

/**
 * Execute a prompt with Langfuse tracking or local fallback
 *
 * @param options - Execution options
 * @returns The model output, optionally parsed
 *
 * @example
 * ```ts
 * const result = await executeTrackedPrompt({
 *   promptName: 'RPG MCP World Creator System',
 *   variables: {
 *     SESSION_ID: 'session-123',
 *     CAMPAIGN_SEED: 'A dark fantasy world...',
 *     WORLD_TIER: 'medium',
 *   },
 *   model: new ChatAnthropic({ model: 'claude-sonnet-4-20250514' }),
 * });
 * ```
 */
export async function executeTrackedPrompt<T = string>(
  options: ExecutePromptOptions<T>
): Promise<T> {
  const {
    promptName,
    variables,
    model,
    traceName = promptName,
    parser,
    metadata = {},
    langfuseClient: customClient,
    useLocalFallback = false,
  } = options;

  // Try to get Langfuse client
  const client = customClient || getLangfuseClient();

  let promptTemplate: string;
  let promptVersion: number | undefined;

  // Try Langfuse first (unless local fallback is forced)
  if (!useLocalFallback && client) {
    try {
      const prompt = await client.getPrompt(promptName);
      if (prompt) {
        promptTemplate = prompt.prompt as string;
        promptVersion = prompt.version;
      } else {
        console.warn(`Prompt "${promptName}" not found in Langfuse, using local fallback`);
        promptTemplate = loadLocalPrompt(promptName);
      }
    } catch (error) {
      console.warn(`Failed to fetch prompt from Langfuse: ${error}, using local fallback`);
      promptTemplate = loadLocalPrompt(promptName);
    }
  } else {
    promptTemplate = loadLocalPrompt(promptName);
  }

  // Compile the template with variables
  const compiledPrompt = compileTemplate(promptTemplate, variables);

  // Extract model configuration
  const modelName =
    (model as unknown as { model?: string }).model ||
    (model as unknown as { modelName?: string }).modelName ||
    model.name ||
    "unknown";
  const modelType = (model as unknown as { _llmType?: () => string })._llmType?.() || "unknown";

  // Create trace if client available
  let trace: ReturnType<Langfuse["trace"]> | undefined;

  if (client) {
    trace = client.trace({
      name: traceName,
      metadata: {
        ...metadata,
        promptName,
        promptVersion,
      },
    });

    // Create generation span
    trace.generation({
      name: "llm-call",
      model: modelName,
      input: compiledPrompt,
      metadata: {
        promptVersion,
        provider: modelType,
      },
    });
  }

  try {
    // Invoke the model
    const response = await model.invoke(compiledPrompt);

    // Extract content from response
    const content =
      typeof response.content === "string" ? response.content : JSON.stringify(response.content);

    // Extract usage metadata if available
    const usage =
      (response as unknown as { usage_metadata?: Record<string, number> }).usage_metadata || {};

    // Update trace with output
    if (trace) {
      trace.update({
        output: content,
        metadata: {
          usage: {
            input_tokens: usage.input_tokens,
            output_tokens: usage.output_tokens,
            total_tokens: usage.total_tokens,
          },
        },
      });
    }

    // Apply parser if provided
    const result = parser ? parser(content) : (content as unknown as T);

    // Flush client — a flush failure is logged, never turns a good result
    // into an error.
    await flushSafely(client);

    return result;
  } catch (error) {
    // Record error in trace
    if (trace) {
      trace.update({
        output: { error: String(error) },
      });
    }

    // A flush failure must never replace the model error.
    await flushSafely(client);

    throw error;
  }
}

/**
 * Prefetch and validate prompts exist
 * Call at startup to ensure all required prompts are available
 *
 * @param promptNames - List of prompt names to validate
 * @param options - Options for validation
 */
export async function prefetchPrompts(
  promptNames: (PromptNameType | string)[],
  options?: {
    langfuseClient?: Langfuse;
    exitOnFailure?: boolean;
  }
): Promise<void> {
  const { langfuseClient: customClient, exitOnFailure = false } = options || {};
  const client = customClient || getLangfuseClient();

  const errors: string[] = [];

  for (const name of promptNames) {
    // Check local fallback exists
    if (!FILE_MAP[name]) {
      errors.push(`No local fallback for prompt: ${name}`);
      continue;
    }

    // Try to load local file
    try {
      loadLocalPrompt(name);
    } catch (error) {
      errors.push(`Failed to load local prompt ${name}: ${error}`);
    }

    // Try Langfuse if available
    if (client) {
      try {
        const prompt = await client.getPrompt(name);
        if (!prompt) {
          console.warn(`Prompt "${name}" not found in Langfuse (local fallback available)`);
        }
      } catch (error) {
        console.warn(`Failed to fetch prompt "${name}" from Langfuse: ${error}`);
      }
    }
  }

  if (errors.length > 0) {
    const message = `Prompt validation failed:\n${errors.join("\n")}`;
    if (exitOnFailure) {
      console.error(message);
      process.exit(1);
    } else {
      console.warn(message);
    }
  }
}

/**
 * Get raw prompt template (for inspection/debugging)
 *
 * @param promptName - Name of the prompt
 * @param useLocalFallback - Force local file (default: true)
 */
export async function getRawPrompt(
  promptName: PromptNameType | string,
  useLocalFallback = true
): Promise<string> {
  if (useLocalFallback) {
    return loadLocalPrompt(promptName);
  }

  const client = getLangfuseClient();
  if (client) {
    try {
      const prompt = await client.getPrompt(promptName);
      if (prompt) {
        return prompt.prompt as string;
      }
    } catch {
      // Fall through to local
    }
  }

  return loadLocalPrompt(promptName);
}

/**
 * Get the list of available prompt names
 */
export function getAvailablePrompts(): string[] {
  return Object.keys(FILE_MAP);
}
