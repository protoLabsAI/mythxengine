/**
 * OTel-based tracing for the world-gen pipeline.
 *
 * Uses `@opentelemetry/api` to emit spans into whatever OTel processor
 * the host process has registered. In the web app, that's
 * `@langfuse/otel`'s `LangfuseSpanProcessor` set up at
 * `apps/web/src/instrumentation.ts` — spans land in Langfuse via OTel
 * ingest at `/api/public/otel/v1/traces`. In the bundled-pack regen
 * script, no processor is registered → spans are no-op'd by the API.
 *
 * Why OTel directly instead of `@langfuse/langchain` callback handlers:
 * - Single source of truth for trace structure. Per-node LangChain
 *   handlers emit independent traces (11 siblings per run). OTel
 *   context propagation auto-nests child spans under a parent.
 * - Pattern matches `~/dev/protocli/packages/core/src/telemetry/turnSpanContext.ts`
 *   — the protocli turn-span model. Proven over there.
 * - Langfuse renders gen_ai semconv attributes natively, so the
 *   per-LLM-call data still surfaces in the UI without LangChain.
 *
 * IMPORTANT — Langfuse span filtering:
 * `LangfuseSpanProcessor` drops spans by default unless they (a) come
 * from the `langfuse-sdk` tracer, (b) carry any `gen_ai.*` attribute,
 * or (c) come from a known LLM instrumentation scope. Our tracer name
 * `@mythxengine/agents/world-gen` matches none of those, so every
 * span we emit MUST set the `langfuse.observation.type` attribute
 * (which the host's `shouldExportSpan` filter at
 * `apps/web/src/instrumentation.ts` recognizes as "we want this").
 * Without it the parent span is silently dropped and the LLM children
 * end up under a ghost-parent reference, which causes Langfuse to
 * synthesize a nameless trace with `sessionId: null`.
 */

import {
  trace,
  context,
  ROOT_CONTEXT,
  SpanStatusCode,
  type Attributes,
  type Span,
} from "@opentelemetry/api";

const tracer = trace.getTracer("@mythxengine/agents/world-gen", "0.1.0");

// Langfuse OTel attribute keys (mirror of `LangfuseOtelSpanAttributes`
// from `@langfuse/core`). Inlined to avoid a new dep on `@langfuse/core`
// from `@mythxengine/agents`.
const LF_OBSERVATION_TYPE = "langfuse.observation.type";
const LF_OBSERVATION_INPUT = "langfuse.observation.input";
const LF_OBSERVATION_OUTPUT = "langfuse.observation.output";
const LF_TRACE_NAME = "langfuse.trace.name";
const LF_TRACE_INPUT = "langfuse.trace.input";
const LF_TRACE_OUTPUT = "langfuse.trace.output";
const LF_TRACE_SESSION_ID_COMPAT = "langfuse.session.id";

/**
 * Cap per recorded input/output value (protoAgent's MAX_IO_CHARS). A
 * full frame prompt is ~50KB of system + history; exporting it whole on
 * every span would blow up OTel batch sizes for no debugging value.
 */
export const MAX_IO_CHARS = 8000;

/**
 * Global content switch (protoAgent's incognito mode): set
 * `MYTHX_TRACE_CONTENT=false` to suppress prompt/response content in
 * traces while structure, timing and usage keep exporting. Read at call
 * time, not module load, so a long-lived process (and a test) can
 * toggle it.
 */
function traceContentEnabled(): boolean {
  return process.env.MYTHX_TRACE_CONTENT !== "false";
}

/**
 * Matches a value that already carries the truncation marker, so the
 * export-boundary cap never re-truncates a setSpanIO/setTraceIO value
 * (pre-capped output runs over MAX_IO_CHARS by the marker's own length).
 */
const TRUNCATION_MARKER_RE = / …\[truncated \d+ chars\]$/;

/** Cap one string at MAX_IO_CHARS with a marker naming the dropped count. */
function capIOString(raw: string): string {
  if (raw.length <= MAX_IO_CHARS) return raw;
  const dropped = raw.length - MAX_IO_CHARS;
  return `${raw.slice(0, MAX_IO_CHARS)} …[truncated ${dropped} chars]`;
}

/**
 * Serialize one I/O value for a Langfuse attribute: strings pass
 * through (Langfuse renders them directly), everything else becomes a
 * JSON string. Capped at MAX_IO_CHARS with a marker naming how many
 * characters were dropped.
 */
function serializeIOValue(value: unknown): string {
  let raw: string;
  if (typeof value === "string") {
    raw = value;
  } else {
    try {
      raw = JSON.stringify(value) ?? String(value);
    } catch {
      // Circular or otherwise unserializable — fall back to the tag.
      raw = String(value);
    }
  }
  return capIOString(raw);
}

