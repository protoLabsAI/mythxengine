#!/usr/bin/env tsx
/**
 * Frame turn driver — play N scripted GM turns through the real frame
 * endpoint (#863 Phase 0, br-3kh.6).
 *
 * Creates a playable session the way the solo wizard does (owner-scoped
 * setup: POST /api/sessions → /characters → /token), then plays turns
 * exactly like the frame client: GET /frame for the current turn, POST
 * /frame/turn one request at a time, awaiting each response until the
 * turn commits. The point is a repeatable real-turn run, so the latency
 * baseline (br-3kh.2) and the post-rewrite re-measure (br-3kh.5) are
 * the same run and Phase 1 gets a regression tool.
 *
 * ─── Usage ─────────────────────────────────────────────────────────
 *
 *   pnpm frame:drive --base-url http://localhost:3105 --world <packId>
 *                    [--turns N] [--inputs <file>] [--archetype <id>]
 *                    [--json]
 *
 *   --base-url <url>    Web app origin (required).
 *   --world <id>        World pack id (required).
 *   --turns <N>         Turns to play, 1..10000. Default 20. Turn 1 is
 *                       the opening turn (the client's fixed prompt).
 *   --inputs <file>     One player input per line; cycled to N. Default:
 *                       a built-in list of generic varied inputs.
 *   --archetype <id>    Player archetype. Default: the world's first.
 *   --json              Also print one JSON line per turn + summary.
 *
 * ─── Live timing ──────────────────────────────────────────────────
 *
 * Before the first turn the driver opens the frame page's WebSocket
 * (/ws/game/:sessionId, the session cookie on the upgrade) and records,
 * per turn, when the first live outcome beat (FRAME_BEAT_COMMITTED) and
 * the first prose delta (FRAME_NARRATION_DELTA) arrived for that turn's
 * requestId(s), measured from the turn's first POST. If the socket can't
 * connect the run still plays; those fields are null and one warning is
 * printed.
 *
 * ─── Exit codes ────────────────────────────────────────────────────
 *
 *   0  all N turns committed
 *   1  the run stopped early (a failed turn, recovery, or setup failure)
 *   2  usage errors (unknown flag, missing/invalid value, bad inputs file)
 */

import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Agent, WebSocket } from "undici";
import { z } from "zod";
import { GameFrameSchema, type GameFrame } from "@mythxengine/types";

// ─── Constants ───────────────────────────────────────────────────────

/**
 * The opening prompt the frame page auto-sends when a fresh session
 * projects turn 0 with no narration — keep in sync with
 * apps/web/src/app/(frontend)/frame/[sessionId]/page.tsx.
 */
export const OPENING_PROMPT =
  "Begin the session. Frame the opening scene: where the party is, what is happening around them, and end on a concrete hook they can act on.";

/** Generic varied inputs, cycled to N when no --inputs file is given. */
export const DEFAULT_INPUTS: readonly string[] = [
  "Look around and take in the scene.",
  "Talk to the nearest person and ask what is going on here.",
  "Search the area for anything useful or out of place.",
  "Move carefully toward the nearest point of interest.",
  "Try to sneak past without being noticed.",
  "Attack the most immediate threat.",
  "Ask about rumors or work that needs doing.",
  "Travel toward the next location.",
  "Check my gear and take stock of the party.",
  "Find a safe spot and take a short rest.",
];

/**
 * The POST only returns once the turn has committed, and a GM turn can
 * run for minutes — undici's default 300s headers timeout would cut the
 * socket mid-turn and the server would abort the running turn into
 * recovery. Every client-side bound stays at or above 10 minutes.
 */
export const TURN_TIMEOUT_MS = 600_000;

/** Queued/busy turns are settled by polling the requestId status route. */
export const STATUS_POLL_INTERVAL_MS = 2_000;
/** Poll ceiling (20 min) — above the 10-minute turn bound, below forever. */
export const MAX_STATUS_POLLS = 600;

/**
 * A 429 QUEUE_FULL is thrown before the ledger insert
 * (packages/storage/src/managers/frame-turn-request-manager.ts), so the
 * rejected request has no durable status to poll — the status route
 * would 404. The driver resends the same turn instead: Retry-After is
 * respected when the response sends one, otherwise the delay doubles
 * from the base, capped. Past the attempt cap the turn fails as
 * QUEUE_FULL.
 */
export const QUEUE_FULL_MAX_ATTEMPTS = 5;
export const QUEUE_FULL_RETRY_BASE_MS = 2_000;
export const QUEUE_FULL_RETRY_MAX_MS = 60_000;

/** How long the live-event socket may take to open before the run goes on without it. */
export const SOCKET_CONNECT_TIMEOUT_MS = 5_000;

/**
 * The two live event types the driver times — mirrors
 * `FrameStreamEventTypes` in apps/web/src/server/frames/stream-events.ts.
 */
export const BEAT_COMMITTED_EVENT = "FRAME_BEAT_COMMITTED";
export const NARRATION_DELTA_EVENT = "FRAME_NARRATION_DELTA";

/** Upper bound on `--turns` — a typo should not become an all-night run. */
export const MAX_TURNS = 10_000;

// ─── CLI parsing ─────────────────────────────────────────────────────

export interface CliArgs {
  baseUrl: string;
  world: string;
  turns: number;
  inputsFile?: string;
  archetype?: string;
  json: boolean;
  help: boolean;
}

