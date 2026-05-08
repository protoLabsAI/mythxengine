/**
 * Compare two battle-test harness runs.
 *
 * Usage:
 *   pnpm tsx scripts/compare-battle-runs.ts <run-a-dir> <run-b-dir>
 *
 * Each <run-dir> is a `--out-dir` from `chat-harness.ts script ...` —
 * a directory containing `<sessionId>.turn-NNN.json` files.
 *
 * Outputs a side-by-side table comparing:
 *   - Turn count + total wall duration
 *   - Per-turn duration / prose length / tool count / autoResp count / errors
 *   - Tool histogram (which tools fired how often, by run)
 *   - Outcome histogram (for envelope tools — roll_test, attack, etc.)
 *   - Meta-leakage scan (DC, d20, +N modifier, raw rolls)
 *   - Error scan (any "Tool result is missing" / stream errors)
 *
 * Designed to be the measurable signal for Stage 2/3 wins on the v2
 * compaction work — same scripted run, two configs, side-by-side.
 */

import { readFile, readdir } from "fs/promises";
import { join } from "path";

interface TurnFile {
  turnNumber: number | string;
  durationMs?: number;
  assistantText?: string;
  toolCalls?: Array<{ name?: string; output?: unknown }>;
  autoResponded?: Array<{ toolName?: string }>;
  errors?: string[];
  rawEventCount?: number;
  trace?: {
    id?: string;
    url?: string;
    tokensIn?: number;
    tokensOut?: number;
    totalCost?: number;
    latencyMs?: number;
  };
}

interface RunSummary {
  dir: string;
  turns: TurnFile[];
  totalDuration: number;
  totalProse: number;
  totalToolCalls: number;
  totalAutoResp: number;
  totalErrors: number;
  totalEvents: number;
  /** Sum of `trace.tokensIn` across turns where a trace was captured. */
  totalTokensIn: number;
  /** Sum of `trace.tokensOut` across turns where a trace was captured. */
  totalTokensOut: number;
  /** Sum of `trace.totalCost` (USD) across turns where a trace was captured. */
  totalCost: number;
  /** Number of turns that had a trace with usage/cost data. */
  turnsWithTrace: number;
  toolHist: Map<string, number>;
  outcomeHist: Map<string, number>;
  metaLeaks: Array<{ turn: number | string; pattern: string; match: string }>;
  errorLog: Array<{ turn: number | string; error: string }>;
}

const META_PATTERNS: Array<[RegExp, string]> = [
  [/\bDC\s*\d+/g, "DC number"],
  [/\bd20\b/gi, "d20 reference"],
  [/\brolled\s+(?:a\s+)?\d+/gi, "rolled N"],
  [/\+\d+\s+(?:to|from|modifier|on)\b/g, "+N modifier"],
  [/\bnatural\s+\d+/gi, "natural N"],
];

