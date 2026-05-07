#!/usr/bin/env tsx
/**
 * Chat Harness — battle-test loop for /api/chat against localhost.
 *
 * Drives one turn programmatically (the same shape `useChat` would
 * send), buffers the SSE stream to completion, then pulls the
 * matching Langfuse trace so you can see what the agent did
 * end-to-end without round-tripping through the UI.
 *
 * Run from repo root:
 *
 *   pnpm tsx scripts/chat-harness.ts turn <sessionId> <playerId> "<message>"
 *   pnpm tsx scripts/chat-harness.ts trace <sessionId>
 *
 * Pre-reqs:
 *   - `pnpm dev` running on localhost:3000 (override with HARNESS_BASE_URL)
 *   - apps/web/.env with LANGFUSE_PUBLIC_KEY / LANGFUSE_SECRET_KEY /
 *     LANGFUSE_BASE_URL set (already configured for proto-labs)
 *   - sessionId of an existing session (create via the UI's
 *     /solo/new flow, or use any session with characters + worldPack
 *     already wired)
 *   - playerId of a player in that session. Quick lookup:
 *       sqlite3 apps/web/data/mythx.db "SELECT json_extract(state, \
 *         '\$.players') FROM sessions WHERE session_id = '<sid>';"
 *     The JSON object keys are the player IDs.
 *
 * Auth: `/api/chat` is gated by the `mythx-session` httpOnly cookie.
 * The harness mints one via POST `/api/sessions/<id>/token` per
 * invocation and threads the cookie through to the chat call.
 *
 * Notes:
 *   - Each `turn` invocation is a single user message. Multi-turn
 *     "battle" loops are intentionally out of scope for v1; the
 *     server-side session has its own act/message history that the
 *     agent reads, so the conversation context is preserved across
 *     calls without the harness threading it.
 *   - Errors during streaming surface inline; check the trace URL
 *     for the structured failure (Zod validation, missing tool, etc).
 */

import { join, dirname } from "path";
import { fileURLToPath } from "url";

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

// Network timeouts so the harness never hangs forever when the dev
// server stalls or Langfuse is slow. Both are overridable via env
// for local debug runs against a slow LLM.
const CHAT_TIMEOUT_MS = Number(process.env.HARNESS_CHAT_TIMEOUT_MS ?? 120_000);
const TRACE_TIMEOUT_MS = Number(process.env.HARNESS_TRACE_TIMEOUT_MS ?? 10_000);

interface ToolCall {
  name: string;
  args: unknown;
  result?: unknown;
  error?: unknown;
}

interface TurnSummary {
  text: string;
  toolCalls: ToolCall[];
  durationMs: number;
  rawEventCount: number;
  errors: string[];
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

/**
 * POST a single user message to /api/chat and consume the SSE stream
 * to completion. Returns a structured summary (final text + tool
 * calls + errors) instead of raw chunks.
 */
/**
 * Mint a `mythx-session` cookie via POST /api/sessions/<id>/token.
 * Returns the raw cookie string ready to forward via `Cookie:` header
 * on the subsequent /api/chat call. Throws if the session/player
 * doesn't exist or the server rejects the mint (404/500).
 */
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
  if (!setCookie) {
    throw new Error("Token route returned 200 but no Set-Cookie header");
  }
  // Extract just the `mythx-session=<value>` pair (drop attributes).
  // Set-Cookie often has commas inside Expires=...; can't naively split,
  // but we only need the first `name=value` portion before the first `;`.
  const firstAttr = setCookie.split(";")[0]?.trim();
  if (!firstAttr || !firstAttr.startsWith("mythx-session=")) {
    throw new Error(`Unexpected Set-Cookie shape: ${setCookie}`);
  }
  return firstAttr;
}

