/** AI SDK implementation of the host-owned GM-turn port. */

import {
  stepCountIs,
  streamText,
  type LanguageModel,
  type LanguageModelUsage,
  type ModelMessage,
  type ProviderMetadata,
  type SystemModelMessage,
  type ToolCallPart,
} from "ai";
import {
  endChildSpan,
  setActiveSpanAttributes,
  setSpanIO,
  startChildSpan,
} from "@mythxengine/agents";
import { channelMarkerTransform } from "../../lib/chat/channel-marker-filter";
import { getTelemetryConfig } from "../../lib/langfuse";
import { checkSharedToolGate } from "../../lib/guarded-tool-dispatch";
import { toAISDKTools } from "../../lib/tool-adapter";
import {
  HELD_TOOL_RESULT,
  type HostGMBookkeepRequest,
  type HostGMBookkeepResult,
  type HostGMBookkeepSpec,
  type HostGMNarrateRequest,
  type HostGMHeldToolCall,
  type HostGMNarrateResult,
  type HostGMTurnPort,
  type HostGMTurnStreamSink,
  type HostGMTurnRequest,
  type HostGMTurnResult,
  type HostGMTurnStep,
  type HostGMTurnToolExecutor,
  type HostGMTurnToolResult,
} from "./host-turn";
import { BOOKKEEP_STEP_CAP } from "./bookkeep";
import {
  GM_PROVIDER_RETRY,
  isOutputPart,
  withProviderRetry,
  type ProviderRetryAttempt,
  type ProviderRetryInfo,
  type ProviderRetryPolicy,
} from "./retry-policy";

/**
 * Preserve a non-Error stream failure (e.g. a {code, retryAfter} object) in
 * the thrown message instead of collapsing it to "[object Object]", and keep
 * the original value as `cause` so GM_PROVIDER_RETRY can still classify it
 * (Anthropic's mid-stream `{type: "overloaded_error"}` carries only a type).
 */
function toStreamError(value: unknown): Error {
  if (value instanceof Error) return value;
  if (typeof value === "string") return new Error(value);
  let message: string;
  try {
    message = JSON.stringify(value) ?? String(value);
  } catch {
    message = String(value);
  }
  return new Error(message, { cause: value });
}

function normalizeToolResults(results: readonly unknown[]): HostGMTurnToolResult[] {
  return results.flatMap((candidate) => {
    if (!candidate || typeof candidate !== "object") return [];
    const value = candidate as Record<string, unknown>;
    if (typeof value.toolName !== "string") return [];
    return [
      {
        ...(typeof value.toolCallId === "string" ? { toolCallId: value.toolCallId } : {}),
        toolName: value.toolName,
        ...("output" in value ? { output: value.output } : {}),
        ...("result" in value ? { result: value.result } : {}),
      },
    ];
  });
}

function normalizeSteps(
  steps: ReadonlyArray<{
    text?: string;
    toolCalls: readonly ToolCallPart[];
    toolResults: readonly unknown[];
  }>
): HostGMTurnStep[] {
  return steps.map((step) => ({
    text: step.text ?? "",
    toolCalls: step.toolCalls.map((call) => ({
      toolCallId: call.toolCallId,
      toolName: call.toolName,
      input: call.input,
    })),
    toolResults: normalizeToolResults(step.toolResults),
  }));
}

/**
 * Anthropic's one cache-write marker. Attached to the stable system block and
 * to the trailing prompt message so the provider writes an ephemeral cache
 * entry for everything up to that point; a matching later request reads it.
 * Other providers ignore `providerOptions.anthropic`.
 */
const ANTHROPIC_CACHE_CONTROL = {
  anthropic: { cacheControl: { type: "ephemeral" } },
} as const satisfies ModelMessage["providerOptions"];

/**
 * Build the system prompt as two ordered blocks: the session-stable block
 * first, carrying the cache breakpoint, then the per-turn block with none.
 * Anthropic caches tools → system → messages in order, so the stable block
 * must lead for its cached prefix to survive across a session's turns.
 *
 * The per-turn block is dropped when empty rather than sent as an empty
 * system message. When the OAuth middleware later prepends the Claude Code
 * identity as its own leading block, the cache breakpoint still follows it.
 */
function toSystemMessages(system: HostGMTurnRequest["system"]): SystemModelMessage[] {
  const blocks: SystemModelMessage[] = [
    { role: "system", content: system.stable, providerOptions: ANTHROPIC_CACHE_CONTROL },
  ];
  if (system.perTurn) {
    blocks.push({ role: "system", content: system.perTurn });
  }
  return blocks;
}

/** Strip any Anthropic cache breakpoint a message is already carrying. */
function withoutAnthropicCacheControl(message: ModelMessage): ModelMessage {
  const anthropic = message.providerOptions?.anthropic;
  if (!anthropic || !("cacheControl" in anthropic)) return message;
  const { cacheControl: _dropped, ...rest } = anthropic;
  return { ...message, providerOptions: { ...message.providerOptions, anthropic: rest } };
}