async function loadRun(dir: string): Promise<RunSummary> {
  const entries = (await readdir(dir)).filter((f) => /\.turn-\d+\.json$/.test(f)).sort();
  const turns: TurnFile[] = [];
  for (const e of entries) {
    const raw = await readFile(join(dir, e), "utf8");
    turns.push(JSON.parse(raw) as TurnFile);
  }

  const summary: RunSummary = {
    dir,
    turns,
    totalDuration: 0,
    totalProse: 0,
    totalToolCalls: 0,
    totalAutoResp: 0,
    totalErrors: 0,
    totalEvents: 0,
    totalTokensIn: 0,
    totalTokensOut: 0,
    totalCost: 0,
    turnsWithTrace: 0,
    toolHist: new Map(),
    outcomeHist: new Map(),
    metaLeaks: [],
    errorLog: [],
  };

  for (const t of turns) {
    summary.totalDuration += t.durationMs ?? 0;
    summary.totalProse += (t.assistantText ?? "").length;
    summary.totalEvents += t.rawEventCount ?? 0;

    // Trace data lands asynchronously on the harness side, so a turn
    // file may have `trace` but no `totalCost` if the API call timed
    // out. Count "turns with trace" only when at least one usage field
    // is present — otherwise the per-turn average comes out wrong.
    if (
      t.trace &&
      (typeof t.trace.totalCost === "number" ||
        typeof t.trace.tokensIn === "number" ||
        typeof t.trace.tokensOut === "number")
    ) {
      summary.turnsWithTrace += 1;
      summary.totalTokensIn += t.trace.tokensIn ?? 0;
      summary.totalTokensOut += t.trace.tokensOut ?? 0;
      summary.totalCost += t.trace.totalCost ?? 0;
    }

    for (const tc of t.toolCalls ?? []) {
      summary.totalToolCalls += 1;
      if (tc.name) summary.toolHist.set(tc.name, (summary.toolHist.get(tc.name) ?? 0) + 1);
      if (tc.output && typeof tc.output === "object" && "outcome" in tc.output) {
        const outcome = String((tc.output as { outcome: unknown }).outcome);
        const key = `${tc.name}:${outcome}`;
        summary.outcomeHist.set(key, (summary.outcomeHist.get(key) ?? 0) + 1);
      }
    }

    summary.totalAutoResp += (t.autoResponded ?? []).length;
    for (const err of t.errors ?? []) {
      summary.totalErrors += 1;
      summary.errorLog.push({ turn: t.turnNumber, error: err });
    }

    const text = t.assistantText ?? "";
    for (const [pat, label] of META_PATTERNS) {
      const matches = text.matchAll(pat);
      for (const m of matches) {
        summary.metaLeaks.push({
          turn: t.turnNumber,
          pattern: label,
          match: m[0],
        });
      }
    }
  }

  return summary;
}

function pad(s: string | number, w: number): string {
  const str = String(s);
  return str.length >= w ? str : str + " ".repeat(w - str.length);
}

function formatRun(s: RunSummary, label: string): string {
  const lines: string[] = [];
  lines.push(`### ${label}: ${s.dir}`);
  lines.push(`turns: ${s.turns.length}`);
  lines.push(`total duration: ${(s.totalDuration / 1000).toFixed(1)}s`);
  lines.push(`total prose: ${s.totalProse}c`);
  lines.push(`total tool calls: ${s.totalToolCalls}`);
  lines.push(`total auto-respond: ${s.totalAutoResp}`);
  lines.push(`total events: ${s.totalEvents}`);
  lines.push(`total errors: ${s.totalErrors}`);
  lines.push(`meta-number leaks: ${s.metaLeaks.length}`);

  // Cost block: only meaningful when at least one turn captured a
  // trace with usage data. Print "(no trace data)" otherwise so the
  // summary doesn't silently report 0 tokens / $0.00 as if the run
  // were free.
  if (s.turnsWithTrace > 0) {
    const avgCost = s.totalCost / s.turnsWithTrace;
    const avgIn = Math.round(s.totalTokensIn / s.turnsWithTrace);
    const avgOut = Math.round(s.totalTokensOut / s.turnsWithTrace);
    lines.push(
      `tokens: ${s.totalTokensIn.toLocaleString()} in / ${s.totalTokensOut.toLocaleString()} out (avg ${avgIn} / ${avgOut} per traced turn)`
    );
    lines.push(
      `total cost: $${s.totalCost.toFixed(4)} (avg $${avgCost.toFixed(4)} per traced turn, ${s.turnsWithTrace}/${s.turns.length} turns traced)`
    );
  } else {
    lines.push(`cost: (no trace data — Langfuse fetch may have timed out)`);
  }
  return lines.join("\n");
}