export const USAGE =
  "Usage: tsx scripts/frame-turn-driver.ts --base-url <url> --world <worldPackId>" +
  " [--turns N] [--inputs <file>] [--archetype <id>] [--json]";

function stringOption(option: string, value: string | undefined): string {
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${option} requires a value`);
  }
  return value;
}

/** Strict decimal integer — rejects "", "1e3", "0x10", "1.5", "12abc". */
function integerOption(option: string, value: string | undefined, min: number, max: number) {
  const raw = stringOption(option, value);
  const n = /^-?\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw new Error(`${option} must be an integer from ${min} to ${max} (got ${raw})`);
  }
  return n;
}

/**
 * Parse argv. Throws on anything that would run unintended work: an
 * unknown flag, a missing value, an out-of-range turn count, or a
 * missing --base-url / --world (unless --help was asked for).
 */
export function parseCli(argv: string[]): CliArgs {
  const args: CliArgs = { baseUrl: "", world: "", turns: 20, json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--base-url") {
      const raw = stringOption(a, argv[++i]);
      let url: URL;
      try {
        url = new URL(raw);
      } catch {
        throw new Error(`--base-url must be an absolute URL (got ${raw})`);
      }
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error(`--base-url must be http(s) (got ${raw})`);
      }
      args.baseUrl = raw.replace(/\/+$/, "");
    } else if (a === "--world") {
      args.world = stringOption(a, argv[++i]);
    } else if (a === "--turns") {
      args.turns = integerOption(a, argv[++i], 1, MAX_TURNS);
    } else if (a === "--inputs") {
      args.inputsFile = stringOption(a, argv[++i]);
    } else if (a === "--archetype") {
      args.archetype = stringOption(a, argv[++i]);
    } else if (a === "--json") {
      args.json = true;
    } else if (a === "--help" || a === "-h") {
      args.help = true;
    } else {
      throw new Error(`Unknown option: ${a}`);
    }
  }
  if (!args.help) {
    if (!args.baseUrl) throw new Error("--base-url is required");
    if (!args.world) throw new Error("--world is required");
  }
  return args;
}

/** Read one player input per line; blank lines are skipped. */
export function readInputsFile(path: string): string[] {
  const inputs = readFileSync(path, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (inputs.length === 0) throw new Error(`--inputs file has no inputs: ${path}`);
  return inputs;
}

// ─── Turn plan (pure) ───────────────────────────────────────────────

/** Cycle `inputs` to exactly `count` entries. */
export function cycleInputs(inputs: readonly string[], count: number): string[] {
  if (inputs.length === 0) throw new Error("at least one input is required");
  return Array.from({ length: Math.max(0, count) }, (_, i) => inputs[i % inputs.length]);
}

/**
 * The texts for all N turns. A fresh session (turn 0, no narration)
 * opens with the client's fixed opening prompt, counted as turn 1.
 */
export function planTurnTexts(
  opening: boolean,
  inputs: readonly string[],
  turns: number
): string[] {
  return opening ? [OPENING_PROMPT, ...cycleInputs(inputs, turns - 1)] : cycleInputs(inputs, turns);
}

// ─── Response classification (pure) ─────────────────────────────────

/**
 * The non-200 turn envelope. Every field falls back to absent rather
 * than failing the parse — a malformed body still has to classify.
 */
const TurnEnvelopeSchema = z
  .object({
    error: z.string().optional().catch(undefined),
    code: z.string().optional().catch(undefined),
    recoveryRequired: z.boolean().optional().catch(undefined),
    replayed: z.boolean().optional().catch(undefined),
    frame: z.unknown().optional(),
  })
  .catch({});

const QUEUED_CODES = new Set(["FRAME_BUSY", "FRAME_REQUEST_QUEUED", "FRAME_REQUEST_ACTIVE"]);
const RECOVERY_CODES = new Set(["SESSION_RECOVERY_REQUIRED", "FRAME_RECOVERY_REQUIRED"]);

export type TurnClassification =
  | { kind: "ok"; frame: GameFrame; replayed: boolean }
  | { kind: "stale" }
  | { kind: "queued"; code: string }
  | { kind: "queue_full"; retryAfterMs: number | null }
  | { kind: "fatal"; code: string; message: string };

/**
 * Delta-seconds Retry-After → ms, clamped to the retry ceiling. The
 * HTTP-date form (and anything else non-numeric) returns null, falling
 * back to the driver's own backoff.
 */
export function parseRetryAfterMs(value: string | null | undefined): number | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return Math.min(Number(trimmed) * 1000, QUEUE_FULL_RETRY_MAX_MS);
}

/** Wait before queue-full retry number `retry` (1-based). */
export function queueFullDelayMs(retryAfterMs: number | null, retry: number): number {
  if (retryAfterMs !== null) return retryAfterMs;
  return Math.min(QUEUE_FULL_RETRY_BASE_MS * 2 ** (retry - 1), QUEUE_FULL_RETRY_MAX_MS);
}

/**
 * Map one POST /frame/turn response to what the loop should do with it.
 * Recovery outcomes are checked first: a recovery-required body must
 * stop the run no matter which status it rode in on.
 */
export function classifyTurnResponse(
  status: number,
  body: unknown,
  retryAfter?: string | null
): TurnClassification {
  const envelope = TurnEnvelopeSchema.parse(body);
  const code = envelope.code;
  if (envelope.recoveryRequired === true || (code !== undefined && RECOVERY_CODES.has(code))) {
    return {
      kind: "fatal",
      code: code ?? "RECOVERY_REQUIRED",
      message: envelope.error ?? "The session needs a recovery review.",
    };
  }
  if (status === 200) {
    const frame = GameFrameSchema.safeParse(envelope.frame);
    if (frame.success) {
      return { kind: "ok", frame: frame.data, replayed: envelope.replayed === true };
    }
    return { kind: "fatal", code: "MALFORMED_FRAME", message: "200 response had no valid frame" };
  }
  if (status === 409 && code === "FRAME_STALE") {
    return { kind: "stale" };
  }
  if (status === 409 && code !== undefined && QUEUED_CODES.has(code)) {
    return { kind: "queued", code };
  }
  if (status === 429 && code === "QUEUE_FULL") {
    // Rejected before the ledger insert — nothing to poll; resend later.
    return { kind: "queue_full", retryAfterMs: parseRetryAfterMs(retryAfter) };
  }
  return {
    kind: "fatal",
    code: code ?? `HTTP_${status}`,
    message: envelope.error ?? `Unexpected response (HTTP ${status})`,
  };
}

// ─── Summary (pure) ─────────────────────────────────────────────────

export interface TurnRecord {
  /** 1-based driver turn number. */
  turn: number;
  /** HTTP status of the deciding response; null when it never arrived. */
  status: number | null;
  outcome: "ok" | "failed";
  /** Error / settle code when the turn was not a clean commit. */
  code: string | null;
  /** Human-readable error for a failed turn. */
  error: string | null;
  replayed: boolean;
  /** Settled via the requestId status route (queued, busy, or net error). */
  queuedResolved: boolean;
  staleRetried: boolean;
  /** POSTs resent after a 429 QUEUE_FULL rejection. */
  queueFullRetries: number;
  /** Wall-clock ms from the turn's first POST to its resolution. */
  ms: number;
  frameTurn: number | null;
  narrationLength: number | null;
  input: string;
  /**
   * Ms from the turn's first POST to its first live FRAME_BEAT_COMMITTED;
   * null when none arrived (or the live socket never connected).
   */
  firstBeatMs: number | null;
  /** Ms from the turn's first POST to its first FRAME_NARRATION_DELTA; null when none arrived. */
  firstNarrationMs: number | null;
  /** Live FRAME_BEAT_COMMITTED events for this turn; null when the live socket never connected. */
  beatCount: number | null;
}

/** The live-timing fields of a turn record. */
export type LiveTurnTiming = Pick<TurnRecord, "firstBeatMs" | "firstNarrationMs" | "beatCount">;

/** A turn's record before its live timing is attached. */
type BaseTurnRecord = Omit<TurnRecord, keyof LiveTurnTiming>;

/** Nearest-rank percentile over an unsorted sample; null when empty. */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  if (p <= 0 || p > 100) throw new Error(`percentile must be in (0, 100] (got ${p})`);
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil((p / 100) * sorted.length) - 1];
}

export interface RunSummary {
  sessionId: string;
  world: string;
  turnsRequested: number;
  turnsOk: number;
  turnsFailed: number;
  /** p50/p90 of committed turns' wall-clock ms; null with no committed turn. */
  p50Ms: number | null;
  p90Ms: number | null;
  /** p50/p90 of committed turns' non-null firstBeatMs; null when none. */
  p50FirstBeatMs: number | null;
  p90FirstBeatMs: number | null;
  /** p50/p90 of committed turns' non-null firstNarrationMs; null when none. */
  p50FirstNarrationMs: number | null;
  p90FirstNarrationMs: number | null;
  /** Committed turns with at least one live outcome beat. */
  turnsWithBeats: number;
  /** ISO window of the run, for the latency report (br-3kh.1). */
  startedAt: string;
  endedAt: string;
}

export function summarize(
  records: readonly TurnRecord[],
  meta: {
    sessionId: string;
    world: string;
    turnsRequested: number;
    startedAt: string;
    endedAt: string;
  }
): RunSummary {
  const committed = records.filter((r) => r.outcome === "ok");
  const times = committed.map((r) => r.ms);
  const firstBeats = committed.flatMap((r) => (r.firstBeatMs === null ? [] : [r.firstBeatMs]));
  const firstNarrations = committed.flatMap((r) =>
    r.firstNarrationMs === null ? [] : [r.firstNarrationMs]
  );
  return {
    sessionId: meta.sessionId,
    world: meta.world,
    turnsRequested: meta.turnsRequested,
    turnsOk: committed.length,
    turnsFailed: records.length - committed.length,
    p50Ms: percentile(times, 50),
    p90Ms: percentile(times, 90),
    p50FirstBeatMs: percentile(firstBeats, 50),
    p90FirstBeatMs: percentile(firstBeats, 90),
    p50FirstNarrationMs: percentile(firstNarrations, 50),
    p90FirstNarrationMs: percentile(firstNarrations, 90),
    turnsWithBeats: committed.filter((r) => (r.beatCount ?? 0) > 0).length,
    startedAt: meta.startedAt,
    endedAt: meta.endedAt,
  };
}

/** 0 only when every requested turn committed. */
export function exitCodeForRun(requested: number, records: readonly TurnRecord[]): 0 | 1 {
  const committed = records.filter((r) => r.outcome === "ok").length;
  return records.length === requested && committed === requested ? 0 : 1;
}

export function formatTurnLine(record: TurnRecord, total: number): string {
  const n = String(record.turn).padStart(String(total).length);
  const status = record.status === null ? "ERR" : String(record.status);
  const flags = [
    record.replayed ? "replayed" : null,
    record.queuedResolved ? "queued" : null,
    record.staleRetried ? "stale-retry" : null,
    record.queueFullRetries > 0 ? `queue-full-retry x${record.queueFullRetries}` : null,
    record.outcome === "failed" && record.code ? record.code : null,
  ].filter((f): f is string => f !== null);
  const input = record.input.length > 48 ? `${record.input.slice(0, 47)}…` : record.input;
  const error = record.outcome === "failed" && record.error ? `  — ${record.error}` : "";
  return (
    `[${n}/${total}] ${status.padEnd(3)} ${record.outcome.padEnd(6)} ${String(record.ms).padStart(7)}ms` +
    `  frame.turn=${record.frameTurn ?? "-"}  narration=${record.narrationLength ?? "-"}ch` +
    `  first-beat=${record.firstBeatMs === null ? "-" : `${record.firstBeatMs}ms`}` +
    `  first-prose=${record.firstNarrationMs === null ? "-" : `${record.firstNarrationMs}ms`}` +
    `${flags.length > 0 ? `  (${flags.join(", ")})` : ""}  "${input}"${error}`
  );
}

// ─── Transport ──────────────────────────────────────────────────────

/** An open live-event socket; the driver only ever closes it. */
export interface DriverSocket {
  close: () => void;
}

/**
 * Open a WebSocket to `url`. Resolves once it is open, rejects when it
 * can't connect. `onMessage` receives each text frame as it arrives;
 * `onDisconnect` fires once if the socket closes or errors after it opened.
 */
export type OpenSocket = (
  url: string,
  init: {
    headers: Record<string, string>;
    onMessage: (data: string) => void;
    onDisconnect: () => void;
  }
) => Promise<DriverSocket>;

/** Injectable I/O so the loop is testable with a scripted fetch and socket. */
export interface DriverTransport {
  fetch: typeof fetch;
  randomUUID: () => string;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  openSocket: OpenSocket;
}

/** A setup or frame-read failure that should stop the run (exit 1). */
export class DriverError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DriverError";
  }
}

function jsonHeaders(cookie: string | null): Record<string, string> {
  return {
    "Content-Type": "application/json",
    ...(cookie === null ? {} : { Cookie: cookie }),
  };
}

async function bodyOf(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

// ─── Session setup (the solo wizard's owner-scoped path) ────────────

const ArchetypesResponseSchema = z.object({
  archetypes: z.array(z.object({ id: z.string(), name: z.string() })),
});

export interface SetupOptions {
  baseUrl: string;
  world: string;
  archetype?: string;
}

export interface SetupResult {
  sessionId: string;
  characterId: string;
  archetypeId: string;
  /** Session cookie from the token response, echoed on later requests. */
  cookie: string | null;
}

async function confirmedPost(
  t: DriverTransport,
  url: string,
  ownerId: string,
  body: Record<string, unknown>,
  confirms: z.ZodType<unknown>,
  step: string
): Promise<Response> {
  let response: Response;
  try {
    response = await t.fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-mythx-setup-owner": ownerId },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new DriverError(
      `${step} request failed: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  const parsed = await bodyOf(response);
  if (!response.ok) {
    throw new DriverError(`${step} rejected (HTTP ${response.status}): ${JSON.stringify(parsed)}`);
  }
  if (!confirms.safeParse(parsed).success) {
    throw new DriverError(`${step} returned an unexpected body: ${JSON.stringify(parsed)}`);
  }
  return response;
}

