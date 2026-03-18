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
import { execSync } from "child_process";
import { readFileSync } from "fs";
import { join } from "path";
import { homedir } from "os";

const DEFAULT_MODEL = "claude-sonnet-4-6";

function resolveCredentials(): { apiKey: string } | { authToken: string } {
  // 1. Direct API key
  if (process.env.ANTHROPIC_API_KEY) {
    return { apiKey: process.env.ANTHROPIC_API_KEY };
  }

  // 2. Claude CLI OAuth file
  try {
    const credPath = join(homedir(), ".claude", ".credentials.json");
    const raw = readFileSync(credPath, "utf-8");
    const creds = JSON.parse(raw);

    if (creds.claudeAiOauth?.accessToken) {
      return { authToken: creds.claudeAiOauth.accessToken };
    }
  } catch {
    // Continue to next fallback
  }

  // 3. Direct OAuth token from env
  if (process.env.ANTHROPIC_AUTH_TOKEN) {
    return { authToken: process.env.ANTHROPIC_AUTH_TOKEN };
  }

  // 4. macOS Keychain (where Claude Code actually stores OAuth tokens)
  if (process.platform === "darwin") {
    try {
      const raw = execSync('security find-generic-password -s "Claude Code-credentials" -w', {
        encoding: "utf-8",
        timeout: 5000,
        stdio: ["pipe", "pipe", "pipe"],
      }).trim();
      const creds = JSON.parse(raw);
      if (creds.claudeAiOauth?.accessToken) {
        return { authToken: creds.claudeAiOauth.accessToken };
      }
    } catch {
      // Keychain entry not found
    }
  }

  throw new Error(
    "No Anthropic credentials found. Set ANTHROPIC_API_KEY, install Claude CLI, or set ANTHROPIC_AUTH_TOKEN."
  );
}

export function getAnthropicModel(modelId?: string): LanguageModel {
  const creds = resolveCredentials();

  const anthropic =
    "apiKey" in creds
      ? createAnthropic({ apiKey: creds.apiKey })
      : createAnthropic({
          authToken: creds.authToken,
          headers: { "anthropic-beta": "oauth-2025-04-20" },
        });

  return anthropic(modelId || DEFAULT_MODEL);
}