function formatCostDelta(a: RunSummary, b: RunSummary): string {
  if (a.turnsWithTrace === 0 || b.turnsWithTrace === 0) {
    return "(insufficient trace data — at least one run has no usage info)";
  }
  const lines: string[] = [];
  const tokensInDelta = b.totalTokensIn - a.totalTokensIn;
  const tokensOutDelta = b.totalTokensOut - a.totalTokensOut;
  const costDelta = b.totalCost - a.totalCost;
  const pct = (delta: number, base: number) =>
    base === 0 ? "—" : `${delta >= 0 ? "+" : ""}${((delta / base) * 100).toFixed(1)}%`;

  lines.push(
    `tokens in:   A=${a.totalTokensIn.toLocaleString()}  B=${b.totalTokensIn.toLocaleString()}  Δ=${tokensInDelta >= 0 ? "+" : ""}${tokensInDelta.toLocaleString()} (${pct(tokensInDelta, a.totalTokensIn)})`
  );
  lines.push(
    `tokens out:  A=${a.totalTokensOut.toLocaleString()}  B=${b.totalTokensOut.toLocaleString()}  Δ=${tokensOutDelta >= 0 ? "+" : ""}${tokensOutDelta.toLocaleString()} (${pct(tokensOutDelta, a.totalTokensOut)})`
  );
  lines.push(
    `cost (USD):  A=$${a.totalCost.toFixed(4)}  B=$${b.totalCost.toFixed(4)}  Δ=${costDelta >= 0 ? "+" : ""}$${costDelta.toFixed(4)} (${pct(costDelta, a.totalCost)})`
  );
  return lines.join("\n");
}

function tableTurns(a: RunSummary, b: RunSummary): string {
  const maxTurns = Math.max(a.turns.length, b.turns.length);
  const lines: string[] = [];
  lines.push(
    `${pad("turn", 5)}${pad("A dur", 10)}${pad("B dur", 10)}${pad("A prose", 10)}${pad("B prose", 10)}${pad("A tools", 10)}${pad("B tools", 10)}${pad("A in", 8)}${pad("B in", 8)}${pad("A out", 8)}${pad("B out", 8)}${pad("A $", 10)}${pad("B $", 10)}${pad("A errs", 8)}${pad("B errs", 8)}`
  );
  lines.push("-".repeat(140));
  for (let i = 0; i < maxTurns; i++) {
    const ta = a.turns[i];
    const tb = b.turns[i];
    // `!== undefined` lets `null` slip through, then `.toFixed()` /
    // template coercion on a non-number throws or prints "null". Use
    // explicit `typeof === "number"` guards — Langfuse fills usage
    // fields opportunistically so any of these can be missing or null.
    const tokIn = (t?: TurnFile) =>
      typeof t?.trace?.tokensIn === "number" ? `${t.trace.tokensIn}` : "—";
    const tokOut = (t?: TurnFile) =>
      typeof t?.trace?.tokensOut === "number" ? `${t.trace.tokensOut}` : "—";
    const cost = (t?: TurnFile) =>
      typeof t?.trace?.totalCost === "number" ? `$${t.trace.totalCost.toFixed(4)}` : "—";
    const cells = [
      pad(ta?.turnNumber ?? tb?.turnNumber ?? `${i + 1}`, 5),
      pad(ta ? `${Math.round((ta.durationMs ?? 0) / 1000)}s` : "—", 10),
      pad(tb ? `${Math.round((tb.durationMs ?? 0) / 1000)}s` : "—", 10),
      pad(ta ? `${(ta.assistantText ?? "").length}c` : "—", 10),
      pad(tb ? `${(tb.assistantText ?? "").length}c` : "—", 10),
      pad(ta ? `${ta.toolCalls?.length ?? 0}` : "—", 10),
      pad(tb ? `${tb.toolCalls?.length ?? 0}` : "—", 10),
      pad(tokIn(ta), 8),
      pad(tokIn(tb), 8),
      pad(tokOut(ta), 8),
      pad(tokOut(tb), 8),
      pad(cost(ta), 10),
      pad(cost(tb), 10),
      pad(ta ? `${ta.errors?.length ?? 0}` : "—", 8),
      pad(tb ? `${tb.errors?.length ?? 0}` : "—", 8),
    ];
    lines.push(cells.join(""));
  }
  return lines.join("\n");
}

