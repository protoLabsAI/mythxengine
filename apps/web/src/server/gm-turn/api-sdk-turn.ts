/** AI SDK implementation of the host-owned GM-turn port. */

import {
  stepCountIs,
  streamText,
  type LanguageModel,
  type ModelMessage,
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
import { toAISDKTools } from "../../lib/tool-adapter";
import type {
  HostGMTurnPort,
  HostGMTurnRequest,
  HostGMTurnResult,
  HostGMTurnStep,
  HostGMTurnToolResult,
} from "./host-turn";

/**
 * Preserve a non-Error stream failure (e.g. a {code, retryAfter} object) in
 * the thrown message instead of collapsing it to "[object Object]".
 */
function toStreamError(value: unknown): Error {
  if (value instanceof Error) return value;
  if (typeof value === "string") return new Error(value);
  try {
    return new Error(JSON.stringify(value) ?? String(value));
  } catch {
    return new Error(String(value));
  }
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

/**
 * Bind the currently selected API model to the provider-neutral turn port.
 * Selection remains deliberately fixed to this adapter in frame/executor.ts;
 * native activation belongs to #666; the host ledger wraps this adapter.
 */
export function createApiSdkGMTurnPort(model: LanguageModel): HostGMTurnPort {
  return {
    transport: "api-sdk",
    async run(request: HostGMTurnRequest): Promise<HostGMTurnResult> {
      const messages: ModelMessage[] = request.messages;
      // Two ordered system blocks: the session-stable block carries the
      // Anthropic cache breakpoint, the per-turn block carries none. Reused
      // verbatim by the narration recovery pass below so it reads the same
      // cached prefix.
      const system = toSystemMessages(request.system);
      const tools = toAISDKTools(request.tools, request.toolContext, request.executeTool, {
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

      const result = streamText({
        model,
        system,
        messages,
        tools,
        stopWhen: stepCountIs(request.stepCap),
        prepareStep: async ({ messages: stepMessages }) => ({
          // The provider sees only the host-selected subset for this step.
          // De-duplicate and intersect defensively so a faulty resolver cannot
          // expand the fixed turn-level allowlist.
          activeTools: [
            ...new Set(
              (await request.resolveActiveToolNames()).filter((name) => allowedToolNames.has(name))
            ),
          ],
          // Cache breakpoint on the step's last message. On step 1 it marks
          // the current input; on later steps it walks forward over the
          // accumulated tool transcript, so each step reads the previous
          // ones from cache. Exactly one message breakpoint plus the stable
          // system block = two per request, under Anthropic's max of four.
          messages: withTrailingCacheBreakpoint(stepMessages),
        }),
        experimental_transform: channelMarkerTransform(),
        abortSignal: request.signal,
        ...getTelemetryConfig("frame-turn", telemetryMetadata),
      });

      // A step that ends in tool calls contains model working-out, not player
      // narration. Buffer until finish-step classifies it. This same filter is
      // used for both the live stream and the persisted narration below.
      let visibleStreamed = false;
      let stepBreakPending = false;
      let stepBuffer = "";
      let stepUsedTools = false;

      const emitNarration = (chunk: string): void => {
        let text = chunk;
        if (!visibleStreamed || stepBreakPending) {
          text = text.replace(/^\s+/, "");
          if (!text) return;
          if (stepBreakPending) request.stream.delta("\n\n");
          stepBreakPending = false;
          visibleStreamed = true;
        }
        request.stream.delta(text);
      };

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

      let streamError: unknown;
      try {
        for await (const part of result.fullStream) {
          if (part.type === "text-delta") {
            openStepSpan();
            stepBuffer += part.text;
          } else if (part.type === "tool-call") {
            openStepSpan();
            stepUsedTools = true;
            stepToolNames.push(part.toolName);
          } else if (part.type === "finish-step") {
            stepFinishReason = part.finishReason;
            closeStepSpan("ok");
            if (!stepUsedTools && stepBuffer.trim()) emitNarration(stepBuffer);
            stepBuffer = "";
            stepUsedTools = false;
          } else if (part.type === "start-step") {
            openStepSpan();
            if (visibleStreamed) stepBreakPending = true;
          } else if (part.type === "error") {
            streamError = part.error;
          }
        }
      } catch (err) {
        closeStepSpan(err);
        request.stream.flush();
        throw err;
      }
      closeStepSpan(streamError !== undefined ? streamError : "ok");
      request.stream.flush();

      if (streamError !== undefined) {
        throw toStreamError(streamError);
      }

      const sdkSteps = await result.steps;
      const steps = normalizeSteps(sdkSteps);
      const finishReason = await result.finishReason;
      const toolsUsed = steps.flatMap((step) => step.toolCalls.map((call) => call.toolName));
      const outcome =
        finishReason === "tool-calls" && steps.length >= request.stepCap ? "capped" : "ok";

      let narration = steps
        .filter((step) => step.toolCalls.length === 0)
        .map((step) => step.text.trim())
        .filter(Boolean)
        .join("\n\n");

      // A tool-only/capped turn receives one tool-disabled continuation. The
      // provider-specific response transcript stays inside this adapter; the
      // host only sees canonical messages, normalized steps and final prose.
      if (!narration) {
        setActiveSpanAttributes({ "frame.recovery_pass": true });
        const recoverySpan = startChildSpan("frame:narration_recovery", {
          "frame.phase": "NARRATE",
        });
        try {
          const response = await result.response;
          const followupMessages: ModelMessage[] = [
            ...messages,
            ...response.messages,
            {
              role: "user",
              content:
                "Write the narration beat for what just happened: 2–5 sentences " +
                "of pure prose, second person, present tense. No tool calls, no " +
                "headings, no questions.",
            },
          ];
          const followup = streamText({
            model,
            experimental_transform: channelMarkerTransform(),
            system,
            messages: followupMessages,
            tools,
            activeTools: [],
            toolChoice: "none",
            abortSignal: request.signal,
            ...getTelemetryConfig("frame-narration-recovery", telemetryMetadata),
          });
          for await (const part of followup.fullStream) {
            if (part.type === "text-delta") emitNarration(part.text);
          }
          request.stream.flush();
          narration = (await followup.text).trim();
          endChildSpan(recoverySpan, "ok");
        } catch (err) {
          endChildSpan(recoverySpan, err);
          if (request.signal?.aborted) throw err;
          console.warn("[api-sdk-turn] narration recovery pass failed:", err);
        }
      } else {
        setActiveSpanAttributes({ "frame.recovery_pass": false });
      }

      return { steps, narration, finishReason, outcome, toolsUsed };
    },
  };
}