/** One capped replacement computed by {@link planContentCaps}. */
export interface ContentCap {
  key: string;
  value: string | unknown[];
}

/**
 * Compute the capped replacement for every oversized string attribute
 * (including elements of string-array attributes) without mutating the
 * input. The export boundary applies the writes one key at a time so a
 * failed write on a read-only attributes object can be detected per key
 * and handled (see `decideExport` in apps/web/src/lib/langfuse-export.ts).
 * Idempotent: values already carrying the truncation marker (pre-capped
 * setSpanIO/setTraceIO output) are not planned for re-truncation.
 */
export function planContentCaps(attributes: Record<string, unknown>): ContentCap[] {
  const needsCap = (value: unknown): value is string =>
    typeof value === "string" && value.length > MAX_IO_CHARS && !TRUNCATION_MARKER_RE.test(value);
  const caps: ContentCap[] = [];
  for (const [key, value] of Object.entries(attributes)) {
    if (needsCap(value)) {
      caps.push({ key, value: capIOString(value) });
    } else if (Array.isArray(value) && value.some(needsCap)) {
      caps.push({ key, value: value.map((item) => (needsCap(item) ? capIOString(item) : item)) });
    }
  }
  return caps;
}

/**
 * Export-boundary content cap: truncate every oversized string attribute
 * (including elements of string-array attributes) to MAX_IO_CHARS. The
 * AI SDK records whole prompts and completions on its ai.streamText /
 * doStream spans and offers no cap option, so the host's span processor
 * applies this to `otelSpan.attributes` right before export (via
 * `decideExport` in apps/web/src/lib/langfuse-export.ts, which also
 * verifies each write landed). Idempotent: values already carrying the
 * truncation marker (pre-capped setSpanIO/setTraceIO output) pass
 * through untouched.
 */
export function capSpanContentAttributes(attributes: Record<string, unknown>): void {
  for (const { key, value } of planContentCaps(attributes)) {
    attributes[key] = value;
  }
}

/** Input/output payloads for {@link setSpanIO} / {@link setTraceIO}. */
export interface SpanIO {
  input?: unknown;
  output?: unknown;
}

/**
 * Record an observation's input/output so Langfuse shows what went in
 * and came out instead of `Input: undefined`. Values are serialized and
 * capped by {@link serializeIOValue}; `MYTHX_TRACE_CONTENT=false` makes
 * this a no-op (timing, structure and usage still export).
 */
export function setSpanIO(span: Span, io: SpanIO): void {
  if (!traceContentEnabled()) return;
  if (io.input !== undefined) span.setAttribute(LF_OBSERVATION_INPUT, serializeIOValue(io.input));
  if (io.output !== undefined) {
    span.setAttribute(LF_OBSERVATION_OUTPUT, serializeIOValue(io.output));
  }
}

/**
 * Record the trace-level input/output (shown on the trace header in
 * Langfuse). Call on the trace's root span — e.g. `chat:turn` with the
 * player's message in and the final narration out. Same serialization,
 * cap and `MYTHX_TRACE_CONTENT` switch as {@link setSpanIO}.
 */
export function setTraceIO(span: Span, io: SpanIO): void {
  if (!traceContentEnabled()) return;
  if (io.input !== undefined) span.setAttribute(LF_TRACE_INPUT, serializeIOValue(io.input));
  if (io.output !== undefined) span.setAttribute(LF_TRACE_OUTPUT, serializeIOValue(io.output));
}

/** Common metadata shape for phase + LLM spans. */
export interface SpanMetadata {
  phase: string;
  tier?: string;
  attempt?: number;
  count?: number;
}

/**
 * Wrap a world-gen run in a parent span. All child spans (phase, LLM,
 * image-bake) created inside `fn` automatically nest under this one
 * via OTel context propagation. Sets `langfuse.session.id` so Langfuse
 * groups by world pack.
 */
export async function withWorldGenSpan<T>(
  packId: string,
  attrs: Attributes,
  fn: () => Promise<T>
): Promise<T> {
  return tracer.startActiveSpan(
    "world-gen:run",
    {
      attributes: {
        [LF_OBSERVATION_TYPE]: "span",
        [LF_TRACE_NAME]: `world-gen ${packId}`,
        [LF_TRACE_SESSION_ID_COMPAT]: packId,
        "world.pack_id": packId,
        ...attrs,
      },
    },
    async (span) => {
      try {
        const result = await fn();
        span.setStatus({ code: SpanStatusCode.OK });
        return result;
      } catch (err) {
        recordError(span, err);
        throw err;
      } finally {
        span.end();
      }
    }
  );
}

