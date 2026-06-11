/**
 * Frame turn executor — runs ONE GM turn and returns the next GameFrame.
 *
 * The other half of the frame loop (project.ts is the state half):
 * player input → generateText with the same model/tools/system-prompt
 * plumbing as /api/chat → turn artifacts (narration, dialogue/shop/rest
 * bands) extracted from the turn's text + tool results → merged onto
 * the state projection.
 *
 * Scope notes:
 * - Whole-frame contract: the turn resolves fully server-side and the
 *   POST returns the complete GameFrame. While it resolves, narration
 *   text deltas stream to the session's chat channel (see
 *   ./stream-events.ts) so the frame page can show prose live.
 * - Suggested actions are static per scene type (combat verbs); GM-
 *   curated actions come later via a structured emit.
 * - take_rest resolves a rest mechanically, so its band carries the
 *   outcome summary as the camp event rather than pre-choice options.
 */

import { randomUUID } from "crypto";
import { streamText, stepCountIs } from "ai";
import { allSharedTools } from "@mythxengine/tools";
import { buildSystemPromptParts } from "@mythxengine/agents/system-prompt";
import type { FrameDialogue, FrameRest, FrameShop, GameFrame } from "@mythxengine/types";
import { getEventBus, createEvent } from "../eventBus";
import { getModel } from "../../lib/ai-provider";
import { toAISDKTools } from "../../lib/tool-adapter";
import { getActiveTools, type GamePhase } from "../../lib/active-tools";
import { createSqliteToolContext } from "../../lib/sqlite-tool-context";
import { projectGameFrame } from "./project";
import {
  FrameStreamEventTypes,
  frameChatChannel,
  type FrameNarrationDeltaPayload,
  type FrameTurnFinishedPayload,
  type FrameTurnStartedPayload,
} from "./stream-events";

const STEP_CAP = 12;

/** Minimum gap between FRAME_NARRATION_DELTA publishes (≤10 events/sec). */
const DELTA_FLUSH_INTERVAL_MS = 100;

export interface FrameTurnInput {
  /** Player intent — free text, or a suggested-action label. */
  text: string;
}

interface ToolResultLike {
  toolName: string;
  output?: unknown;
  result?: unknown;
}

function resultsOf(steps: Array<{ toolResults?: unknown[] }>): ToolResultLike[] {
  return steps.flatMap((s) => (s.toolResults ?? []) as ToolResultLike[]);
}

function outputOf<T>(results: ToolResultLike[], toolName: string): T | undefined {
  // Last call wins — if the GM opened two dialogues, frame the latest.
  for (let i = results.length - 1; i >= 0; i--) {
    if (results[i].toolName === toolName) {
      return (results[i].output ?? results[i].result) as T;
    }
  }
  return undefined;
}

const COMBAT_ACTIONS: GameFrame["actions"] = [
  { id: "attack", label: "Attack", kind: "attack", hint: "Pick a target", disabled: false },
  { id: "defend", label: "Defend", kind: "custom", disabled: false },
  { id: "item", label: "Item", kind: "use_item", disabled: false },
  { id: "flee", label: "Flee", kind: "move", hint: "Desperate", disabled: false },
];

/**
 * Run one GM turn for the session and return the next frame.
 * Throws on unknown session ("Session not found: …") and on credential
 * resolution failures (surface as 503 in the route).
 */