/**
 * Move the message cache breakpoint onto the final message of the step.
 * Clears any earlier breakpoint first so a request never exceeds Anthropic's
 * 4-breakpoint ceiling: with the stable system block this keeps the total at
 * exactly two. Each later step caches further down the growing transcript, so
 * steps 2+ read the prior steps from cache instead of re-billing them.
 */
function withTrailingCacheBreakpoint(messages: readonly ModelMessage[]): ModelMessage[] {
  const cleaned = messages.map(withoutAnthropicCacheControl);
  const last = cleaned.length - 1;
  if (last < 0) return cleaned;
  cleaned[last] = {
    ...cleaned[last],
    providerOptions: { ...cleaned[last].providerOptions, ...ANTHROPIC_CACHE_CONTROL },
  };
  return cleaned;
}

/** One model call's prompt-cache token counts, when its provider reports them. */
export interface CacheUsage {
  cacheReadTokens: number;
  /** Undefined when the provider reports reads but not writes. */
  cacheWriteTokens: number | undefined;
  inputTokens: number | undefined;
}

function finiteCount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * Read a step's prompt-cache usage (#1291 S1). The read count comes from the
 * AI SDK usage (`inputTokenDetails.cacheReadTokens`, else the deprecated
 * `cachedInputTokens`), the write count from the usage details, else
 * Anthropic's `cacheCreationInputTokens` provider metadata. A provider that
 * reports no cache-read count yields undefined: nothing is recorded for it.
 */
export function readCacheUsage(
  usage: LanguageModelUsage | undefined,
  providerMetadata: ProviderMetadata | undefined
): CacheUsage | undefined {
  if (!usage) return undefined;
  const cacheReadTokens =
    finiteCount(usage.inputTokenDetails?.cacheReadTokens) ?? finiteCount(usage.cachedInputTokens);
  if (cacheReadTokens === undefined) return undefined;
  return {
    cacheReadTokens,
    cacheWriteTokens:
      finiteCount(usage.inputTokenDetails?.cacheWriteTokens) ??
      finiteCount(providerMetadata?.anthropic?.cacheCreationInputTokens),
    inputTokens: finiteCount(usage.inputTokens),
  };
}

/** Span attributes for one call's cache usage. */
function cacheUsageAttributes(cache: CacheUsage): Record<string, number> {
  return {
    "gm.cache_read_tokens": cache.cacheReadTokens,
    ...(cache.cacheWriteTokens !== undefined
      ? { "gm.cache_write_tokens": cache.cacheWriteTokens }
      : {}),
    ...(cache.inputTokens !== undefined ? { "gm.input_tokens": cache.inputTokens } : {}),
  };
}

/**
 * Prompt-cache bookkeeping for one port call (#1291 S1). Each recorded model
 * call sets `gm.cache_read_tokens` / `gm.cache_write_tokens` /
 * `gm.input_tokens` on its own span, and the running totals on the ambient
 * `chat:turn` span (what scripts/frame-latency-report.ts reads per turn).
 *
 * A RESOLVE request always carries a cache marker; when two consecutive
 * RESOLVE steps both report zero cache reads, the cache is not hitting, so
 * it warns once per call with the model id and the two step indexes. A step
 * whose provider reports no cache fields records nothing and breaks the run.
 */
function createCacheTally() {
  const totals = { read: 0, write: 0, input: 0, writeSeen: false, inputSeen: false };
  let previousZeroReadStep: number | undefined;
  let warned = false;

  const record = (span: ReturnType<typeof startChildSpan>, cache: CacheUsage): void => {
    for (const [key, value] of Object.entries(cacheUsageAttributes(cache))) {
      span.setAttribute(key, value);
    }
    totals.read += cache.cacheReadTokens;
    if (cache.cacheWriteTokens !== undefined) {
      totals.write += cache.cacheWriteTokens;
      totals.writeSeen = true;
    }
    if (cache.inputTokens !== undefined) {
      totals.input += cache.inputTokens;
      totals.inputSeen = true;
    }
    setActiveSpanAttributes(
      cacheUsageAttributes({
        cacheReadTokens: totals.read,
        cacheWriteTokens: totals.writeSeen ? totals.write : undefined,
        inputTokens: totals.inputSeen ? totals.input : undefined,
      })
    );
  };

  return {
    /** A RESOLVE step: record it, and watch for a cache that never hits. */
    resolveStep(
      span: ReturnType<typeof startChildSpan>,
      stepIndex: number,
      modelId: string | undefined,
      cache: CacheUsage | undefined,
      cacheMarked: boolean
    ): void {
      if (!cache) {
        previousZeroReadStep = undefined;
        return;
      }
      record(span, cache);
      if (!cacheMarked || cache.cacheReadTokens > 0) {
        previousZeroReadStep = undefined;
        return;
      }
      if (!warned && previousZeroReadStep === stepIndex - 1) {
        warned = true;
        console.warn(
          `[gm-turn] prompt cache never hit: model ${modelId ?? "(unknown)"} reported 0 ` +
            `cache-read tokens on RESOLVE steps ${previousZeroReadStep} and ${stepIndex} ` +
            "despite a cache marker on each request"
        );
      }
      previousZeroReadStep = stepIndex;
    },
    /** A NARRATE call: recorded only, never warned on. */
    narrate(span: ReturnType<typeof startChildSpan>, cache: CacheUsage | undefined): void {
      if (cache) record(span, cache);
    },
  };
}

