#!/usr/bin/env tsx
/**
 * Chat Harness — UI-faithful battle-test loop for /api/chat.
 *
 * Mirrors what `useChat` + `useGameChat` do in the SoloView so
 * battle-tests reflect what real players see (not a worst-case
 * "no history" approximation):
 *
 *   1. Loads prior messages from `/api/sessions/<id>/acts/active` so
 *      the model sees the full conversation, not just the latest turn.
 *   2. Folds the SSE stream into a real assistant `UIMessage` with
 *      `text` + `tool-<name>` parts (state machine: input-streaming →
 *      input-available → output-available / output-error).
 *   3. Auto-responds to the five client-side interactive tools
 *      (`showDialogue`, `showShop`, `requestCombatAction`,
 *      `requestConfirmation`, `requestPartyActions`) so multi-turn
 *      conversations don't deadlock waiting for player input.
 *      Strategy is configurable via `--auto-tool` (see below).
 *   4. Persists the updated message array back to `/acts/active`
 *      after each turn — same contract as the UI's debounced save.
 *
 * ─── Commands ──────────────────────────────────────────────────────
 *
 *   start <worldPackId> [--name <sessionName>]
 *     Creates a session + a "Tester" PC + character record. Prints
 *     `session=<sid>` / `player=<pid>` for downstream commands.
 *
 *   turn <sessionId> <playerId> "<message>" [flags...]
 *     One scripted user message; runs the auto-respond loop, prints
 *     summary + Langfuse trace.
 *
 *   script <sessionId> <playerId> <script.json> [flags...]
 *     Replay a JSON array of player messages against an existing
 *     session. Per-turn summary printed; full records dumped to
 *     `--out-dir` if set.
 *
 *   eval <worldPackId> <script.json> [flags...]
 *     Fan out N parallel sessions across multiple models, aggregate
 *     per-session telemetry. Each session is a fresh start — never
 *     reuses sessionIds. See "Eval mode" below.
 *
 *   regression <worldPackId> [scenariosDir] [flags...]
 *     Run every `*.json` scenario in `scriptsDir` (defaults to
 *     `scripts/scenarios/`) against a fresh session per scenario,
 *     then print a per-scenario + aggregate summary. Exit codes:
 *     0 complete and clean, 1 failed/incomplete runs or meta-leaks,
 *     2 explicit rate-limit signal (not a quota diagnosis). The
 *     dual of `eval` — many scripts on one model, vs. one script on
 *     many models. Use for "did this engine change break anything
 *     across the gameplay surface."
 *
 *   trace <sessionId>
 *     Pull the latest Langfuse trace for a session (URL, tokens,
 *     cost, latency). Useful when the in-line trace fetch came back
 *     before Langfuse finalized usage totals.
 *
 * Turn, script, eval, and autoplay also fail on recorded errors or incomplete
 * work. Script/eval scenarios enforce their assertions. Summary artifacts keep
 * expectedTurnCount and failures so zero successful turns cannot look clean.
 *
 * ─── Flags ─────────────────────────────────────────────────────────
 *
 *   --model <id>            Per-request model override via
 *                           `x-mythx-model-override` header (dev-only,
 *                           ignored in prod). Defaults to whatever the
 *                           orchestrator role is assigned to in the UI.
 *   --models a,b,c          Eval mode only — comma-separated list of
 *                           model IDs to fan out across.
 *   --auto-tool <strategy>  `first` (default, deterministic) | `random`
 *                           (seed via --seed) | `skip` (don't auto-
 *                           respond — let the conversation deadlock,
 *                           useful when the deadlock IS the data point).
 *   --seed <N>              Mulberry32 seed for `--auto-tool random`
 *                           (integer 0..2^32-1). Same seed → same picks
 *                           across runs. Eval/regression derive one seed
 *                           per job from its label (`model#rep`, scenario
 *                           name), so `--concurrency` and scheduling order
 *                           never change a job's draws.
 *   --out-dir <dir>         Write per-turn `<sid>.turn-NNN.json` and
 *                           per-session `<sid>.session.json`. In eval
 *                           mode, also writes `eval-<ts>.json` with
 *                           every session summary + records.
 *   --repeat <N>            Eval mode — run each model N times.
 *   --concurrency <K>       Eval mode — max parallel sessions in flight
 *                           (default 2). Cap respects API quota.
 *   --harness-run <id>      Override the auto-generated synthetic-traffic
 *                           tag. Useful for grouping multiple eval runs
 *                           under one ID. Sent as `x-mythx-harness-run`.
 *   --no-harness-tag        Skip the synthetic-traffic tag entirely —
 *                           harness traffic blends into the training
 *                           corpus by default. Use only for deliberate
 *                           eval baselines / regression suites.
 *   --rate -1|0|+1          After the turn completes, POST to
 *                           `/api/training/rate` with this score for
 *                           the turn's narrator output. Drives the
 *                           Phase-4 reward reconciler — `was_thumbed`
 *                           gets back-filled on the rated row. Use
 *                           +1 to label a "good" run for SFT, -1 for
 *                           DPO rejected-pair generation.
 *   --regenerate            After the turn completes, POST to
 *                           `/api/training/regenerate` so every event
 *                           in this turn is marked `was_undone=1`.
 *                           Pairs with a follow-up turn for DPO data.
 *   --name <name>           `start` only — session display name.
 *
 * ─── Telemetry record (per turn) ───────────────────────────────────
 *
 *   {
 *     turnNumber, timestamp, userMessage, assistantText,
 *     toolCalls: [{ name, input, output?, error? }],
 *     autoResponded: [{ toolName, input, output, strategy }],
 *     messageCountBefore, messageCountAfter,   // context growth
 *     durationMs, rawEventCount, errors,
 *     modelOverride,
 *     correlation: {
 *       turnId,                // joins to gameplay_events.turn_id
 *       systemPromptHash,      // partitions SFT corpus by prompt rev
 *       traceId,               // OTel/Langfuse trace
 *       activeActNumber,       // current act when this turn started
 *       harnessRunId,          // synthetic-traffic tag (see below)
 *     },
 *     trace: { id, url, tokensIn?, tokensOut?, totalCost?, latencyMs? }
 *   }
 *
 * `messageCountAfter - messageCountBefore` is the per-turn context
 * growth — useful for measuring when we're approaching the auto-act-
 * break thresholds (25 / 37) without explicit `frame_scene` calls.
 *
 * The `correlation` block lets eval / debug tooling join harness
 * records against the canonical `gameplay_events` SQLite corpus
 * (see `docs/finetuning-data-pipeline.md`) — same `(session_id,
 * turn_id)` keys, no duplicate writes, no schema fork.
 *
 * ─── Synthetic traffic tagging ─────────────────────────────────────
 *
 * Every harness invocation auto-generates a `harnessRunId` (UUID-
 * shaped) and sends it via `x-mythx-harness-run` so the chat route
 * stamps every `gameplay_events.chat_turn_started` row with it. The
 * Phase-3 training-export CLI can then filter:
 *
 *   -- training corpus (real users only)
 *   WHERE json_extract(payload, '$.harnessRunId') IS NULL;
 *   -- harness eval set
 *   WHERE json_extract(payload, '$.harnessRunId') = '<run-id>';
 *
 * Override the run id with `--harness-run <id>` to group multiple
 * invocations. Disable tagging entirely with `--no-harness-tag` when
 * you intentionally want the harness's traffic in the training corpus
 * (eval baselines, regression suites).
 *
 * ─── Eval mode ─────────────────────────────────────────────────────
 *
 * Fans out a fresh session per (model × repeat) pair and aggregates:
 *
 *   tsx scripts/chat-harness.ts eval <world> <script.json> \
 *     --models protolabs/fast,protolabs/smart \
 *     --repeat 3 \
 *     --concurrency 2 \
 *     --auto-tool first \
 *     --out-dir ./out
 *
 * Output: a tab-separated summary table (model, turns, duration,
 * tokens, cost, errors, tool counts, auto-respond counts) plus an
 * `eval-<ts>.json` with the full per-session detail.
 *
 * ─── Pre-reqs ──────────────────────────────────────────────────────
 *
 *   - `pnpm dev` running on localhost:3000 (override via
 *     `HARNESS_BASE_URL` env).
 *   - `apps/web/.env` with Langfuse keys (`LANGFUSE_PUBLIC_KEY`,
 *     `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL`) — already configured
 *     for proto-labs.
 *   - For `--model protolabs/*` overrides: the gateway API key in
 *     `OPENAI_API_KEY` / `OPENAI_BASE_URL` must allow the alias.
 *
 * ─── Known limitations ─────────────────────────────────────────────
 *
 *   - Langfuse trace usage (`tokensIn` / `tokensOut` / `totalCost`)
 *     is computed asynchronously after the trace lands. If the
 *     harness fetches too quickly those fields come back zero. The
 *     trace URL is always captured; pull final usage post-hoc via
 *     `trace <sessionId>` if real-time totals matter.
 *   - The auto-respond loop caps at 5 iterations per turn so a model
 *     that loops on `requestPartyActions` can't burn the harness.
 *   - Tool calls (server-side) aren't yet mapped into the
 *     `gameplay_events` sink — the harness's per-turn JSON has them
 *     but the canonical training corpus doesn't (Phase 4 work). See
 *     `docs/finetuning-data-pipeline.md` §11.
 */

