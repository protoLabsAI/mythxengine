#!/usr/bin/env tsx
/**
 * GM eval harness (#1291 E1) — real frame turns, graded deterministically.
 *
 * For every case in ./cases.ts, `--runs` times: create a fresh session
 * through the frame-turn driver (the solo wizard's owner-scoped setup),
 * write the case's seed to the session RNG, play the opening turn and any
 * preamble ungraded, then play the case's graded turn through POST
 * /frame/turn exactly as the frame client does. The graded turn is then
 * checked (./checks.ts — no model in the grader) against:
 *
 *   - its tool calls: the frame request ledger's `frame_turn_tool_calls`
 *     rows for the turn's request ids (and any decision it was answered
 *     with), in call order, with their stored results;
 *   - its narration: when the turn's first FRAME_NARRATION_DELTA arrived
 *     on the live game socket, placed on the same timeline;
 *   - the session's engine state, read from mythx.db before and after.
 *
 * A case passes only when every run passes. Real model cost: run on
 * demand, never in CI.
 *
 * ─── Usage ─────────────────────────────────────────────────────────
 *
 *   pnpm gm:evals --base-url http://localhost:3105 [--runs N] [--case <id>]...
 *                 [--data-dir <dir>] [--keep] [--json]
 *
 *   --base-url <url>   Web app origin (required). The app needs a GM model
 *                      configured (Settings → Connections) and the bundled
 *                      worlds the cases name.
 *   --runs <N>         Runs per case, 1..20. Default 3.
 *   --case <id>        Only this case; repeatable. Default: all of them.
 *   --data-dir <dir>   The web app's data dir (holds mythx.db). Default:
 *                      RPG_MCP_DATA_DIR, then <repo>/data — what the web app
 *                      itself resolves. It must be the same database.
 *   --keep             Keep each run's session instead of deleting it.
 *   --json             Also print one JSON line per run and the tally.
 *
 * Tokens: the total input/output tokens of the run's model calls are read
 * from Langfuse (the AI SDK's generation spans, by session id) when
 * LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are set — the same pair the
 * web app exports them with. Without them the total is reported unavailable.
 *
 * Narration timing is taken from this process's clock and tool timing from
 * the server's, so the web app must run on this machine.
 *
 * ─── Exit codes ────────────────────────────────────────────────────
 *
 *   0  every case passed every run
 *   1  a case passed fewer runs than it played, or no turn could be played
 *      at all (no model configured, app unreachable, wrong data dir)
 *   2  usage errors
 */

import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { getDb, getSessionState, SqliteSessionManager, type Database } from "@mythxengine/storage";
import {
  DEFAULT_INPUTS,
  NARRATION_DELTA_EVENT,
  SOCKET_WARNING_PREFIX,
  getFrame,
  realTransport,
  runTurns,
  setupSession,
  type DriverTransport,
  type TurnLoopResult,
  type TurnRecord,
} from "../frame-turn-driver";
import { DEFAULT_BASE_URL as LANGFUSE_DEFAULT_BASE_URL } from "../frame-latency-report";
import { GM_EVAL_CASES, type GmEvalCase } from "./cases";
import {
  describeCheck,
  evaluateCase,
  type CaseRunResult,
  type TurnEvent,
  type TurnObservation,
} from "./checks";

const TAG = "[gm-evals]";

// ─── CLI ────────────────────────────────────────────────────────────

export const DEFAULT_RUNS = 3;
export const MAX_RUNS = 20;

export interface RunCli {
  baseUrl: string;
  runs: number;
  cases: string[];
  dataDir: string;
  keep: boolean;
  json: boolean;
  help: boolean;
}

export const USAGE =
  "Usage: pnpm gm:evals --base-url <url> [--runs N] [--case <id>]... [--data-dir <dir>] [--keep] [--json]\n" +
  "  --base-url <url>  web app origin (required; needs a GM model configured)\n" +
  `  --runs <N>        runs per case, 1..${MAX_RUNS} (default ${DEFAULT_RUNS}); a case passes only at N/N\n` +
  "  --case <id>       only this case (repeatable)\n" +
  "  --data-dir <dir>  the web app's data dir holding mythx.db (default RPG_MCP_DATA_DIR, then <repo>/data)\n" +
  "  --keep            keep each run's session\n" +
  "  --json            also print JSON lines per run and for the tally";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

