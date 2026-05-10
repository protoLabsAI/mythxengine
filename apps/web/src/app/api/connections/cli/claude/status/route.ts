/**
 * GET /api/connections/cli/claude/status
 *
 * One-shot probe of the user's local Claude Code CLI installation +
 * authentication state. Used by the Settings "Detected CLIs" section
 * and the first-run onboarding wizard so we can offer a one-click
 * "Use my Claude Pro subscription" path without making the user
 * understand what an OAuth source is.
 *
 * Returns:
 *   - `installed`: `claude` binary is on PATH
 *   - `version`: from `claude --version`, when installed
 *   - `path`: absolute path to the binary, when installed
 *   - `authenticated`: true if at least one OAuth source holds a usable token
 *   - `method`: which source the token would come from
 *     (`credentials_file` | `keychain` | `env` | `none`)
 *
 * Never returns the token itself. Detection logic lives in
 * `@/lib/cli-probes` so this route and the parallel scan endpoint
 * share one source of truth.
 */

import { NextResponse } from "next/server";
import { probeClaudeCli } from "@/lib/cli-probes";

export async function GET() {
  return NextResponse.json(await probeClaudeCli());
}
