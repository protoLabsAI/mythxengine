/**
 * POST /api/config/llm/health — ping a connection to see if its credentials
 * + endpoint actually work right now.
 *
 * Body: { kind, baseUrl?, apiKey?, oauthSource? } (same shape as fetch-models)
 * Reply: { status: "ok" | "fail", latency: number, error?: string, lastCheck: string }
 *
 * Reuses fetchModelsForConnection — listing models is the simplest "is this
 * connection alive" probe that doesn't burn LLM tokens. The client decides
 * whether to persist the result onto the Connection's `health` field; this
 * endpoint is read-only.
 *
 * `anthropic-oauth` gets a second probe. Listing models is not gated by the
 * subscription anti-abuse check, so a connection that cannot complete a
 * single message still lists models happily and reported "ok" — a green
 * light on a credential that fails every real request. The extra probe is
 * one 1-token completion through the same wrapper production uses.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ConnectionKindSchema,
  OAuthSourceSchema,
  type ConnectionHealth,
} from "@mythxengine/agents/config";
import { fetchModelsForConnection } from "@/server/llm/fetch-models";
import { probeAnthropicOAuthCompletion } from "@/server/llm/oauth-probe";

const RequestSchema = z.object({
  kind: ConnectionKindSchema,
  baseUrl: z.string().url().optional(),
  apiKey: z.string().optional(),
  oauthSource: OAuthSourceSchema.optional(),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const startedAt = Date.now();
  const lastCheck = new Date().toISOString();
  try {
    await fetchModelsForConnection(parsed.data);
    // Listing models proves the credential is accepted. It does not prove
    // the subscription path will answer a completion, and for OAuth those
    // are different questions.
    if (parsed.data.kind === "anthropic-oauth") {
      await probeAnthropicOAuthCompletion(parsed.data.oauthSource);
    }
    const health: ConnectionHealth = {
      status: "ok",
      latency: Date.now() - startedAt,
      lastCheck,
    };
    return NextResponse.json(health);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Map upstream classes to a uniform "fail" result. We surface the message
    // verbatim so the user sees "401" / "timeout" / "ENOTFOUND" — the UI just
    // shows the raw line in a tooltip; no need to translate here.
    const health: ConnectionHealth = {
      status: "fail",
      latency: Date.now() - startedAt,
      error: message,
      lastCheck,
    };
    // Health checks always return 200 with a structured `fail` body — an
    // upstream 401/timeout/etc. is a meaningful probe result, not an HTTP
    // error from THIS endpoint. A non-200 here would be reserved for a bug
    // in this handler that prevented the check from running at all.
    return NextResponse.json(health);
  }
}