function value(option: string, raw: string | undefined): string {
  if (raw === undefined || raw.startsWith("--")) throw new Error(`${option} requires a value`);
  return raw;
}

/** Parse argv; throws on anything that would run unintended work. */
export function parseRunCli(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>> = process.env
): RunCli {
  const cli: RunCli = {
    baseUrl: "",
    runs: DEFAULT_RUNS,
    cases: [],
    dataDir: env.RPG_MCP_DATA_DIR ?? join(REPO_ROOT, "data"),
    keep: false,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--base-url") {
      const raw = value(a, argv[++i]);
      let url: URL;
      try {
        url = new URL(raw);
      } catch {
        throw new Error(`--base-url must be an absolute URL (got ${raw})`);
      }
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error(`--base-url must be http(s) (got ${raw})`);
      }
      cli.baseUrl = raw.replace(/\/+$/, "");
    } else if (a === "--runs") {
      const raw = value(a, argv[++i]);
      const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
      if (!Number.isSafeInteger(n) || n < 1 || n > MAX_RUNS) {
        throw new Error(`--runs must be an integer from 1 to ${MAX_RUNS} (got ${raw})`);
      }
      cli.runs = n;
    } else if (a === "--case") {
      const id = value(a, argv[++i]);
      if (!GM_EVAL_CASES.some((c) => c.id === id)) {
        throw new Error(
          `unknown case "${id}" (known: ${GM_EVAL_CASES.map((c) => c.id).join(", ")})`
        );
      }
      cli.cases.push(id);
    } else if (a === "--data-dir") {
      cli.dataDir = value(a, argv[++i]);
    } else if (a === "--keep") {
      cli.keep = true;
    } else if (a === "--json") {
      cli.json = true;
    } else if (a === "--help" || a === "-h") {
      cli.help = true;
    } else if (a === "--") {
      // pnpm forwards a literal "--" separator; nothing follows it here.
    } else {
      throw new Error(`Unknown option: ${a}`);
    }
  }
  if (!cli.help && !cli.baseUrl) throw new Error("--base-url is required");
  return cli;
}

// ─── Recording a turn (transport decorator) ─────────────────────────

const LiveEventSchema = z.object({
  type: z.string(),
  payload: z.object({ requestId: z.string() }),
});

const TURN_POST = /\/frame\/turn(\/decision)?$/;
const PostBodySchema = z.object({ requestId: z.string() });

/**
 * What the driver sent and saw while a turn was being recorded: the
 * request ids of every turn/decision POST, and when each request's first
 * narration delta arrived on the live socket.
 */
export class TurnRecorder {
  requestIds: string[] = [];
  readonly narrationAt = new Map<string, number>();

  reset(): void {
    this.requestIds = [];
  }

  /** Note a POST the driver is about to send. */
  notePost(url: string, body: unknown): void {
    if (!TURN_POST.test(url) || typeof body !== "string") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return;
    }
    const request = PostBodySchema.safeParse(parsed);
    if (request.success) this.requestIds.push(request.data.requestId);
  }

  /** Note one raw live-socket message at `at` (ms). */
  noteMessage(data: string, at: number): void {
    let raw: unknown;
    try {
      raw = JSON.parse(data);
    } catch {
      return;
    }
    const event = LiveEventSchema.safeParse(raw);
    if (!event.success || event.data.type !== NARRATION_DELTA_EVENT) return;
    if (!this.narrationAt.has(event.data.payload.requestId)) {
      this.narrationAt.set(event.data.payload.requestId, at);
    }
  }

  /** When the recorded requests' first narration delta arrived; null when none did. */
  firstNarrationAt(): number | null {
    const times = this.requestIds.flatMap((id) => {
      const at = this.narrationAt.get(id);
      return at === undefined ? [] : [at];
    });
    return times.length === 0 ? null : Math.min(...times);
  }
}