export async function runFrameTurn(sessionId: string, input: FrameTurnInput): Promise<GameFrame> {
  const ctx = createSqliteToolContext();
  const session = await ctx.sessions.get(sessionId);
  if (!session) {
    throw new Error(`Session not found: ${sessionId}`);
  }

  // Monotonic frame counter, persisted in the session's worldState bag.
  const worldState = (session.worldState ?? {}) as Record<string, unknown>;
  const turn = (typeof worldState.frameTurn === "number" ? worldState.frameTurn : 0) + 1;

  const model = getModel(undefined, "orchestrator");

  const { staticPart, dynamicPart } = await buildSystemPromptParts({
    sessionId,
    worldPackId: session.worldPackId ?? undefined,
    phase: "gameplay",
  });

  const frameInstruction = [
    "",
    "## FRAME TURN MODE",
    "Resolve the player's action with tools as needed, then reply with",
    "ONE narration beat for the next frame: 2–5 sentences of pure prose,",
    "second person, present tense. No headings, no lists, no tool talk,",
    "no questions like 'what do you do?' — the frame UI provides the",
    "action affordances.",
  ].join("\n");

  const allAITools = toAISDKTools(allSharedTools, ctx);
  const toolPhase: GamePhase = session.combat?.active ? "combat" : "exploration";
  const tools = getActiveTools(allAITools, toolPhase);

  // ── Streaming plumbing ───────────────────────────────────────────────
  // Narration deltas go out on the session chat channel as they arrive,
  // batched to at most one publish per DELTA_FLUSH_INTERVAL_MS. Publish
  // failures are swallowed: the live preview is best-effort, the turn
  // must still resolve.
  const turnToken = randomUUID();
  const channel = frameChatChannel(sessionId);
  const publishStreamEvent = <T>(type: string, payload: T): void => {
    try {
      getEventBus().publish(
        channel,
        createEvent(type, channel, payload, { type: "server" }, sessionId)
      );
    } catch (err) {
      console.warn(`[frame-executor] failed to publish ${type}:`, err);
    }
  };

  let pendingDelta = "";
  let pendingReset = false;
  let streamedAny = false;
  let lastFlushAt = 0;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  const flushDelta = (): void => {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!pendingDelta && !pendingReset) return;
    const payload: FrameNarrationDeltaPayload = pendingReset
      ? { turnToken, delta: pendingDelta, reset: true }
      : { turnToken, delta: pendingDelta };
    pendingDelta = "";
    pendingReset = false;
    lastFlushAt = Date.now();
    publishStreamEvent(FrameStreamEventTypes.NARRATION_DELTA, payload);
  };

  const queueDelta = (chunk: string): void => {
    pendingDelta += chunk;
    streamedAny = true;
    if (flushTimer) return;
    const elapsed = Date.now() - lastFlushAt;
    if (elapsed >= DELTA_FLUSH_INTERVAL_MS) flushDelta();
    else flushTimer = setTimeout(flushDelta, DELTA_FLUSH_INTERVAL_MS - elapsed);
  };

  publishStreamEvent<FrameTurnStartedPayload>(FrameStreamEventTypes.TURN_STARTED, {
    turnToken,
    turn,
  });

  try {
    const result = streamText({
      model,
      system: `${staticPart}\n\n${dynamicPart}${frameInstruction}`,
      messages: [{ role: "user", content: input.text }],
      tools,
      stopWhen: stepCountIs(STEP_CAP),
    });

    // Consume the full stream as it arrives. The frame's narration is
    // the LAST step's text (`result.text`), but the stream spans every
    // step — so when a new step starts after text already streamed, the
    // client's accumulated buffer is reset. In the common case (tools
    // first, one closing narration beat) no reset ever fires and the
    // accumulated stream equals the final narration exactly.
    let streamError: unknown;
    for await (const part of result.fullStream) {
      if (part.type === "text-delta") {
        queueDelta(part.text);
      } else if (part.type === "start-step") {
        if (streamedAny || pendingDelta) {
          pendingDelta = "";
          pendingReset = true;
        }
      } else if (part.type === "error") {
        streamError = part.error;
      }
    }
    flushDelta();

    if (streamError !== undefined) {
      throw streamError instanceof Error ? streamError : new Error(String(streamError));
    }

    // The result's awaitable promises read from internal buffers — the
    // stream above is already fully consumed (see dispatch.ts for the
    // same pattern).
    const [text, steps] = await Promise.all([result.text, result.steps]);

    // ── Merge turn artifacts onto the state projection ────────────────
    const frame = projectGameFrame(sessionId, { turn });
    if (!frame) {
      throw new Error(`Session disappeared during turn: ${sessionId}`);
    }

    const results = resultsOf(steps as Array<{ toolResults?: unknown[] }>);

    const dialogueOut = outputOf<{
      npcId: string;
      npcName: string;
      greeting: string;
      responses: string[];
      portrait?: string;
    }>(results, "start_dialogue");
    if (dialogueOut && Array.isArray(dialogueOut.responses)) {
      const dialogue: FrameDialogue = {
        npcId: dialogueOut.npcId,
        npcName: dialogueOut.npcName,
        npcPortraitUrl: dialogueOut.portrait ?? null,
        text: dialogueOut.greeting,
        responses: dialogueOut.responses.map((text, i) => ({ id: `r${i + 1}`, text })),
      };
      frame.dialogue = dialogue;
      frame.sceneType = "dialogue";
    }

    const shopOut = outputOf<{
      shopName: string;
      shopkeeperName?: string;
      playerGold: number;
      items: Array<{
        id?: string;
        name: string;
        price?: number;
        rarity?: string;
        description?: string;
      }>;
    }>(results, "browse_shop");
    if (shopOut && Array.isArray(shopOut.items)) {
      const shop: FrameShop = {
        shopName: shopOut.shopName,
        keeperName: shopOut.shopkeeperName ?? "Shopkeeper",
        keeperPortraitUrl: null,
        playerGold: shopOut.playerGold,
        flavor: "",
        items: shopOut.items.map((it, i) => ({
          id: it.id ?? `item-${i + 1}`,
          name: it.name,
          price: it.price ?? 0,
          rarity: (it.rarity ?? "common") as FrameShop["items"][number]["rarity"],
          blurb: it.description ?? "",
        })),
      };
      frame.shop = shop;
      frame.sceneType = "shop";
    }

    const restOut = outputOf<{ summary: string }>(results, "take_rest");
    if (restOut && typeof restOut.summary === "string") {
      const rest: FrameRest = {
        haven: frame.location ?? "Camp",
        options: [],
        campEvent: restOut.summary,
      };
      frame.rest = rest;
      frame.sceneType = "rest";
    }

    frame.narration = text.trim() || "The moment passes in silence.";
    if (frame.sceneType === "combat" && frame.actions.length === 0) {
      frame.actions = COMBAT_ACTIONS;
    }

    // Persist counter + the played frame ONLY on success — failed turns
    // must not burn turn numbers, and GET /frame must return this beat.
    const fresh = await ctx.sessions.get(sessionId);
    if (fresh) {
      fresh.worldState = { ...(fresh.worldState ?? {}), frameTurn: turn, lastFrame: frame };
      await ctx.sessions.save(fresh);
    }

    publishStreamEvent<FrameTurnFinishedPayload>(FrameStreamEventTypes.TURN_FINISHED, {
      turnToken,
      turn,
      status: "ok",
    });

    return frame;
  } catch (err) {
    // Stop any pending delta flush, then close the stream marker so
    // subscribers don't wait on a turn that already failed (the POST
    // surfaces the actual error).
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    publishStreamEvent<FrameTurnFinishedPayload>(FrameStreamEventTypes.TURN_FINISHED, {
      turnToken,
      turn,
      status: "error",
    });
    throw err;
  }
}
