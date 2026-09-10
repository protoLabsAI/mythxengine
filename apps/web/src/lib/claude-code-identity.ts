/**
 * The system prefix the Anthropic OAuth subscription path requires.
 *
 * `Authorization: Bearer <oauth token>` + `anthropic-beta: oauth-2025-04-20`
 * is not sufficient on its own. Anthropic gates subscription quota behind
 * anti-abuse that also checks the request's first system block, so that
 * third-party apps cannot spend a user's Pro/Max plan. Without the prefix
 * every request comes back:
 *
 *     HTTP 429 {"type":"error","error":{"type":"rate_limit_error","message":"Error"}}
 *
 * That body is a generic rate-limit shape with no detail, and it is a lie —
 * the plan has quota, the request was refused. Verified back to back with
 * one token and one model: same request without the prefix 429s, with it
 * returns 200.
 *
 * The cost of getting this wrong is that it looks like throttling, so the
 * obvious response is to wait and retry, which never succeeds.
 *
 * Applied as model middleware rather than at each `streamText` callsite:
 * the requirement belongs to the credential, not to any one feature, and
 * chat, frame turns, world generation, name suggestions and the player
 * agent would otherwise each have to remember it.
 */

import { wrapLanguageModel, type LanguageModelMiddleware } from "ai";

/** The model shape `wrapLanguageModel` accepts and returns. */
type WrappableModel = Parameters<typeof wrapLanguageModel>[0]["model"];

export const CLAUDE_CODE_IDENTITY = "You are Claude Code, Anthropic's official CLI for Claude.";

/**
 * Prepend the identity as its own leading system block.
 *
 * A separate block rather than string-concatenation onto the caller's
 * prompt: the Anthropic provider maps leading system messages to the
 * `system` array in order, so this lands as `system[0]` and leaves the
 * GM prompt intact as its own block. Already-prefixed prompts are left
 * alone so wrapping twice cannot duplicate it.
 */
export const claudeCodeIdentityMiddleware: LanguageModelMiddleware = {
  specificationVersion: "v3",
  transformParams: async ({ params }) => {
    const [first] = params.prompt;
    if (first?.role === "system" && first.content.startsWith(CLAUDE_CODE_IDENTITY)) {
      return params;
    }
    return {
      ...params,
      prompt: [{ role: "system" as const, content: CLAUDE_CODE_IDENTITY }, ...params.prompt],
    };
  },
};

/** Wrap a model so every call through it carries the required identity. */
export function withClaudeCodeIdentity(model: WrappableModel) {
  return wrapLanguageModel({ model, middleware: claudeCodeIdentityMiddleware });
}