type CacheTally = ReturnType<typeof createCacheTally>;

/**
 * NARRATE's closing instruction, appended after the RESOLVE transcript. The
 * prose rules live here, not in the RESOLVE system prompt: RESOLVE is asked
 * for tool calls only, and this call is the only player-facing text.
 */
/**
 * Tools that only read state, so an identical repeat within one RESOLVE is
 * answered from the earlier result instead of running again (#1291 E2).
 * Explicit allowlist: a tool absent here always runs. State-changing tools
 * (roll_test, attack, adjust_stress, set_party_location, …) must never be
 * listed — the engine runs every roll. `load_skill` is left out because it
 * changes what the turn's gates admit.
 */
export const REPEAT_SAFE_TOOLS: ReadonlySet<string> = new Set([
  "quick_research",
  "batch_lookup",
  "lookup_rule",
  "load_world_summary",
  "get_character",
  "list_characters",
  "list_inventory",
  "get_stress",
  "get_time",
  "get_combat_state",
  "get_location",
  "get_npc",
  "get_monster",
  "get_item",
  "get_encounter",
  "get_condition",
  "get_situation",
  "get_arc",
  "get_faction",
  "get_archetype",
  "get_active_clocks",
  "get_available_leads",
  "get_discovered_leads",
  "search_leads",
  "get_relationship",
  "list_relationships",
  "get_npc_disposition",
  "search_notes",
  "get_investigation_status",
  "get_unrevealed_clues",
]);

/** The note a repeated read-only call's result carries. */
export function repeatCallNote(step: number): string {
  return `Same call as step ${step}; result unchanged.`;
}

/** A result the repeat guard must not hand back: held, or a dispatch denial. */
function isUnreusableResult(output: unknown): boolean {
  if (output === HELD_TOOL_RESULT) return true;
  return (
    typeof output === "object" &&
    output !== null &&
    (output as { status?: unknown }).status === "denied"
  );
}

