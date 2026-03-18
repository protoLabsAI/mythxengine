/**
 * AI Provider
 *
 * Creates an Anthropic model instance for use with Vercel AI SDK.
 * Credential chain: env var → Claude CLI OAuth file → error
 *
 * Ported from apps/web/src/lib/ai-provider.ts.
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import type { LanguageModel } from "ai";
import { readFileSync } from "fs";
import { join } from "path";
import { homedir } from "os";

const DEFAULT_MODEL = "claude-sonnet-4-6";

function resolveCredentials(): {
  apiKey?: string;
  headers?: Record<string, string>;
} {
  // 1. Direct API key
  if (process.env.ANTHROPIC_API_KEY) {
    return { apiKey: process.env.ANTHROPIC_API_KEY };
  }

  // 2. Claude CLI OAuth file
  try {
    const credPath = join(homedir(), ".claude", ".credentials.json");
    const raw = readFileSync(credPath, "utf-8");
    const creds = JSON.parse(raw);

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
    // Continue to next fallback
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

export function getAnthropicModel(modelId?: string): LanguageModel {
  const creds = resolveCredentials();

  const anthropic = createAnthropic({
    apiKey: creds.apiKey ?? "",
    headers: creds.headers,
  });

  return anthropic(modelId || DEFAULT_MODEL);
}
