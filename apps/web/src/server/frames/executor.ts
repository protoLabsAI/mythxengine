/**
 * Frame turn executor — runs ONE GM turn and returns the next GameFrame.
 *
 * The other half of the frame loop (project.ts is the state half):
 * player input → generateText with the same model/tools/system-prompt
 * plumbing as /api/chat → turn artifacts (narration, dialogue/shop/rest
 * bands) extracted from the turn's text + tool results → merged onto
 * the state projection.
 *
 * v1 scope notes:
 * - Non-streaming: the frame surface renders whole frames, so the turn
 *   resolves fully server-side before the frame ships.
 * - Suggested actions are static per scene type (combat verbs); GM-
 *   curated actions come later via a structured emit.
 * - take_rest resolves a rest mechanically, so its band carries the
 *   outcome summary as the camp event rather than pre-choice options.
 */

import { generateText, stepCountIs } from "ai";
import { allSharedTools } from "@mythxengine/tools";
import { buildSystemPromptParts } from "@mythxengine/agents/system-prompt";
import type { FrameDialogue, FrameRest, FrameShop, GameFrame } from "@mythxengine/types";
import { getModel } from "../../lib/ai-provider";
import { toAISDKTools } from "../../lib/tool-adapter";
import { getActiveTools, type GamePhase } from "../../lib/active-tools";
import { createSqliteToolContext } from "../../lib/sqlite-tool-context";
import { projectGameFrame } from "./project";

const STEP_CAP = 12;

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

  const result = await generateText({
    model,
    system: `${staticPart}\n\n${dynamicPart}${frameInstruction}`,
    messages: [{ role: "user", content: input.text }],
    tools,
    stopWhen: stepCountIs(STEP_CAP),
  });

  // ── Merge turn artifacts onto the state projection ──────────────────
  const frame = projectGameFrame(sessionId, { turn });
  if (!frame) {
    throw new Error(`Session disappeared during turn: ${sessionId}`);
  }

  const results = resultsOf(result.steps as Array<{ toolResults?: unknown[] }>);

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

  frame.narration = result.text.trim() || "The moment passes in silence.";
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

  return frame;
}