/* global process, console */
import { join, dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = join(__dirname, "..");

const isMain = Boolean(process.argv[1] && resolve(process.argv[1]) === __filename);
// Importing command runners for offline tests must not load credentials or run a CLI.
if (isMain) {
  try {
    process.loadEnvFile(join(REPO_ROOT, "apps/web/.env"));
  } catch {
    console.warn("[harness] could not load apps/web/.env — Langfuse fetch may fail");
  }
}

const BASE = process.env.HARNESS_BASE_URL || "http://localhost:3000";
const LANGFUSE_BASE = process.env.LANGFUSE_BASE_URL || process.env.LANGFUSE_URL;
const LANGFUSE_PUBLIC = process.env.LANGFUSE_PUBLIC_KEY;
const LANGFUSE_SECRET = process.env.LANGFUSE_SECRET_KEY;

const CHAT_TIMEOUT_MS = Number(process.env.HARNESS_CHAT_TIMEOUT_MS ?? 120_000);
const TRACE_TIMEOUT_MS = Number(process.env.HARNESS_TRACE_TIMEOUT_MS ?? 10_000);
const SAVE_TIMEOUT_MS = Number(process.env.HARNESS_SAVE_TIMEOUT_MS ?? 10_000);

// ─── UIMessage shape ─────────────────────────────────────────────────

type ToolPartState = "input-streaming" | "input-available" | "output-available" | "output-error";

interface ToolPart {
  type: string; // "tool-<name>"
  toolCallId: string;
  state: ToolPartState;
  input?: unknown;
  output?: unknown;
  errorText?: string;
}

interface TextPart {
  type: "text";
  text: string;
}

type UIPart = TextPart | ToolPart;

interface UIMessage {
  id: string;
  role: "user" | "assistant" | "system";
  parts: UIPart[];
}

/**
 * Keep stream evidence readable in a run report without discarding the
 * part that identifies the problem. Failures quote what they saw.
 */
function truncateEvidence(text: string, limit = 200): string {
  return text.length <= limit ? text : `${text.slice(0, limit)}… (${text.length} chars)`;
}

interface AISDKChunk {
  type: string;
  text?: string;
  delta?: string;
  toolName?: string;
  toolCallId?: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  error?: unknown;
}

// ─── Auto-respond defaults for client-side interactive tools ────────

interface DialogueInput {
  responses?: string[];
}
interface PartyActionsInput {
  playerPrompts?: Array<{
    playerId: string;
    options?: Array<{ id: string; label: string }>;
  }>;
}

type AutoToolStrategy = "first" | "random" | "skip";

/**
 * Mulberry32 — matches the engine's RNG. Each call returns an
 * independent generator: a seeded run never shares draw state with
 * another session, a repeat, or a later command in the same process.
 */
export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Derive a job's seed from the run seed and the job's stable key
 * (eval label `model#rep`, regression scenario name). Keyed by identity,
 * not by scheduling position, so neither `--concurrency` nor the order
 * in which workers pick jobs up changes any job's draws.
 */
export function deriveSeed(seed: number, key: string): number {
  // FNV-1a over the key, folded with the run seed.
  let h = (0x811c9dc5 ^ (seed >>> 0)) >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function pickIndex<T>(arr: T[], rng: () => number, strategy: AutoToolStrategy): T | undefined {
  if (arr.length === 0) return undefined;
  if (strategy === "random") return arr[Math.floor(rng() * arr.length)];
  return arr[0];
}

/**
 * Synthesize a plausible output for a paused interactive tool call so
 * the conversation can continue without manual intervention.
 *
 * Strategy:
 *   `first`  — always pick the first option (default; deterministic)
 *   `random` — pick a random option (seed via --seed for
 *              reproducible runs)
 *   `skip`   — caller signals don't auto-respond at all (handled
 *              upstream; this fn never sees `skip`)
 */
function defaultToolOutput(
  toolName: string,
  input: unknown,
  strategy: AutoToolStrategy,
  rng: () => number
): unknown {
  switch (toolName) {
    case "showDialogue": {
      const responses = (input as DialogueInput | null)?.responses ?? [];
      const choice = pickIndex(responses, rng, strategy);
      return { selectedResponse: choice ?? "(no response)" };
    }
    case "showShop":
      return { action: "leave" };
    case "requestCombatAction":
      return { action: "attack" };
    case "requestConfirmation":
      return true;
    case "requestPartyActions": {
      const prompts = (input as PartyActionsInput | null)?.playerPrompts ?? [];
      return {
        actions: prompts.map((p) => {
          const opts = p.options ?? [];
          const pick = pickIndex(opts, rng, strategy);
          return { playerId: p.playerId, action: pick?.label ?? "wait" };
        }),
      };
    }
    default:
      return {};
  }
}

const INTERACTIVE_CLIENT_TOOLS = new Set([
  "showDialogue",
  "showShop",
  "requestCombatAction",
  "requestConfirmation",
  "requestPartyActions",
]);

// ─── Session cookie ──────────────────────────────────────────────────

async function mintSessionCookie(sessionId: string, playerId: string): Promise<string> {
  const response = await fetch(`${BASE}/api/sessions/${sessionId}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ playerId }),
    signal: AbortSignal.timeout(TRACE_TIMEOUT_MS),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "<no body>");
    throw new Error(
      `POST /api/sessions/${sessionId}/token failed: ${response.status} ${response.statusText}\n${text.slice(0, 300)}`
    );
  }
  const setCookie = response.headers.get("set-cookie");
  if (!setCookie) throw new Error("Token route returned 200 but no Set-Cookie header");
  const firstAttr = setCookie.split(";")[0]?.trim();
  if (!firstAttr || !firstAttr.startsWith("mythx-session=")) {
    throw new Error(`Unexpected Set-Cookie shape: ${setCookie}`);
  }
  return firstAttr;
}

// ─── ChatSession — stateful harness primitive ───────────────────────

interface ToolCallRecord {
  name: string;
  input: unknown;
  output?: unknown;
  error?: unknown;
}

interface AutoRespondRecord {
  toolName: string;
  input: unknown;
  output: unknown;
  strategy: AutoToolStrategy;
}

/**
 * Full per-turn record for telemetry / eval / observability. Contains
 * everything needed to reconstruct what the agent did, what tools it
 * called, what we synthesized to keep the conversation moving, what
 * Langfuse saw, and how big context got. Written to disk via
 * `--out-dir` so eval runs are diff-able post-hoc.
 */
/**
 * Correlation IDs surfaced by the chat route in response headers (see
 * \`apps/web/src/app/api/chat/route.ts\` and the
 * \`docs/finetuning-data-pipeline.md\` event log spec). Capturing these
 * lets the harness's per-turn JSON cross-reference into:
 *   - \`gameplay_events\` rows (filter by \`turn_id\` or \`trace_id\`)
 *   - the matching Langfuse trace
 *   - which prompt version was used (\`systemPromptHash\` partitions
 *     the SFT corpus across prompt revisions)
 */
interface CorrelationIds {
  turnId?: string;
  systemPromptHash?: string;
  traceId?: string;
  activeActNumber?: number;
  /**
   * Active-act message count BEFORE this turn's writes. Watch this
   * grow toward the auto-act-break thresholds (~25 soft, 37 hard)
   * to spot conversations that should be calling `frame_scene` more
   * aggressively or letting the auto-break fire.
   */
  actMessageCount?: number;
  harnessRunId?: string;
}

interface TurnRecord {
  turnNumber: number;
  timestamp: string;
  userMessage: string;
  assistantText: string;
  toolCalls: ToolCallRecord[];
  autoResponded: AutoRespondRecord[];
  durationMs: number;
  rawEventCount: number;
  errors: string[];
  messageCountBefore: number;
  messageCountAfter: number;
  modelOverride?: string;
  /** Correlation IDs for the LATEST /api/chat call in this turn (after
   *  any auto-respond loops). Earlier round-trips' IDs are dropped — if
   *  you need them, look in `gameplay_events` filtered by sessionId. */
  correlation: CorrelationIds;
  trace?: TraceSummary | null;
  /** Why optional telemetry enrichment failed. Never a gameplay outcome. */
  traceError?: string;
  /** False when any round of this turn ended without its terminal marker. */
  streamTerminated: boolean;
}

/** Compact summary derived from a TurnRecord, for stdout printing. */
interface TurnResult {
  assistantText: string;
  toolCalls: ToolCallRecord[];
  autoResponded: string[];
  durationMs: number;
  rawEventCount: number;
  errors: string[];
  messageCountBefore: number;
  messageCountAfter: number;
  record: TurnRecord;
}

class ChatSession {
  private messages: UIMessage[] = [];
  private cookie: string | null = null;
  private historyLoaded = false;
  private turnCounter = 0;
  /**
   * Whether we've already POSTed at least once for this session.
   * When false AND `opts.worldPackId` is set, the next `/api/chat`
   * POST includes `startContext: { newSession: true, worldPackId }`
   * — matching the wire shape `SoloSessionContent.tsx` sends when
   * the player clicks "Start Adventure". This is what fires the
   * deterministic `onSessionStart` lifecycle hook in the route.
   * Without this flag, harness traffic never exercises the hook
   * and the eval scenario can't assert the hook fired.
   */
  private firstPostSent = false;
  /** Owned by this session alone — see `createRng`. */
  private readonly rng: () => number;

  constructor(
    public readonly sessionId: string,
    public readonly playerId: string,
    public readonly opts: {
      autoTool?: AutoToolStrategy;
      randomSeed?: number | null;
      outDir?: string;
      /** Sent as `x-mythx-harness-run` so the route stamps every
       *  CHAT_TURN_STARTED with this id. Lets the training-data export
       *  filter synthetic traffic out of (or into) the SFT corpus. */
      harnessRunId?: string;
      /** When set, the FIRST POST for this session carries
       *  `startContext: { newSession: true, worldPackId }`, matching
       *  the UI's "Start Adventure" wire shape and firing the
       *  `onSessionStart` lifecycle hook. */
      worldPackId?: string;
    } = {}
  ) {
    const seed = opts.randomSeed ?? null;
    this.rng = seed === null ? Math.random : createRng(seed);
  }

  get messageCount(): number {
    return this.messages.length;
  }

  private async ensureCookie(): Promise<string> {
    if (this.cookie) return this.cookie;
    this.cookie = await mintSessionCookie(this.sessionId, this.playerId);
    return this.cookie;
  }

  /** GET /acts/active and seed local state from server. Idempotent. */
  async loadHistory(): Promise<void> {
    if (this.historyLoaded) return;
    await this.ensureCookie();
    const res = await fetch(`${BASE}/api/sessions/${this.sessionId}/acts/active`, {
      headers: { Cookie: this.cookie! },
      signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
    });
    if (!res.ok) {
      // 404 just means no act yet — start empty.
      if (res.status !== 404) {
        const text = await res.text().catch(() => "<no body>");
        throw new Error(
          `[harness] /acts/active GET failed: ${res.status} ${res.statusText}\n${text.slice(0, 200)}`
        );
      }
      this.historyLoaded = true;
      return;
    }
    const data = (await res.json()) as { act?: { messages?: UIMessage[] } };
    this.messages = data.act?.messages ?? [];
    this.historyLoaded = true;
  }

  /** POST /acts/active with full message array. Mirrors the UI debounced save. */
  private async save(): Promise<void> {
    await this.ensureCookie();
    const res = await fetch(`${BASE}/api/sessions/${this.sessionId}/acts/active`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: this.cookie! },
      body: JSON.stringify({ messages: this.messages }),
      signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "<no body>");
      throw new Error(
        `[harness] /acts/active POST failed: ${res.status} ${res.statusText}\n${text.slice(0, 200)}`
      );
    }
  }

  /**
   * Walk every assistant message and flip any `input-available` tool
   * part to `output-error` with a synthetic explanation. Returns the
   * tool names that were touched.
   *
   * A tool part stuck in `input-available` means the model started
   * a tool call that never got its result paired up — common causes:
   *   - Auto-respond loop hit the iteration cap (5) before the model
   *     stopped requesting interactive tools
   *   - streamText hit its `stepCountIs(20)` cap mid-server-tool
   *   - The chat connection died between input-available and
   *     output-available (network blip)
   *
   * Saving the array as-is poisons every future turn — when we POST
   * the messages back to /api/chat, the AI SDK / provider sees a
   * dangling tool_use without tool_result and rejects the whole
   * history (observed: "Tool result is missing for tool call
   * chatcmpl-tool-…"). After turn 7 of a 12-turn battle test,
   * turns 8-12 all 404'd in 1.7s on this exact failure.
   */
  private sanitizeOrphanToolParts(): string[] {
    const sanitized: string[] = [];
    for (const msg of this.messages) {
      if (msg.role !== "assistant") continue;
      for (const part of msg.parts) {
        if (part.type.startsWith("tool-") && (part as ToolPart).state === "input-available") {
          const tp = part as ToolPart;
          tp.state = "output-error";
          tp.errorText =
            "Tool call did not complete — auto-respond loop cap or step cap hit. Treat as failed.";
          sanitized.push(tp.type.slice(5));
        }
      }
    }
    return sanitized;
  }

  /**
   * One full turn: append user message, send, fold the assistant
   * response into a UIMessage, auto-respond to any blocking interactive
   * tool, re-call /api/chat as needed, save, return summary + record.
   */
  async turn(message: string, opts: { modelOverride?: string } = {}): Promise<TurnResult> {
    await this.loadHistory();
    await this.ensureCookie();

    const t0 = Date.now();
    this.turnCounter += 1;
    const turnNumber = this.turnCounter;
    const before = this.messages.length;
    const strategy: AutoToolStrategy = this.opts.autoTool ?? "first";
    const rng = this.rng;

    this.messages.push({
      id: `harness_user_${Math.random().toString(36).slice(2, 10)}`,
      role: "user",
      parts: [{ type: "text", text: message }],
    });

    let totalEventCount = 0;
    const errors: string[] = [];
    const autoResponded: AutoRespondRecord[] = [];
    let lastCorrelation: CorrelationIds = {};
    // Every round of a turn has to complete, not just the last one.
    let streamTerminated = true;

    // Drive the conversation forward, auto-responding to interactive tools
    // until either the assistant lands on a "natural" stop or strategy is
    // `skip`. Cap at 5 auto-respond loops per turn.
    for (let iter = 0; iter < 5; iter++) {
      const { events, errors: turnErrors, correlation, terminated } = await this.streamOnce(opts);
      totalEventCount += events;
      errors.push(...turnErrors);
      lastCorrelation = correlation;
      if (!terminated) streamTerminated = false;

      // An incomplete round leaves the message array in an unknown
      // state. Auto-responding on top of it would build the next
      // request out of evidence we know is partial.
      if (!terminated) break;

      if (strategy === "skip") break;

      const last = this.messages[this.messages.length - 1];
      if (!last || last.role !== "assistant") break;
      const pending = last.parts.find(
        (p): p is ToolPart =>
          p.type.startsWith("tool-") &&
          (p as ToolPart).state === "input-available" &&
          INTERACTIVE_CLIENT_TOOLS.has(p.type.slice(5))
      );
      if (!pending) break;

      const toolName = pending.type.slice(5);
      const fakeOutput = defaultToolOutput(toolName, pending.input, strategy, rng);
      pending.state = "output-available";
      pending.output = fakeOutput;
      autoResponded.push({
        toolName,
        input: pending.input,
        output: fakeOutput,
        strategy,
      });
    }

    // Defensive cleanup: if any tool part is still `input-available`
    // (e.g. the auto-respond loop hit its cap and left an interactive
    // tool stranded, OR streamText hit its step cap mid-server-tool),
    // saving as-is poisons every future turn — the model sees a
    // dangling tool_use and rejects the entire history with "tool
    // result missing for tool call …". Synthesize an `output-error`
    // for any orphan so the message array is internally consistent.
    // This is what we'd want even in production: the next turn sees
    // "this tool call errored" rather than rejecting the request.
    const sanitized = this.sanitizeOrphanToolParts();
    if (sanitized.length > 0) {
      console.warn(
        `[harness] sanitized ${sanitized.length} orphan tool part(s) before save: ${sanitized.join(", ")}`
      );
    }

    await this.save();

    // Every assistant message this turn produced, in order — not just
    // the final one. A turn that auto-responds to interactive tools
    // makes several round-trips, and reading only the last one hid
    // whatever the earlier rounds did: a forbidden tool called in round
    // one disappeared behind clean prose in round three, so assertions
    // that were supposed to catch it passed.
    const roundMessages = this.messages
      .slice(before)
      .filter((m): m is UIMessage => m.role === "assistant");

    const assistantText = roundMessages
      .flatMap((m) => m.parts.filter((p): p is TextPart => p.type === "text"))
      .map((p) => p.text)
      .join("")
      .trim();

    const toolCalls: ToolCallRecord[] = roundMessages
      .flatMap((m) => m.parts.filter((p): p is ToolPart => p.type.startsWith("tool-")))
      .map((p) => ({
        name: p.type.slice(5),
        input: p.input,
        output: p.state === "output-available" ? p.output : undefined,
        error: p.state === "output-error" ? (p.errorText ?? "<unknown tool error>") : undefined,
      }));

    // Langfuse trace fetch (let the OTel batch flush first). The turn is
    // already saved by this point: telemetry enrichment is optional and
    // its failure is recorded as its own field, never as a turn error.
    // A missing trace must not make a completed turn look failed, and a
    // failed turn must not look fine because the trace arrived.
    await new Promise((r) => setTimeout(r, 1500));
    let trace: TraceSummary | null = null;
    let traceError: string | undefined;
    try {
      trace = await fetchTrace(this.sessionId);
    } catch (err) {
      traceError = err instanceof Error ? err.message : String(err);
      console.warn(`[harness] trace enrichment failed (turn still recorded): ${traceError}`);
    }

    const record: TurnRecord = {
      turnNumber,
      timestamp: new Date().toISOString(),
      userMessage: message,
      assistantText,
      toolCalls,
      autoResponded,
      durationMs: Date.now() - t0,
      rawEventCount: totalEventCount,
      errors,
      messageCountBefore: before,
      messageCountAfter: this.messages.length,
      modelOverride: opts.modelOverride,
      correlation: lastCorrelation,
      trace,
      ...(traceError ? { traceError } : {}),
      streamTerminated,
    };

    if (this.opts.outDir) {
      this.writeTurnRecord(record);
    }

    return {
      assistantText,
      toolCalls,
      autoResponded: autoResponded.map((a) => a.toolName),
      durationMs: record.durationMs,
      rawEventCount: totalEventCount,
      errors,
      messageCountBefore: before,
      messageCountAfter: this.messages.length,
      record,
    };
  }

  private writeTurnRecord(record: TurnRecord): void {
    if (!this.opts.outDir) return;
    try {
      mkdirSync(this.opts.outDir, { recursive: true });
      const filename = `${this.sessionId}.turn-${String(record.turnNumber).padStart(3, "0")}.json`;
      writeFileSync(join(this.opts.outDir, filename), JSON.stringify(record, null, 2) + "\n");
    } catch (err) {
      console.warn(
        `[harness] could not write turn record: ${err instanceof Error ? err.message : err}`
      );
    }
  }

  /**
   * One round-trip to /api/chat. Folds the SSE stream into a fresh
   * assistant UIMessage appended to `this.messages`. Returns event
   * count, stream errors, and the correlation IDs the chat route
   * echoed in response headers.
   */
  private async streamOnce(opts: { modelOverride?: string }): Promise<{
    events: number;
    errors: string[];
    correlation: CorrelationIds;
    /** Whether this round-trip reached the stream's terminal marker. */
    terminated: boolean;
  }> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Cookie: this.cookie!,
    };
    if (opts.modelOverride) {
      headers["x-mythx-model-override"] = opts.modelOverride;
    }
    if (this.opts.harnessRunId) {
      // Marks this traffic as synthetic in the gameplay-events corpus
      // so training export can filter it out (or include it
      // deliberately as eval data) instead of it polluting the SFT
      // corpus by accident.
      headers["x-mythx-harness-run"] = this.opts.harnessRunId;
    }

    const body: Record<string, unknown> = {
      sessionId: this.sessionId,
      messages: this.messages,
    };
    // Mirror the UI's first-turn wire shape so the `onSessionStart`
    // lifecycle hook fires through the harness exactly the way it
    // fires through `SoloSessionContent.tsx`'s "Start Adventure"
    // click. The flag flips after the first POST so subsequent turns
    // don't re-trigger the hook (it's idempotent anyway, but no
    // reason to send a stale signal).
    if (!this.firstPostSent && this.opts.worldPackId) {
      body.startContext = { newSession: true, worldPackId: this.opts.worldPackId };
    }
    this.firstPostSent = true;

    const response = await fetch(`${BASE}/api/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
    });

    if (!response.ok || !response.body) {
      const text = await response.text().catch(() => "<no body>");
      throw new Error(
        `POST /api/chat failed: ${response.status} ${response.statusText}\n${text.slice(0, 500)}`
      );
    }

    const correlation: CorrelationIds = {
      turnId: response.headers.get("x-mythx-turn-id") ?? undefined,
      systemPromptHash: response.headers.get("x-mythx-system-prompt-hash") ?? undefined,
      traceId: response.headers.get("x-mythx-trace-id") ?? undefined,
      harnessRunId: response.headers.get("x-mythx-harness-run") ?? undefined,
    };
    const actNumStr = response.headers.get("x-mythx-active-act");
    if (actNumStr) {
      const n = Number(actNumStr);
      if (!Number.isNaN(n)) correlation.activeActNumber = n;
    }
    const actMsgCountStr = response.headers.get("x-mythx-act-message-count");
    if (actMsgCountStr) {
      const n = Number(actMsgCountStr);
      if (!Number.isNaN(n)) correlation.actMessageCount = n;
    }

    const assistant: UIMessage = {
      id: `harness_assistant_${Math.random().toString(36).slice(2, 10)}`,
      role: "assistant",
      parts: [],
    };
    this.messages.push(assistant);

    let textPart: TextPart | null = null;
    const toolPartsByCallId = new Map<string, ToolPart>();
    const errors: string[] = [];
    let events = 0;
    // The AI SDK's SSE transform emits `data: [DONE]` from its flush(),
    // so the marker is present exactly when the stream closed normally.
    // A dropped connection or a server crash mid-turn leaves it absent,
    // which is the difference between "the GM said little" and "we never
    // heard the end of the turn" — indistinguishable before this.
    let terminated = false;

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    for (;;) {
      const { value, done } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (line === "") continue;
        if (!line.startsWith("data:")) {
          // SSE allows comments and other fields; the chat stream sends
          // none, so anything else means we are not reading what we
          // think we are reading.
          errors.push(`[harness] unexpected stream line: ${truncateEvidence(line)}`);
          continue;
        }
        const payload = line.slice(5).trim();
        if (payload === "[DONE]") {
          terminated = true;
          continue;
        }
        if (payload === "") continue;

        let event: AISDKChunk;
        try {
          event = JSON.parse(payload) as AISDKChunk;
        } catch (err) {
          // Dropping these silently is how a truncated or corrupted
          // response scored as a clean turn.
          errors.push(
            `[harness] malformed stream event (${err instanceof Error ? err.message : String(err)}): ` +
              truncateEvidence(payload)
          );
          continue;
        }
        events++;

        switch (event.type) {
          case "text-delta": {
            const chunk =
              typeof event.delta === "string"
                ? event.delta
                : typeof event.text === "string"
                  ? event.text
                  : "";
            if (!chunk) break;
            if (!textPart) {
              textPart = { type: "text", text: "" };
              assistant.parts.push(textPart);
            }
            textPart.text += chunk;
            break;
          }
          case "tool-input-available":
          case "tool-call":
            if (event.toolCallId && event.toolName) {
              const part: ToolPart = {
                type: `tool-${event.toolName}`,
                toolCallId: event.toolCallId,
                state: "input-available",
                input: event.input,
              };
              toolPartsByCallId.set(event.toolCallId, part);
              assistant.parts.push(part);
            }
            break;
          case "tool-output-available":
          case "tool-result": {
            if (!event.toolCallId) break;
            const existing = toolPartsByCallId.get(event.toolCallId);
            if (existing) {
              existing.state = "output-available";
              existing.output = event.output;
            }
            break;
          }
          case "tool-output-error":
            if (event.toolCallId) {
              const existing = toolPartsByCallId.get(event.toolCallId);
              if (existing) {
                existing.state = "output-error";
                existing.errorText = event.errorText ?? JSON.stringify(event.error);
              }
            }
            break;
          case "error":
            errors.push(
              typeof event.errorText === "string" ? event.errorText : JSON.stringify(event)
            );
            break;
        }
      }
      if (done) break;
    }

    // Anything left in the buffer is a line the server never finished
    // sending. It cannot be parsed and it cannot be ignored.
    const trailing = buffer.trim();
    if (trailing !== "") {
      errors.push(`[harness] stream ended mid-line: ${truncateEvidence(trailing)}`);
    }
    if (!terminated) {
      errors.push(
        "[harness] stream ended without its terminal [DONE] marker — the response was truncated"
      );
    }

    return { events, errors, correlation, terminated };
  }
}