/**
 * Wrap a phase node's LLM call. Sets the span name to the phase
 * (e.g. `world-gen:archetypes`) and gen_ai semconv attributes so
 * Langfuse renders it as an LLM call. Caller passes a function that
 * receives the active span and returns the model response — caller
 * is responsible for setting `gen_ai.usage.*` from response.usage_metadata
 * (see the helper below).
 */
export async function withLLMSpan<T>(
  spanName: string,
  metadata: SpanMetadata,
  fn: (span: Span) => Promise<T>
): Promise<T> {
  return tracer.startActiveSpan(
    spanName,
    {
      attributes: {
        // "generation" tells Langfuse to render this as an LLM call observation
        // (so token usage + cost columns light up). The downstream LangChain
        // auto-instrumented `ChatOpenAI` span nests under this and provides
        // the prompt/response payload.
        [LF_OBSERVATION_TYPE]: "generation",
        "world.phase": metadata.phase,
        ...(metadata.tier != null && { "world.tier": metadata.tier }),
        ...(metadata.attempt != null && { "world.attempt": metadata.attempt }),
        ...(metadata.count != null && { "world.entity_count": metadata.count }),
      },
    },
    async (span) => {
      try {
        const result = await fn(span);
        span.setStatus({ code: SpanStatusCode.OK });
        return result;
      } catch (err) {
        recordError(span, err);
        throw err;
      } finally {
        span.end();
      }
    }
  );
}

/**
 * Helper: extract token usage from a LangChain AIMessage response and
 * record it on the active span using OTel gen_ai semantic conventions.
 * Langfuse renders these as token counts and cost in the UI.
 *
 * Safe to call with an unknown response shape — silently no-ops if
 * the expected fields aren't present.
 */
export function recordLLMUsage(
  span: Span,
  response: unknown,
  modelName?: string,
  provider?: string
): void {
  const usage =
    response && typeof response === "object" && "usage_metadata" in response
      ? (response.usage_metadata as
          | {
              input_tokens?: number;
              output_tokens?: number;
              total_tokens?: number;
            }
          | undefined)
      : undefined;

  if (usage) {
    span.setAttributes({
      ...(usage.input_tokens != null && {
        "gen_ai.usage.input_tokens": usage.input_tokens,
      }),
      ...(usage.output_tokens != null && {
        "gen_ai.usage.output_tokens": usage.output_tokens,
      }),
      ...(usage.total_tokens != null && {
        "gen_ai.usage.total_tokens": usage.total_tokens,
      }),
    });
  }
  if (modelName) span.setAttribute("gen_ai.request.model", modelName);
  if (provider) span.setAttribute("gen_ai.system", provider);
}

/**
 * Wrap the image-bake step. Single child span around the whole bake
 * call; per-entity granularity can be added later inside
 * `generateWorldImagesTool` itself if useful.
 */
export async function withImageBakeSpan<T>(
  packId: string,
  fn: (span: Span) => Promise<T>
): Promise<T> {
  return tracer.startActiveSpan(
    "world-gen:imagebake",
    {
      attributes: {
        [LF_OBSERVATION_TYPE]: "span",
        "world.phase": "imagebake",
        "world.pack_id": packId,
      },
    },
    async (span) => {
      try {
        const result = await fn(span);
        span.setStatus({ code: SpanStatusCode.OK });
        return result;
      } catch (err) {
        recordError(span, err);
        throw err;
      } finally {
        span.end();
      }
    }
  );
}

/**
 * Wrap a single chat turn (one POST /api/chat call) in a parent span.
 * All AI SDK spans created by `streamText` inside `fn` — `ai.streamText`,
 * `ai.streamText.doStream` (LLM calls), `ai.toolCall` (each tool) — nest
 * under this one via OTel context propagation. Sets `langfuse.trace.name`
 * + the compat session ID so the trace is searchable in Langfuse instead
 * of appearing nameless.
 *
 * Lifecycle is manual-end, NOT scope-end like `withWorldGenSpan`. Rationale:
 * `streamText` is a synchronous factory that returns a stream result whose
 * actual LLM work runs after the route has returned the HTTP response. A
 * scope-end pattern would close the parent span before any of the AI SDK's
 * child spans are emitted, leaving them orphaned in Langfuse. Caller MUST
 * end the span from `streamText`'s `onFinish` (success path) and from the
 * route's catch + `onError` (failure paths).
 *
 * Returns the streamText result that `fn()` produced, exactly. The active
 * OTel context is set during the call so the AI SDK's auto-instrumented
 * spans nest under our parent.
 *
 * Starts from ROOT_CONTEXT, never `context.active()`: a turn must always
 * be its own trace root. A frame turn kicked off while some ambient span
 * is active (e.g. the story-page summary's `withSessionSpan` leaking
 * through async context) would otherwise nest the whole turn under that
 * unrelated trace.
 */