/** First cookie pair of each Set-Cookie, joined for a Cookie header. */
function cookieFrom(response: Response): string | null {
  const setCookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [response.headers.get("set-cookie") ?? ""].filter((c) => c.length > 0);
  const pairs = setCookies.map((c) => c.split(";")[0].trim()).filter((c) => c.includes("="));
  return pairs.length > 0 ? pairs.join("; ") : null;
}

/**
 * Create a playable session the way the solo wizard does: one random
 * owner UUID across the three owner-scoped setup calls, player-only
 * party, archetype from the world (first one unless --archetype).
 */
export async function setupSession(t: DriverTransport, opts: SetupOptions): Promise<SetupResult> {
  const archetypesUrl = `${opts.baseUrl}/api/worlds/${encodeURIComponent(opts.world)}/archetypes`;
  let archetypesResponse: Response;
  try {
    archetypesResponse = await t.fetch(archetypesUrl);
  } catch (err) {
    throw new DriverError(
      `could not reach ${archetypesUrl}: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  if (!archetypesResponse.ok) {
    throw new DriverError(
      `GET ${archetypesUrl} failed (HTTP ${archetypesResponse.status}) — is world "${opts.world}" imported?`
    );
  }
  const archetypesBody = ArchetypesResponseSchema.safeParse(await bodyOf(archetypesResponse));
  if (!archetypesBody.success) {
    throw new DriverError(`GET ${archetypesUrl} returned an unexpected body`);
  }
  const archetypes = archetypesBody.data.archetypes;
  if (archetypes.length === 0) {
    throw new DriverError(`world "${opts.world}" has no archetypes`);
  }
  if (opts.archetype !== undefined && !archetypes.some((a) => a.id === opts.archetype)) {
    const known = archetypes.map((a) => a.id).join(", ");
    throw new DriverError(`archetype "${opts.archetype}" not in world "${opts.world}" (${known})`);
  }
  const archetypeId = opts.archetype ?? archetypes[0].id;

  const ownerId = t.randomUUID();
  const sessionId = t.randomUUID();
  const characterId = t.randomUUID();
  // The setup path verifies the /characters body deep-equals the plan's
  // entry — reuse the exact same object for both.
  const character = {
    characterId,
    name: "Frame Driver",
    archetypeId,
    isPlayer: true,
  };

  await confirmedPost(
    t,
    `${opts.baseUrl}/api/sessions`,
    ownerId,
    {
      sessionId,
      name: `Frame driver ${sessionId.slice(0, 8)}`,
      worldPackId: opts.world,
      setupCharacters: [character],
    },
    z.object({ sessionId: z.literal(sessionId), worldPackId: z.literal(opts.world) }),
    "session setup"
  );
  await confirmedPost(
    t,
    `${opts.baseUrl}/api/sessions/${sessionId}/characters`,
    ownerId,
    character,
    z.object({ characterId: z.literal(characterId), sessionId: z.literal(sessionId) }),
    "character setup"
  );
  const tokenResponse = await confirmedPost(
    t,
    `${opts.baseUrl}/api/sessions/${sessionId}/token`,
    ownerId,
    { playerId: characterId },
    z.object({ ok: z.literal(true), playerId: z.literal(characterId) }),
    "token setup"
  );

  return { sessionId, characterId, archetypeId, cookie: cookieFrom(tokenResponse) };
}

// ─── Turn loop ──────────────────────────────────────────────────────

const FrameEnvelopeSchema = z.object({ frame: GameFrameSchema });

const RequestStatusSchema = z.object({
  requestId: z.string(),
  status: z.string(),
  outcome: z.enum(["committed", "in_progress", "failed", "unknown", "reconciled"]),
  effectsMayHaveCommitted: z.boolean().optional(),
  frame: z.unknown().optional(),
});

/**
 * The bus-event envelope the game socket forwards (`BusEvent`, as
 * EventBusContext reads it). Only `type` and the payload's `requestId`
 * matter here; anything else that rides the socket is ignored.
 */
const LiveEventSchema = z.object({
  type: z.string(),
  payload: z.object({ requestId: z.string() }),
});

/** `${baseUrl}/ws/game/${sessionId}`, ws:// from http:// and wss:// from https://. */
export function gameSocketUrl(baseUrl: string, sessionId: string): string {
  const url = new URL(`${baseUrl}/ws/game/${encodeURIComponent(sessionId)}`);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

/**
 * Times live FRAME_BEAT_COMMITTED / FRAME_NARRATION_DELTA events against
 * the turn in flight. A turn may POST more than once (stale retry,
 * queue-full resend), each with its own requestId — events for any of
 * them count; events for any other requestId are ignored.
 */
export class LiveTurnTimer {
  private connected = false;
  private disconnected = false;
  private turn: {
    t0: number;
    requestIds: Set<string>;
    firstBeatMs: number | null;
    firstNarrationMs: number | null;
    beatCount: number;
  } | null = null;

  constructor(private readonly now: () => number) {}

  markConnected(): void {
    this.connected = true;
  }

  /**
   * The socket dropped after opening. Events can no longer be seen, so
   * every turn from here on — including the one in flight — is unknown
   * (all null), not a measured zero.
   */
  markDisconnected(): void {
    this.disconnected = true;
  }

  startTurn(t0: number): void {
    this.turn = {
      t0,
      requestIds: new Set(),
      firstBeatMs: null,
      firstNarrationMs: null,
      beatCount: 0,
    };
  }

  addRequest(requestId: string): void {
    this.turn?.requestIds.add(requestId);
  }

  /** Feed one raw socket message. Unparseable or unrelated messages are ignored. */
  handle(data: string): void {
    const turn = this.turn;
    if (turn === null) return;
    let raw: unknown;
    try {
      raw = JSON.parse(data);
    } catch {
      return;
    }
    const event = LiveEventSchema.safeParse(raw);
    if (!event.success || !turn.requestIds.has(event.data.payload.requestId)) return;
    if (event.data.type === BEAT_COMMITTED_EVENT) {
      turn.beatCount++;
      turn.firstBeatMs ??= this.now() - turn.t0;
    } else if (event.data.type === NARRATION_DELTA_EVENT) {
      turn.firstNarrationMs ??= this.now() - turn.t0;
    }
  }

  /** The finished turn's timing; all null when the socket isn't (or stopped being) connected. */
  finishTurn(): LiveTurnTiming {
    const turn = this.turn;
    this.turn = null;
    if (!this.connected || this.disconnected || turn === null) {
      return { firstBeatMs: null, firstNarrationMs: null, beatCount: null };
    }
    return {
      firstBeatMs: turn.firstBeatMs,
      firstNarrationMs: turn.firstNarrationMs,
      beatCount: turn.beatCount,
    };
  }
}

export interface TurnLoopOptions {
  baseUrl: string;
  sessionId: string;
  turns: number;
  inputs: readonly string[];
  cookie: string | null;
  emitLine?: (line: string) => void;
  emitJson?: (record: TurnRecord) => void;
  /** One-off warnings (the live socket failing to connect). */
  emitWarning?: (message: string) => void;
}

export interface TurnLoopResult {
  records: TurnRecord[];
  stoppedEarly: boolean;
  startedAt: string;
  endedAt: string;
}

async function getFrame(t: DriverTransport, opts: TurnLoopOptions): Promise<GameFrame> {
  const url = `${opts.baseUrl}/api/sessions/${opts.sessionId}/frame`;
  // The projection route can 409 FRAME_CHANGED under concurrent writes;
  // it is read-only, so a short retry is always safe.
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await t.sleep(500);
    let response: Response;
    try {
      response = await t.fetch(url, { headers: jsonHeaders(opts.cookie) });
    } catch (err) {
      throw new DriverError(
        `GET ${url} failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    if (response.status === 409) continue;
    if (!response.ok) {
      throw new DriverError(`GET ${url} failed (HTTP ${response.status})`);
    }
    const parsed = FrameEnvelopeSchema.safeParse(await bodyOf(response));
    if (!parsed.success) {
      throw new DriverError(`GET ${url} returned a malformed frame`);
    }
    return parsed.data.frame;
  }
  throw new DriverError(`GET ${url} kept changing while being read`);
}

interface TurnOutcomeContext {
  turn: number;
  input: string;
  t0: number;
  staleRetried: boolean;
  queueFullRetries: number;
}

function committedRecord(
  t: DriverTransport,
  ctx: TurnOutcomeContext,
  frame: GameFrame,
  opts: { status: number | null; replayed: boolean; queuedResolved: boolean }
): BaseTurnRecord {
  return {
    turn: ctx.turn,
    status: opts.status,
    outcome: "ok",
    code: null,
    error: null,
    replayed: opts.replayed,
    queuedResolved: opts.queuedResolved,
    staleRetried: ctx.staleRetried,
    queueFullRetries: ctx.queueFullRetries,
    ms: t.now() - ctx.t0,
    frameTurn: frame.turn,
    narrationLength: frame.narration.length,
    input: ctx.input,
  };
}

function failedRecord(
  t: DriverTransport,
  ctx: TurnOutcomeContext,
  opts: { status: number | null; code: string; error: string; queuedResolved?: boolean }
): BaseTurnRecord {
  return {
    turn: ctx.turn,
    status: opts.status,
    outcome: "failed",
    code: opts.code,
    error: opts.error,
    replayed: false,
    queuedResolved: opts.queuedResolved ?? false,
    staleRetried: ctx.staleRetried,
    queueFullRetries: ctx.queueFullRetries,
    ms: t.now() - ctx.t0,
    frameTurn: null,
    narrationLength: null,
    input: ctx.input,
  };
}

/**
 * Settle a turn whose POST did not resolve it: queued/busy admission or
 * a network error — states where the request may have a ledger row. A
 * 429 QUEUE_FULL never gets here (rejected pre-insert, retried by the
 * loop instead). Polls the durable requestId status until it is no
 * longer in progress. `committed` without a readable frame falls back
 * to GET /frame — the turn did commit either way.
 */
async function settleByStatus(
  t: DriverTransport,
  opts: TurnLoopOptions,
  ctx: TurnOutcomeContext,
  requestId: string,
  firstDelayMs: number
): Promise<BaseTurnRecord> {
  const url = `${opts.baseUrl}/api/sessions/${opts.sessionId}/frame/turn/${requestId}`;
  for (let poll = 0; poll < MAX_STATUS_POLLS; poll++) {
    await t.sleep(poll === 0 ? firstDelayMs : STATUS_POLL_INTERVAL_MS);
    let response: Response;
    try {
      response = await t.fetch(url, { headers: jsonHeaders(opts.cookie) });
    } catch {
      // The status route is read-only; a transient failure just re-polls.
      continue;
    }
    if (response.status === 404) {
      // The ledger never saw this request — the POST never arrived.
      return failedRecord(t, ctx, {
        status: 404,
        code: "REQUEST_UNKNOWN",
        error: "the turn request never reached the ledger",
        queuedResolved: true,
      });
    }
    const parsed = RequestStatusSchema.safeParse(await bodyOf(response));
    if (!parsed.success) {
      return failedRecord(t, ctx, {
        status: response.status,
        code: "MALFORMED_STATUS",
        error: "the request status route returned a malformed body",
        queuedResolved: true,
      });
    }
    const status = parsed.data;
    if (status.outcome === "in_progress") continue;
    if (status.outcome === "committed") {
      const frame = GameFrameSchema.safeParse(status.frame);
      const committed = frame.success ? frame.data : await getFrame(t, opts);
      return committedRecord(t, ctx, committed, {
        status: response.status,
        replayed: false,
        queuedResolved: true,
      });
    }
    // failed / unknown / reconciled — unknown and reconciled mean a
    // recovery is (or was) in play; all three stop the run for review.
    return failedRecord(t, ctx, {
      status: response.status,
      code: `REQUEST_${status.outcome.toUpperCase()}`,
      error: `the turn settled as ${status.outcome}`,
      queuedResolved: true,
    });
  }
  return failedRecord(t, ctx, {
    status: null,
    code: "POLL_TIMEOUT",
    error: "the turn was still in progress after the poll ceiling",
    queuedResolved: true,
  });
}

/** Play one turn to resolution: commit, settle via status, or fail. */
async function playTurn(
  t: DriverTransport,
  opts: TurnLoopOptions,
  turn: number,
  text: string,
  initialExpectedTurn: number,
  live: LiveTurnTimer
): Promise<BaseTurnRecord> {
  const ctx: TurnOutcomeContext = {
    turn,
    input: text,
    t0: t.now(),
    staleRetried: false,
    queueFullRetries: 0,
  };
  live.startTurn(ctx.t0);
  let expectedTurn = initialExpectedTurn;
  for (;;) {
    const requestId = t.randomUUID();
    live.addRequest(requestId);
    let response: Response;
    let body: unknown;
    try {
      response = await t.fetch(`${opts.baseUrl}/api/sessions/${opts.sessionId}/frame/turn`, {
        method: "POST",
        headers: jsonHeaders(opts.cookie),
        body: JSON.stringify({ requestId, text, expectedTurn }),
      });
      body = await bodyOf(response);
    } catch {
      // The connection dropped with the turn possibly still running —
      // ask the ledger what happened before deciding anything.
      return settleByStatus(t, opts, ctx, requestId, 0);
    }
    const classified = classifyTurnResponse(
      response.status,
      body,
      response.headers.get("retry-after")
    );
    switch (classified.kind) {
      case "ok":
        return committedRecord(t, ctx, classified.frame, {
          status: response.status,
          replayed: classified.replayed,
          queuedResolved: false,
        });
      case "stale": {
        if (ctx.staleRetried) {
          return failedRecord(t, ctx, {
            status: response.status,
            code: "FRAME_STALE",
            error: "the frame changed again after a stale retry",
          });
        }
        ctx.staleRetried = true;
        let fresh: GameFrame;
        try {
          fresh = await getFrame(t, opts);
        } catch {
          return failedRecord(t, ctx, {
            status: response.status,
            code: "FRAME_REFRESH_FAILED",
            error: "the frame could not be re-read after a stale turn",
          });
        }
        expectedTurn = fresh.turn;
        continue;
      }
      case "queued":
        return settleByStatus(t, opts, ctx, requestId, STATUS_POLL_INTERVAL_MS);
      case "queue_full": {
        // The request was never inserted, so there is no status to poll
        // — wait and resend the same text (a fresh requestId is fine:
        // the server never saw this one), up to the attempt cap.
        if (ctx.queueFullRetries >= QUEUE_FULL_MAX_ATTEMPTS - 1) {
          return failedRecord(t, ctx, {
            status: response.status,
            code: "QUEUE_FULL",
            error: `the turn queue stayed full after ${QUEUE_FULL_MAX_ATTEMPTS} attempts`,
          });
        }
        ctx.queueFullRetries++;
        await t.sleep(queueFullDelayMs(classified.retryAfterMs, ctx.queueFullRetries));
        continue;
      }
      case "fatal":
        return failedRecord(t, ctx, {
          status: response.status,
          code: classified.code,
          error: classified.message,
        });
    }
  }
}

/**
 * Play up to `opts.turns` turns, one request at a time, stopping at the
 * first turn that does not commit. Turn 1 is the opening turn when the
 * session is fresh (turn 0, empty narration), same as the frame page.
 */
export async function runTurns(t: DriverTransport, opts: TurnLoopOptions): Promise<TurnLoopResult> {
  const startedAt = new Date(t.now()).toISOString();
  const live = new LiveTurnTimer(t.now);
  const socketUrl = gameSocketUrl(opts.baseUrl, opts.sessionId);
  let socket: DriverSocket | null = null;
  try {
    socket = await t.openSocket(socketUrl, {
      headers: opts.cookie === null ? {} : { Cookie: opts.cookie },
      onMessage: (data) => live.handle(data),
      onDisconnect: () => {
        live.markDisconnected();
        opts.emitWarning?.(
          `live event socket ${socketUrl} disconnected — firstBeatMs/firstNarrationMs/beatCount will be null from here on`
        );
      },
    });
    live.markConnected();
  } catch (err) {
    opts.emitWarning?.(
      `live event socket ${socketUrl} did not connect (${err instanceof Error ? err.message : String(err)}) — firstBeatMs/firstNarrationMs/beatCount will be null`
    );
  }

  try {
    const current = await getFrame(t, opts);
    const opening = current.turn === 0 && current.narration === "";
    const texts = planTurnTexts(opening, opts.inputs, opts.turns);
    let expectedTurn = current.turn;

    const records: TurnRecord[] = [];
    let stoppedEarly = false;
    for (let i = 0; i < texts.length; i++) {
      const base = await playTurn(t, opts, i + 1, texts[i], expectedTurn, live);
      const record: TurnRecord = { ...base, ...live.finishTurn() };
      records.push(record);
      opts.emitLine?.(formatTurnLine(record, opts.turns));
      opts.emitJson?.(record);
      if (record.outcome !== "ok" || record.frameTurn === null) {
        stoppedEarly = true;
        break;
      }
      expectedTurn = record.frameTurn;
    }
    return { records, stoppedEarly, startedAt, endedAt: new Date(t.now()).toISOString() };
  } finally {
    socket?.close();
  }
}

// ─── CLI entry ──────────────────────────────────────────────────────

function realTransport(): DriverTransport {
  const dispatcher = new Agent({
    headersTimeout: TURN_TIMEOUT_MS,
    bodyTimeout: TURN_TIMEOUT_MS,
  });
  const fetchWithDispatcher: typeof fetch = (input, init) =>
    fetch(input, { ...(init ?? {}), dispatcher } as RequestInit);
  return {
    fetch: fetchWithDispatcher,
    randomUUID: () => randomUUID(),
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms)),
    openSocket: openUndiciSocket,
  };
}

