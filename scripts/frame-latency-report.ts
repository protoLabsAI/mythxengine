#!/usr/bin/env tsx
/**
 * Frame latency report — aggregates the #873 frame-turn spans from Langfuse.
 *
 * Pulls `chat:turn` observations whose `chat.transport` attribute is
 * "frame" (set in apps/web/src/server/frames/executor.ts) for a time
 * window and optional session, then prints per-world percentiles as a
 * markdown table ready to paste into an issue:
 *
 *   - p50/p90 of `frame.ms_to_first_narration` (words-on-screen latency)
 *   - p50/p90 of `frame.ms_to_frame` (full turn latency)
 *   - mean and p90 of `chat.steps`
 *   - turn count
 *
 * When the turn spans carry prompt-cache totals (#1291 S1: `gm.cache_read_tokens`,
 * `gm.cache_write_tokens`, `gm.input_tokens`, summed over the turn's RESOLVE
 * steps and NARRATE call), a second table lists cache read vs input tokens
 * per turn. Providers that report no cache fields leave it out.
 *
 * A turn missing a timing attribute (an errored turn never sets
 * `frame.ms_to_frame`; a turn that streamed no prose has no
 * `frame.ms_to_first_narration`) is left out of that percentile but
 * still counts toward the turn totals.
 *
 * ─── Usage ─────────────────────────────────────────────────────────
 *
 *   pnpm tsx scripts/frame-latency-report.ts [--hours N | --from ISO [--to ISO]]
 *                                            [--session ID] [--base-url URL]
 *                                            [--max-pages N]
 *
 *   --hours N         Window ending now, 1..8760 hours. Default 24.
 *                     Mutually exclusive with --from/--to.
 *   --from ISO        Window start (ISO 8601 datetime).
 *   --to ISO          Window end (ISO 8601 datetime, requires --from).
 *                     Default: now.
 *   --session ID      Only turns of this game session.
 *   --base-url URL    Langfuse host. Default: LANGFUSE_BASE_URL, then
 *                     LANGFUSE_URL, then https://cloud.langfuse.com —
 *                     the same resolution apps/web/src/instrumentation.ts
 *                     uses when exporting these spans.
 *   --max-pages N     Pagination safety cap, 1..1000 pages of 100 spans.
 *                     Default 20. A truncated report says so on stderr.
 *
 * Credentials: LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY (the pair
 * apps/web/src/instrumentation.ts reads to export the spans).
 *
 * ─── Exit codes ────────────────────────────────────────────────────
 *
 *   0  report printed (an empty window is a valid report)
 *   1  missing credentials, or the Langfuse fetch/parse failed
 *   2  invalid or unknown options
 *
 * The OTel span attributes land in the observation's metadata in one
 * of three shapes, depending on the Langfuse server version: nested
 * under a `metadata.attributes` catch-all as an object, nested as a
 * JSON string encoding one, or flattened into top-level
 * `attributes.<key>` metadata keys (what the live v2 observations API
 * returns). The fetch requests the `metadata` field group with
 * `expandMetadata=attributes` to avoid the 200-char metadata
 * truncation of the v2 observations API.
 */

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

// ─── CLI ────────────────────────────────────────────────────────────

export const DEFAULT_BASE_URL = "https://cloud.langfuse.com";
export const DEFAULT_HOURS = 24;
export const MAX_HOURS = 8760;
export const DEFAULT_MAX_PAGES = 20;
export const PAGE_LIMIT = 100;

export interface CliArgs {
  hours: number;
  from?: string;
  to?: string;
  session?: string;
  baseUrl?: string;
  maxPages: number;
  help: boolean;
}

export const USAGE =
  "Usage: tsx scripts/frame-latency-report.ts [--hours N | --from ISO [--to ISO]]" +
  " [--session ID] [--base-url URL] [--max-pages N]";