/** Wrap a driver transport so every turn POST and socket message is recorded. */
export function recordingTransport(base: DriverTransport, recorder: TurnRecorder): DriverTransport {
  return {
    ...base,
    fetch: (input, init) => {
      if (init?.method === "POST") {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        recorder.notePost(url, init.body);
      }
      return base.fetch(input, init);
    },
    openSocket: (url, init) =>
      base.openSocket(url, {
        ...init,
        onMessage: (data) => {
          recorder.noteMessage(data, base.now());
          init.onMessage(data);
        },
      }),
  };
}

// ─── Reading the record (ledger + session row) ──────────────────────

export interface LedgerToolRow {
  request_id: string;
  tool_name: string;
  status: string;
  result_json: string | null;
  created_at: string;
}

/** The ledger's tool calls for `requestIds`, in the order they started. */
export function readLedgerTools(db: Database, requestIds: readonly string[]): LedgerToolRow[] {
  if (requestIds.length === 0) return [];
  const marks = requestIds.map(() => "?").join(", ");
  return db
    .prepare(
      `SELECT request_id, tool_name, status, result_json, created_at
         FROM frame_turn_tool_calls WHERE request_id IN (${marks}) ORDER BY rowid`
    )
    .all(...requestIds) as LedgerToolRow[];
}