/** The real socket: undici's WebSocket, which can carry the session cookie on the upgrade. */
const openUndiciSocket: OpenSocket = (url, init) =>
  new Promise<DriverSocket>((resolveOpen, rejectOpen) => {
    let settled = false;
    let opened = false;
    let closing = false;
    let disconnected = false;
    const ws = new WebSocket(url, { headers: init.headers });
    const timer = setTimeout(() => {
      fail(new Error(`timed out after ${SOCKET_CONNECT_TIMEOUT_MS}ms`));
    }, SOCKET_CONNECT_TIMEOUT_MS);
    function fail(err: Error): void {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ws.close();
      rejectOpen(err);
    }
    ws.addEventListener("open", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      opened = true;
      resolveOpen({
        close: () => {
          closing = true;
          ws.close();
        },
      });
    });
    // After open, a close or error the driver didn't ask for is a drop.
    function dropped(): void {
      if (!opened || closing || disconnected) return;
      disconnected = true;
      init.onDisconnect();
    }
    ws.addEventListener("error", () => {
      dropped();
      fail(new Error("connection failed"));
    });
    ws.addEventListener("close", () => {
      dropped();
      fail(new Error("closed before opening"));
    });
    ws.addEventListener("message", (event) => {
      if (typeof event.data === "string") init.onMessage(event.data);
    });
  });