/** Strict decimal integer — rejects "", "1e3", "0x10", "1.5", "12abc". */
function integerOption(option: string, value: string | undefined, min: number, max: number) {
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${option} requires a value`);
  }
  const n = /^-?\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw new Error(`${option} must be an integer from ${min} to ${max} (got ${value})`);
  }
  return n;
}

function stringOption(option: string, value: string | undefined): string {
  if (value === undefined || value.length === 0 || value.startsWith("--")) {
    throw new Error(`${option} requires a value`);
  }
  return value;
}

function datetimeOption(option: string, value: string | undefined): string {
  const raw = stringOption(option, value);
  if (Number.isNaN(Date.parse(raw))) {
    throw new Error(`${option} must be an ISO 8601 datetime (got ${raw})`);
  }
  return raw;
}

/**
 * Parse argv. Throws on anything that would query an unintended window:
 * a missing value, a non-integer or out-of-range count, an unparseable
 * datetime, conflicting window flags, or an unknown flag.
 */
export function parseCli(argv: string[]): CliArgs {
  const args: CliArgs = { hours: DEFAULT_HOURS, maxPages: DEFAULT_MAX_PAGES, help: false };
  let hoursSet = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--hours") {
      args.hours = integerOption(a, argv[++i], 1, MAX_HOURS);
      hoursSet = true;
    } else if (a === "--from") {
      args.from = datetimeOption(a, argv[++i]);
    } else if (a === "--to") {
      args.to = datetimeOption(a, argv[++i]);
    } else if (a === "--session") {
      args.session = stringOption(a, argv[++i]);
    } else if (a === "--base-url") {
      const raw = stringOption(a, argv[++i]);
      try {
        new URL(raw);
      } catch {
        throw new Error(`--base-url must be a valid URL (got ${raw})`);
      }
      args.baseUrl = raw;
    } else if (a === "--max-pages") {
      args.maxPages = integerOption(a, argv[++i], 1, 1000);
    } else if (a === "--help" || a === "-h") {
      args.help = true;
    } else {
      throw new Error(`Unknown option: ${a}`);
    }
  }
  if (hoursSet && (args.from !== undefined || args.to !== undefined)) {
    throw new Error("--hours cannot be combined with --from/--to");
  }
  if (args.to !== undefined && args.from === undefined) {
    throw new Error("--to requires --from");
  }
  if (args.from !== undefined && args.to !== undefined) {
    if (Date.parse(args.from) >= Date.parse(args.to)) {
      throw new Error("--from must be before --to");
    }
  }
  return args;
}

/** The concrete query window: explicit --from/--to, else the last --hours. */
export function resolveWindow(args: CliArgs, now: Date): { from: Date; to: Date } {
  if (args.from !== undefined) {
    return { from: new Date(args.from), to: args.to !== undefined ? new Date(args.to) : now };
  }
  return { from: new Date(now.getTime() - args.hours * 3_600_000), to: now };
}

// ─── Langfuse fetch (thin) ──────────────────────────────────────────

export interface LangfuseConfig {
  publicKey: string;
  secretKey: string;
  baseUrl: string;
}

/**
 * The slice of a v2 observation this report reads. Extra fields are
 * stripped; `metadata` carries the unmapped span attributes in one of
 * the three OTLP-ingestion shapes `attributeRecord()` reads (nested
 * object, nested JSON string, or flattened `attributes.<key>` keys).
 */
export const LangfuseObservationSchema = z.object({
  id: z.string(),
  name: z.string().nullish(),
  startTime: z.string(),
  sessionId: z.string().nullish(),
  metadata: z.record(z.string(), z.unknown()).nullish(),
});
export type LangfuseObservation = z.infer<typeof LangfuseObservationSchema>;

export const LangfuseObservationsPageSchema = z.object({
  data: z.array(LangfuseObservationSchema),
  meta: z.object({ cursor: z.string().nullish() }),
});
export type LangfuseObservationsPage = z.infer<typeof LangfuseObservationsPageSchema>;

/** Minimal fetch surface so tests can stub the network without a Response. */
export type FetchLike = (
  url: string,
  init: { headers: Record<string, string> }
) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

export function buildObservationsUrl(
  baseUrl: string,
  window: { from: Date; to: Date },
  session: string | undefined,
  cursor: string | undefined
): string {
  const url = new URL(`${baseUrl.replace(/\/+$/, "")}/api/public/v2/observations`);
  url.searchParams.set("name", "chat:turn");
  url.searchParams.set("fromStartTime", window.from.toISOString());
  url.searchParams.set("toStartTime", window.to.toISOString());
  url.searchParams.set("fields", "core,basic,metadata");
  url.searchParams.set("expandMetadata", "attributes");
  url.searchParams.set("limit", String(PAGE_LIMIT));
  if (session !== undefined) url.searchParams.set("sessionId", session);
  if (cursor !== undefined) url.searchParams.set("cursor", cursor);
  return url.toString();
}

/**
 * Pull every `chat:turn` observation in the window, following the
 * cursor until it is absent or the page cap is hit. Each page is
 * Zod-parsed; a non-2xx response or a shape mismatch throws.
 */
export async function fetchTurnObservations(
  config: LangfuseConfig,
  window: { from: Date; to: Date },
  session: string | undefined,
  maxPages: number,
  fetchImpl: FetchLike = fetch
): Promise<{ observations: LangfuseObservation[]; pages: number; truncated: boolean }> {
  const auth = Buffer.from(`${config.publicKey}:${config.secretKey}`).toString("base64");
  const headers = { Authorization: `Basic ${auth}` };
  const observations: LangfuseObservation[] = [];
  let cursor: string | undefined;
  let pages = 0;
  while (pages < maxPages) {
    const url = buildObservationsUrl(config.baseUrl, window, session, cursor);
    const response = await fetchImpl(url, { headers });
    pages++;
    const body = await response.text();
    if (!response.ok) {
      throw new Error(`Langfuse responded ${response.status}: ${body.slice(0, 300)}`);
    }
    let parsed: LangfuseObservationsPage;
    try {
      parsed = LangfuseObservationsPageSchema.parse(JSON.parse(body));
    } catch (err) {
      throw new Error(
        `Langfuse response did not match the expected observations shape: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
    observations.push(...parsed.data);
    const next = parsed.meta.cursor;
    if (next === undefined || next === null) {
      return { observations, pages, truncated: false };
    }
    cursor = next;
  }
  return { observations, pages, truncated: true };
}

