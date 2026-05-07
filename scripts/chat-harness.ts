#!/usr/bin/env tsx
/**
 * Chat Harness — UI-faithful battle-test loop for /api/chat.
 *
 * Mirrors what `useChat` + `useGameChat` do in the SoloView:
 *   1. Loads prior messages from `/api/sessions/<id>/acts/active` so the
 *      model sees the full conversation, not just the latest turn.
 *   2. Folds the SSE stream into a real assistant `UIMessage` with
 *      `text` + `tool-<name>` parts (state, input, output) — not a
 *      lossy summary.
 *   3. Auto-responds to client-side interactive tools (showDialogue,
 *      requestPartyActions, showShop, requestCombatAction,
 *      requestConfirmation) using sensible defaults so multi-turn
 *      conversations don't deadlock waiting for player input.
 *   4. Persists the updated message array back to `/acts/active` after
 *      each turn so the next call resumes from the same state — same
 *      contract as the UI's debounced save effect.
 *
 * Run from repo root:
 *
 *   pnpm tsx scripts/chat-harness.ts start <worldPackId> [--name "<sessionName>"]
 *   pnpm tsx scripts/chat-harness.ts turn <sessionId> <playerId> "<message>" [--model <id>]
 *   pnpm tsx scripts/chat-harness.ts script <sessionId> <playerId> <script.json> [--model <id>]
 *   pnpm tsx scripts/chat-harness.ts trace <sessionId>
 *
 * Pre-reqs: `pnpm dev` running on localhost:3000 (override with
 * HARNESS_BASE_URL); apps/web/.env with Langfuse keys (already set for
 * proto-labs).
 */

/* global process, console */
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { readFileSync } from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = join(__dirname, "..");

