/**
 * GET /api/connections/cli/scan
 *
 * Parallel fan-out probe of every supported CLI in one round-trip.
 * Used by the first-run onboarding wizard so it can render a single
 * "detected on this machine" card without firing four sequential
 * fetches. Returns the same per-CLI status payloads as the dedicated
 * `/api/connections/cli/<name>/status` endpoints.
 *
 * Probes are pure file reads + short subprocess `--version` calls,
 * so running them concurrently is safe and bounded (~3s timeout per
 * binary, in practice well under 100ms total when CLIs are present).
 *
 * Failures collapse to the "not installed" / "not authenticated"
 * branch inside each probe — this endpoint never throws, so the
 * wizard can always render a result for every row.
 */

import { NextResponse } from "next/server";
import {
  probeClaudeCli,
  probeCodexCli,
  probeGeminiCli,
  probeOpenCodeCli,
  type ClaudeCliStatus,
  type CodexCliStatus,
  type GeminiCliStatus,
  type OpenCodeCliStatus,
} from "@/lib/cli-probes";

export interface CliScanResult {
  claude: ClaudeCliStatus;
  codex: CodexCliStatus;
  gemini: GeminiCliStatus;
  opencode: OpenCodeCliStatus;
}

export async function GET() {
  const [claude, codex, gemini, opencode] = await Promise.all([
    probeClaudeCli(),
    probeCodexCli(),
    probeGeminiCli(),
    probeOpenCodeCli(),
  ]);
  const result: CliScanResult = { claude, codex, gemini, opencode };
  return NextResponse.json(result);
}
