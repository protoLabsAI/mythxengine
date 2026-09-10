/**
 * Does the Anthropic OAuth subscription path actually answer a completion?
 *
 * Listing models is not gated by the subscription anti-abuse check, so a
 * credential that fails every real request still lists models happily. The
 * health endpoint reported "ok" on exactly such a connection while every
 * game turn came back 429 — a green light nobody could act on.
 *
 * This asks for one token through the same wrapper production uses, so a
 * pass means the thing the user is about to do will work.
 */

import { generateText } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import type { OAuthSource } from "@mythxengine/agents/config";
import { resolveAnthropicOAuth } from "./fetch-models";
import { withClaudeCodeIdentity } from "@/lib/claude-code-identity";

/** Cheapest model that still exercises the gated path. */
const PROBE_MODEL = "claude-haiku-4-5-20251001";

export async function probeAnthropicOAuthCompletion(source?: OAuthSource): Promise<void> {
  const token = resolveAnthropicOAuth(source);
  if (!token) {
    throw new Error("No Claude OAuth token found (Claude CLI credentials or macOS Keychain).");
  }

  const anthropic = createAnthropic({
    authToken: token,
    headers: { "anthropic-beta": "oauth-2025-04-20" },
  });

  try {
    await generateText({
      model: withClaudeCodeIdentity(anthropic(PROBE_MODEL)),
      prompt: "ok",
      maxOutputTokens: 1,
      maxRetries: 0,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // The subscription gate refuses with a generic rate-limit shape, which
    // reads as throttling and invites a pointless wait-and-retry. Say what
    // it actually means.
    if (/rate.?limit/i.test(message)) {
      throw new Error(
        "Anthropic refused a completion on this subscription credential " +
          "(generic rate_limit_error). Models list fine, so the token is valid — " +
          "this is the subscription anti-abuse gate, not throttling. Retrying will not help."
      );
    }
    throw err;
  }
}
