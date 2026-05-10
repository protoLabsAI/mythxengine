/**
 * GET /api/connections/cli/gemini/status
 *
 * Probe local Gemini CLI installation + Google account auth.
 * Detection-only; the OAuth-token path against Google's Code Assist /
 * Gemini-for-Workspace backend lands in a follow-up PR.
 *
 * Returns:
 *   - `installed`: `gemini` binary on PATH
 *   - `version`: from `gemini --version`
 *   - `path`: absolute binary path
 *   - `authenticated`: true if a usable OAuth token or API key is found
 *   - `method`: `oauth | api_key | none`
 *
 * Detection logic lives in `@/lib/cli-probes` so this route and the
 * parallel scan endpoint share one source of truth.
 */

import { NextResponse } from "next/server";
import { probeGeminiCli } from "@/lib/cli-probes";

export async function GET() {
  return NextResponse.json(await probeGeminiCli());
}