// ─── Attribute extraction ───────────────────────────────────────────

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The unmapped OTel span attributes of an observation. Depending on
 * the Langfuse server version they arrive in one of three shapes:
 * nested under `metadata.attributes` as a plain object, nested as a
 * JSON string encoding one, or flattened into top-level
 * `attributes.<key>` metadata keys (what the live v2 observations API
 * returns). The flattened shape is read with the `attributes.` prefix
 * stripped; other keys (`scope.*`, `resourceAttributes.*`) are
 * ignored. Returns {} when no shape is present.
 */
export function attributeRecord(
  metadata: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  const raw = metadata?.["attributes"];
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isPlainRecord(parsed)) return parsed;
    } catch {
      // Not JSON — fall through to the flattened shape.
    }
  } else if (isPlainRecord(raw)) {
    return raw;
  }
  const flattened: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata ?? {})) {
    if (key.startsWith("attributes.")) {
      flattened[key.slice("attributes.".length)] = value;
    }
  }
  return flattened;
}

/** A finite number, accepting the string form Langfuse stores for metadata. */
export function asFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim())) {
    return Number(value.trim());
  }
  return null;
}

/** A boolean, accepting the string forms Langfuse stores for metadata ("true"/"True" etc., case-insensitive). */
export function asBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.toLowerCase();
    if (normalized === "true") return true;
    if (normalized === "false") return false;
  }
  return null;
}

/** One frame turn's metrics, as read off its `chat:turn` span. */
export interface FrameTurnSpan {
  sessionId: string | null;
  /** `chat.world_pack_id`; null when the session ran without a pack. */
  world: string | null;
  msToFirstNarration: number | null;
  msToFrame: number | null;
  steps: number | null;
  /** Prompt-cache totals; absent when the turn's provider reported none. */
  cache?: FrameTurnCache;
}

/** A turn's prompt-cache totals, from its `gm.*` span attributes (#1291 S1). */
export interface FrameTurnCache {
  /** `frame.turn`; null when the span lacks it. */
  turn: number | null;
  readTokens: number;
  writeTokens: number | null;
  inputTokens: number | null;
}

/**
 * Read a `chat:turn` observation into a FrameTurnSpan. Returns null for
 * spans of another transport (the span name was shared with the retired
 * /api/chat surface), never for a frame turn — missing attributes
 * become nulls so the turn still counts.
 */
export function extractFrameTurn(observation: LangfuseObservation): FrameTurnSpan | null {
  const attrs = attributeRecord(observation.metadata);
  if (attrs["chat.transport"] !== "frame") return null;
  const world = attrs["chat.world_pack_id"];
  const sessionAttr = attrs["chat.session_id"];
  return {
    sessionId:
      typeof sessionAttr === "string" && sessionAttr.length > 0
        ? sessionAttr
        : (observation.sessionId ?? null),
    world: typeof world === "string" && world.length > 0 ? world : null,
    msToFirstNarration: asFiniteNumber(attrs["frame.ms_to_first_narration"]),
    msToFrame: asFiniteNumber(attrs["frame.ms_to_frame"]),
    steps: asFiniteNumber(attrs["chat.steps"]),
    ...extractCache(attrs),
  };
}

