/** AI SDK implementation of the host-owned GM-turn port. */

import {
  stepCountIs,
  streamText,
  type LanguageModel,
  type ModelMessage,
  type ToolCallPart,
} from "ai";
import { channelMarkerTransform } from "../../lib/chat/channel-marker-filter";
import { toAISDKTools } from "../../lib/tool-adapter";
import type {
  HostGMTurnPort,
  HostGMTurnRequest,
  HostGMTurnResult,
  HostGMTurnStep,
  HostGMTurnToolResult,
} from "./host-turn";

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
 * Bind the currently selected API model to the provider-neutral turn port.
 * Selection remains deliberately fixed to this adapter in frame/executor.ts;
 * native activation belongs to #666; the host ledger wraps this adapter.
 */
export function createApiSdkGMTurnPort(model: LanguageModel): HostGMTurnPort {
  return {
    transport: "api-sdk",
    async run(request: HostGMTurnRequest): Promise<HostGMTurnResult> {
      const messages: ModelMessage[] = request.messages;
      const tools = toAISDKTools(request.tools, request.toolContext, request.executeTool);
      const allowedToolNames = new Set(Object.keys(tools));

      const result = streamText({
        model,
        system: request.system,
        messages,
        tools,
        stopWhen: stepCountIs(request.stepCap),
        prepareStep: async () => ({
          // The provider sees only the host-selected subset for this step.
          // De-duplicate and intersect defensively so a faulty resolver cannot
          // expand the fixed turn-level allowlist.
          activeTools: [
            ...new Set(
              (await request.resolveActiveToolNames()).filter((name) => allowedToolNames.has(name))
            ),
          ],
        }),
        experimental_transform: channelMarkerTransform(),
        abortSignal: request.signal,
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

      let streamError: unknown;
      for await (const part of result.fullStream) {
        if (part.type === "text-delta") {
          stepBuffer += part.text;
        } else if (part.type === "tool-call") {
          stepUsedTools = true;
        } else if (part.type === "finish-step") {
          if (!stepUsedTools && stepBuffer.trim()) emitNarration(stepBuffer);
          stepBuffer = "";
          stepUsedTools = false;
        } else if (part.type === "start-step") {
          if (visibleStreamed) stepBreakPending = true;
        } else if (part.type === "error") {
          streamError = part.error;
        }
      }
      request.stream.flush();

      if (streamError !== undefined) {
        throw streamError instanceof Error ? streamError : new Error(String(streamError));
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
            system: request.system,
            messages: followupMessages,
            tools,
            activeTools: [],
            toolChoice: "none",
            abortSignal: request.signal,
          });
          for await (const part of followup.fullStream) {
            if (part.type === "text-delta") emitNarration(part.text);
          }
          request.stream.flush();
          narration = (await followup.text).trim();
        } catch (err) {
          if (request.signal?.aborted) throw err;
          console.warn("[api-sdk-turn] narration recovery pass failed:", err);
        }
      }

      return { steps, narration, finishReason, outcome, toolsUsed };
    },
  };
}