function toolOutput(row: LedgerToolRow): unknown {
  if (row.result_json === null) return undefined;
  try {
    const envelope: unknown = JSON.parse(row.result_json);
    return typeof envelope === "object" && envelope !== null && "value" in envelope
      ? (envelope as { value: unknown }).value
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The graded turn's timeline: the ledger's tool calls at their start
 * stamps, and the first narration delta at its arrival. Ties keep the
 * tool first — a tool's row is written before the prose it feeds.
 */
export function buildEvents(
  rows: readonly LedgerToolRow[],
  narrationAt: number | null
): TurnEvent[] {
  const timed: Array<{ at: number; order: number; event: TurnEvent }> = rows.map((row, order) => ({
    at: Date.parse(row.created_at),
    order,
    event: { type: "tool", name: row.tool_name, output: toolOutput(row) },
  }));
  if (narrationAt !== null) {
    timed.push({ at: narrationAt, order: rows.length, event: { type: "narration" } });
  }
  return timed.sort((a, b) => a.at - b.at || a.order - b.order).map((t) => t.event);
}

function readState(db: Database, sessionId: string): unknown {
  const raw = getSessionState(db, sessionId);
  return raw === null ? null : (JSON.parse(raw) as unknown);
}

function pendingPhase(state: unknown): string | null {
  const world =
    typeof state === "object" && state !== null
      ? (state as { worldState?: unknown }).worldState
      : undefined;
  const pending =
    typeof world === "object" && world !== null
      ? (world as { pendingTurn?: unknown }).pendingTurn
      : undefined;
  const phase =
    typeof pending === "object" && pending !== null
      ? (pending as { phase?: unknown }).phase
      : undefined;
  return typeof phase === "string" ? phase : null;
}

/** Stakes when a stakes pause is left standing; decide when one was answered (or still waits). */
export function pausedAtOf(
  stateAfter: unknown,
  decisionsAnswered: number
): TurnObservation["pausedAt"] {
  const phase = pendingPhase(stateAfter);
  if (phase === "stakes") return "stakes";
  if (phase === "decide" || decisionsAnswered > 0) return "decide";
  return null;
}

// ─── One run ────────────────────────────────────────────────────────

/**
 * The graded turn's `emitWarning`. Narration timing — and so every
 * `calledBefore(..., narration)` check — comes from the live socket, so a
 * socket that fails to connect or drops during the graded turn is kept as
 * the run's failure instead of reading as "narration never happened".
 * Other driver warnings are only printed.
 */
export class GradedTurnWarnings {
  private socket: string | null = null;

  constructor(private readonly print: (message: string) => void = console.warn) {}

  readonly emitWarning = (message: string): void => {
    if (message.startsWith(SOCKET_WARNING_PREFIX)) this.socket ??= message;
    this.print(`${TAG} warning: ${message}`);
  };

  /** The first live-socket failure seen, or null when the socket held. */
  get socketFailure(): string | null {
    return this.socket;
  }
}

export type RunOutcome =
  | { kind: "graded"; sessionId: string; result: CaseRunResult }
  | {
      kind: "error";
      stage: "setup" | "opening" | "preamble" | "graded";
      message: string;
      sessionId?: string;
    };

/** A run-stopping failure that is the harness's or the app's, not the GM's. */
class RunError extends Error {
  constructor(
    readonly stage: Extract<RunOutcome, { kind: "error" }>["stage"],
    message: string
  ) {
    super(message);
  }
}

function failedTurn(result: TurnLoopResult): TurnRecord | null {
  return result.records.find((r) => r.outcome !== "ok") ?? null;
}

function turnError(record: TurnRecord): string {
  return `${record.code ?? "FAILED"}${record.status === null ? "" : ` (HTTP ${record.status})`}: ${record.error ?? "turn failed"}`;
}

interface RunContext {
  t: DriverTransport;
  recorder: TurnRecorder;
  db: Database;
  sessions: SqliteSessionManager;
  baseUrl: string;
  keep: boolean;
  /** Session ids played this run, for the token total. */
  sessionIds: string[];
  /** Whether any turn has committed yet — a first failure aborts the whole eval. */
  played: { any: boolean };
}

async function deleteSession(
  ctx: RunContext,
  sessionId: string,
  cookie: string | null
): Promise<void> {
  try {
    await ctx.t.fetch(`${ctx.baseUrl}/api/sessions/${sessionId}`, {
      method: "DELETE",
      headers: cookie === null ? {} : { Cookie: cookie },
    });
  } catch {
    // Best effort: a leftover eval session is harmless.
  }
}

export async function playRun(ctx: RunContext, evalCase: GmEvalCase): Promise<RunOutcome> {
  let sessionId: string | undefined;
  let cookie: string | null = null;
  try {
    const setup = await setupSession(ctx.t, {
      baseUrl: ctx.baseUrl,
      world: evalCase.setup.world,
      archetype: evalCase.setup.archetype,
    }).catch((err: unknown) => {
      throw new RunError("setup", err instanceof Error ? err.message : String(err));
    });
    sessionId = setup.sessionId;
    cookie = setup.cookie;
    ctx.sessionIds.push(setup.sessionId);

    const seeded = await ctx.sessions.mutate(setup.sessionId, (state) => {
      state.rng = { seed: evalCase.setup.seed, cursor: 0 };
    });
    if (seeded === null) {
      throw new RunError(
        "setup",
        `session ${setup.sessionId} is not in this database — --data-dir must be the web app's data dir`
      );
    }

    const loop = { baseUrl: ctx.baseUrl, sessionId: setup.sessionId, cookie: setup.cookie };
    const opening = await runTurns(ctx.t, {
      ...loop,
      turns: 1,
      inputs: DEFAULT_INPUTS,
      stakesConfirm: "off",
      decide: "accept",
    });
    const openingFailed = failedTurn(opening);
    if (openingFailed !== null || opening.stoppedEarly) {
      throw new RunError(
        "opening",
        openingFailed ? turnError(openingFailed) : "the opening turn stopped early"
      );
    }
    ctx.played.any = true;

    if (evalCase.setup.preamble.length > 0) {
      const preamble = await runTurns(ctx.t, {
        ...loop,
        turns: evalCase.setup.preamble.length,
        inputs: evalCase.setup.preamble,
        stakesConfirm: "off",
        decide: "accept",
      });
      const preambleFailed = failedTurn(preamble);
      if (preambleFailed !== null || preamble.stoppedEarly) {
        throw new RunError(
          "preamble",
          preambleFailed ? turnError(preambleFailed) : "a preamble turn stopped early"
        );
      }
    }

    let text = evalCase.input;
    let actionId: string | undefined;
    if (typeof evalCase.actionId === "string") {
      actionId = evalCase.actionId;
    } else if (evalCase.actionId !== undefined) {
      const frame = await getFrame(ctx.t, loop);
      // A chip that will be rolled carries stakes: always with a position in
      // a world that uses position and effect, just its test line elsewhere.
      const staked = frame.actions.find((a) => !a.disabled && a.stakes !== undefined);
      if (staked === undefined) {
        // The GM offered no staked chip to click — the case's premise failed.
        throw new RunError(
          "graded",
          "no staked suggested action on the frame before the graded turn"
        );
      }
      text = staked.label;
      actionId = staked.id;
    }

    const stateBefore = readState(ctx.db, setup.sessionId);
    ctx.recorder.reset();
    const warnings = new GradedTurnWarnings();
    const graded = await runTurns(ctx.t, {
      ...loop,
      turns: 1,
      inputs: [text],
      stakesConfirm: evalCase.stakesConfirm,
      actionId,
      decide: evalCase.decide,
      emitWarning: warnings.emitWarning,
    });
    const gradedFailed = failedTurn(graded);
    if (gradedFailed !== null) throw new RunError("graded", turnError(gradedFailed));
    if (warnings.socketFailure !== null) {
      throw new RunError("graded", warnings.socketFailure);
    }
    const decisionFailed = graded.decisions.find((d) => d.outcome !== "ok");
    if (decisionFailed !== undefined) {
      throw new RunError(
        "graded",
        `decision ${decisionFailed.choice} failed: ${decisionFailed.error ?? decisionFailed.code}`
      );
    }

    const stateAfter = readState(ctx.db, setup.sessionId);
    const observation: TurnObservation = {
      events: buildEvents(
        readLedgerTools(ctx.db, ctx.recorder.requestIds),
        ctx.recorder.firstNarrationAt()
      ),
      pausedAt: pausedAtOf(stateAfter, graded.decisions.length),
      playerCharacterId: setup.characterId,
      stateBefore,
      stateAfter,
    };
    return {
      kind: "graded",
      sessionId: setup.sessionId,
      result: evaluateCase(evalCase, observation),
    };
  } catch (err) {
    const stage = err instanceof RunError ? err.stage : "graded";
    return {
      kind: "error",
      stage,
      message: err instanceof Error ? err.message : String(err),
      sessionId,
    };
  } finally {
    if (sessionId !== undefined && !ctx.keep) await deleteSession(ctx, sessionId, cookie);
  }
}

// ─── Tally (pure) ───────────────────────────────────────────────────

export interface CaseTally {
  id: string;
  runs: number;
  passes: number;
  /** The first failing check (or run error) of the last failing run; null when all passed. */
  failing: string | null;
  /** Checks that did not apply (their `when` gate) across all runs. */
  skipped: number;
}

export function tallyCase(id: string, outcomes: readonly RunOutcome[]): CaseTally {
  let passes = 0;
  let failing: string | null = null;
  let skipped = 0;
  for (const outcome of outcomes) {
    if (outcome.kind === "error") {
      failing = `${outcome.stage} error — ${outcome.message}`;
      continue;
    }
    skipped += outcome.result.checks.filter((c) => c.result.status === "skip").length;
    if (outcome.result.passed) {
      passes++;
      continue;
    }
    const first = outcome.result.checks.find((c) => c.result.status === "fail");
    if (first) failing = `${describeCheck(first.check)}: ${first.result.detail}`;
  }
  return { id, runs: outcomes.length, passes, failing, skipped };
}

export function formatTable(tallies: readonly CaseTally[]): string {
  const idWidth = Math.max(4, ...tallies.map((t) => t.id.length));
  const rows = tallies.map((t) => {
    const score = `${t.passes}/${t.runs}`;
    const note =
      t.failing ??
      (t.skipped > 0 ? `— (${t.skipped} gated check${t.skipped === 1 ? "" : "s"} n/a)` : "—");
    return `${t.id.padEnd(idWidth)}  ${score.padStart(6)}  ${note}`;
  });
  return [`${"case".padEnd(idWidth)}  ${"passes".padStart(6)}  failing check`, ...rows].join("\n");
}

/** 0 only when every case passed every one of `runs` runs. */
export function exitCodeFor(tallies: readonly CaseTally[], runs: number): 0 | 1 {
  return tallies.length > 0 && tallies.every((t) => t.runs === runs && t.passes === runs) ? 0 : 1;
}

// ─── Tokens (Langfuse generation spans) ─────────────────────────────

const GenerationSchema = z.object({
  usageDetails: z.record(z.string(), z.number()).nullish(),
  usage: z.object({ input: z.number().nullish(), output: z.number().nullish() }).nullish(),
  inputUsage: z.number().nullish(),
  outputUsage: z.number().nullish(),
});
const GenerationsPageSchema = z.object({
  data: z.array(GenerationSchema),
  meta: z.object({ cursor: z.string().nullish() }),
});
export type LangfuseGeneration = z.infer<typeof GenerationSchema>;

export interface TokenTotals {
  input: number;
  output: number;
  generations: number;
}

export function sumTokens(generations: readonly LangfuseGeneration[]): TokenTotals {
  let input = 0;
  let output = 0;
  for (const g of generations) {
    input += g.usageDetails?.input ?? g.inputUsage ?? g.usage?.input ?? 0;
    output += g.usageDetails?.output ?? g.outputUsage ?? g.usage?.output ?? 0;
  }
  return { input, output, generations: generations.length };
}

const LANGFUSE_MAX_PAGES = 20;

async function fetchSessionGenerations(
  env: Readonly<Record<string, string | undefined>>,
  sessionId: string,
  window: { from: Date; to: Date }
): Promise<LangfuseGeneration[]> {
  const baseUrl = (env.LANGFUSE_BASE_URL ?? env.LANGFUSE_URL ?? LANGFUSE_DEFAULT_BASE_URL).replace(
    /\/+$/,
    ""
  );
  const auth = Buffer.from(`${env.LANGFUSE_PUBLIC_KEY}:${env.LANGFUSE_SECRET_KEY}`).toString(
    "base64"
  );
  const all: LangfuseGeneration[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < LANGFUSE_MAX_PAGES; page++) {
    const url = new URL(`${baseUrl}/api/public/v2/observations`);
    url.searchParams.set("type", "GENERATION");
    url.searchParams.set("sessionId", sessionId);
    url.searchParams.set("fromStartTime", window.from.toISOString());
    url.searchParams.set("toStartTime", window.to.toISOString());
    url.searchParams.set("fields", "core,basic,usage");
    url.searchParams.set("limit", "100");
    if (cursor !== undefined) url.searchParams.set("cursor", cursor);
    const response = await fetch(url, { headers: { Authorization: `Basic ${auth}` } });
    const body = await response.text();
    if (!response.ok)
      throw new Error(`Langfuse responded ${response.status}: ${body.slice(0, 200)}`);
    const parsed = GenerationsPageSchema.parse(JSON.parse(body));
    all.push(...parsed.data);
    if (parsed.meta.cursor === undefined || parsed.meta.cursor === null) break;
    cursor = parsed.meta.cursor;
  }
  return all;
}

/** Spans export asynchronously — wait out ingestion a few times before giving up. */
const INGEST_RETRIES = 3;
const INGEST_WAIT_MS = 10_000;

async function tokenLine(
  env: Readonly<Record<string, string | undefined>>,
  sessionIds: readonly string[],
  window: { from: Date; to: Date }
): Promise<string> {
  if (!env.LANGFUSE_PUBLIC_KEY || !env.LANGFUSE_SECRET_KEY) {
    return "tokens: unavailable — set LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY (the web app's pair) to total them";
  }
  if (sessionIds.length === 0) return "tokens: input=0 output=0 (no sessions played)";
  try {
    let totals: TokenTotals = { input: 0, output: 0, generations: 0 };
    for (let attempt = 0; attempt < INGEST_RETRIES; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, INGEST_WAIT_MS));
      const generations: LangfuseGeneration[] = [];
      for (const id of sessionIds)
        generations.push(...(await fetchSessionGenerations(env, id, window)));
      totals = sumTokens(generations);
      if (totals.generations > 0) break;
    }
    return `tokens: input=${totals.input} output=${totals.output} (${totals.generations} model calls across ${sessionIds.length} sessions, from Langfuse)`;
  } catch (err) {
    return `tokens: unavailable — ${err instanceof Error ? err.message : String(err)}`;
  }
}