function extractCache(attrs: Record<string, unknown>): { cache?: FrameTurnCache } {
  const readTokens = asFiniteNumber(attrs["gm.cache_read_tokens"]);
  if (readTokens === null) return {};
  return {
    cache: {
      turn: asFiniteNumber(attrs["frame.turn"]),
      readTokens,
      writeTokens: asFiniteNumber(attrs["gm.cache_write_tokens"]),
      inputTokens: asFiniteNumber(attrs["gm.input_tokens"]),
    },
  };
}

// ─── Aggregation (pure) ─────────────────────────────────────────────

/**
 * Linear-interpolated percentile (the numpy default). `p` in [0, 100].
 * Returns null for an empty sample — the caller renders that as "—",
 * never as 0, so a world with no timed turns can't read as instant.
 */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = ((sorted.length - 1) * p) / 100;
  const lo = Math.floor(index);
  const hi = Math.ceil(index);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (index - lo);
}

export interface WorldLatencyStats {
  /** World pack id, or UNKNOWN_WORLD for turns without one. */
  world: string;
  turns: number;
  firstNarrationP50: number | null;
  firstNarrationP90: number | null;
  frameP50: number | null;
  frameP90: number | null;
  stepsMean: number | null;
  stepsP90: number | null;
}

export const UNKNOWN_WORLD = "(no world pack)";

function statsFor(world: string, turns: FrameTurnSpan[]): WorldLatencyStats {
  const firstNarration = turns
    .map((t) => t.msToFirstNarration)
    .filter((v): v is number => v !== null);
  const frame = turns.map((t) => t.msToFrame).filter((v): v is number => v !== null);
  const steps = turns.map((t) => t.steps).filter((v): v is number => v !== null);
  return {
    world,
    turns: turns.length,
    firstNarrationP50: percentile(firstNarration, 50),
    firstNarrationP90: percentile(firstNarration, 90),
    frameP50: percentile(frame, 50),
    frameP90: percentile(frame, 90),
    stepsMean: steps.length > 0 ? steps.reduce((sum, v) => sum + v, 0) / steps.length : null,
    stepsP90: percentile(steps, 90),
  };
}

/**
 * Group frame turns by world and compute each world's stats. A turn
 * missing a metric is left out of that metric's percentile/mean but
 * still counts toward `turns`. Sorted by turn
 * count descending, then world id, so the busiest world reads first.
 */
export function aggregateByWorld(turns: FrameTurnSpan[]): WorldLatencyStats[] {
  const byWorld = new Map<string, FrameTurnSpan[]>();
  for (const turn of turns) {
    const world = turn.world ?? UNKNOWN_WORLD;
    const list = byWorld.get(world) ?? [];
    list.push(turn);
    byWorld.set(world, list);
  }
  return Array.from(byWorld.entries())
    .map(([world, worldTurns]) => statsFor(world, worldTurns))
    .sort((a, b) => b.turns - a.turns || a.world.localeCompare(b.world));
}

// ─── Markdown rendering ─────────────────────────────────────────────

function formatMs(value: number | null): string {
  return value === null ? "—" : String(Math.round(value));
}