function tableTools(a: RunSummary, b: RunSummary): string {
  const tools = new Set([...a.toolHist.keys(), ...b.toolHist.keys()]);
  const lines: string[] = [`${pad("tool", 32)}${pad("A", 8)}${pad("B", 8)}${pad("Δ", 8)}`];
  lines.push("-".repeat(56));
  for (const t of [...tools].sort()) {
    const av = a.toolHist.get(t) ?? 0;
    const bv = b.toolHist.get(t) ?? 0;
    const delta = bv - av;
    const sign = delta > 0 ? `+${delta}` : `${delta}`;
    lines.push(`${pad(t, 32)}${pad(av, 8)}${pad(bv, 8)}${pad(delta === 0 ? "0" : sign, 8)}`);
  }
  return lines.join("\n");
}

function tableOutcomes(a: RunSummary, b: RunSummary): string {
  const keys = new Set([...a.outcomeHist.keys(), ...b.outcomeHist.keys()]);
  if (keys.size === 0) return "(no envelope outcomes recorded in either run)";
  const lines: string[] = [`${pad("tool:outcome", 40)}${pad("A", 8)}${pad("B", 8)}`];
  lines.push("-".repeat(56));
  for (const k of [...keys].sort()) {
    const av = a.outcomeHist.get(k) ?? 0;
    const bv = b.outcomeHist.get(k) ?? 0;
    lines.push(`${pad(k, 40)}${pad(av, 8)}${pad(bv, 8)}`);
  }
  return lines.join("\n");
}

function leakReport(s: RunSummary, label: string): string {
  if (s.metaLeaks.length === 0) return `${label}: ✓ no meta-number leaks`;
  const lines: string[] = [`${label}: ⚠ ${s.metaLeaks.length} meta-number leaks`];
  for (const l of s.metaLeaks.slice(0, 10)) {
    lines.push(`  turn ${l.turn} [${l.pattern}]: "${l.match}"`);
  }
  if (s.metaLeaks.length > 10) lines.push(`  … and ${s.metaLeaks.length - 10} more`);
  return lines.join("\n");
}

function errorReport(s: RunSummary, label: string): string {
  if (s.errorLog.length === 0) return `${label}: ✓ no errors`;
  const lines: string[] = [`${label}: ⚠ ${s.errorLog.length} errors`];
  for (const e of s.errorLog.slice(0, 10)) {
    lines.push(`  turn ${e.turn}: ${e.error.slice(0, 120)}`);
  }
  return lines.join("\n");
}

async function main(): Promise<void> {
  const [, , dirA, dirB] = process.argv;
  if (!dirA || !dirB) {
    console.error("Usage: pnpm tsx scripts/compare-battle-runs.ts <run-a-dir> <run-b-dir>");
    process.exit(1);
  }

  const [a, b] = await Promise.all([loadRun(dirA), loadRun(dirB)]);

  console.log("══════════════════════════════════════════════════════════════════");
  console.log("  Battle-run comparison");
  console.log("══════════════════════════════════════════════════════════════════\n");

  console.log(formatRun(a, "Run A"));
  console.log();
  console.log(formatRun(b, "Run B"));
  console.log();

  console.log("─── Per-turn ────────────────────────────────────────────────────────");
  console.log(tableTurns(a, b));
  console.log();

  console.log("─── Cost / token delta ─────────────────────────────────────────");
  console.log(formatCostDelta(a, b));
  console.log();

  console.log("─── Tool histogram ──────────────────────────────────────────────");
  console.log(tableTools(a, b));
  console.log();

  console.log("─── Envelope outcomes ──────────────────────────────────────────");
  console.log(tableOutcomes(a, b));
  console.log();

  console.log("─── Meta-number leakage ────────────────────────────────────────");
  console.log(leakReport(a, "Run A"));
  console.log(leakReport(b, "Run B"));
  console.log();

  console.log("─── Errors ─────────────────────────────────────────────────────");
  console.log(errorReport(a, "Run A"));
  console.log(errorReport(b, "Run B"));
  console.log();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