export function startChatTurnSpan(
  sessionId: string,
  attrs: Attributes
): {
  /** The parent span. End with `endChatTurnSpan(span, "ok" | err)`. */
  span: Span;
  /** Run a synchronous factory inside the span's active context. */
  runInContext: <T>(fn: () => T) => T;
} {
  const span = tracer.startSpan(
    "chat:turn",
    {
      attributes: {
        [LF_OBSERVATION_TYPE]: "span",
        [LF_TRACE_NAME]: `chat ${sessionId}`,
        [LF_TRACE_SESSION_ID_COMPAT]: sessionId,
        "chat.session_id": sessionId,
        ...attrs,
      },
    },
    ROOT_CONTEXT
  );
  const ctx = trace.setSpan(ROOT_CONTEXT, span);
  return {
    span,
    runInContext: <T>(fn: () => T) => context.with(ctx, fn),
  };
}

/** Close a chat-turn parent span. `result` is "ok" or an Error/unknown. */
export function endChatTurnSpan(span: Span, result: "ok" | unknown): void {
  if (result === "ok") {
    span.setStatus({ code: SpanStatusCode.OK });
  } else {
    recordError(span, result);
  }
  span.end();
}

/**
 * Start a child span under whatever OTel context is currently active
 * (e.g. the `chat:turn` parent — a `frame:model_step`, `frame:tool` or
 * `frame:narration_recovery` inside the GM turn). Lifecycle is
 * manual-end like `startChatTurnSpan`: the caller MUST close it with
 * `endChildSpan` on every path — success, throw, and abort. With no
 * SDK registered the API hands back a non-recording span, so this is
 * always safe to call.
 */
export function startChildSpan(name: string, attrs: Attributes): Span {
  return tracer.startSpan(name, {
    attributes: {
      [LF_OBSERVATION_TYPE]: "span",
      ...attrs,
    },
  });
}

/** Close a child span. `result` is "ok" or an Error/unknown. */
export function endChildSpan(span: Span, result: "ok" | unknown): void {
  if (result === "ok") {
    span.setStatus({ code: SpanStatusCode.OK });
  } else {
    recordError(span, result);
  }
  span.end();
}

/**
 * Set attributes on the span active in the current OTel context, if
 * one exists. No-op otherwise, so call sites can annotate an ambient
 * parent span (e.g. `chat:turn`) without taking their own
 * `@opentelemetry/api` dependency.
 */
export function setActiveSpanAttributes(attrs: Attributes): void {
  trace.getActiveSpan()?.setAttributes(attrs);
}

/**
 * Wrap any LLM-call site that's tied to a play session in a parent
 * span. All spans the AI SDK auto-instruments inside `fn` nest under
 * this one and inherit `langfuse.session.id`, so the AI companion's
 * decision, the GM's narrator turn, the act summary, etc. all surface
 * under the same Langfuse session as the chat turns. End-to-end view
 * of a single game in one place.
 *
 * Use this for fire-and-forget call sites where you don't already have
 * a parent span (i.e. anything that isn't `chat:turn`).
 */
export async function withSessionSpan<T>(
  name: string,
  sessionId: string,
  attrs: Attributes,
  fn: () => Promise<T>
): Promise<T> {
  const span = tracer.startSpan(name, {
    attributes: {
      [LF_OBSERVATION_TYPE]: "span",
      // Without LF_TRACE_NAME, when this is the root span the trace shows
      // up nameless in Langfuse — same gotcha withWorldGenSpan and
      // startChatTurnSpan handle (see top-of-file comment).
      [LF_TRACE_NAME]: `${name} ${sessionId}`,
      [LF_TRACE_SESSION_ID_COMPAT]: sessionId,
      "session.id": sessionId,
      ...attrs,
    },
  });
  const ctx = trace.setSpan(context.active(), span);
  try {
    const result = await context.with(ctx, fn);
    span.setStatus({ code: SpanStatusCode.OK });
    return result;
  } catch (err) {
    recordError(span, err);
    throw err;
  } finally {
    span.end();
  }
}

function recordError(span: Span, err: unknown): void {
  if (err instanceof Error) {
    span.recordException(err);
    span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
  } else {
    span.setStatus({ code: SpanStatusCode.ERROR, message: String(err) });
  }
}
