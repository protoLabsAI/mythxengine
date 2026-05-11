/**
 * dispatch_subagent — orchestrator-side tool that runs a focused
 * sub-loop with a narrowed tool surface and a persona-specific
 * system prompt. Mirror of cc-2.18's `coordinator/coordinatorMode.ts`
 * (`ASYNC_AGENT_ALLOWED_TOOLS` narrowing + a single-beat brief).
 *
 * MVP: one persona (`npc_dialogue`). The dispatcher is non-streaming
 * — it returns a single structured result the orchestrator weaves
 * into its narration. Future personas (combat_runner, scene_framer)
 * follow the same plug-in pattern via `SUBAGENT_PERSONAS`.
 *
 * Why a tool, not a separate route? The orchestrator already has
 * the conversational frame; pulling out into a sibling route would
 * mean re-establishing context. As a tool the orchestrator can
 * dispatch mid-turn, get the result, and continue narrating in the
 * same response stream.
 */

import { tool } from "ai";
import { streamText, stepCountIs } from "ai";
import { z } from "zod";
import { allSharedTools } from "@mythxengine/tools";
import type { ToolContext } from "@mythxengine/types";
import { getModel } from "@/lib/ai-provider";
import { channelMarkerTransform } from "@/lib/chat/channel-marker-filter";
import { toAISDKTools } from "@/lib/tool-adapter";
import { withSessionSpan } from "@mythxengine/agents";
import { SUBAGENT_PERSONAS, listPersonas } from "./personas";

function describePersonas(): string {
  return listPersonas()
    .map((p) => `- \`${p.name}\` — ${p.description}`)
    .join("\n");
}

export const DispatchSubagentInputSchema = z.object({
  persona: z
    .string()
    .trim()
    .min(1, "persona is required")
    .describe(
      "The persona to dispatch. See the bullet list in this tool's description for available names."
    ),
  brief: z
    .string()
    .trim()
    .min(1, "brief is required")
    .describe(
      "Concrete instructions for the subagent: who/what to address, the player's last words or action, current scene context, tone hints. Be specific — the subagent doesn't see the conversation history."
    ),
});

export type DispatchSubagentInput = z.infer<typeof DispatchSubagentInputSchema>;

export interface DispatchSubagentResult {
  status: "ok" | "denied";
  persona?: string;
  /**
   * Character count of the subagent's prose. The actual prose is NOT
   * returned — it already streamed directly to the user via
   * `writer.merge` inside the dispatcher. Returning the text would
   * tempt the orchestrator to relay it (re-emit it as its own text),
   * which is precisely the prose emission we're moving off the smart
   * model. The orchestrator only needs to know the dispatch landed
   * (status: ok) and roughly how much prose flowed — for pacing
   * decisions about whether to dispatch again or finish the turn.
   */
  charCount?: number;
  toolsUsed?: string[];
  steps?: number;
  reason?: string;
}

/**
 * Per-turn dispatch budget. The orchestrator could in principle call
 * `dispatch_subagent` unboundedly within a single chat turn — the
 * subagent's own `stepCap` is internal and doesn't gate the parent's
 * call rate. Combined, that multiplies inference latency and cost
 * sharply: 5 dispatches × 8 steps = 40 sub-LLM calls per turn.
 *
 * Gate at 3 dispatches per chat request. The factory closes over a
 * counter scoped to its `createDispatchSubagentTool` call, so each
 * `/api/chat` POST gets a fresh budget; the 4th call in a turn
 * returns a structured `denied` result instead of running.
 */
const MAX_DISPATCHES_PER_TURN = 8;

/**
 * Build a dispatch_subagent tool bound to the given orchestrator
 * ToolContext. Captured at request time so the subagent's tool calls
 * land in the same session storage / event bus / turn-id grouping,
 * and so the per-turn dispatch budget below resets per request.
 */