// ─── Langfuse trace fetch ────────────────────────────────────────────

interface TraceSummary {
  id: string;
  url: string;
  tokensIn?: number;
  tokensOut?: number;
  totalCost?: number;
  latencyMs?: number;
}

async function fetchTrace(sessionId: string): Promise<TraceSummary | null> {
  if (!LANGFUSE_BASE || !LANGFUSE_PUBLIC || !LANGFUSE_SECRET) return null;
  const auth = Buffer.from(`${LANGFUSE_PUBLIC}:${LANGFUSE_SECRET}`).toString("base64");
  const url = new URL("/api/public/traces", LANGFUSE_BASE);
  url.searchParams.set("sessionId", sessionId);
  url.searchParams.set("limit", "1");
  url.searchParams.set("orderBy", "timestamp.desc");
  const response = await fetch(url, {
    headers: { Authorization: `Basic ${auth}` },
    signal: AbortSignal.timeout(TRACE_TIMEOUT_MS),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as {
    data?: Array<{
      id: string;
      latency?: number;
      totalCost?: number;
      usage?: { input?: number; output?: number };
    }>;
  };
  const trace = data.data?.[0];
  if (!trace) return null;
  return {
    id: trace.id,
    url: `${LANGFUSE_BASE.replace(/\/$/, "")}/trace/${trace.id}`,
    tokensIn: trace.usage?.input,
    tokensOut: trace.usage?.output,
    totalCost: trace.totalCost,
    latencyMs: trace.latency,
  };
}

// ─── CLI commands ────────────────────────────────────────────────────

/**
 * Heuristic: any stream error mentioning "rate limit" (the proto-labs
 * gateway phrase, but also matches OpenAI / Anthropic wording) means
 * the model context window or per-key token cap was exhausted. The
 * turn produces empty / partial output, and a long script will keep
 * making it worse if we don't stop. Used by `printTurn` for visible
 * banner + by `runScript` to short-circuit the script loop.
 */
function detectRateLimit(errors: string[]): string | null {
  for (const e of errors) {
    if (typeof e === "string" && /rate limit/i.test(e)) return e;
  }
  return null;
}

function printTurn(message: string, result: TurnResult, trace: TraceSummary | null) {
  console.log(`\n→ ${message}`);
  console.log(`\n─── GM ───`);
  console.log(result.assistantText || "(no text output)");
  const rl = detectRateLimit(result.errors);
  if (rl) {
    console.log(`\n─── ⚠️  RATE LIMIT ───`);
    console.log(`  ${rl.slice(0, 300)}`);
    console.log(
      `  This turn produced ${result.assistantText.length} chars of output. ` +
        `Consider --model protolabs/fast for the rest of this run, ` +
        `or back off until the limit resets.`
    );
  }
  if (result.toolCalls.length > 0) {
    console.log(`\n─── Tool calls ───`);
    for (const tc of result.toolCalls) {
      const args = JSON.stringify(tc.input ?? {});
      console.log(`• ${tc.name}(${args.length > 120 ? args.slice(0, 120) + "…" : args})`);
      if (tc.error !== undefined) {
        const e = typeof tc.error === "string" ? tc.error : JSON.stringify(tc.error);
        console.log(`  ✗ ${e.length > 200 ? e.slice(0, 200) + "…" : e}`);
      } else if (tc.output !== undefined) {
        const r = typeof tc.output === "string" ? tc.output : JSON.stringify(tc.output);
        console.log(`  → ${r.length > 200 ? r.slice(0, 200) + "…" : r}`);
      }
    }
  }
  if (result.autoResponded.length > 0) {
    console.log(`\n─── Auto-responded ───`);
    console.log(`  ${result.autoResponded.join(", ")}`);
  }
  if (result.errors.length > 0) {
    console.log(`\n─── Stream errors ───`);
    for (const e of result.errors) console.log(`  ✗ ${e}`);
  }
  console.log(`\n─── Stats ───`);
  console.log(
    `Duration: ${result.durationMs}ms · Events: ${result.rawEventCount} · ` +
      `Messages: ${result.messageCountBefore}→${result.messageCountAfter}`
  );
  if (trace) {
    console.log(`Trace: ${trace.url}`);
    if (trace.latencyMs != null) console.log(`Server latency: ${trace.latencyMs}ms`);
  }
}

async function runStart(worldPackId: string, name: string): Promise<void> {
  const sessionId = (globalThis.crypto as Crypto).randomUUID();
  const sRes = await fetch(`${BASE}/api/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, name, worldPackId }),
    signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
  });
  if (!sRes.ok) {
    const text = await sRes.text().catch(() => "");
    throw new Error(`session create failed: ${sRes.status} ${text.slice(0, 200)}`);
  }
  // Default to a Tester PC so the harness can drive a turn immediately.
  // Any of the world pack's archetypes works; "scrap-knight" is the one
  // currently used in our test world.
  const cRes = await fetch(`${BASE}/api/sessions/${sessionId}/characters`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Tester",
      archetypeId: "archetype:scrap-knight",
      isPlayer: true,
    }),
    signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
  });
  if (!cRes.ok) {
    const text = await cRes.text().catch(() => "");
    throw new Error(`character create failed: ${cRes.status} ${text.slice(0, 200)}`);
  }
  const charJson = (await cRes.json()) as { characterId: string };
  console.log(`session=${sessionId}`);
  console.log(`player=${charJson.characterId}`);
  console.log(`worldPack=${worldPackId}`);
}

interface ParsedArgs {
  positional: string[];
  modelOverride?: string;
  autoTool?: AutoToolStrategy;
  randomSeed?: number;
  outDir?: string;
  models?: string[];
  repeat?: number;
  concurrency?: number;
  harnessRunId?: string;
  noHarnessTag?: boolean;
  rate?: -1 | 0 | 1;
  regenerate?: boolean;
  // Autoplay-specific.
  turns?: number;
  playerModelOverride?: string;
  archetypeId?: string;
  pcName?: string;
}

function positiveInteger(value: string, option: string): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) {
    throw new Error(`${option} must be a positive integer (got ${value})`);
  }
  return n;
}

function seedValue(value: string): number {
  const n = Number(value);
  if (value.trim() === "" || !Number.isSafeInteger(n) || n < 0 || n > 0xffffffff) {
    throw new Error(`--seed must be an integer from 0 to 4294967295 (got ${value})`);
  }
  return n;
}

function parseArgs(args: string[]): ParsedArgs {
  const out: ParsedArgs = { positional: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--model" && i + 1 < args.length) {
      out.modelOverride = args[++i];
    } else if (a === "--models" && i + 1 < args.length) {
      out.models = args[++i]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (out.models.length === 0) throw new Error("--models requires at least one model");
    } else if (a === "--auto-tool" && i + 1 < args.length) {
      const v = args[++i];
      if (v !== "first" && v !== "random" && v !== "skip") {
        throw new Error(`--auto-tool must be first|random|skip (got ${v})`);
      }
      out.autoTool = v;
    } else if (a === "--seed" && i + 1 < args.length) {
      out.randomSeed = seedValue(args[++i]);
    } else if (a === "--out-dir" && i + 1 < args.length) {
      out.outDir = args[++i];
    } else if (a === "--repeat" && i + 1 < args.length) {
      out.repeat = positiveInteger(args[++i], "--repeat");
    } else if (a === "--concurrency" && i + 1 < args.length) {
      out.concurrency = positiveInteger(args[++i], "--concurrency");
    } else if (a === "--harness-run" && i + 1 < args.length) {
      out.harnessRunId = args[++i];
    } else if (a === "--no-harness-tag") {
      out.noHarnessTag = true;
    } else if (a === "--rate" && i + 1 < args.length) {
      const v = args[++i];
      const n = v === "+1" ? 1 : Number(v);
      if (n !== -1 && n !== 0 && n !== 1) {
        throw new Error(`--rate must be -1|0|1|+1 (got ${v})`);
      }
      out.rate = n as -1 | 0 | 1;
    } else if (a === "--regenerate") {
      out.regenerate = true;
    } else if (a === "--turns" && i + 1 < args.length) {
      out.turns = positiveInteger(args[++i], "--turns");
    } else if (a === "--player-model" && i + 1 < args.length) {
      out.playerModelOverride = args[++i];
    } else if (a === "--archetype" && i + 1 < args.length) {
      out.archetypeId = args[++i];
    } else if (a === "--pc-name" && i + 1 < args.length) {
      out.pcName = args[++i];
    } else {
      if (a.startsWith("--")) throw new Error(`Unknown or incomplete option: ${a}`);
      out.positional.push(a);
    }
  }
  return out;
}

function sessionOptsFrom(parsed: ParsedArgs): {
  autoTool?: AutoToolStrategy;
  randomSeed?: number | null;
  outDir?: string;
  harnessRunId?: string;
} {
  // Default: every harness invocation tags its traffic with a unique
  // `harnessRunId` so the training-export pipeline can filter synthetic
  // turns out of the SFT corpus. Pass `--no-harness-tag` to opt out (e.g.
  // when you intentionally want the harness's runs to be part of the
  // training data — for eval baselines).
  let harnessRunId: string | undefined;
  if (!parsed.noHarnessTag) {
    harnessRunId = parsed.harnessRunId ?? `harness-${(globalThis.crypto as Crypto).randomUUID()}`;
  }
  return {
    autoTool: parsed.autoTool ?? "first",
    randomSeed: parsed.randomSeed ?? null,
    outDir: parsed.outDir,
    harnessRunId,
  };
}

/**
 * Programmatically annotate a chat turn for fine-tuning.
 *
 * Posts to `/api/training/rate` (thumbs up/down/neutral) or
 * `/api/training/regenerate` (mark the whole turn `was_undone`)
 * using the turn id from the chat route's response headers. Lets
 * the harness gather labeled data without a UI in the loop.
 */
async function annotateTurn(
  sessionId: string,
  turnId: string,
  opts: { rate?: -1 | 0 | 1; regenerate?: boolean }
): Promise<void> {
  if (opts.rate !== undefined) {
    const res = await fetch(`${BASE}/api/training/rate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        rated_turn_id: turnId,
        score: opts.rate,
      }),
      signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
    });
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      console.warn(
        `[harness] /api/training/rate failed: ${res.status} ${res.statusText} ${t.slice(0, 200)}`
      );
    } else {
      const body = (await res.json().catch(() => ({}))) as { rated_event_id?: string };
      console.log(
        `[harness] rated turn ${turnId.slice(0, 8)}… score=${opts.rate}` +
          (body.rated_event_id ? ` (row ${body.rated_event_id})` : "")
      );
    }
  }
  if (opts.regenerate) {
    const res = await fetch(`${BASE}/api/training/regenerate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, regenerated_turn_id: turnId }),
      signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
    });
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      console.warn(
        `[harness] /api/training/regenerate failed: ${res.status} ${res.statusText} ${t.slice(0, 200)}`
      );
    } else {
      console.log(`[harness] marked turn ${turnId.slice(0, 8)}… as regenerated`);
    }
  }
}

export async function runTurn(args: string[]): Promise<void> {
  const parsed = parseArgs(args);
  const [sessionId, playerId, ...rest] = parsed.positional;
  if (!sessionId || !playerId || rest.length === 0) {
    console.error(
      'Usage: turn <sessionId> <playerId> "<message>" [--model <id>] [--auto-tool first|random|skip] [--seed N] [--out-dir <dir>] [--rate -1|0|+1] [--regenerate]'
    );
    process.exit(1);
  }
  const message = rest.join(" ").trim();
  if (parsed.modelOverride) console.log(`(model override: ${parsed.modelOverride})`);
  const session = new ChatSession(sessionId, playerId, sessionOptsFrom(parsed));
  const result = await session.turn(message, { modelOverride: parsed.modelOverride });
  printTurn(message, result, result.record.trace ?? null);
  reportOutcome([
    summarizeSession({ sessionId, playerId, records: [result.record], expectedTurnCount: 1 }),
  ]);
  if ((parsed.rate !== undefined || parsed.regenerate) && result.record.correlation.turnId) {
    await annotateTurn(sessionId, result.record.correlation.turnId, {
      rate: parsed.rate,
      regenerate: parsed.regenerate,
    });
  }
}

export async function runScript(args: string[]): Promise<void> {
  const parsed = parseArgs(args);
  const [sessionId, playerId, scriptPath] = parsed.positional;
  if (!sessionId || !playerId || !scriptPath) {
    console.error(
      "Usage: script <sessionId> <playerId> <script.json> [--model <id>] [--auto-tool ...] [--out-dir <dir>]"
    );
    process.exit(1);
  }
  const scriptScenario = parseScenarioFile(readFileSync(scriptPath, "utf8"), scriptPath);
  const messages = scriptScenario.messages;
  if (parsed.modelOverride) console.log(`(model override: ${parsed.modelOverride})`);
  const session = new ChatSession(sessionId, playerId, sessionOptsFrom(parsed));
  const records: TurnRecord[] = [];
  const failures: RunFailure[] = [];
  const assertionFailures: AssertionFailure[] = [];
  for (let i = 0; i < messages.length; i++) {
    console.log(`\n══════ Turn ${i + 1}/${messages.length} ══════`);
    let result: TurnResult;
    try {
      result = await session.turn(messages[i], { modelOverride: parsed.modelOverride });
    } catch (err) {
      failures.push(runFailure(`turn ${i + 1}`, err));
      break;
    }
    records.push(result.record);
    const asserts = scriptScenario.asserts?.[String(i + 1)];
    if (asserts) {
      try {
        assertionFailures.push(
          ...(await evaluateTurnAssertions({
            turnIndex: i + 1,
            asserts,
            record: result.record,
            sessionId,
            cookie: await mintSessionCookie(sessionId, playerId),
          }))
        );
      } catch (err) {
        failures.push(runFailure(`turn ${i + 1} assertions`, err));
      }
    }
    printTurn(messages[i], result, result.record.trace ?? null);
    // Stop the script early if a rate limit kicks in. Continuing
    // would burn through more turns producing empty / partial output
    // because every retry sends the full message history that just
    // exhausted the per-key token cap.
    if (detectRateLimit(result.errors)) {
      console.log(
        `\n[harness] aborting script after turn ${i + 1}/${messages.length} due to rate limit. ` +
          `Resume with: \`script ${sessionId} ${playerId} <script.json> --model ${parsed.modelOverride ?? "<id>"}\` once the limit resets.`
      );
      break;
    }
    // Apply rate / regenerate annotation to every turn in the script.
    // Useful for "thumbs up everything in this golden run" or for
    // generating preference pairs by alternating rate values per turn.
    if ((parsed.rate !== undefined || parsed.regenerate) && result.record.correlation.turnId) {
      await annotateTurn(sessionId, result.record.correlation.turnId, {
        rate: parsed.rate,
        regenerate: parsed.regenerate,
      });
    }
  }
  const summary = summarizeSession({
    sessionId,
    playerId,
    modelOverride: parsed.modelOverride,
    records,
    expectedTurnCount: messages.length,
    failures,
    assertionFailures,
  });
  reportOutcome([summary]);
  if (parsed.outDir) {
    mkdirSync(parsed.outDir, { recursive: true });
    writeFileSync(
      join(parsed.outDir, `${sessionId}.session.json`),
      JSON.stringify(summary, null, 2) + "\n"
    );
    console.log(`\n[harness] session record → ${parsed.outDir}/${sessionId}.session.json`);
  }
}

