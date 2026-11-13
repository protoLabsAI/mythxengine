/**
 * Langfuse prompt executor with local markdown fallback
 *
 * This module provides:
 * - executeTrackedPrompt: Run prompts with Langfuse tracking or local fallback
 * - prefetchPrompts: Validate prompts exist at startup
 * - compileTemplate: Simple variable injection
 */

import { resolve, dirname } from "node:path";
import { readFileSync } from "node:fs";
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
  // Deep Agent prompts
  "RPG MCP Deep Agent System": resolve(__dirname, "./raw/deep-agent/system.md"),
  "RPG MCP Combat Resolver": resolve(__dirname, "./raw/deep-agent/combat-resolver.md"),
  "RPG MCP World Generator": resolve(__dirname, "./raw/deep-agent/world-generator.md"),
  "RPG MCP AI Player": resolve(__dirname, "./raw/deep-agent/ai-player.md"),
  // Deep Agent subagent prompts
  "RPG MCP Player Researcher": resolve(__dirname, "./raw/deep-agent/player-researcher.md"),
  "RPG MCP Deep Roleplay": resolve(__dirname, "./raw/deep-agent/deep-roleplay.md"),
  // Deep Agent phase-specific prompts
  "RPG MCP Phase Session Selection": resolve(
    __dirname,
    "./raw/deep-agent/phase-session-selection.md"
  ),
  "RPG MCP Phase World Creation": resolve(__dirname, "./raw/deep-agent/phase-world-creation.md"),
  "RPG MCP Phase Character Creation": resolve(
    __dirname,
    "./raw/deep-agent/phase-character-creation.md"
  ),
  "RPG MCP Phase Gameplay": resolve(__dirname, "./raw/deep-agent/phase-gameplay.md"),
  "RPG MCP Tone Guidance": resolve(__dirname, "./raw/deep-agent/tone-guidance.md"),
  // World generation subagent prompts
  "RPG MCP Content Generator": resolve(__dirname, "./raw/deep-agent/content-generator.md"),
  "RPG MCP World Gen Coordinator": resolve(__dirname, "./raw/deep-agent/world-gen-coordinator.md"),
  // Action rendering (frontend display actions)
  "RPG MCP Action Rendering": resolve(__dirname, "./raw/deep-agent/action-rendering.md"),
  // Assist mode (AI collaboration)
  "RPG MCP Assist Mode": resolve(__dirname, "./raw/deep-agent/assist-mode.md"),
  // Scene pacing (auto-pacing for solo mode)
  "RPG MCP Scene Pacing": resolve(__dirname, "./raw/deep-agent/scene-pacing.md"),
  // Auto-mode (play all characters autonomously)
  "RPG MCP Auto Mode": resolve(__dirname, "./raw/deep-agent/auto-mode.md"),
  // AI player interrupt response
  "RPG MCP AI Player Response": resolve(__dirname, "./raw/deep-agent/ai-player-response.md"),
  // Frame GM — the purpose-built prompt for the frame turn (the only GM
  // turn path, #863 §10.5). The GM narrates directly: one beat of 2–5
  // sentences after the engine tools run. Replaces the chat-era
  // deep-agent/system.md + phase-gameplay.md slab for frame turns.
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
 * Simple template variable injection
 * Replaces {{VARIABLE_NAME}} with provided values
 */
export function compileTemplate(
  template: string,
  variables: Record<string, string | number | boolean>
): string {
  let compiled = template;

  for (const [key, value] of Object.entries(variables)) {
    const placeholder = new RegExp(`\\{\\{${escapeRegExp(key)}\\}\\}`, "g");
    // Pass a function so the replacement is inserted verbatim — a value
    // containing "$&", "$1", etc. is treated as literal text, not a
    // replacement-pattern reference.
    const replacement = String(value);
    compiled = compiled.replace(placeholder, () => replacement);
  }

  return compiled;
}

/**
 * Load a local markdown file
 */
function loadLocalPrompt(promptName: string): string {
  const filePath = FILE_MAP[promptName];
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

    // Flush client
    if (client) {
      await client.flushAsync();
    }

    return result;
  } catch (error) {
    // Record error in trace
    if (trace) {
      trace.update({
        output: { error: String(error) },
      });
    }

    if (client) {
      await client.flushAsync();
    }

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
