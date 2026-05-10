/**
 * GET /api/connections/cli/opencode/status
 *
 * Probe local opencode CLI installation + auth state. opencode is a
 * router that itself fans out to multiple LLM providers (Anthropic,
 * OpenAI, etc.), so "authenticated" here means "has at least one
 * provider credential configured", and `providers` lists which ones.
 *
 * Detection-only; the eventual adapter would spawn `opencode serve`
 * and chat over its HTTP API.
 *
 * Returns:
 *   - `installed`: `opencode` binary on PATH
 *   - `version`: from `opencode --version`
 *   - `path`: absolute binary path
 *   - `authenticated`: true if any provider is configured
 *   - `providers`: list of configured provider keys
 *
 * Detection logic lives in `@/lib/cli-probes` so this route and the
 * parallel scan endpoint share one source of truth.
 */

import { NextResponse } from "next/server";
import { probeOpenCodeCli } from "@/lib/cli-probes";

export async function GET() {
  return NextResponse.json(await probeOpenCodeCli());
}
