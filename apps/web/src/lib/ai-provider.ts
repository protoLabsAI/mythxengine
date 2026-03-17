/**
 * AI Provider: Anthropic model with credential chain
 *
 * Credential chain:
 * 1. ANTHROPIC_API_KEY environment variable
 * 2. CLI OAuth fallback (~/.config/anthropic/credentials)
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import { readFileSync } from "fs";
import { join } from "path";
import { homedir } from "os";

/**
 * Resolve the Anthropic API key using the credential chain:
 * 1. ANTHROPIC_API_KEY env var (highest priority)
 * 2. CLI credentials file (~/.config/anthropic/credentials)
 *
 * Exported for testing.
 */
export function resolveApiKey(): string | undefined {
  // 1. Environment variable
  if (process.env.ANTHROPIC_API_KEY) {
    return process.env.ANTHROPIC_API_KEY;
  }

  // 2. CLI OAuth credentials fallback
  try {
    const credPath = join(homedir(), ".config", "anthropic", "credentials");
    const raw = readFileSync(credPath, "utf-8");
    const creds = JSON.parse(raw) as { api_key?: string };
    if (creds.api_key) {
      return creds.api_key;
    }
  } catch {
    // No credentials file or invalid format — continue without key
  }

  return undefined;
}

/**
 * Get a configured Anthropic language model instance.
 *
 * Uses the credential chain to resolve the API key:
 * env var → CLI OAuth credentials file
 *
 * @param modelId - Anthropic model identifier (default: 'claude-sonnet-4-6')
 * @returns Configured LanguageModelV1 instance
 */
export function getAnthropicModel(modelId = "claude-sonnet-4-6") {
  const apiKey = resolveApiKey();
  const provider = createAnthropic(apiKey ? { apiKey } : {});
  return provider(modelId);
}