async function turn(
  sessionId: string,
  playerId: string,
  message: string,
  modelOverride?: string
): Promise<TurnSummary> {
  const t0 = Date.now();
  const messageId = `harness_${Math.random().toString(36).slice(2, 10)}`;

  // Mint a session cookie first — the chat route is gated by the
  // mythx-session middleware (apps/web/src/middleware.ts).
  const cookie = await mintSessionCookie(sessionId, playerId);

  const requestBody = {
    sessionId,
    messages: [
      {
        id: messageId,
        role: "user",
        parts: [{ type: "text", text: message }],
      },
    ],
  };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Cookie: cookie,
  };
  if (modelOverride) {
    // Dev-only override; the chat route ignores this in production.
    headers["x-mythx-model-override"] = modelOverride;
  }

  const response = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
  });

  if (!response.ok || !response.body) {
    const text = await response.text().catch(() => "<no body>");
    throw new Error(
      `POST /api/chat failed: ${response.status} ${response.statusText}\n${text.slice(0, 500)}`
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let textOutput = "";
  const toolCalls = new Map<string, ToolCall>();
  const errors: string[] = [];
  let eventCount = 0;

  while (true) {
    const { value, done } = await reader.read();

    // On stream end, flush whatever bytes the decoder has buffered
    // before breaking — without `decoder.decode()` (no args) any
    // trailing UTF-8 split or final-fragment data sits in the
    // decoder's internal state and is dropped, occasionally losing
    // the last SSE event.
    if (done) {
      buffer += decoder.decode();
    } else {
      buffer += decoder.decode(value, { stream: true });
    }

    // SSE lines are separated by \n; events are `data: <json>` lines.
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
      eventCount++;

      // AI SDK v6 stream chunk shapes — partial coverage of the ones
      // we care about. Anything else is ignored. See:
      // https://sdk.vercel.ai/docs/ai-sdk-ui/chatbot#stream-protocol
      switch (event.type) {
        case "text-delta":
          if (typeof event.delta === "string") textOutput += event.delta;
          else if (typeof event.text === "string") textOutput += event.text;
          break;
        case "tool-input-available":
        case "tool-call":
          if (event.toolCallId && event.toolName) {
            toolCalls.set(event.toolCallId, {
              name: event.toolName,
              args: event.input,
            });
          }
          break;
        case "tool-output-available":
        case "tool-result":
          if (event.toolCallId) {
            const existing = toolCalls.get(event.toolCallId);
            if (existing) existing.result = event.output;
          }
          break;
        case "tool-output-error":
          if (event.toolCallId) {
            const existing = toolCalls.get(event.toolCallId);
            if (existing) existing.error = event.errorText ?? event.error;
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

  return {
    text: textOutput.trim(),
    toolCalls: Array.from(toolCalls.values()),
    durationMs: Date.now() - t0,
    rawEventCount: eventCount,
    errors,
  };
}

interface TraceSummary {
  id: string;
  url: string;
  tokensIn?: number;
  tokensOut?: number;
  totalCost?: number;
  latencyMs?: number;
}

/**
 * Pull the most recent Langfuse trace for a session via the public
 * REST API (Basic-Auth with public + secret). The OTel exporter has
 * a small batch delay; the caller should await ~1-2s after the turn
 * before fetching.
 */
async function fetchTrace(sessionId: string): Promise<TraceSummary | null> {
  if (!LANGFUSE_BASE || !LANGFUSE_PUBLIC || !LANGFUSE_SECRET) {
    console.warn("[harness] Langfuse credentials not set — skipping trace fetch");
    return null;
  }
  const auth = Buffer.from(`${LANGFUSE_PUBLIC}:${LANGFUSE_SECRET}`).toString("base64");
  const url = new URL("/api/public/traces", LANGFUSE_BASE);
  url.searchParams.set("sessionId", sessionId);
  url.searchParams.set("limit", "1");
  url.searchParams.set("orderBy", "timestamp.desc");

  const response = await fetch(url.toString(), {
    headers: { Authorization: `Basic ${auth}` },
    signal: AbortSignal.timeout(TRACE_TIMEOUT_MS),
  });
  if (!response.ok) {
    console.warn(`[harness] Langfuse fetch failed: ${response.status} ${response.statusText}`);
    return null;
  }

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

function printTurnSummary(summary: TurnSummary, trace: TraceSummary | null) {
  console.log("\n─── GM ───");
  console.log(summary.text || "(no text output)");

  if (summary.toolCalls.length > 0) {
    console.log("\n─── Tool calls ───");
    for (const tc of summary.toolCalls) {
      const args = JSON.stringify(tc.args ?? {});
      console.log(`• ${tc.name}(${args.length > 120 ? args.slice(0, 120) + "…" : args})`);
      if (tc.error !== undefined) {
        const e = typeof tc.error === "string" ? tc.error : JSON.stringify(tc.error);
        console.log(`  ✗ ${e.length > 200 ? e.slice(0, 200) + "…" : e}`);
      } else if (tc.result !== undefined) {
        const r = typeof tc.result === "string" ? tc.result : JSON.stringify(tc.result);
        console.log(`  → ${r.length > 200 ? r.slice(0, 200) + "…" : r}`);
      }
    }
  }

  if (summary.errors.length > 0) {
    console.log("\n─── Stream errors ───");
    for (const e of summary.errors) console.log(`✗ ${e}`);
  }

  console.log("\n─── Stats ───");
  console.log(`Duration: ${summary.durationMs}ms · Events: ${summary.rawEventCount}`);
  if (trace) {
    console.log(`Trace: ${trace.url}`);
    if (trace.tokensIn != null || trace.tokensOut != null) {
      console.log(`Tokens: ${trace.tokensIn ?? "?"} in / ${trace.tokensOut ?? "?"} out`);
    }
    if (trace.latencyMs != null) {
      console.log(`Server latency: ${trace.latencyMs}ms`);
    }
  } else if (LANGFUSE_BASE) {
    console.log("(no Langfuse trace found yet — try `chat-harness trace <sessionId>` in a moment)");
  }
}

async function main() {
  const [, , command, ...args] = process.argv;
  if (!command) {
    console.error("Usage:");
    console.error('  pnpm tsx scripts/chat-harness.ts turn <sessionId> <playerId> "<message>"');
    console.error("  pnpm tsx scripts/chat-harness.ts trace <sessionId>");
    process.exit(1);
  }

  if (command === "turn") {
    // Optional --model <id> may appear anywhere in args.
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
    const [sessionId, playerId, ...rest] = positional;
    if (!sessionId || !playerId) {
      console.error('Usage: turn <sessionId> <playerId> "<message>" [--model <model-id>]');
      process.exit(1);
    }
    const message = rest.join(" ").trim();
    if (!message) {
      console.error("[harness] turn requires a message");
      process.exit(1);
    }
    if (modelOverride) {
      console.log(`(model override: ${modelOverride})`);
    }
    console.log(`→ ${message}`);
    const summary = await turn(sessionId, playerId, message, modelOverride);

    // Give the OTel batch processor a beat to flush before we query
    // — Langfuse spans are exported lazily and a too-fast fetch
    // returns the prior turn's trace.
    await new Promise((r) => setTimeout(r, 1500));
    const trace = await fetchTrace(sessionId);
    printTurnSummary(summary, trace);
    return;
  }

  if (command === "trace") {
    const sessionId = args[0];
    if (!sessionId) {
      console.error("Usage: trace <sessionId>");
      process.exit(1);
    }
    const trace = await fetchTrace(sessionId);
    if (!trace) {
      console.log("(no trace found)");
      return;
    }
    console.log(`Trace: ${trace.url}`);
    if (trace.tokensIn != null || trace.tokensOut != null) {
      console.log(`Tokens: ${trace.tokensIn ?? "?"} in / ${trace.tokensOut ?? "?"} out`);
    }
    if (trace.latencyMs != null) {
      console.log(`Latency: ${trace.latencyMs}ms`);
    }
    return;
  }

  console.error(`Unknown command: ${command}`);
  console.error('Usage: turn <sessionId> "<message>" | trace <sessionId>');
  process.exit(1);
}

main().catch((err) => {
  console.error("[harness] fatal:", err instanceof Error ? err.message : err);
  process.exit(1);
});
