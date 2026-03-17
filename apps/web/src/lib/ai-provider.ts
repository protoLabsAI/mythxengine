/**
 * AI Provider
 *
 * Creates an Anthropic model instance for use with Vercel AI SDK.
 * Reads the API key from environment variables.
 */

import { createAnthropic } from "@ai-sdk/anthropic";

/** Default model for gameplay chat */
const DEFAULT_MODEL = "claude-sonnet-4-6";

/**
 * Get an Anthropic model instance configured with the project API key.
 *
 * @param modelId - Override the default model (e.g., 'claude-sonnet-4-5')
 * @returns A LanguageModelV1 instance for use with streamText/generateText
 */
export function getAnthropicModel(modelId?: string) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error(
      "ANTHROPIC_API_KEY is not set. Add it to your .env.local or environment variables."
    );
  }

  const anthropic = createAnthropic({ apiKey });
  return anthropic(modelId || DEFAULT_MODEL);
}