export function createDispatchSubagentTool(ctx: ToolContext) {
  let dispatchCount = 0;
  return tool({
    description: `Hand off a single beat to a focused subagent with a narrowed tool surface and a persona-specific voice. The subagent runs once, returns one structured result, then control comes back to you. Use when a moment deserves a sharper voice than your broad narration (e.g. a charged NPC line) or a tight, audited side-task.\n\nLimit: at most ${MAX_DISPATCHES_PER_TURN} dispatches per chat turn — pick the moments that most benefit from focused-subagent handling.\n\nAvailable personas:\n${describePersonas()}\n\nThe subagent does NOT see the conversation history — your \`brief\` is its entire context. Give it: who to address, what just happened in the player's words/actions, the relevant scene state, and any tone cues.`,
    inputSchema: DispatchSubagentInputSchema,
    execute: async ({ persona, brief }): Promise<DispatchSubagentResult> => {
      // Enforce the per-turn dispatch budget BEFORE looking up the
      // persona. Both unknown-persona and over-budget should fail
      // fast with a structured deny so the orchestrator can adapt.
      if (dispatchCount >= MAX_DISPATCHES_PER_TURN) {
        return {
          status: "denied",
          reason: `Dispatch budget exhausted: at most ${MAX_DISPATCHES_PER_TURN} subagent calls per chat turn. Continue narrating directly.`,
        };
      }
      dispatchCount += 1;

      const config = SUBAGENT_PERSONAS[persona];
      if (!config) {
        return {
          status: "denied",
          reason: `Unknown persona "${persona}". Available: ${Object.keys(SUBAGENT_PERSONAS).join(", ")}.`,
        };
      }

      // Resolve tools by name against the shared registry. Drop unknown
      // names with a warning rather than throwing — a stale persona
      // config shouldn't break the orchestrator. If everything drops,
      // the subagent runs without tools (still useful for pure
      // narration personas).
      const subTools = allSharedTools.filter((t) => config.toolNames.includes(t.name));
      const dropped = config.toolNames.filter((n) => !subTools.some((t) => t.name === n));
      if (dropped.length > 0) {
        console.warn(
          `[dispatch_subagent] persona "${persona}" references unknown tools: ${dropped.join(", ")}. Continuing with the rest.`
        );
      }
      const subToolSet = toAISDKTools(subTools, ctx);

      // Each persona declares its own RPG agent role; the connections
      // resolver picks the tier+model from there. This lets the smart
      // orchestrator dispatch narration beats to fast/creative tiers
      // (e.g. scene-framer, combat-narrator, deep-roleplay) without
      // burning smart capacity on prose generation.
      const model = getModel(undefined, config.role);

      // Open a parent OTel span so the AI SDK's auto-instrumented
      // streamText spans nest under one named, attributed parent —
      // makes the subagent dispatch visible as a distinct unit in
      // Langfuse instead of an anonymous LLM call hanging off the
      // chat turn. Attributes carry the persona + brief-length so
      // training-corpus analysis can group by persona.
      //
      // Span is gated on having a real sessionId. The chat route
      // always sets ctx.sessionId at request scope, so this is the
      // expected path. The bare `runInner` fallback exists only for
      // non-chat callers (MCP scripts, unit tests) that legitimately
      // have no session — folding them into a shared placeholder
      // span ("unknown-session") would pile unrelated traces under
      // one parent and ruin per-session trace analysis.
      const runInner = async () => {
        // streamText (not generateText) so the subagent's text can
        // be merged into the parent response stream IF the chat
        // route gave us a writer. The result's promises (`text`,
        // `steps`) still resolve in parallel for the tool-result
        // metadata; they read from internal buffers and don't
        // require us to consume the stream ourselves.
        const result = streamText({
          model,
          system: config.systemPrompt,
          messages: [{ role: "user", content: brief }],
          tools: subToolSet,
          stopWhen: stepCountIs(config.stepCap),
          // Strip tokenizer special-token leaks (e.g. gpt-oss /
          // Harmony `<|channel>thought<channel|>` blocks) before
          // the subagent's text-delta chunks reach the parent
          // writer. The chat route applies the same transform on
          // the orchestrator stream; doing it here covers the
          // subagent path too since dispatched fast-tier models
          // are the more frequent source.
          experimental_transform: channelMarkerTransform(),
          // Inherit the parent request's abort signal so a stop-
          // button click cancels the subagent's sub-loop too.
          // Without this, a dispatched subagent could keep
          // running its 5-8 steps after the user has already
          // aborted.
          ...(ctx.abortSignal ? { abortSignal: ctx.abortSignal } : {}),
        });

        // If the chat route plumbed a writer onto the ToolContext,
        // splice the subagent's UI message stream into the parent
        // response. The subagent's prose then arrives at the user
        // interleaved with the orchestrator's tool events — no
        // relay-via-tool-result needed.
        //
        // In non-chat contexts (MCP, scripts, tests) the writer is
        // undefined; we still await `result.text` below so the
        // tool result carries the prose for legacy consumers.
        if (ctx.streamWriter) {
          ctx.streamWriter.merge(result.toUIMessageStream() as ReadableStream<unknown>);
        }

        const [text, steps] = await Promise.all([result.text, result.steps]);
        const toolsUsed = steps.flatMap(
          (s) => s.toolCalls?.map((c: { toolName: string }) => c.toolName) ?? []
        );

        // Do NOT return `response: text` — the subagent's prose
        // already streamed to the user via writer.merge.
        // Returning it here would tempt the orchestrator to relay
        // (re-emit) it as its own text, which is the prose
        // emission this whole architecture is designed to keep
        // off the smart model.
        return {
          status: "ok" as const,
          persona,
          charCount: text.length,
          toolsUsed,
          steps: steps.length,
        };
      };
      try {
        if (!ctx.sessionId) {
          // Non-chat caller — run without a session-scoped span.
          // OTel's auto-instrumentation still produces spans for
          // the streamText call; they just won't roll up under a
          // named `subagent:<persona>` parent.
          return await runInner();
        }
        return await withSessionSpan(
          `subagent:${persona}`,
          ctx.sessionId,
          {
            "subagent.persona": persona,
            "subagent.role": config.role,
            "subagent.step_cap": config.stepCap,
            "subagent.brief_length": brief.length,
            ...(ctx.currentTurnId ? { "chat.turn_id": ctx.currentTurnId } : {}),
          },
          runInner
        );
      } catch (err) {
        // Subagent failures should not break the parent turn —
        // surface a sanitized reason so the orchestrator can fall
        // back to direct narration. Full detail (provider error
        // messages, stack traces) goes to server logs only —
        // returning the raw err.message to the LLM tool result risks
        // leaking provider internals into the model-visible context
        // (and from there, potentially into narration).
        const detail = err instanceof Error ? err.message : String(err);
        console.error("[dispatch_subagent] execution failed", { persona, error: detail });
        return {
          status: "denied",
          persona,
          reason: `Subagent dispatch failed for persona "${persona}". Continue narrating directly.`,
        };
      }
    },
  });
}