try {
  process.loadEnvFile(join(REPO_ROOT, "apps/web/.env"));
} catch {
  console.warn("[harness] could not load apps/web/.env — Langfuse fetch may fail");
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

/**
 * Synthesize a plausible output for a paused interactive tool call so
 * the conversation can continue without manual intervention. The
 * battle-test mode picks the first option for each prompt — good enough
 * to drive long conversations and surface tool-call patterns. Override
 * with --auto-tool-strategy later if/when it matters.
 */
function defaultToolOutput(toolName: string, input: unknown): unknown {
  switch (toolName) {
    case "showDialogue": {
      const responses = (input as DialogueInput | null)?.responses;
      return { selectedResponse: responses?.[0] ?? "(no response)" };
    }
    case "showShop":
      return { action: "leave" };
    case "requestCombatAction":
      // The form payload is whatever the UI submits; keep it simple.
      return { action: "attack" };
    case "requestConfirmation":
      return true;
    case "requestPartyActions": {
      const prompts = (input as PartyActionsInput | null)?.playerPrompts ?? [];
      return {
        actions: prompts.map((p) => ({
          playerId: p.playerId,
          action: p.options?.[0]?.label ?? "wait",
        })),
      };
    }
    default:
      // Unknown interactive tool — return empty object so the stream resumes.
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

interface TurnResult {
  assistantText: string;
  toolCalls: Array<{ name: string; input: unknown; output?: unknown; error?: unknown }>;
  autoResponded: string[]; // tool names we synthesized outputs for
  durationMs: number;
  rawEventCount: number;
  errors: string[];
  messageCountBefore: number;
  messageCountAfter: number;
}

class ChatSession {
  private messages: UIMessage[] = [];
  private cookie: string | null = null;
  private historyLoaded = false;

  constructor(
    public readonly sessionId: string,
    public readonly playerId: string
  ) {}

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
        console.warn(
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
      console.warn(
        `[harness] /acts/active POST failed: ${res.status} ${res.statusText}\n${text.slice(0, 200)}`
      );
    }
  }

  /**
   * One full turn: append user message, send, fold the assistant
   * response into a UIMessage, auto-respond to any blocking interactive
   * tool, re-call /api/chat as needed, save, return summary.
   */
  async turn(message: string, opts: { modelOverride?: string } = {}): Promise<TurnResult> {
    await this.loadHistory();
    await this.ensureCookie();

    const t0 = Date.now();
    const before = this.messages.length;

    // Append user msg
    this.messages.push({
      id: `harness_user_${Math.random().toString(36).slice(2, 10)}`,
      role: "user",
      parts: [{ type: "text", text: message }],
    });

    let totalEventCount = 0;
    const errors: string[] = [];
    const autoResponded: string[] = [];

    // Drive the conversation forward, auto-responding to interactive tools
    // until the assistant lands on a "natural" stop (no more pending
    // interactive tool calls). Cap iterations so a model that loops
    // can't burn the harness forever.
    for (let iter = 0; iter < 5; iter++) {
      const { events, errors: turnErrors } = await this.streamOnce(opts);
      totalEventCount += events;
      errors.push(...turnErrors);

      // Did the just-appended assistant message end with a paused
      // interactive tool? If so, auto-respond and loop.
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
      const fakeOutput = defaultToolOutput(toolName, pending.input);
      pending.state = "output-available";
      pending.output = fakeOutput;
      autoResponded.push(toolName);
      // Loop will issue another /api/chat with the now-completed tool result.
    }

    // Persist back to the active act so the next turn picks up where we left off.
    await this.save();

    // Pull stats out of the latest assistant message
    const last = this.messages[this.messages.length - 1];
    const assistantText =
      last && last.role === "assistant"
        ? last.parts
            .filter((p): p is TextPart => p.type === "text")
            .map((p) => p.text)
            .join("")
            .trim()
        : "";
    const toolCalls =
      last && last.role === "assistant"
        ? last.parts
            .filter((p): p is ToolPart => p.type.startsWith("tool-"))
            .map((p) => ({
              name: p.type.slice(5),
              input: p.input,
              output: p.state === "output-available" ? p.output : undefined,
              error:
                p.state === "output-error" ? (p.errorText ?? "<unknown tool error>") : undefined,
            }))
        : [];

    return {
      assistantText,
      toolCalls,
      autoResponded,
      durationMs: Date.now() - t0,
      rawEventCount: totalEventCount,
      errors,
      messageCountBefore: before,
      messageCountAfter: this.messages.length,
    };
  }

  /**
   * One round-trip to /api/chat. Folds the SSE stream into a fresh
   * assistant UIMessage appended to `this.messages`. Returns event
   * count + any stream errors.
   */
  private async streamOnce(opts: {
    modelOverride?: string;
  }): Promise<{ events: number; errors: string[] }> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Cookie: this.cookie!,
    };
    if (opts.modelOverride) {
      headers["x-mythx-model-override"] = opts.modelOverride;
    }

    const response = await fetch(`${BASE}/api/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({ sessionId: this.sessionId, messages: this.messages }),
      signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
    });

    if (!response.ok || !response.body) {
      const text = await response.text().catch(() => "<no body>");
      throw new Error(
        `POST /api/chat failed: ${response.status} ${response.statusText}\n${text.slice(0, 500)}`
      );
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
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (payload === "[DONE]" || payload === "") continue;

        let event: AISDKChunk;
        try {
          event = JSON.parse(payload) as AISDKChunk;
        } catch {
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

    return { events, errors };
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

function printTurn(message: string, result: TurnResult, trace: TraceSummary | null) {
  console.log(`\n→ ${message}`);
  console.log(`\n─── GM ───`);
  console.log(result.assistantText || "(no text output)");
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

function parseTurnArgs(args: string[]): {
  positional: string[];
  modelOverride?: string;
} {
  let modelOverride: string | undefined;
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--model" && i + 1 < args.length) {
      modelOverride = args[i + 1];
      i += 1;
    } else {
      positional.push(args[i]);
    }
  }
  return { positional, modelOverride };
}

async function runTurn(args: string[]): Promise<void> {
  const { positional, modelOverride } = parseTurnArgs(args);
  const [sessionId, playerId, ...rest] = positional;
  if (!sessionId || !playerId || rest.length === 0) {
    console.error('Usage: turn <sessionId> <playerId> "<message>" [--model <id>]');
    process.exit(1);
  }
  const message = rest.join(" ").trim();
  if (modelOverride) console.log(`(model override: ${modelOverride})`);
  const session = new ChatSession(sessionId, playerId);
  const result = await session.turn(message, { modelOverride });
  await new Promise((r) => setTimeout(r, 1500)); // Langfuse batch flush
  const trace = await fetchTrace(sessionId);
  printTurn(message, result, trace);
}

async function runScript(args: string[]): Promise<void> {
  const { positional, modelOverride } = parseTurnArgs(args);
  const [sessionId, playerId, scriptPath] = positional;
  if (!sessionId || !playerId || !scriptPath) {
    console.error("Usage: script <sessionId> <playerId> <script.json> [--model <id>]");
    process.exit(1);
  }
  const raw = readFileSync(scriptPath, "utf8");
  const messages = JSON.parse(raw) as string[];
  if (!Array.isArray(messages)) throw new Error("script must be a JSON array of strings");
  if (modelOverride) console.log(`(model override: ${modelOverride})`);
  const session = new ChatSession(sessionId, playerId);
  for (let i = 0; i < messages.length; i++) {
    console.log(`\n══════ Turn ${i + 1}/${messages.length} ══════`);
    const result = await session.turn(messages[i], { modelOverride });
    await new Promise((r) => setTimeout(r, 1500));
    const trace = await fetchTrace(sessionId);
    printTurn(messages[i], result, trace);
  }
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

async function main() {
  const [, , command, ...args] = process.argv;
  if (!command) {
    console.error("Usage:");
    console.error('  pnpm tsx scripts/chat-harness.ts start <worldPackId> [--name "<name>"]');
    console.error(
      '  pnpm tsx scripts/chat-harness.ts turn <sessionId> <playerId> "<message>" [--model <id>]'
    );
    console.error(
      "  pnpm tsx scripts/chat-harness.ts script <sessionId> <playerId> <script.json> [--model <id>]"
    );
    console.error("  pnpm tsx scripts/chat-harness.ts trace <sessionId>");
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

main().catch((err) => {
  console.error(`[harness] fatal: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
