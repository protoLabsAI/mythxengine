/**
 * AI Provider
 *
 * Creates an Anthropic model instance for use with Vercel AI SDK.
 * Credential chain: env var → Claude CLI OAuth file → error
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import { readFileSync } from "fs";
import { join } from "path";
import { homedir } from "os";

/** Default model for gameplay chat */
const DEFAULT_MODEL = "claude-sonnet-4-6";

/**
 * Resolve Anthropic API credentials using a fallback chain:
 * 1. ANTHROPIC_API_KEY environment variable
 * 2. Claude CLI OAuth credentials file (~/.claude/.credentials.json)
 * 3. ANTHROPIC_AUTH_TOKEN environment variable (OAuth token)
 */
function resolveCredentials(): { apiKey?: string; headers?: Record<string, string> } {
  // 1. Direct API key (most common)
  if (process.env.ANTHROPIC_API_KEY) {
    return { apiKey: process.env.ANTHROPIC_API_KEY };
  }

  // 2. Claude CLI OAuth file (~/.claude/.credentials.json)
  try {
    const credPath = join(homedir(), ".claude", ".credentials.json");
    const raw = readFileSync(credPath, "utf-8");
    const creds = JSON.parse(raw);

    // Claude CLI stores OAuth tokens — find the first valid one
    if (creds.claudeAiOauth) {
      const oauth = creds.claudeAiOauth;
      if (oauth.accessToken) {
        return {
          headers: {
            Authorization: `Bearer ${oauth.accessToken}`,
            "anthropic-beta": "oauth-2025-04-20",
          },
        };
      }
    }
  } catch {
    // File doesn't exist or can't be parsed — continue to next fallback
  }

  // 3. Direct OAuth token from env
  if (process.env.ANTHROPIC_AUTH_TOKEN) {
    return {
      headers: {
        Authorization: `Bearer ${process.env.ANTHROPIC_AUTH_TOKEN}`,
        "anthropic-beta": "oauth-2025-04-20",
      },
    };
  }

  throw new Error(
    "No Anthropic credentials found. Set ANTHROPIC_API_KEY, install Claude CLI, or set ANTHROPIC_AUTH_TOKEN."
  );
}

/**
 * Get an Anthropic model instance using the credential chain.
 *
 * @param modelId - Override the default model (e.g., 'claude-sonnet-4-5')
 * @returns A LanguageModelV1 instance for use with streamText/generateText
 */
export function getAnthropicModel(modelId?: string) {
  const creds = resolveCredentials();

  const anthropic = createAnthropic({
    apiKey: creds.apiKey ?? "",
    headers: creds.headers,
  });

  return anthropic(modelId || DEFAULT_MODEL);
}
