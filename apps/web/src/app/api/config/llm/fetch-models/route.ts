/**
 * POST /api/config/llm/fetch-models — given a connection draft, fetches
 * the model list from the provider. Used by the Connections settings tab
 * when a user clicks "Test & fetch models" while creating or editing a
 * connection.
 *
 * Body: { kind, baseUrl?, apiKey?, oauthSource? }
 * Reply: { models: string[], capabilities: Record<string, ModelCapability[]> }
 *
 * For openai-compatible kinds the baseUrl is tried as-given, then with
 * common path conventions (/v1, /api/v1, /openai/v1) appended (AionUi-style
 * auto-fix) so users don't have to know the exact path their gateway uses.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { ConnectionKindSchema, OAuthSourceSchema } from "@mythxengine/agents/config";
import { fetchModelsForConnection, FetchModelsError } from "@/server/llm/fetch-models";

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

  try {
    const result = await fetchModelsForConnection(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof FetchModelsError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
