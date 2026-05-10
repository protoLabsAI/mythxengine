/**
 * GET /api/connections/cli/codex/status
 *
 * Probe local Codex CLI installation + ChatGPT subscription auth.
 * Detection-only; the inference adapter (subprocess `codex exec` with
 * streaming / tool-call mapping) lands in a follow-up PR.
 *
 * Returns:
 *   - `installed`: `codex` binary on PATH
 *   - `version`: from `codex --version`
 *   - `path`: absolute binary path
 *   - `authenticated`: true if a usable token or API key is found
 *   - `method`: `chatgpt | api_key | none`
 *
 * Detection logic lives in `@/lib/cli-probes` so this route and the
 * parallel scan endpoint share one source of truth.
 */

import { NextResponse } from "next/server";
import { probeCodexCli } from "@/lib/cli-probes";

export async function GET() {
  return NextResponse.json(await probeCodexCli());
}