interface RunFailure {
  scope: string;
  message: string;
}

function runFailure(scope: string, err: unknown): RunFailure {
  return { scope, message: err instanceof Error ? err.message : String(err) };
}

function recordErrors(record: TurnRecord): string[] {
  return [
    ...record.errors,
    ...record.toolCalls.flatMap((call) => (call.error ? [`${call.name}: ${call.error}`] : [])),
    ...(!record.assistantText.trim() && record.toolCalls.length === 0
      ? ["Turn returned no assistant output"]
      : []),
  ];
}

/** Every requested run must produce evidence; missing work cannot count as a pass.
 * Exit 2 preserves the legacy explicit rate-limit signal. An HTTP 429 alone is
 * a generic failed request, not evidence that provider quota is exhausted (#643).
 */
function reportOutcome(
  summaries: SessionSummary[],
  failures: RunFailure[] = [],
  expectedSessions = 1
): void {
  const errors = [
    ...failures.map((failure) => `${failure.scope}: ${failure.message}`),
    ...summaries.flatMap((summary) => [
      ...summary.failures.map((failure) => `${failure.scope}: ${failure.message}`),
      ...summary.records.flatMap(recordErrors),
      ...summary.assertionFailures.map((failure) => `turn ${failure.turnIndex}: ${failure.detail}`),
      ...(summary.turnCount !== summary.expectedTurnCount || summary.turnCount === 0
        ? [`Incomplete session: ${summary.turnCount}/${summary.expectedTurnCount} turns`]
        : []),
    ]),
    ...(summaries.length !== expectedSessions || expectedSessions === 0
      ? [`Incomplete run: ${summaries.length}/${expectedSessions} sessions`]
      : []),
  ];
  if (errors.length === 0) return;
  for (const error of errors) console.error(`[harness] ${error}`);
  const code = detectRateLimit(errors) ? 2 : 1;
  // A later successful job must never clear an earlier failure.
  process.exitCode = process.exitCode === 2 ? 2 : code;
}