function printSummary(summary: RunSummary, json: boolean): void {
  console.log("\n── frame-turn-driver summary ──");
  console.log(`session:  ${summary.sessionId}`);
  console.log(`world:    ${summary.world}`);
  console.log(
    `turns:    ${summary.turnsOk} ok, ${summary.turnsFailed} failed (${summary.turnsRequested} requested)`
  );
  const ms = (v: number | null) => (v === null ? "-" : `${v}ms`);
  console.log(
    `latency:  p50=${ms(summary.p50Ms)}  p90=${ms(summary.p90Ms)}` +
      `  first-beat p50=${ms(summary.p50FirstBeatMs)} p90=${ms(summary.p90FirstBeatMs)}` +
      `  first-prose p50=${ms(summary.p50FirstNarrationMs)} p90=${ms(summary.p90FirstNarrationMs)}` +
      `  beats in ${summary.turnsWithBeats}/${summary.turnsOk} turns`
  );
  console.log(`window:   ${summary.startedAt} → ${summary.endedAt}`);
  if (json) console.log(JSON.stringify({ summary }));
}

/** CLI entry. Returns the exit code instead of exiting, so tests can drive it. */
export async function main(argv: string[]): Promise<number> {
  let cli: CliArgs;
  try {
    cli = parseCli(argv);
  } catch (err) {
    console.error(`[frame-driver] ${err instanceof Error ? err.message : String(err)}`);
    console.error(USAGE);
    return 2;
  }
  if (cli.help) {
    console.log(USAGE);
    return 0;
  }
  let inputs: readonly string[] = DEFAULT_INPUTS;
  if (cli.inputsFile !== undefined) {
    try {
      inputs = readInputsFile(cli.inputsFile);
    } catch (err) {
      console.error(`[frame-driver] ${err instanceof Error ? err.message : String(err)}`);
      console.error(USAGE);
      return 2;
    }
  }

  const transport = realTransport();
  let setup: SetupResult;
  try {
    setup = await setupSession(transport, cli);
  } catch (err) {
    console.error(
      `[frame-driver] setup failed: ${err instanceof Error ? err.message : String(err)}`
    );
    return 1;
  }
  console.log(
    `[frame-driver] session ${setup.sessionId} — world ${cli.world}, archetype ${setup.archetypeId}, ${cli.turns} turn(s)`
  );

  let result: TurnLoopResult;
  try {
    result = await runTurns(transport, {
      baseUrl: cli.baseUrl,
      sessionId: setup.sessionId,
      turns: cli.turns,
      inputs,
      cookie: setup.cookie,
      emitLine: (line) => console.log(line),
      emitJson: cli.json ? (record) => console.log(JSON.stringify(record)) : undefined,
      emitWarning: (message) => console.warn(`[frame-driver] warning: ${message}`),
    });
  } catch (err) {
    console.error(`[frame-driver] run failed: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }

  const summary = summarize(result.records, {
    sessionId: setup.sessionId,
    world: cli.world,
    turnsRequested: cli.turns,
    startedAt: result.startedAt,
    endedAt: result.endedAt,
  });
  printSummary(summary, cli.json);
  return exitCodeForRun(cli.turns, result.records);
}

// Importing this module (tests) must not run the CLI.
const isMain = Boolean(
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
);
if (isMain) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error("[frame-driver] crashed:", err);
      process.exit(2);
    }
  );
}