function formatSteps(value: number | null): string {
  if (value === null) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export interface ReportContext {
  from: Date;
  to: Date;
  session?: string;
}

/** The report as a markdown document, ready to paste into an issue. */
export function renderMarkdownReport(
  stats: WorldLatencyStats[],
  allTurns: FrameTurnSpan[],
  context: ReportContext
): string {
  const lines: string[] = [
    "## Frame latency report",
    "",
    `- Window (UTC): ${context.from.toISOString()} → ${context.to.toISOString()}`,
    `- Session: ${context.session ?? "all"}`,
    `- Frame turns: ${allTurns.length}`,
    "",
  ];
  if (stats.length === 0) {
    lines.push("No frame turns found in this window.");
    return lines.join("\n");
  }
  lines.push(
    "| World | Turns | 1st narration p50 (ms) | 1st narration p90 (ms) | Frame p50 (ms) | Frame p90 (ms) | Steps mean | Steps p90 |",
    "| :-- | --: | --: | --: | --: | --: | --: | --: |"
  );
  const rows = [...stats];
  if (stats.length > 1) {
    rows.push({ ...statsFor("**all**", allTurns), world: "**all**" });
  }
  for (const row of rows) {
    lines.push(
      `| ${row.world} | ${row.turns} | ${formatMs(row.firstNarrationP50)} | ${formatMs(
        row.firstNarrationP90
      )} | ${formatMs(row.frameP50)} | ${formatMs(row.frameP90)} | ${formatSteps(
        row.stepsMean
      )} | ${formatSteps(row.stepsP90)} |`
    );
  }
  lines.push(...renderCacheTable(allTurns));
  return lines.join("\n");
}

function formatTokens(value: number | null): string {
  return value === null ? "—" : String(Math.round(value));
}

/**
 * Per-turn prompt-cache totals (#1291 S1): cache read vs input tokens, so a
 * cache that never hits reads as a column of zeros. Empty when no turn
 * carried cache attributes.
 */
function renderCacheTable(turns: FrameTurnSpan[]): string[] {
  const cached = turns
    .filter((t): t is FrameTurnSpan & { cache: FrameTurnCache } => t.cache !== undefined)
    .sort(
      (a, b) =>
        (a.sessionId ?? "").localeCompare(b.sessionId ?? "") ||
        (a.cache.turn ?? Infinity) - (b.cache.turn ?? Infinity)
    );
  if (cached.length === 0) return [];
  const lines = [
    "",
    "### Prompt cache per turn",
    "",
    "| Session | Turn | Cache read | Cache write | Input | Read / input |",
    "| :-- | --: | --: | --: | --: | --: |",
  ];
  for (const t of cached) {
    const { readTokens, writeTokens, inputTokens, turn } = t.cache;
    const share =
      inputTokens !== null && inputTokens > 0
        ? `${Math.round((readTokens / inputTokens) * 100)}%`
        : "—";
    lines.push(
      `| ${t.sessionId ?? "—"} | ${turn ?? "—"} | ${formatTokens(readTokens)} | ${formatTokens(
        writeTokens
      )} | ${formatTokens(inputTokens)} | ${share} |`
    );
  }
  return lines;
}

// ─── Entry ──────────────────────────────────────────────────────────

/** CLI entry. Returns the exit code instead of exiting, so tests can drive it. */
export async function main(
  argv: string[],
  env: Record<string, string | undefined> = process.env,
  deps: { fetchImpl?: FetchLike; now?: Date } = {}
): Promise<number> {
  let cli: CliArgs;
  try {
    cli = parseCli(argv);
  } catch (err) {
    console.error(`[frame-latency-report] ${err instanceof Error ? err.message : String(err)}`);
    console.error(USAGE);
    return 2;
  }
  if (cli.help) {
    console.log(USAGE);
    return 0;
  }

  const publicKey = env.LANGFUSE_PUBLIC_KEY;
  const secretKey = env.LANGFUSE_SECRET_KEY;
  if (!publicKey || !secretKey) {
    const missing = [
      ...(publicKey ? [] : ["LANGFUSE_PUBLIC_KEY"]),
      ...(secretKey ? [] : ["LANGFUSE_SECRET_KEY"]),
    ];
    console.error(
      `[frame-latency-report] missing Langfuse credentials: set ${missing.join(" and ")}` +
        " (the same variables apps/web/src/instrumentation.ts exports spans with)"
    );
    return 1;
  }

  const config: LangfuseConfig = {
    publicKey,
    secretKey,
    baseUrl: cli.baseUrl ?? env.LANGFUSE_BASE_URL ?? env.LANGFUSE_URL ?? DEFAULT_BASE_URL,
  };
  const window = resolveWindow(cli, deps.now ?? new Date());

  let fetched: Awaited<ReturnType<typeof fetchTurnObservations>>;
  try {
    fetched = await fetchTurnObservations(
      config,
      window,
      cli.session,
      cli.maxPages,
      deps.fetchImpl ?? fetch
    );
  } catch (err) {
    console.error(
      `[frame-latency-report] Langfuse fetch failed: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
    return 1;
  }

  const turns = fetched.observations
    .map(extractFrameTurn)
    .filter((turn): turn is FrameTurnSpan => turn !== null);
  const stats = aggregateByWorld(turns);
  console.log(renderMarkdownReport(stats, turns, { ...window, session: cli.session }));
  if (fetched.truncated) {
    console.error(
      `[frame-latency-report] WARNING: stopped after ${fetched.pages} pages` +
        ` (${fetched.observations.length} spans) with more data available —` +
        " the table above is a partial window. Re-run with a larger --max-pages" +
        " or a narrower window."
    );
  }
  return 0;
}

// Importing this module (tests) must not run the CLI.
const isMain = Boolean(
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
);
if (isMain) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error("[frame-latency-report] crashed:", err);
      process.exit(2);
    }
  );
}