// ─── Eval mode — fan out N parallel sessions, diff models ────────────

interface SessionSummary {
  sessionId: string;
  playerId: string;
  modelOverride?: string;
  turnCount: number;
  expectedTurnCount: number;
  failures: RunFailure[];
  assertionFailures: AssertionFailure[];
  totalDurationMs: number;
  totalTokensIn: number;
  totalTokensOut: number;
  totalCost: number;
  errorCount: number;
  toolCallCounts: Record<string, number>;
  autoRespondCounts: Record<string, number>;
  /**
   * cc-2.18 lock-in telemetry. Counts derived from `toolCalls`:
   * which skills were loaded by name, which subagent personas were
   * dispatched, and which tools were denied by their canUseTool gate
   * (with reason). Useful for "is the model actually using the
   * skill index?" / "did the gates fire when expected?" eval
   * questions across scenarios.
   */
  skillLoadCounts: Record<string, number>;
  subagentDispatchCounts: Record<string, number>;
  toolDenialCounts: Record<string, number>;
  /**
   * Outcome distribution for mechanical resolutions (roll_test +
   * attack). Lets us watch the partial/failure rate per scenario —
   * regressions in narration quality often correlate with a flat
   * outcome curve (the model never gets nudged toward GM moves).
   */
  outcomeDistribution: Record<string, number>;
  records: TurnRecord[];
}

function summarizeSession(s: {
  sessionId: string;
  playerId: string;
  modelOverride?: string;
  records: TurnRecord[];
  expectedTurnCount?: number;
  failures?: RunFailure[];
  assertionFailures?: AssertionFailure[];
}): SessionSummary {
  const toolCallCounts: Record<string, number> = {};
  const autoRespondCounts: Record<string, number> = {};
  const skillLoadCounts: Record<string, number> = {};
  const subagentDispatchCounts: Record<string, number> = {};
  const toolDenialCounts: Record<string, number> = {};
  const outcomeDistribution: Record<string, number> = {};
  let totalDurationMs = 0;
  let totalTokensIn = 0;
  let totalTokensOut = 0;
  let totalCost = 0;
  let errorCount = s.failures?.length ?? 0;
  for (const r of s.records) {
    totalDurationMs += r.durationMs;
    totalTokensIn += r.trace?.tokensIn ?? 0;
    totalTokensOut += r.trace?.tokensOut ?? 0;
    totalCost += r.trace?.totalCost ?? 0;
    errorCount += recordErrors(r).length;
    for (const tc of r.toolCalls) {
      toolCallCounts[tc.name] = (toolCallCounts[tc.name] ?? 0) + 1;

      // cc-2.18 telemetry — derive from input/output payload shapes.
      // We're loose with types here: tool payloads cross a JSON
      // boundary so they're `unknown`; safe to read with optional
      // chaining + nullish coalescing into "(unknown)" buckets.
      const input = (tc.input ?? {}) as Record<string, unknown>;
      const output = (tc.output ?? {}) as Record<string, unknown>;

      if (tc.name === "load_skill") {
        const skillName = typeof input.name === "string" ? input.name : "(unknown)";
        skillLoadCounts[skillName] = (skillLoadCounts[skillName] ?? 0) + 1;
      }

      if (tc.name === "dispatch_subagent") {
        const persona = typeof input.persona === "string" ? input.persona : "(unknown)";
        subagentDispatchCounts[persona] = (subagentDispatchCounts[persona] ?? 0) + 1;
      }

      // canUseTool denials surface as `{ status: "denied", reason }`
      // in the tool result. The handler never ran, so keep the count
      // separate from successful tool calls.
      if (output.status === "denied") {
        toolDenialCounts[tc.name] = (toolDenialCounts[tc.name] ?? 0) + 1;
      }

      // Five-tier outcome distribution from mechanical resolutions.
      // attack uses the same outcome shape as roll_test (see
      // packages/engine/src/resolution/combat.ts). Skip calls without
      // a real `output.outcome` — denials, errors, or call shapes
      // with no resolution shouldn't pollute the distribution (and
      // would force the cumulative outcomes row to print at the end
      // of regression even when nothing mechanical happened).
      if (
        (tc.name === "roll_test" || tc.name === "attack") &&
        typeof output.outcome === "string" &&
        output.outcome.length > 0
      ) {
        outcomeDistribution[output.outcome] = (outcomeDistribution[output.outcome] ?? 0) + 1;
      }
    }
    for (const ar of r.autoResponded) {
      autoRespondCounts[ar.toolName] = (autoRespondCounts[ar.toolName] ?? 0) + 1;
    }
  }
  return {
    sessionId: s.sessionId,
    playerId: s.playerId,
    modelOverride: s.modelOverride,
    turnCount: s.records.length,
    expectedTurnCount: s.expectedTurnCount ?? s.records.length,
    failures: s.failures ?? [],
    assertionFailures: s.assertionFailures ?? [],
    totalDurationMs,
    totalTokensIn,
    totalTokensOut,
    totalCost,
    errorCount,
    toolCallCounts,
    autoRespondCounts,
    skillLoadCounts,
    subagentDispatchCounts,
    toolDenialCounts,
    outcomeDistribution,
    records: s.records,
  };
}

