/**
 * The Anthropic OAuth subscription path refuses any request whose first
 * system block is not the Claude Code identity, and refuses it with a
 * generic 429 that reads exactly like throttling. Verified against the
 * live API with one token and one model: without the prefix 429, with it
 * 200.
 *
 * These tests pin the transform offline. No credentials, no network.
 */

import { describe, expect, it } from "vitest";
import { CLAUDE_CODE_IDENTITY, claudeCodeIdentityMiddleware } from "../claude-code-identity";

type Params = Parameters<NonNullable<typeof claudeCodeIdentityMiddleware.transformParams>>[0];

async function transform(prompt: unknown) {
  const transformParams = claudeCodeIdentityMiddleware.transformParams!;
  const result = await transformParams({
    type: "generate",
    params: { prompt } as Params["params"],
    model: {} as Params["model"],
  });
  return result.prompt as Array<{ role: string; content: unknown }>;
}

describe("claudeCodeIdentityMiddleware", () => {
  it("puts the identity in the first system block", async () => {
    const prompt = await transform([
      { role: "system", content: "You are the GM." },
      { role: "user", content: [{ type: "text", text: "look around" }] },
    ]);

    expect(prompt[0]).toEqual({ role: "system", content: CLAUDE_CODE_IDENTITY });
  });

  it("keeps the caller's prompt intact as its own block", async () => {
    const prompt = await transform([
      { role: "system", content: "You are the GM." },
      { role: "user", content: [{ type: "text", text: "look around" }] },
    ]);

    // The GM prompt must survive verbatim — the identity is prepended, not
    // merged into it, so nothing downstream sees a mangled system prompt.
    expect(prompt[1]).toEqual({ role: "system", content: "You are the GM." });
    expect(prompt[2]).toMatchObject({ role: "user" });
    expect(prompt).toHaveLength(3);
  });

  it("adds the identity when there is no system message at all", async () => {
    const prompt = await transform([{ role: "user", content: [{ type: "text", text: "hi" }] }]);

    expect(prompt[0]).toEqual({ role: "system", content: CLAUDE_CODE_IDENTITY });
    expect(prompt).toHaveLength(2);
  });

  it("does not duplicate the identity if it is already leading", async () => {
    const once = await transform([
      { role: "system", content: CLAUDE_CODE_IDENTITY },
      { role: "user", content: [{ type: "text", text: "hi" }] },
    ]);

    expect(once.filter((m) => m.content === CLAUDE_CODE_IDENTITY)).toHaveLength(1);
    expect(once).toHaveLength(2);
  });

  it("uses the exact string the gate checks for", () => {
    // Wording is load-bearing — it is matched upstream, not by us. A tidy-up
    // here turns every request back into a 429 that looks like throttling.
    expect(CLAUDE_CODE_IDENTITY).toBe("You are Claude Code, Anthropic's official CLI for Claude.");
  });
});