/** JSON with object keys sorted, so key order never defeats deep equality. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

/** Resolves after pending I/O callbacks, letting sibling calls start first. */
function afterSiblingCallsStart(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/**
 * Wrap a RESOLVE executor so a REPEAT_SAFE_TOOLS call deep-equal to an
 * earlier one in the same RESOLVE returns that call's result with a note,
 * without executing (no dispatch, no ledger row). Any call to a tool outside
 * the allowlist may change state, so it clears what was remembered both when
 * it starts and when it settles. Calls in one step run concurrently: while a
 * state-changing call is in flight, a lookup runs normally and is not
 * remembered (its read may land either side of the change), and a lookup
 * that was in flight when the change started is dropped too. A lookup yields
 * once before deciding, so a state-changing call issued alongside it in the
 * same step is already counted. A failed, denied or held earlier call is
 * never reused: the repeat runs normally (dispatchSharedTool turns a handler
 * or gate failure into a `{ status: "denied" }` result, which may not hold a
 * step later).
 */
function withRepeatCallGuard(
  inner: HostGMTurnToolExecutor | undefined,
  currentStep: () => number
): HostGMTurnToolExecutor {
  const seen = new Map<string, { step: number; output: Promise<unknown> }>();
  let writesInFlight = 0;
  // Bumps whenever a state-changing call starts or settles.
  let epoch = 0;
  const invalidate = () => {
    epoch += 1;
    seen.clear();
  };
  return async (call) => {
    const run = () => (inner ? inner(call) : call.execute());
    if (!REPEAT_SAFE_TOOLS.has(call.tool.name)) {
      invalidate();
      writesInFlight += 1;
      try {
        return await run();
      } finally {
        writesInFlight -= 1;
        invalidate();
      }
    }
    await afterSiblingCallsStart();
    if (writesInFlight > 0) return run();
    const key = `${call.tool.name}:${canonicalJson(call.input)}`;
    const earlier = seen.get(key);
    if (earlier) {
      const lookupEpoch = epoch;
      const reused = await earlier.output.then(
        (output) => (isUnreusableResult(output) ? undefined : { output }),
        () => undefined
      );
      if (reused && epoch === lookupEpoch) {
        call.annotateSpan?.({ "gm.repeat_call": true });
        const note = repeatCallNote(earlier.step);
        return typeof reused.output === "string"
          ? `${note}\n\n${reused.output}`
          : { note, result: reused.output };
      }
      if (writesInFlight > 0) return run();
    }
    const entry = { step: currentStep(), output: run() };
    const entryEpoch = epoch;
    seen.set(key, entry);
    entry.output.then(
      (output) => {
        const stale = isUnreusableResult(output) || epoch !== entryEpoch;
        if (stale && seen.get(key) === entry) seen.delete(key);
      },
      () => {
        if (seen.get(key) === entry) seen.delete(key);
      }
    );
    return entry.output;
  };
}

export const NARRATE_PROMPT =
  "Write the narration beat for what just happened: 2–5 sentences of pure " +
  "prose, second person, present tense. Narrate the results above as they " +
  "landed. No tool calls, no tool talk, no headings, no lists, no questions " +
  "like 'what do you do?' — the frame UI provides the action affordances.";

/**
 * The two models a turn runs on: RESOLVE on the orchestrator role, NARRATE
 * on the gm-narrator role, so each can sit on its own tier (#863 latency).
 */
export interface ApiSdkGMTurnModels {
  /** RESOLVE — the tool loop (role "orchestrator"). */
  resolve: LanguageModel;
  /** NARRATE — the tool-disabled prose call, after a turn or a DECIDE resume (role "gm-narrator"). */
  narrate: LanguageModel;
}

export interface ApiSdkGMTurnPortOptions {
  /** Provider retry policy for RESOLVE and NARRATE; {@link GM_PROVIDER_RETRY} by default. */
  retryPolicy?: ProviderRetryPolicy;
}

/**
 * Record a fired retry on a phase span (#1291 E3): `gm.retry_count` is the
 * retries so far, `gm.retry_reason` the latest one's cause.
 */
function recordRetry(span: ReturnType<typeof startChildSpan>, info: ProviderRetryInfo): void {
  span.setAttribute("gm.retry_count", info.retryCount);
  span.setAttribute("gm.retry_reason", info.reason);
  console.warn(
    `[api-sdk-turn] provider error (${info.reason}); retry ${info.retryCount} in ${info.delayMs}ms`
  );
}

/**
 * Bind the currently selected API models to the provider-neutral turn port.
 * Selection remains deliberately fixed to this adapter in frame/executor.ts;
 * native activation belongs to #666; the host ledger wraps this adapter.
 *
 * A turn is two provider calls (#863 Phase 1, S2):
 * - RESOLVE — the tool loop. Its text is working-out: never streamed, never
 *   narration. It may end on a tool call or at the step cap.
 * - NARRATE — one tool-disabled call over the RESOLVE transcript plus
 *   {@link NARRATE_PROMPT}, with the same system blocks, on `models.narrate`.
 *   Its text is the only thing streamed, and it is the narration. Because it
 *   starts after RESOLVE ends, every live beat is published before the first
 *   prose delta.
 * - BOOKKEEP — when the request asks for it, one tool-only call on
 *   `models.narrate` after NARRATE has streamed (#863 latency, part 3). It
 *   records the turn (next actions, pacing, notes, time); its text is
 *   discarded. Its failure never fails the turn.
 */
export function createApiSdkGMTurnPort(
  models: ApiSdkGMTurnModels,
  options: ApiSdkGMTurnPortOptions = {}
): HostGMTurnPort {
  const retryPolicy = options.retryPolicy ?? GM_PROVIDER_RETRY;
  return {
    transport: "api-sdk",
    async run(request: HostGMTurnRequest): Promise<HostGMTurnResult> {
      const messages: ModelMessage[] = request.messages;
      // Two ordered system blocks: the session-stable block carries the
      // Anthropic cache breakpoint, the per-turn block carries none. Reused
      // verbatim by NARRATE below so it reads the same cached prefix.
      const system = toSystemMessages(request.system);
      // Stakes confirm (#577 S4): with `holdToolCall`, every RESOLVE call is
      // offered to the host before it executes. A held call never reaches
      // `request.executeTool` (no ledger row) and the model gets a stub; the
      // first held call is the one the turn pauses on.
      let held: HostGMHeldToolCall | undefined;
      const executedToolNames: string[] = [];
      const holdToolCall = request.holdToolCall;
      // A step's calls run concurrently, but each hold decision awaits the
      // gate check; chaining the decisions keeps them in call order, so a
      // call after the held one can never run first.
      let holdDecisions: Promise<unknown> = Promise.resolve();
      const resolveExecutor: HostGMTurnToolExecutor | undefined = holdToolCall
        ? async (call) => {
            const run = () => (request.executeTool ? request.executeTool(call) : call.execute());
            const decided = holdDecisions.then(async (): Promise<"held" | "run" | "counted"> => {
              const hold = holdToolCall({
                toolName: call.tool.name,
                input: call.input,
                priorToolNames: [...executedToolNames],
              });
              if (held) return "held";
              if (!hold) {
                executedToolNames.push(call.tool.name);
                return "counted";
              }
              // Hold only a call that would run: Roll must be able to roll
              // it. One its gate refuses (say, attack before load_skill)
              // runs as usual so the model reads the refusal and retries.
              // It changed nothing, so it does not count as a prior tool:
              // the corrected retry is still held.
              const gate = await checkSharedToolGate(call.tool, call.input, request.toolContext);
              if (!gate.allow) return "run";
              held = { toolCallId: call.toolCallId, toolName: call.tool.name, input: call.input };
              return "held";
            });
            holdDecisions = decided.catch(() => undefined);
            return (await decided) === "held" ? HELD_TOOL_RESULT : run();
          }
        : request.executeTool;
      // Repeated read-only lookups (#1291 E2): the 1-based RESOLVE step a
      // call runs in, set by prepareStep before that step's model call.
      let resolveStepNumber = 1;
      const guardedExecutor = withRepeatCallGuard(resolveExecutor, () => resolveStepNumber);
      const tools = toAISDKTools(request.tools, request.toolContext, guardedExecutor, {
        name: "frame:tool",
        phase: "RESOLVE",
      });
      const allowedToolNames = new Set(Object.keys(tools));

      // With Langfuse credentials set, the AI SDK records each model call as
      // a generation (model, prompt, completion, usage, cost) nested under
      // the ambient chat:turn span. Without them it stays off, exactly like
      // the world-gen / story-page call sites.
      const telemetryMetadata = {
        sessionId: request.toolContext.sessionId,
        turn: request.turn,
      };

      // Prompt-cache usage for this turn's RESOLVE steps and NARRATE call
      // (#1291 S1). Every RESOLVE request carries the stable system block's
      // breakpoint, so a step that reads nothing from cache is a miss.
      const cacheTally = createCacheTally();
      const resolveCacheMarked = system.some(
        (block) => block.providerOptions?.anthropic?.cacheControl !== undefined
      );

      // ── RESOLVE ──────────────────────────────────────────────────────
      const resolveSpan = startChildSpan("frame:resolve", { "frame.phase": "RESOLVE" });
      const startResolve = () =>
        streamText({
          model: models.resolve,
          system,
          messages,
          tools,
          // A held call ends RESOLVE after its step: nothing past it may run
          // before the player confirms.
          stopWhen: [stepCountIs(request.stepCap), () => held !== undefined],
          prepareStep: async ({ messages: stepMessages, stepNumber }) => {
            resolveStepNumber = stepNumber + 1;
            return {
              // The provider sees only the host-selected subset for this step.
              // De-duplicate and intersect defensively so a faulty resolver cannot
              // expand the fixed turn-level allowlist.
              activeTools: [
                ...new Set(
                  (await request.resolveActiveToolNames()).filter((name) =>
                    allowedToolNames.has(name)
                  )
                ),
              ],
              // Cache breakpoint on the step's last message. On step 1 it marks
              // the current input; on later steps it walks forward over the
              // accumulated tool transcript, so each step reads the previous
              // ones from cache. Exactly one message breakpoint plus the stable
              // system block = two per request, under Anthropic's max of four.
              messages: withTrailingCacheBreakpoint(stepMessages),
            };
          },
          experimental_transform: channelMarkerTransform(),
          abortSignal: request.signal,
          // The AI SDK's own retries are off: GM_PROVIDER_RETRY below is the
          // only retry layer, and it never replays a step that has streamed.
          maxRetries: 0,
          ...getTelemetryConfig("frame-turn", telemetryMetadata),
        });

      // Child telemetry around each model step (#863 phase 0). Instrumentation
      // only — behaviour is identical with a no-op tracer. Spans open lazily on
      // the first part of a step and every open span ends on every path:
      // finish-step, a provider stream error, a throw, and an abort.
      let stepIndex = 0;
      let stepSpan: ReturnType<typeof startChildSpan> | null = null;
      let stepToolNames: string[] = [];
      // The step's finish reason from the finish-step part; stays null when
      // the step dies before finishing (provider error, throw, abort).
      let stepFinishReason: string | null = null;
      const openStepSpan = (): void => {
        stepSpan ??= startChildSpan("frame:model_step", {
          "step.index": stepIndex,
          "frame.phase": "RESOLVE",
        });
      };
      const closeStepSpan = (spanResult: "ok" | unknown): void => {
        if (!stepSpan) return;
        stepSpan.setAttribute(
          "step.tool_names",
          stepToolNames.length > 0 ? stepToolNames.join(",") : "(none)"
        );
        setSpanIO(stepSpan, {
          output: { finishReason: stepFinishReason, toolCalls: stepToolNames },
        });
        endChildSpan(stepSpan, spanResult);
        stepSpan = null;
        stepToolNames = [];
        stepFinishReason = null;
        stepIndex += 1;
      };

      let steps: HostGMTurnStep[];
      let finishReason: string;
      let response: Awaited<ReturnType<typeof startResolve>["response"]>;
      try {
        // Retried under GM_PROVIDER_RETRY (#1291 E3) only while nothing has
        // streamed: once a step produced text or a tool call (whose tool may
        // already have run), a failure fails the turn.
        ({ steps, finishReason, response } = await withProviderRetry(
          async (attempt) => {
            const result = startResolve();
            // RESOLVE text is consumed but never forwarded: whether a step ends
            // in tool calls or not, its prose is working-out, not narration.
            let streamError: unknown;
            try {
              for await (const part of result.fullStream) {
                if (isOutputPart(part.type)) attempt.markStreamed();
                if (part.type === "text-delta" || part.type === "start-step") {
                  openStepSpan();
                } else if (part.type === "tool-call") {
                  openStepSpan();
                  stepToolNames.push(part.toolName);
                } else if (part.type === "finish-step") {
                  stepFinishReason = part.finishReason;
                  if (stepSpan) {
                    cacheTally.resolveStep(
                      stepSpan,
                      stepIndex,
                      part.response.modelId,
                      readCacheUsage(part.usage, part.providerMetadata),
                      resolveCacheMarked
                    );
                  }
                  closeStepSpan("ok");
                } else if (part.type === "error") {
                  streamError = part.error;
                }
              }
            } catch (err) {
              closeStepSpan(err);
              throw err;
            }
            closeStepSpan(streamError !== undefined ? streamError : "ok");
            if (streamError !== undefined) throw toStreamError(streamError);

            return {
              steps: normalizeSteps(await result.steps),
              finishReason: await result.finishReason,
              response: await result.response,
            };
          },
          {
            policy: retryPolicy,
            signal: request.signal,
            onRetry: (info) => recordRetry(resolveSpan, info),
          }
        ));
      } catch (err) {
        endChildSpan(resolveSpan, err);
        request.stream.flush();
        throw err;
      }
      const toolsUsed = steps.flatMap((step) => step.toolCalls.map((call) => call.toolName));
      const outcome =
        finishReason === "tool-calls" && steps.length >= request.stepCap ? "capped" : "ok";
      resolveSpan.setAttribute("frame.outcome", outcome);
      endChildSpan(resolveSpan, "ok");

      // ── DECIDE ───────────────────────────────────────────────────────
      // A turn that ends RESOLVE on a decision stops here: NARRATE waits for
      // the player's answer and runs later through `narrate` below. A held
      // tool call (#577 S4) is such a decision: the player confirms or
      // rethinks it before it runs, so NARRATE and BOOKKEEP wait too.
      if (held) {
        request.stream.flush();
        return { steps, narration: "", finishReason, outcome, toolsUsed, paused: true, held };
      }
      if (request.pauseAfterResolve?.(steps)) {
        request.stream.flush();
        return { steps, narration: "", finishReason, outcome, toolsUsed, paused: true };
      }

      // ── NARRATE ──────────────────────────────────────────────────────
      // Runs every turn, capped ones included. The provider-specific
      // response transcript stays inside this adapter; the host only sees
      // canonical messages, normalized steps and final prose.
      const narrated = await narrateOver(models.narrate, {
        system,
        messages: [...messages, ...response.messages],
        tools,
        signal: request.signal,
        stream: request.stream,
        telemetryMetadata,
        cacheTally,
        retryPolicy,
      });
      const narration = narrated.narration;
      finishReason = narrated.finishReason;

      // ── BOOKKEEP ─────────────────────────────────────────────────────
      // Only now that every narration delta is out: the player reads the
      // prose while the turn is recorded. Never fails the turn.
      if (!request.bookkeep) {
        return { steps, narration, finishReason, outcome, toolsUsed };
      }
      const bookkept = await bookkeepOver(models.narrate, {
        system,
        messages: [...messages, ...response.messages],
        narration,
        tools: request.tools,
        bookkeep: request.bookkeep,
        toolContext: request.toolContext,
        executeTool: request.executeTool,
        signal: request.signal,
        telemetryMetadata,
      });
      if (bookkept.error !== undefined) {
        logBookkeepFailure(request.toolContext.sessionId, request.signal, bookkept.error);
      }
      // Partial on a failure: the steps whose tools already ran (#1187).
      return { steps, narration, finishReason, outcome, toolsUsed, bookkeeping: bookkept.steps };
    },

    async narrate(request: HostGMNarrateRequest): Promise<HostGMNarrateResult> {
      return narrateOver(models.narrate, {
        system: toSystemMessages(request.system),
        messages: request.messages,
        signal: request.signal,
        stream: request.stream,
        telemetryMetadata: { sessionId: request.toolContext.sessionId, turn: request.turn },
        cacheTally: createCacheTally(),
        retryPolicy,
      });
    },

    async bookkeep(request: HostGMBookkeepRequest): Promise<HostGMBookkeepResult> {
      return bookkeepOver(models.narrate, {
        system: toSystemMessages(request.system),
        messages: request.messages,
        narration: request.narration,
        tools: request.tools,
        bookkeep: request.bookkeep,
        toolContext: request.toolContext,
        executeTool: request.executeTool,
        signal: request.signal,
        telemetryMetadata: { sessionId: request.toolContext.sessionId, turn: request.turn },
      });
    },
  };
}

/** A failed or aborted BOOKKEEP is logged, never thrown out of the turn. */
export function logBookkeepFailure(
  sessionId: string | undefined,
  signal: AbortSignal | undefined,
  err: unknown
): void {
  const what = signal?.aborted ? "aborted" : "failed";
  console.warn(
    `[api-sdk-turn] BOOKKEEP ${what} for session ${sessionId ?? "(unknown)"}; ` +
      "committing the turn with only the steps that ran:",
    err
  );
}

/**
 * BOOKKEEP — one tool-only call over the transcript NARRATE read, then
 * NARRATE's prompt and its narration (as the GM's own reply), then
 * `bookkeep.prompt`. Offers only `bookkeep.toolNames` (among `tools`), stops
 * after {@link BOOKKEEP_STEP_CAP} steps, and never streams: its text is
 * discarded.
 *
 * Never throws for a failure or abort: it resolves with `error` set and the
 * steps whose tools already ran (#1187) — those tools have persisted their
 * effects, so the caller must keep their results. A step cut off mid-way
 * keeps the tool results it streamed before the failure.
 */
async function bookkeepOver(
  model: LanguageModel,
  input: {
    system: SystemModelMessage[];
    /** The transcript NARRATE read, before its prompt. */
    messages: ModelMessage[];
    narration: string;
    tools: HostGMTurnRequest["tools"];
    bookkeep: HostGMBookkeepSpec;
    toolContext: HostGMTurnRequest["toolContext"];
    executeTool?: HostGMTurnToolExecutor;
    signal?: AbortSignal;
    telemetryMetadata: { sessionId?: string; turn?: number };
  }
): Promise<HostGMBookkeepResult> {
  const span = startChildSpan("frame:bookkeep", { "frame.phase": "BOOKKEEP" });
  // Steps as they finish on the stream, plus the step in flight, so a
  // failure partway still reports every tool that already ran.
  const finished: HostGMTurnStep[] = [];
  let current: HostGMTurnStep = { text: "", toolCalls: [], toolResults: [] };
  const ranSoFar = (): HostGMTurnStep[] =>
    current.toolResults.length > 0 ? [...finished, current] : [...finished];
  const recordToolNames = (steps: readonly HostGMTurnStep[]): void => {
    span.setAttribute(
      "step.tool_names",
      steps.flatMap((step) => step.toolCalls.map((call) => call.toolName)).join(",") || "(none)"
    );
  };
  try {
    input.signal?.throwIfAborted();
    const allowed = new Set(input.bookkeep.toolNames);
    // Only the bookkeeping tools are registered, so a model that names any
    // other tool cannot run it here.
    const selected = input.tools.filter((definition) => allowed.has(definition.name));
    const tools = toAISDKTools(selected, input.toolContext, input.executeTool, {
      name: "frame:tool",
      phase: "BOOKKEEP",
    });
    const activeTools = selected.map((definition) => definition.name);
    const messages: ModelMessage[] = [
      ...input.messages,
      { role: "user", content: NARRATE_PROMPT },
      // An empty assistant turn is rejected by some providers.
      { role: "assistant", content: input.narration || "(no narration)" },
      { role: "user", content: input.bookkeep.prompt },
    ];
    const result = streamText({
      model,
      system: input.system,
      messages,
      tools,
      stopWhen: stepCountIs(BOOKKEEP_STEP_CAP),
      prepareStep: ({ messages: stepMessages }) => ({
        activeTools,
        messages: withTrailingCacheBreakpoint(stepMessages),
      }),
      abortSignal: input.signal,
      ...getTelemetryConfig("frame-bookkeep", input.telemetryMetadata),
    });
    // Drained, never forwarded: BOOKKEEP's text is not narration.
    let streamError: unknown;
    for await (const part of result.fullStream) {
      if (part.type === "text-delta") {
        current.text += part.text;
      } else if (part.type === "tool-call") {
        current.toolCalls.push({
          toolCallId: part.toolCallId,
          toolName: part.toolName,
          input: part.input,
        });
      } else if (part.type === "tool-result") {
        current.toolResults.push(...normalizeToolResults([part]));
      } else if (part.type === "finish-step") {
        finished.push(current);
        current = { text: "", toolCalls: [], toolResults: [] };
      } else if (part.type === "error") {
        streamError = part.error;
      }
    }
    if (streamError !== undefined) throw toStreamError(streamError);
    input.signal?.throwIfAborted();
    const steps = normalizeSteps(await result.steps);
    recordToolNames(steps);
    endChildSpan(span, "ok");
    return { steps };
  } catch (err) {
    const steps = ranSoFar();
    recordToolNames(steps);
    endChildSpan(span, err);
    return { steps, error: err };
  }
}

/**
 * NARRATE — one tool-disabled call over `messages` plus
 * {@link NARRATE_PROMPT}, streaming its prose through `stream`. A turn runs
 * it right after RESOLVE (with the RESOLVE transcript), and a turn resumed
 * after a DECIDE pause runs it alone (with the results in canonical form).
 */
async function narrateOver(
  model: LanguageModel,
  input: {
    system: SystemModelMessage[];
    messages: ModelMessage[];
    /** RESOLVE's registered tools, kept so NARRATE's request shape matches. */
    tools?: ReturnType<typeof toAISDKTools>;
    signal?: AbortSignal;
    stream: HostGMTurnStreamSink;
    telemetryMetadata: { sessionId?: string; turn?: number };
    /** Records the call's prompt-cache usage on frame:narrate (#1291 S1). */
    cacheTally: CacheTally;
    retryPolicy: ProviderRetryPolicy;
  }
): Promise<HostGMNarrateResult> {
  let visibleStreamed = false;
  const emitNarration = (chunk: string): void => {
    let text = chunk;
    if (!visibleStreamed) {
      text = text.replace(/^\s+/, "");
      if (!text) return;
      visibleStreamed = true;
    }
    input.stream.delta(text);
  };

  let narration = "";
  let finishReason: string;
  const narrateSpan = startChildSpan("frame:narrate", { "frame.phase": "NARRATE" });
  try {
    // An abort that landed during RESOLVE ends the turn here, not in a
    // NARRATE call that would only be cancelled.
    input.signal?.throwIfAborted();
    const followupMessages: ModelMessage[] = [
      ...input.messages,
      { role: "user", content: NARRATE_PROMPT },
    ];
    // Retried under GM_PROVIDER_RETRY (#1291 E3) only before any output
    // has streamed: partial prose the player saw is never replayed.
    const attemptNarrate = async (attempt: ProviderRetryAttempt) => {
      const followup = streamText({
        model,
        experimental_transform: channelMarkerTransform(),
        system: input.system,
        // The breakpoint walks onto the NARRATE prompt, the same way it
        // walks forward over RESOLVE's steps (still two markers total).
        // Caveat: Anthropic caches tools → system → messages, and NARRATE
        // advertises no tools, so its prefix cannot match RESOLVE's tool
        // block; the marker caches NARRATE's own prefix for a retry.
        messages: withTrailingCacheBreakpoint(followupMessages),
        ...(input.tools ? { tools: input.tools, activeTools: [] } : {}),
        toolChoice: "none",
        abortSignal: input.signal,
        // The AI SDK's own retries are off: GM_PROVIDER_RETRY is the only layer.
        maxRetries: 0,
        ...getTelemetryConfig("frame-narrate", input.telemetryMetadata),
      });
      let followupError: unknown;
      for await (const part of followup.fullStream) {
        if (isOutputPart(part.type)) attempt.markStreamed();
        if (part.type === "text-delta") emitNarration(part.text);
        else if (part.type === "finish-step") {
          input.cacheTally.narrate(narrateSpan, readCacheUsage(part.usage, part.providerMetadata));
        } else if (part.type === "error") followupError = part.error;
      }
      if (followupError !== undefined) throw toStreamError(followupError);
      input.signal?.throwIfAborted();
      return {
        text: (await followup.text).trim(),
        // The turn's finish reason is NARRATE's: a NARRATE cut off at the
        // token limit reports "length". `outcome` still records a RESOLVE
        // that hit the step cap.
        finishReason: await followup.finishReason,
      };
    };
    const narrated = await withProviderRetry(attemptNarrate, {
      policy: input.retryPolicy,
      signal: input.signal,
      onRetry: (info) => recordRetry(narrateSpan, info),
    });
    narration = narrated.text;
    finishReason = narrated.finishReason;
    narrateSpan.setAttribute("frame.finish_reason", finishReason);
    endChildSpan(narrateSpan, "ok");
  } catch (err) {
    endChildSpan(narrateSpan, err);
    input.stream.flush();
    // A failed NARRATE fails the turn, aborted or not. Partial prose may
    // already have streamed, so committing a fallback line would leave
    // the stored narration disagreeing with what the player saw; the
    // turn fails and can be retried instead.
    if (!input.signal?.aborted) {
      console.warn("[api-sdk-turn] NARRATE call failed:", err);
    }
    throw err;
  }
  input.stream.flush();
  return { narration, finishReason };
}