async function createEvalSession(
  worldPackId: string,
  label: string,
  opts: { archetypeId?: string; pcName?: string } = {}
): Promise<{
  sessionId: string;
  playerId: string;
  archetypeId: string;
}> {
  const sessionId = (globalThis.crypto as Crypto).randomUUID();
  const sRes = await fetch(`${BASE}/api/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, name: label, worldPackId }),
    signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
  });
  if (!sRes.ok) {
    const t = await sRes.text().catch(() => "");
    throw new Error(`session create failed: ${sRes.status} ${t.slice(0, 200)}`);
  }
  // Default to `archetype:scrap-knight` for backwards-compat with the
  // existing eval/regression callers, but accept an explicit override
  // from autoplay (which targets arbitrary world packs and can't
  // assume scrap-knight exists).
  const archetypeId = opts.archetypeId ?? "archetype:scrap-knight";
  const pcName = opts.pcName ?? "Tester";
  const cRes = await fetch(`${BASE}/api/sessions/${sessionId}/characters`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: pcName,
      archetypeId,
      isPlayer: true,
    }),
    signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
  });
  if (!cRes.ok) {
    const t = await cRes.text().catch(() => "");
    throw new Error(`character create failed: ${cRes.status} ${t.slice(0, 200)}`);
  }
  const { characterId } = (await cRes.json()) as { characterId: string };
  return { sessionId, playerId: characterId, archetypeId };
}

/**
 * Per-turn assertion shape — keyed by 1-based turn index inside a
 * scenario file's `asserts` map. Evaluated after the turn streams to
 * completion. Failures don't abort the run; they're tallied into the
 * session summary so regression mode can report a single `asserts`
 * column alongside the other quality signals.
 */
interface TurnAssertions {
  description?: string;
  /** Tool names that must NOT appear in this turn's tool calls. */
  toolCallsMustNotInclude?: string[];
  /** Tool names that must appear at least once in this turn's tool calls. */
  toolCallsMustInclude?: string[];
  /** dispatch_subagent must be invoked with each of these personas. */
  dispatchPersonas?: string[];
  /**
   * Dot-path checks against the session state fetched via GET
   * /api/sessions/<id> after the turn streams. `present` checks
   * the path resolves to a non-null/undefined value; `equals`
   * checks strict equality.
   */
  sessionStateAfter?: Record<string, { present?: boolean; equals?: unknown }>;
}

interface ScenarioFileShape {
  messages: string[];
  asserts?: Record<string, TurnAssertions>;
}

interface AssertionFailure {
  turnIndex: number;
  rule: string;
  detail: string;
}

/**
 * Read a scenario JSON. Backward compatible: a plain string array is
 * treated as `{ messages: [...] }` with no asserts. The richer object
 * form carries optional per-turn assertions.
 */
function parseScenarioFile(raw: string, filename: string): ScenarioFileShape {
  const parsed = JSON.parse(raw);
  const scenario = Array.isArray(parsed) ? { messages: parsed } : parsed;
  if (
    !scenario ||
    !Array.isArray(scenario.messages) ||
    scenario.messages.length === 0 ||
    scenario.messages.some((message: unknown) => typeof message !== "string" || !message.trim())
  ) {
    throw new Error(
      `${filename}: scenario must contain a nonempty array of nonblank string messages`
    );
  }
  if (scenario.asserts !== undefined) {
    if (
      !scenario.asserts ||
      typeof scenario.asserts !== "object" ||
      Array.isArray(scenario.asserts)
    ) {
      throw new Error(`${filename}: asserts must be an object keyed by turn number`);
    }
    for (const [turn, assertion] of Object.entries(scenario.asserts)) {
      const n = Number(turn);
      if (
        !Number.isSafeInteger(n) ||
        n < 1 ||
        n > scenario.messages.length ||
        String(n) !== turn ||
        !assertion ||
        typeof assertion !== "object" ||
        Array.isArray(assertion)
      ) {
        throw new Error(`${filename}: invalid assertion for turn ${turn}`);
      }
      const rules = assertion as Record<string, unknown>;
      for (const [rule, value] of Object.entries(rules)) {
        if (
          ["toolCallsMustNotInclude", "toolCallsMustInclude", "dispatchPersonas"].includes(rule)
        ) {
          if (
            !Array.isArray(value) ||
            value.some((item) => typeof item !== "string" || !item.trim())
          ) {
            throw new Error(`${filename}: ${rule} must be an array of tool/persona names`);
          }
        } else if (rule === "description") {
          if (typeof value !== "string")
            throw new Error(`${filename}: description must be a string`);
        } else if (rule === "sessionStateAfter") {
          if (!value || typeof value !== "object" || Array.isArray(value)) {
            throw new Error(`${filename}: sessionStateAfter must be an object`);
          }
          for (const [path, check] of Object.entries(value)) {
            if (
              !path ||
              !check ||
              typeof check !== "object" ||
              Array.isArray(check) ||
              Object.keys(check).length === 0 ||
              Object.keys(check).some((key) => key !== "present" && key !== "equals") ||
              ("present" in check && typeof check.present !== "boolean")
            ) {
              throw new Error(`${filename}: invalid sessionStateAfter check at ${path}`);
            }
          }
        } else {
          throw new Error(`${filename}: unknown assertion rule ${rule}`);
        }
      }
    }
  }
  return scenario as ScenarioFileShape;
}

/** Read a nested value by dot path. Treats unknown / missing as `undefined`. */
function readPath(obj: unknown, path: string): unknown {
  const parts = path.split(".");
  let cur: unknown = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

/**
 * Evaluate a single turn's assertions against the recorded turn and
 * a freshly-fetched session snapshot. Returns the list of failing
 * rules (empty list = all asserts pass).
 */
async function evaluateTurnAssertions(opts: {
  turnIndex: number;
  asserts: TurnAssertions;
  record: TurnRecord;
  sessionId: string;
  cookie: string;
}): Promise<AssertionFailure[]> {
  const { turnIndex, asserts, record } = opts;
  const failures: AssertionFailure[] = [];
  const calledNames = record.toolCalls.map((c) => c.name);

  if (asserts.toolCallsMustNotInclude) {
    for (const banned of asserts.toolCallsMustNotInclude) {
      if (calledNames.includes(banned)) {
        failures.push({
          turnIndex,
          rule: "toolCallsMustNotInclude",
          detail: `tool '${banned}' was called but the scenario forbids it on turn ${turnIndex}`,
        });
      }
    }
  }
  if (asserts.toolCallsMustInclude) {
    for (const required of asserts.toolCallsMustInclude) {
      if (!calledNames.includes(required)) {
        failures.push({
          turnIndex,
          rule: "toolCallsMustInclude",
          detail: `tool '${required}' was expected but not called on turn ${turnIndex}`,
        });
      }
    }
  }
  if (asserts.dispatchPersonas) {
    const dispatchedPersonas = record.toolCalls
      .filter((c) => c.name === "dispatch_subagent")
      .map((c) => {
        const input = c.input as { persona?: string } | undefined;
        return input?.persona;
      })
      .filter((p): p is string => typeof p === "string");
    for (const persona of asserts.dispatchPersonas) {
      if (!dispatchedPersonas.includes(persona)) {
        failures.push({
          turnIndex,
          rule: "dispatchPersonas",
          detail: `dispatch_subagent({persona:'${persona}'}) expected but not invoked on turn ${turnIndex} (saw: ${dispatchedPersonas.join(", ") || "none"})`,
        });
      }
    }
  }

  if (asserts.sessionStateAfter) {
    let sessionState: unknown = null;
    try {
      const res = await fetch(`${BASE}/api/sessions/${opts.sessionId}`, {
        headers: { Cookie: opts.cookie },
        signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
      });
      if (res.ok) {
        const data = (await res.json()) as { session?: unknown };
        sessionState = data.session ?? data;
      } else {
        failures.push({
          turnIndex,
          rule: "sessionStateAfter",
          detail: `GET /api/sessions/${opts.sessionId} returned ${res.status}; cannot evaluate sessionStateAfter`,
        });
      }
    } catch (err) {
      failures.push({
        turnIndex,
        rule: "sessionStateAfter",
        detail: `session fetch failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
    if (sessionState) {
      for (const [path, check] of Object.entries(asserts.sessionStateAfter)) {
        const value = readPath(sessionState, path);
        if (check.present === true && value == null) {
          failures.push({
            turnIndex,
            rule: "sessionStateAfter.present",
            detail: `expected '${path}' to be present on session; got ${value === undefined ? "undefined" : "null"}`,
          });
        }
        if (Object.prototype.hasOwnProperty.call(check, "equals") && value !== check.equals) {
          failures.push({
            turnIndex,
            rule: "sessionStateAfter.equals",
            detail: `expected '${path}' === ${JSON.stringify(check.equals)}; got ${JSON.stringify(value)}`,
          });
        }
      }
    }
  }

  return failures;
}

async function runOneEvalSession(
  worldPackId: string,
  scriptMessages: string[],
  modelOverride: string | undefined,
  parsed: ParsedArgs,
  label: string,
  asserts?: Record<string, TurnAssertions>
): Promise<SessionSummary> {
  const { sessionId, playerId } = await createEvalSession(worldPackId, label);
  console.log(`[eval ${label}] session=${sessionId} model=${modelOverride ?? "(default)"}`);
  const shared = sessionOptsFrom(parsed);
  const session = new ChatSession(sessionId, playerId, {
    ...shared,
    // One generator per job, derived from its label — see `deriveSeed`.
    randomSeed:
      shared.randomSeed === null || shared.randomSeed === undefined
        ? null
        : deriveSeed(shared.randomSeed, label),
    worldPackId,
  });
  const records: TurnRecord[] = [];
  const assertionFailures: AssertionFailure[] = [];
  const failures: RunFailure[] = [];
  for (let i = 0; i < scriptMessages.length; i++) {
    try {
      const result = await session.turn(scriptMessages[i], { modelOverride });
      records.push(result.record);
      console.log(
        `[eval ${label}] turn ${i + 1}/${scriptMessages.length} ok · ${result.durationMs}ms · ${result.toolCalls.length} tools · ${result.autoResponded.length} auto`
      );
      if (detectRateLimit(recordErrors(result.record))) break;

      // Per-turn assertions, if any. Failures don't break the run —
      // they're tallied and reported once per scenario alongside
      // the other quality signals.
      const turnAsserts = asserts?.[String(i + 1)];
      if (turnAsserts) {
        const cookie = await mintSessionCookie(sessionId, playerId);
        const failed = await evaluateTurnAssertions({
          turnIndex: i + 1,
          asserts: turnAsserts,
          record: result.record,
          sessionId,
          cookie,
        });
        assertionFailures.push(...failed);
        if (failed.length > 0) {
          console.warn(`[eval ${label}] turn ${i + 1} assertion failures (${failed.length}):`);
          for (const f of failed) {
            console.warn(`  - [${f.rule}] ${f.detail}`);
          }
        }
      }
    } catch (err) {
      failures.push(runFailure(`turn ${i + 1}`, err));
      console.warn(
        `[eval ${label}] turn ${i + 1} failed: ${err instanceof Error ? err.message : err}`
      );
      break;
    }
  }
  return summarizeSession({
    sessionId,
    playerId,
    modelOverride,
    records,
    expectedTurnCount: scriptMessages.length,
    failures,
    assertionFailures,
  });
}

