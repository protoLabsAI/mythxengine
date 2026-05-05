/**
 * GET/POST /api/config/llm — server-side mirror of the user's connections
 * + tier/role assignment. Client localStorage is the source of truth; this
 * endpoint persists a copy so server-side resolvers (chat, world-gen) work
 * without round-tripping to the client.
 *
 * GET  → ConnectionsConfig | null
 * POST → validates body against ConnectionsConfigSchema, persists, returns
 *        the validated config. Uses 0o600 file perms (handled by
 *        saveConnectionsConfig).
 */

import { NextResponse } from "next/server";
import {
  ConnectionsConfigSchema,
  loadConnectionsConfig,
  saveConnectionsConfig,
  resetConnectionsCache,
} from "@mythxengine/agents/config";

export async function GET() {
  // Force a re-read so a process that booted before the file existed
  // (or before the user first saved) picks up the on-disk state. The
  // resolver cache is the optimization for hot paths, not for this
  // settings-fetch endpoint.
  resetConnectionsCache();
  const config = loadConnectionsConfig();
  return NextResponse.json(config);
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const result = ConnectionsConfigSchema.safeParse(body);
  if (!result.success) {
    return NextResponse.json(
      { error: "Invalid ConnectionsConfig", issues: result.error.issues },
      { status: 400 }
    );
  }

  try {
    saveConnectionsConfig(result.data);
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to persist: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, config: result.data });
}