// ─── CLI entry ──────────────────────────────────────────────────────

export async function main(
  argv: string[],
  env: Readonly<Record<string, string | undefined>> = process.env
): Promise<number> {
  let cli: RunCli;
  try {
    cli = parseRunCli(argv, env);
  } catch (err) {
    console.error(`${TAG} ${err instanceof Error ? err.message : String(err)}`);
    console.error(USAGE);
    return 2;
  }
  if (cli.help) {
    console.log(USAGE);
    console.log(`\ncases (${GM_EVAL_CASES.length}):`);
    for (const c of GM_EVAL_CASES) console.log(`  ${c.id} — ${c.description}`);
    return 0;
  }

  const dbPath = join(cli.dataDir, "mythx.db");
  if (!existsSync(dbPath)) {
    console.error(
      `${TAG} no mythx.db in ${cli.dataDir} — pass --data-dir (the web app's RPG_MCP_DATA_DIR)`
    );
    return 1;
  }
  const db = getDb(dbPath);
  const recorder = new TurnRecorder();
  const ctx: RunContext = {
    t: recordingTransport(realTransport(), recorder),
    recorder,
    db,
    sessions: new SqliteSessionManager(db),
    baseUrl: cli.baseUrl,
    keep: cli.keep,
    sessionIds: [],
    played: { any: false },
  };

  const selected =
    cli.cases.length === 0 ? GM_EVAL_CASES : GM_EVAL_CASES.filter((c) => cli.cases.includes(c.id));
  const startedAt = new Date();
  console.log(`${TAG} ${selected.length} case(s) × ${cli.runs} run(s) against ${cli.baseUrl}`);

  const tallies: CaseTally[] = [];
  for (const evalCase of selected) {
    const outcomes: RunOutcome[] = [];
    for (let run = 1; run <= cli.runs; run++) {
      const outcome = await playRun(ctx, evalCase);
      if (outcome.kind === "error" && !ctx.played.any) {
        // Nothing has ever played: this is the setup, not the GM.
        console.error(
          `${TAG} could not play a turn (${outcome.stage}): ${outcome.message}\n` +
            `${TAG} is the web app running at ${cli.baseUrl} with a GM model configured (Settings → Connections) and world "${evalCase.setup.world}" imported?`
        );
        return 1;
      }
      outcomes.push(outcome);
      const verdict =
        outcome.kind === "error"
          ? `ERROR (${outcome.stage}) ${outcome.message}`
          : outcome.result.passed
            ? "pass"
            : "FAIL";
      console.log(`${TAG} ${evalCase.id} run ${run}/${cli.runs}: ${verdict}`);
      if (cli.json) console.log(JSON.stringify({ case: evalCase.id, run, outcome }));
    }
    tallies.push(tallyCase(evalCase.id, outcomes));
  }

  console.log(`\n${formatTable(tallies)}\n`);
  const passed = tallies.filter((t) => t.passes === t.runs).length;
  console.log(`${TAG} ${passed}/${tallies.length} cases at ${cli.runs}/${cli.runs}`);
  console.log(
    `${TAG} ${await tokenLine(env, ctx.sessionIds, { from: startedAt, to: new Date() })}`
  );
  if (cli.json) console.log(JSON.stringify({ tallies }));
  return exitCodeFor(tallies, cli.runs);
}

// Importing this module (tests) must not run the CLI.
const isMain = Boolean(
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
);
if (isMain) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err: unknown) => {
      console.error(`${TAG} crashed: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
  );
}