export async function runEval(args: string[]): Promise<void> {
  const parsed = parseArgs(args);
  const [worldPackId, scriptPath] = parsed.positional;
  if (!worldPackId || !scriptPath) {
    console.error(
      "Usage: eval <worldPackId> <script.json> [--models a,b,c] [--repeat N] [--concurrency K] [--auto-tool ...] [--out-dir <dir>]"
    );
    process.exit(1);
  }
  const evalScenario = parseScenarioFile(readFileSync(scriptPath, "utf8"), scriptPath);
  const messages = evalScenario.messages;

  const models = parsed.models ?? [parsed.modelOverride ?? ""];
  const repeat = Math.max(1, parsed.repeat ?? 1);
  const concurrency = Math.max(1, parsed.concurrency ?? 2);

  // Build the work list (one entry per session to run)
  type Job = { model: string | undefined; rep: number; label: string };
  const jobs: Job[] = [];
  for (const m of models) {
    for (let r = 0; r < repeat; r++) {
      const modelStr = m || "default";
      const label = repeat > 1 ? `${modelStr}#${r + 1}` : modelStr;
      jobs.push({ model: m || undefined, rep: r + 1, label });
    }
  }

  console.log(
    `[eval] ${jobs.length} sessions across ${models.length} model(s), concurrency=${concurrency}`
  );

  // Simple concurrency-capped runner.
  const results: SessionSummary[] = [];
  const failures: RunFailure[] = [];
  let next = 0;
  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= jobs.length) return;
      const j = jobs[i];
      try {
        const summary = await runOneEvalSession(
          worldPackId,
          messages,
          j.model,
          parsed,
          j.label,
          evalScenario.asserts
        );
        results.push(summary);
      } catch (err) {
        failures.push(runFailure(j.label, err));
        console.warn(
          `[eval ${j.label}] fatal: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  reportOutcome(results, failures, jobs.length);

  // Summary table
  console.log(`\n══════ Eval Summary (${results.length} sessions) ══════`);
  const header = [
    "model",
    "turns",
    "duration",
    "tokens",
    "cost",
    "errors",
    "tools",
    "auto",
    "skills",
    "dispatches",
    "denials",
    "outcomes",
  ];
  console.log(header.join("\t"));
  for (const r of results) {
    const tools = Object.entries(r.toolCallCounts)
      .map(([n, c]) => `${n}:${c}`)
      .join(",");
    const auto = Object.entries(r.autoRespondCounts)
      .map(([n, c]) => `${n}:${c}`)
      .join(",");
    const skills = Object.entries(r.skillLoadCounts)
      .map(([n, c]) => `${n}:${c}`)
      .join(",");
    const dispatches = Object.entries(r.subagentDispatchCounts)
      .map(([n, c]) => `${n}:${c}`)
      .join(",");
    const denials = Object.entries(r.toolDenialCounts)
      .map(([n, c]) => `${n}:${c}`)
      .join(",");
    const outcomes = Object.entries(r.outcomeDistribution)
      .map(([n, c]) => `${n}:${c}`)
      .join(",");
    console.log(
      [
        r.modelOverride ?? "default",
        r.turnCount,
        `${r.totalDurationMs}ms`,
        `${r.totalTokensIn}/${r.totalTokensOut}`,
        r.totalCost.toFixed(4),
        r.errorCount,
        tools || "-",
        auto || "-",
        skills || "-",
        dispatches || "-",
        denials || "-",
        outcomes || "-",
      ].join("\t")
    );
  }

  if (parsed.outDir) {
    mkdirSync(parsed.outDir, { recursive: true });
    const evalFilename = `eval-${Date.now()}.json`;
    writeFileSync(
      join(parsed.outDir, evalFilename),
      JSON.stringify(
        { worldPackId, script: scriptPath, expectedSessions: jobs.length, failures, results },
        null,
        2
      ) + "\n"
    );
    console.log(`\n[harness] eval record → ${parsed.outDir}/${evalFilename}`);
  }
}

// ─── Regression mode — run every scenario JSON in a directory ──────

interface ScenarioRun {
  scenario: string;
  scenarioPath: string;
  summary: SessionSummary;
}

interface MetaLeak {
  turnNumber: number | string;
  pattern: string;
  match: string;
}

const META_LEAK_PATTERNS: Array<[RegExp, string]> = [
  [/\bDC\s*\d+/g, "DC number"],
  [/\bd20\b/gi, "d20 reference"],
  [/\brolled\s+(?:a\s+)?\d+/gi, "rolled N"],
  [/\+\d+\s+(?:to|from|modifier|on)\b/g, "+N modifier"],
  [/\bnatural\s+\d+/gi, "natural N"],
];

function scanMetaLeaks(records: TurnRecord[]): MetaLeak[] {
  const leaks: MetaLeak[] = [];
  for (const r of records) {
    const text = r.assistantText ?? "";
    for (const [pat, label] of META_LEAK_PATTERNS) {
      for (const m of text.matchAll(pat)) {
        leaks.push({ turnNumber: r.turnNumber, pattern: label, match: m[0] });
      }
    }
  }
  return leaks;
}

/**
 * Runs every `*.json` scenario file in a directory against a fresh
 * session per scenario, then prints a per-scenario summary + an
 * aggregate at the bottom. The unit of work is a scenario, not a
 * model — for cross-model comparison, use `eval`.
 *
 * Why a separate command from `eval`: `eval` fans one script across
 * many models. `regression` does the dual: many scripts on one
 * model. The two are useful for different things — eval for prompt /
 * model selection, regression for "did this engine change break
 * anything across the surface."
 */
export async function runRegression(args: string[]): Promise<void> {
  const parsed = parseArgs(args);
  const [worldPackId, scenariosDirArg] = parsed.positional;
  if (!worldPackId) {
    console.error(
      "Usage: regression <worldPackId> [scenariosDir] [--model <id>] [--out-dir <dir>] [--auto-tool ...]"
    );
    console.error("  scenariosDir defaults to scripts/scenarios/");
    process.exit(1);
  }
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = dirname(__filename);
  const scenariosDir = scenariosDirArg ?? join(__dirname, "scenarios");

  // Discover scenarios — every .json file in the directory, sorted by
  // filename so output is reproducible across machines.
  let entries: string[];
  try {
    entries = readdirSync(scenariosDir).filter((f) => f.endsWith(".json"));
  } catch (err) {
    console.error(
      `[regression] cannot read scenarios dir ${scenariosDir}: ${err instanceof Error ? err.message : err}`
    );
    process.exit(1);
  }
  entries.sort();
  if (entries.length === 0) {
    console.error(`[regression] no .json scenarios found in ${scenariosDir}`);
    process.exit(1);
  }

  console.log(
    `[regression] running ${entries.length} scenario(s) from ${scenariosDir}\n` +
      `             worldPackId=${worldPackId} model=${parsed.modelOverride ?? "(default)"}\n`
  );

  const runs: ScenarioRun[] = [];
  const failures: RunFailure[] = [];

  for (const entry of entries) {
    const scenarioPath = join(scenariosDir, entry);
    const scenarioName = entry.replace(/\.json$/, "");
    let scenario: ScenarioFileShape;
    try {
      if (!statSync(scenarioPath).isFile()) throw new Error("Scenario is not a file");
      scenario = parseScenarioFile(readFileSync(scenarioPath, "utf8"), entry);
    } catch (err) {
      failures.push(runFailure(entry, err));
      console.warn(
        `[regression] skipping ${entry}: ${err instanceof Error ? err.message : String(err)}`
      );
      continue;
    }

    console.log(`──── ${scenarioName} (${scenario.messages.length} turns) ────`);
    let summary: SessionSummary;
    try {
      summary = await runOneEvalSession(
        worldPackId,
        scenario.messages,
        parsed.modelOverride,
        parsed,
        scenarioName,
        scenario.asserts
      );
    } catch (err) {
      failures.push(runFailure(scenarioName, err));
      console.warn(
        `[regression ${scenarioName}] session failed: ${err instanceof Error ? err.message : err}`
      );
      continue;
    }

    runs.push({ scenario: scenarioName, scenarioPath, summary });

    // Detect rate-limit on this scenario so we can stop the loop —
    // continuing only burns through more tokens producing partial
    // output once the per-key cap is exhausted.
    if (
      detectRateLimit([
        ...summary.records.flatMap(recordErrors),
        ...summary.failures.map((failure) => failure.message),
      ])
    ) {
      console.warn(`[regression] rate limit detected in ${scenarioName} — stopping scenario loop`);
      break;
    }
  }

  // ── Per-scenario table
  console.log(`\n══════ Regression Summary (${runs.length} scenarios) ══════`);
  const header = [
    "scenario",
    "turns",
    "dur(s)",
    "in",
    "out",
    "$cost",
    "errors",
    "leaks",
    "skills",
    "dispatches",
    "denials",
    "asserts",
  ];
  console.log(header.join("\t"));
  console.log("-".repeat(80));
  let aggTurns = 0;
  let aggDurMs = 0;
  let aggIn = 0;
  let aggOut = 0;
  let aggCost = 0;
  let aggErrors = 0;
  let aggLeaks = 0;
  let aggSkillLoads = 0;
  let aggDispatches = 0;
  let aggDenials = 0;
  let aggAssertFailures = 0;
  // Cumulative outcome distribution across scenarios — printed as a
  // single row at the bottom so we can spot if regression scenarios
  // collectively never produce partials/failures (a hint that
  // position/effect is being miscalibrated by the model).
  const aggOutcomes: Record<string, number> = {};
  for (const r of runs) {
    const leaks = scanMetaLeaks(r.summary.records).length;
    const skillLoads = Object.values(r.summary.skillLoadCounts).reduce((a, b) => a + b, 0);
    const dispatches = Object.values(r.summary.subagentDispatchCounts).reduce((a, b) => a + b, 0);
    const denials = Object.values(r.summary.toolDenialCounts).reduce((a, b) => a + b, 0);
    const assertFailures = r.summary.assertionFailures.length;
    aggTurns += r.summary.turnCount;
    aggDurMs += r.summary.totalDurationMs;
    aggIn += r.summary.totalTokensIn;
    aggOut += r.summary.totalTokensOut;
    aggCost += r.summary.totalCost;
    aggErrors += r.summary.errorCount;
    aggLeaks += leaks;
    aggSkillLoads += skillLoads;
    aggDispatches += dispatches;
    aggDenials += denials;
    aggAssertFailures += assertFailures;
    for (const [k, v] of Object.entries(r.summary.outcomeDistribution)) {
      aggOutcomes[k] = (aggOutcomes[k] ?? 0) + v;
    }
    console.log(
      [
        r.scenario,
        r.summary.turnCount,
        (r.summary.totalDurationMs / 1000).toFixed(1),
        r.summary.totalTokensIn,
        r.summary.totalTokensOut,
        `$${r.summary.totalCost.toFixed(4)}`,
        r.summary.errorCount,
        leaks,
        skillLoads,
        dispatches,
        denials,
        assertFailures,
      ].join("\t")
    );
  }
  console.log("-".repeat(80));
  console.log(
    [
      "TOTAL",
      aggTurns,
      (aggDurMs / 1000).toFixed(1),
      aggIn,
      aggOut,
      `$${aggCost.toFixed(4)}`,
      aggErrors,
      aggLeaks,
      aggSkillLoads,
      aggDispatches,
      aggDenials,
      aggAssertFailures,
    ].join("\t")
  );

  // Cumulative outcome breakdown — only print if any mechanical
  // resolutions ran. Dialogue-only scenarios produce nothing here,
  // and a zero row would just be noise.
  if (Object.keys(aggOutcomes).length > 0) {
    const outcomeStr = Object.entries(aggOutcomes)
      .map(([k, v]) => `${k}:${v}`)
      .join("  ");
    console.log(`outcomes: ${outcomeStr}`);
  }

  // Persist per-scenario records + a top-level regression summary.
  if (parsed.outDir) {
    mkdirSync(parsed.outDir, { recursive: true });
    for (const r of runs) {
      writeFileSync(
        join(parsed.outDir, `${r.scenario}.session.json`),
        JSON.stringify(r.summary, null, 2) + "\n"
      );
    }
    const regressionFilename = `regression-${Date.now()}.json`;
    writeFileSync(
      join(parsed.outDir, regressionFilename),
      JSON.stringify(
        {
          worldPackId,
          scenariosDir,
          expectedScenarios: entries.length,
          failures,
          model: parsed.modelOverride ?? null,
          runs: runs.map((r) => ({
            scenario: r.scenario,
            turnCount: r.summary.turnCount,
            expectedTurnCount: r.summary.expectedTurnCount,
            failures: r.summary.failures,
            assertionFailures: r.summary.assertionFailures,
            totalDurationMs: r.summary.totalDurationMs,
            totalTokensIn: r.summary.totalTokensIn,
            totalTokensOut: r.summary.totalTokensOut,
            totalCost: r.summary.totalCost,
            errorCount: r.summary.errorCount,
            metaLeaks: scanMetaLeaks(r.summary.records).length,
            skillLoadCounts: r.summary.skillLoadCounts,
            subagentDispatchCounts: r.summary.subagentDispatchCounts,
            toolDenialCounts: r.summary.toolDenialCounts,
            outcomeDistribution: r.summary.outcomeDistribution,
          })),
          aggregates: {
            turnCount: aggTurns,
            totalDurationMs: aggDurMs,
            totalTokensIn: aggIn,
            totalTokensOut: aggOut,
            totalCost: aggCost,
            errorCount: aggErrors,
            metaLeaks: aggLeaks,
            skillLoads: aggSkillLoads,
            subagentDispatches: aggDispatches,
            toolDenials: aggDenials,
            outcomeDistribution: aggOutcomes,
          },
        },
        null,
        2
      ) + "\n"
    );
    console.log(`\n[regression] summary → ${parsed.outDir}/${regressionFilename}`);
  }

  reportOutcome(
    runs.map((run) => run.summary),
    failures,
    entries.length
  );
  if (aggLeaks > 0 && !process.exitCode) process.exitCode = 1;
}

/**
 * Autoplay — drive a long-form session where an LLM "player agent"
 * (the `ai-player` role) decides every player turn. Mirrors solo-mode
 * play exactly: the GM's `/api/chat` route is unchanged, the
 * deterministic `onSessionStart` hook still fires (we send the
 * `startContext` envelope on turn 1), and the player agent's
 * utterances flow back as fresh user messages.
 *
 * The player agent runs server-side via POST /api/player-agent/decide
 * so the harness stays dependency-light and the agent gets the same
 * provider / credential / gateway routing the GM does.
 *
 * Stops on:
 *   - reaching --turns cap (default 12)
 *   - a streamed GM error or rate-limit
 *   - the player agent returning an empty utterance
 */
export async function runAutoplay(args: string[]): Promise<void> {
  const parsed = parseArgs(args);
  const [worldPackId] = parsed.positional;
  if (!worldPackId) {
    console.error(
      "Usage: autoplay <worldPackId> [--turns N] [--archetype <archetype:id>] [--pc-name <name>] [--model <gmModelId>] [--player-model <fastModelId>] [--out-dir <dir>] [--auto-tool ...]"
    );
    process.exit(1);
  }
  // All autoplay-specific flags come from the shared parseArgs
  // surface — keeps CLI parsing consistent with the other modes
  // (eval / regression / script) and validates --turns at parse time.
  const turns = parsed.turns ?? 12;
  const playerModelOverride = parsed.playerModelOverride;
  const pcName = parsed.pcName ?? "Tester";

  // Autoplay targets arbitrary world packs, so we can't fall back to
  // the eval-suite's `archetype:scrap-knight` default — most packs
  // don't ship that archetype and character creation would fail.
  // Resolve a valid id by GET-ing the pack and picking the first
  // archetype it actually declares (sorted for determinism). The
  // --archetype CLI flag still wins when set.
  let resolvedArchetype = parsed.archetypeId;
  if (!resolvedArchetype) {
    try {
      const packRes = await fetch(`${BASE}/api/worlds/${encodeURIComponent(worldPackId)}`, {
        signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
      });
      if (packRes.ok) {
        const pack = (await packRes.json()) as { archetypes?: Record<string, unknown> };
        const ids = Object.keys(pack.archetypes ?? {}).sort();
        if (ids.length > 0) {
          resolvedArchetype = ids[0];
          console.log(
            `[autoplay] auto-resolved archetype=${resolvedArchetype} (first of ${ids.length} declared by ${worldPackId})`
          );
        } else {
          throw new Error(
            `world pack '${worldPackId}' declares no archetypes; pass --archetype <id> explicitly`
          );
        }
      } else {
        throw new Error(
          `GET /api/worlds/${worldPackId} → ${packRes.status}; pass --archetype <id> explicitly`
        );
      }
    } catch (err) {
      console.error(
        `[autoplay] archetype auto-resolve failed: ${err instanceof Error ? err.message : String(err)}`
      );
      process.exit(1);
    }
  }

  const label = `autoplay-${Date.now().toString(36)}`;
  const { sessionId, playerId, archetypeId } = await createEvalSession(worldPackId, label, {
    archetypeId: resolvedArchetype,
    pcName,
  });
  console.log(
    `[autoplay] session=${sessionId} world=${worldPackId} pc=${pcName} (${archetypeId}) ` +
      `turns=${turns} gm=${parsed.modelOverride ?? "(default)"} ` +
      `player=${playerModelOverride ?? "(default)"}`
  );

  const session = new ChatSession(sessionId, playerId, {
    ...sessionOptsFrom(parsed),
    worldPackId,
  });

  // First turn is always the literal "Start my adventure." the UI
  // sends — this is what fires the deterministic `onSessionStart`
  // hook in the chat route. Don't let the player agent invent
  // something different here, or we'd test a different wire shape
  // than production.
  const playerHistory: Array<{ role: "user" | "assistant"; content: string }> = [];
  const records: TurnRecord[] = [];

  const firstUtterance = "Start my adventure.";
  console.log(`\n══════ Turn 1/${turns} — player: ${firstUtterance} ══════`);
  let result: TurnResult;
  try {
    result = await session.turn(firstUtterance, { modelOverride: parsed.modelOverride });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[autoplay] turn 1 failed: ${msg}`);
    // Distinguish rate-limit (infra unavailable → exit 2) from
    // general failure (exit 1) so CI can react appropriately. The
    // turn-1 path bypassed this earlier; only the loop body had it.
    process.exit(/rate limit/i.test(msg) ? 2 : 1);
  }
  records.push(result.record);
  console.log(
    `[autoplay] gm tools=${result.toolCalls.length} dur=${result.durationMs}ms ` +
      `text=${result.assistantText.length}ch`
  );
  // Turn-1 rate-limit can also surface inside `result.record.errors`
  // (stream errors) rather than as a thrown exception. Stop here
  // before the for-loop fires more requests — setting exitCode alone
  // wouldn't prevent the rest of the run from burning tokens against
  // an already-exhausted quota.
  if (result.record.errors.some((e) => /rate limit/i.test(e ?? ""))) {
    console.warn(`[autoplay] rate limit detected on turn 1 — stopping.`);
    process.exit(2);
  }

  for (let i = 2; i <= turns; i++) {
    const gmText = result.assistantText.trim();
    // Add the GM's narration to the player agent's view as a user
    // message (from the agent's perspective the GM is the "user").
    if (gmText.length === 0) {
      console.warn(
        `[autoplay] GM produced no visible text on turn ${i - 1}; ` +
          `player agent has nothing to react to — stopping.`
      );
      break;
    }
    playerHistory.push({ role: "user", content: gmText });

    // Ask the player agent for the next utterance.
    let utterance: string;
    try {
      const cookie = await mintSessionCookie(sessionId, playerId);
      const res = await fetch(`${BASE}/api/player-agent/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          pc: {
            name: pcName,
            // Strip the `archetype:` prefix for the prompt — the agent
            // sees its archetype as a class name ("mutant champion"),
            // not the storage id.
            archetype: archetypeId.replace(/^archetype:/, ""),
          },
          history: playerHistory.slice(0, -1), // history BEFORE this latest GM message
          gmNarration: gmText,
          worldPackId,
          ...(playerModelOverride ? { modelOverride: playerModelOverride } : {}),
        }),
        signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "<no body>");
        throw new Error(`POST /api/player-agent/decide → ${res.status}: ${body.slice(0, 200)}`);
      }
      const data = (await res.json()) as { utterance?: string };
      utterance = (data.utterance ?? "").trim();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[autoplay] player-agent failed on turn ${i}: ${msg}`);
      // Mid-run failure to talk to /api/player-agent/decide — surface
      // as a CI failure. The summary still prints below so the
      // operator can inspect what we got before the break.
      process.exitCode = /rate limit/i.test(msg) ? 2 : 1;
      break;
    }

    if (utterance.length === 0) {
      console.warn(`[autoplay] player agent returned empty utterance on turn ${i} — stopping.`);
      break;
    }
    playerHistory.push({ role: "assistant", content: utterance });

    console.log(`\n══════ Turn ${i}/${turns} — player: ${utterance} ══════`);
    try {
      result = await session.turn(utterance, { modelOverride: parsed.modelOverride });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[autoplay] GM turn ${i} failed: ${msg}`);
      // Mid-run /api/chat failure — same treatment as above.
      process.exitCode = /rate limit/i.test(msg) ? 2 : 1;
      break;
    }
    records.push(result.record);
    console.log(
      `[autoplay] gm tools=${result.toolCalls.length} dur=${result.durationMs}ms ` +
        `text=${result.assistantText.length}ch`
    );

    if (result.record.errors.some((e) => /rate limit/i.test(e ?? ""))) {
      console.warn(`[autoplay] rate limit hit on turn ${i} — stopping.`);
      // Surface a distinct exit code (mirrors runScript / runRegression)
      // so CI can tell "infra was unavailable" apart from "the run failed".
      process.exitCode = 2;
      break;
    }
  }

  // Persist if --out-dir given.
  const summary = summarizeSession({
    sessionId,
    playerId,
    modelOverride: parsed.modelOverride,
    records,
    expectedTurnCount: turns,
  });
  reportOutcome([summary]);
  if (parsed.outDir) {
    mkdirSync(parsed.outDir, { recursive: true });
    writeFileSync(
      join(parsed.outDir, `${label}.session.json`),
      JSON.stringify(summary, null, 2) + "\n"
    );
    console.log(`[autoplay] summary → ${parsed.outDir}/${label}.session.json`);
  }
  console.log(
    `\n[autoplay] complete. session=${sessionId} ` +
      `turns=${records.length}/${turns} ` +
      `tokens=${summary.totalTokensIn}/${summary.totalTokensOut} ` +
      `cost=$${summary.totalCost.toFixed(4)}`
  );
}

async function runTrace(sessionId: string): Promise<void> {
  const trace = await fetchTrace(sessionId);
  if (!trace) {
    console.log("(no trace found)");
    return;
  }
  console.log(`Trace: ${trace.url}`);
  if (trace.tokensIn != null || trace.tokensOut != null) {
    console.log(`Tokens: ${trace.tokensIn ?? "?"} in / ${trace.tokensOut ?? "?"} out`);
  }
  if (trace.latencyMs != null) console.log(`Latency: ${trace.latencyMs}ms`);
}

function printUsage(): void {
  console.error("Usage:");
  console.error('  pnpm tsx scripts/chat-harness.ts start <worldPackId> [--name "<name>"]');
  console.error(
    '  pnpm tsx scripts/chat-harness.ts turn <sessionId> <playerId> "<message>" [--model <id>] [--auto-tool first|random|skip] [--seed N] [--out-dir <dir>]'
  );
  console.error(
    "  pnpm tsx scripts/chat-harness.ts script <sessionId> <playerId> <script.json> [--model <id>] [--auto-tool ...] [--out-dir <dir>]"
  );
  console.error(
    "  pnpm tsx scripts/chat-harness.ts eval <worldPackId> <script.json> [--models a,b,c] [--repeat N] [--concurrency K] [--out-dir <dir>]"
  );
  console.error(
    "  pnpm tsx scripts/chat-harness.ts regression <worldPackId> [scenariosDir] [--model <id>] [--out-dir <dir>] [--auto-tool ...]"
  );
  console.error(
    "  pnpm tsx scripts/chat-harness.ts autoplay <worldPackId> [--turns N] [--archetype <archetype:id>] [--pc-name <name>] [--model <gmModelId>] [--player-model <fastModelId>] [--out-dir <dir>] [--auto-tool ...]"
  );
  console.error("  pnpm tsx scripts/chat-harness.ts trace <sessionId>");
}

async function main() {
  const [, , command, ...args] = process.argv;
  if (!command) {
    printUsage();
    process.exit(1);
  }

  switch (command) {
    case "start": {
      const worldPackId = args[0];
      const nameIdx = args.indexOf("--name");
      const name = nameIdx >= 0 ? args[nameIdx + 1] : "harness";
      if (!worldPackId) {
        console.error("Usage: start <worldPackId> [--name <name>]");
        process.exit(1);
      }
      await runStart(worldPackId, name);
      return;
    }
    case "turn":
      await runTurn(args);
      return;
    case "script":
      await runScript(args);
      return;
    case "eval":
      await runEval(args);
      return;
    case "regression":
      await runRegression(args);
      return;
    case "autoplay":
      await runAutoplay(args);
      return;
    case "trace": {
      const sessionId = args[0];
      if (!sessionId) {
        console.error("Usage: trace <sessionId>");
        process.exit(1);
      }
      await runTrace(sessionId);
      return;
    }
    default:
      console.error(`Unknown command: ${command}`);
      console.error('Usage: turn <sessionId> <playerId> "<message>" | trace <sessionId>');
      process.exit(1);
  }
}

if (isMain) {
  main().catch((err) => {
    console.error(`[harness] fatal: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
