/**
 * Action Round API
 *
 * Manages action rounds — the core multiplayer mechanic where ALL players
 * (human + AI) submit actions simultaneously.
 *
 * POST /api/sessions/[sessionId]/action-round
 *   - { action: "start", prompt, options?, timeoutSeconds? } → start a new round
 *   - { action: "submit", playerId, characterName, response, optionId? } → submit one player's action
 *
 * GET /api/sessions/[sessionId]/action-round
 *   - Returns current round state (for polling)
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { getEventBus, Channels, createEvent, EventTypes } from "@/server/eventBus";
import { requireSession, requireHost } from "@/lib/session-auth";
import { getPCPlayers } from "@/lib/session-helpers";
import type { Player } from "@mythxengine/types";
import { getCompanionDecision } from "@/lib/ai-companion-agent";
import type { CompanionDecisionOptions } from "@/lib/ai-companion-agent";

// ── Types ────────────────────────────────────────────────────────────────────

interface ActionOption {
  id: string;
  label: string;
  description?: string;
}

interface SubmittedAction {
  playerId: string;
  characterName: string;
  controlType: "human" | "ai";
  action: string;
  optionId?: string;
  reasoning?: string;
  submittedAt: number;
}

interface PlayerPrompt {
  prompt: string;
  options?: ActionOption[];
}

interface ActionRound {
  id: string;
  sessionId: string;
  prompt: string;
  playerPrompts: Map<string, PlayerPrompt>;
  allowFreeText: boolean;
  timeoutSeconds: number;
  startedAt: number;
  actions: Map<string, SubmittedAction>;
  pendingPlayers: string[];
  /**
   * playerId → { characterName, controlType } so the GET handler can
   * enrich the pending list with names. Without this the client falls
   * back to rendering raw player IDs.
   */
  playerInfo: Map<string, { characterName: string; controlType: string }>;
  complete: boolean;
  timeoutHandle?: ReturnType<typeof setTimeout>;
}

// ── Module-level ephemeral storage ───────────────────────────────────────────

// Use process-level storage to survive Next.js module re-evaluations
const ROUNDS_KEY = "__rpg_action_rounds__";
const CANCELLED_KEY = "__rpg_cancelled_rounds__";
const globalStore = process as unknown as Record<
  string,
  Map<string, ActionRound> | Map<string, number> | undefined
>;

function getActiveRounds(): Map<string, ActionRound> {
  if (!globalStore[ROUNDS_KEY]) {
    globalStore[ROUNDS_KEY] = new Map();
  }
  return globalStore[ROUNDS_KEY] as Map<string, ActionRound>;
}

/** Tracks recently cancelled sessions (sessionId → timestamp) for rehydration recovery */
function getCancelledSessions(): Map<string, number> {
  if (!globalStore[CANCELLED_KEY]) {
    globalStore[CANCELLED_KEY] = new Map();
  }
  return globalStore[CANCELLED_KEY] as Map<string, number>;
}

const CANCELLED_TTL_MS = 5 * 60 * 1000; // 5 minutes

// ── Validation Schemas ───────────────────────────────────────────────────────

const StartRoundSchema = z.object({
  action: z.literal("start"),
  prompt: z.string().min(1),
  playerPrompts: z.array(
    z.object({
      playerId: z.string(),
      prompt: z.string(),
      options: z
        .array(z.object({ id: z.string(), label: z.string(), description: z.string().optional() }))
        .optional(),
    })
  ),
  allowFreeText: z.boolean().optional().default(true),
  timeoutSeconds: z.number().optional().default(60),
});

const SubmitActionSchema = z.object({
  action: z.literal("submit"),
  playerId: z.string().min(1),
  characterName: z.string().min(1),
  response: z.string().min(1),
  optionId: z.string().optional(),
});

const CancelRoundSchema = z.object({
  action: z.literal("cancel"),
});

const ActionBodySchema = z.discriminatedUnion("action", [
  StartRoundSchema,
  SubmitActionSchema,
  CancelRoundSchema,
]);

// ── POST Handler ─────────────────────────────────────────────────────────────

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  try {
    // Clone request so we can read body after auth check
    const clonedRequest = request.clone();
    const body = await clonedRequest.json();
    const parseResult = ActionBodySchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        { error: "Invalid request body", details: parseResult.error.issues },
        { status: 400 }
      );
    }

    const data = parseResult.data;

    if (data.action === "start") {
      // Only host can start action rounds (called by host's tool handler)
      const auth = await requireHost(request, sessionId);
      if ("response" in auth) return auth.response;
      return handleStartRound(sessionId, data);
    } else if (data.action === "cancel") {
      // Any session member can cancel (e.g., host clicking Stop)
      const auth = await requireSession(request, sessionId);
      if ("response" in auth) return auth.response;
      return handleCancelRound(sessionId);
    } else {
      // Any session player can submit their action
      const auth = await requireSession(request, sessionId);
      if ("response" in auth) return auth.response;
      return handleSubmitAction(sessionId, data);
    }
  } catch (err) {
    console.error(`[action-round POST] Error:`, err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}

// ── GET Handler ──────────────────────────────────────────────────────────────

export async function GET(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  const auth = await requireSession(request, sessionId);
  if ("response" in auth) return auth.response;

  const round = getActiveRounds().get(sessionId);
  if (!round) {
    // Check if this session had a round recently cancelled (for rehydration recovery)
    const cancelledAt = getCancelledSessions().get(sessionId);
    const wasCancelled =
      cancelledAt !== undefined && Date.now() - cancelledAt < CANCELLED_TTL_MS;
    return NextResponse.json({ active: false, wasCancelled });
  }

  // Build submitted list for UI badges (non-complete rounds only show who submitted, not what)
  const submittedPlayers = !round.complete
    ? Array.from(round.actions.values()).map((a) => ({
        playerId: a.playerId,
        characterName: a.characterName,
        controlType: a.controlType,
      }))
    : undefined;

  // Serialize playerPrompts for the response
  const playerPromptsPayload: Record<string, { prompt: string; options?: ActionOption[] }> = {};
  round.playerPrompts.forEach((v, k) => {
    playerPromptsPayload[k] = v;
  });

  return NextResponse.json({
    active: true,
    roundId: round.id,
    prompt: round.prompt,
    playerPrompts: playerPromptsPayload,
    allowFreeText: round.allowFreeText,
    timeoutSeconds: round.timeoutSeconds,
    startedAt: round.startedAt,
    complete: round.complete,
    submitted: round.actions.size,
    total: round.actions.size + round.pendingPlayers.length,
    pendingPlayers: round.pendingPlayers.map((id) => ({
      playerId: id,
      characterName: round.playerInfo.get(id)?.characterName ?? id,
      controlType: round.playerInfo.get(id)?.controlType ?? "human",
    })),
    submittedPlayers,
    actions: round.complete ? serializeActions(round.actions) : undefined,
  });
}

// ── Start Round Logic ────────────────────────────────────────────────────────

async function handleStartRound(sessionId: string, data: z.infer<typeof StartRoundSchema>) {
  const activeRounds = getActiveRounds();

  // Don't allow multiple concurrent rounds for the same session
  if (activeRounds.has(sessionId)) {
    const existing = activeRounds.get(sessionId)!;
    if (!existing.complete) {
      return NextResponse.json(
        { error: "Action round already in progress", roundId: existing.id },
        { status: 409 }
      );
    }
  }

  // Clear any stale "cancelled" flag so the new round starts fresh
  getCancelledSessions().delete(sessionId);

  // Read session to get player list
  const sessionManager = getSessionManager();
  const session = await sessionManager.get(sessionId);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const allPCPlayers = getPCPlayers(session);

  // Match playerPrompts to actual session players — fail fast on bad IDs
  const targetedPlayerIds = new Set(data.playerPrompts.map((pp) => pp.playerId));
  const targetedPlayers = allPCPlayers.filter((p) => targetedPlayerIds.has(p.id));

  if (targetedPlayers.length === 0) {
    const validIds = allPCPlayers.map((p) => p.id);
    console.error(
      `[action-round] No matching players. Received: [${[...targetedPlayerIds].join(", ")}]. Valid: [${validIds.join(", ")}]`
    );
    return NextResponse.json(
      {
        error: "No matching players found",
        receivedIds: [...targetedPlayerIds],
        validIds,
      },
      { status: 400 }
    );
  }

  // Build per-player prompt map
  const playerPromptsMap = new Map<string, PlayerPrompt>();
  for (const pp of data.playerPrompts) {
    playerPromptsMap.set(pp.playerId, { prompt: pp.prompt, options: pp.options });
  }

  // Build round state
  const roundId = `round_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const playerInfo = new Map<string, { characterName: string; controlType: string }>();
  for (const p of targetedPlayers) {
    playerInfo.set(p.id, { characterName: p.name, controlType: p.controlType });
  }
  const round: ActionRound = {
    id: roundId,
    sessionId,
    prompt: data.prompt,
    playerPrompts: playerPromptsMap,
    allowFreeText: data.allowFreeText,
    timeoutSeconds: data.timeoutSeconds,
    startedAt: Date.now(),
    actions: new Map(),
    pendingPlayers: targetedPlayers.map((p) => p.id),
    playerInfo,
    complete: false,
  };

  activeRounds.set(sessionId, round);

  // Serialize playerPrompts for the event payload
  const playerPromptsPayload: Record<string, { prompt: string; options?: ActionOption[] }> = {};
  playerPromptsMap.forEach((v, k) => {
    playerPromptsPayload[k] = v;
  });

  // Emit ACTION_ROUND_STARTED event
  const eventBus = getEventBus();
  const gameChannel = Channels.interrupt(sessionId);
  eventBus.publish(
    gameChannel,
    createEvent(
      EventTypes.ACTION_ROUND_STARTED,
      gameChannel,
      {
        roundId,
        prompt: data.prompt,
        playerPrompts: playerPromptsPayload,
        allowFreeText: data.allowFreeText,
        timeoutSeconds: data.timeoutSeconds,
        players: targetedPlayers.map((p) => ({
          id: p.id,
          name: p.name,
          characterId: p.characterId,
          controlType: p.controlType,
        })),
      },
      { type: "server" },
      sessionId
    )
  );

  // Trigger AI companion decisions in parallel
  const aiPlayers = targetedPlayers.filter((p) => p.controlType === "ai");
  if (aiPlayers.length > 0) {
    const characters = Object.values(session.characters ?? {}) as Array<{
      id: string;
      name: string;
      archetype?: string;
      backstory?: string;
    }>;

    triggerAIDecisions(sessionId, round, aiPlayers, characters, data).catch((err) => {
      console.error(`[action-round] AI decision error:`, err);
    });
  }

  // Set up timeout — skip for solo (timeoutSeconds === 0 means no auto-resolution)
  if (data.timeoutSeconds > 0) {
    round.timeoutHandle = setTimeout(() => {
      handleTimeout(sessionId);
    }, data.timeoutSeconds * 1000);
  }

  const humanPlayers = targetedPlayers.filter((p) => p.controlType === "human");
  return NextResponse.json({
    roundId,
    waitingFor: humanPlayers.map((p) => p.id),
    totalPlayers: targetedPlayers.length,
    aiPlayers: aiPlayers.length,
    humanPlayers: humanPlayers.length,
  });
}

// ── Cancel Round Logic ───────────────────────────────────────────────────────

function handleCancelRound(sessionId: string) {
  const activeRounds = getActiveRounds();
  const round = activeRounds.get(sessionId);

  if (round) {
    // Clear timeout to prevent auto-resolution after cancel
    if (round.timeoutHandle !== undefined) {
      clearTimeout(round.timeoutHandle);
      round.timeoutHandle = undefined;
    }
    activeRounds.delete(sessionId);
  }

  // Mark session as recently cancelled for rehydration recovery
  getCancelledSessions().set(sessionId, Date.now());

  return NextResponse.json({ cancelled: true });
}

// ── Submit Action Logic ──────────────────────────────────────────────────────

async function handleSubmitAction(sessionId: string, data: z.infer<typeof SubmitActionSchema>) {
  const activeRounds = getActiveRounds();
  const round = activeRounds.get(sessionId);

  if (!round) {
    return NextResponse.json({ error: "No active action round" }, { status: 404 });
  }

  if (round.complete) {
    return NextResponse.json({ error: "Action round already complete" }, { status: 409 });
  }

  // Check player is pending
  const playerIdx = round.pendingPlayers.indexOf(data.playerId);
  if (playerIdx === -1) {
    // Already submitted or not part of this round
    return NextResponse.json(
      { error: "Player already submitted or not in this round" },
      { status: 400 }
    );
  }

  // Store the action
  round.actions.set(data.playerId, {
    playerId: data.playerId,
    characterName: data.characterName,
    controlType: "human",
    action: data.response,
    optionId: data.optionId,
    submittedAt: Date.now(),
  });

  // Remove from pending
  round.pendingPlayers.splice(playerIdx, 1);

  // Emit ACTION_SUBMITTED event
  const eventBus = getEventBus();
  const gameChannel = Channels.interrupt(sessionId);
  eventBus.publish(
    gameChannel,
    createEvent(
      EventTypes.ACTION_SUBMITTED,
      gameChannel,
      {
        roundId: round.id,
        playerId: data.playerId,
        characterName: data.characterName,
        controlType: "human",
      },
      { type: "server" },
      sessionId
    )
  );

  // Check if all players have submitted
  if (round.pendingPlayers.length === 0) {
    return completeRound(sessionId, round);
  }

  return NextResponse.json({
    complete: false,
    submitted: round.actions.size,
    total: round.actions.size + round.pendingPlayers.length,
    pendingPlayers: round.pendingPlayers.map((id) => ({
      playerId: id,
      characterName: round.playerInfo.get(id)?.characterName ?? id,
      controlType: round.playerInfo.get(id)?.controlType ?? "human",
    })),
  });
}

// ── AI Decision Trigger ──────────────────────────────────────────────────────

async function triggerAIDecisions(
  sessionId: string,
  round: ActionRound,
  aiPlayers: Player[],
  characters: Array<{ id: string; name: string; archetype?: string; backstory?: string }>,
  data: z.infer<typeof StartRoundSchema>
) {
  const decisions = await Promise.allSettled(
    aiPlayers.map(async (player) => {
      const character = characters.find((c) => c.id === player.characterId);
      if (!character) {
        throw new Error(`Character ${player.characterId} not found for AI player ${player.id}`);
      }

      const opts: CompanionDecisionOptions = {
        sessionId,
        characterName: character.name,
        characterId: character.id,
        playstyle: character.archetype ?? "adventurer",
        personality: player.aiPersona?.personalityNotes ?? character.backstory,
        situation: round.playerPrompts.get(player.id)?.prompt ?? data.prompt,
        options: round.playerPrompts.get(player.id)?.options ?? undefined,
      };

      const decision = await getCompanionDecision(opts);

      return { player, character, decision };
    })
  );

  const eventBus = getEventBus();
  const gameChannel = Channels.interrupt(sessionId);

  for (let i = 0; i < decisions.length; i++) {
    const result = decisions[i];
    if (result.status === "fulfilled") {
      const { player, character, decision } = result.value;

      // Store the AI action
      round.actions.set(player.id, {
        playerId: player.id,
        characterName: character.name,
        controlType: "ai",
        action: decision.action,
        optionId: decision.optionId,
        reasoning: decision.reasoning,
        submittedAt: Date.now(),
      });

      // Remove from pending
      const idx = round.pendingPlayers.indexOf(player.id);
      if (idx !== -1) {
        round.pendingPlayers.splice(idx, 1);
      }

      // Emit ACTION_SUBMITTED event
      eventBus.publish(
        gameChannel,
        createEvent(
          EventTypes.ACTION_SUBMITTED,
          gameChannel,
          {
            roundId: round.id,
            playerId: player.id,
            characterName: character.name,
            controlType: "ai",
          },
          { type: "server" },
          sessionId
        )
      );
    } else {
      console.error(`[action-round] AI decision failed:`, result.reason);
      // On failure, submit a default action
      const player = aiPlayers[i];
      const character = characters.find((c) => c.id === player.characterId);

      round.actions.set(player.id, {
        playerId: player.id,
        characterName: character?.name ?? player.name,
        controlType: "ai",
        action: "Waits and observes the situation cautiously.",
        reasoning: "AI decision failed, using default cautious action.",
        submittedAt: Date.now(),
      });

      const idx = round.pendingPlayers.indexOf(player.id);
      if (idx !== -1) {
        round.pendingPlayers.splice(idx, 1);
      }

      eventBus.publish(
        gameChannel,
        createEvent(
          EventTypes.ACTION_SUBMITTED,
          gameChannel,
          {
            roundId: round.id,
            playerId: player.id,
            characterName: character?.name ?? player.name,
            controlType: "ai",
          },
          { type: "server" },
          sessionId
        )
      );
    }
  }

  // Check if round is now complete (all AI done, maybe humans already submitted too)
  if (round.pendingPlayers.length === 0 && !round.complete) {
    completeRoundAsync(sessionId, round);
  }
}

// ── Timeout Handler ──────────────────────────────────────────────────────────

function handleTimeout(sessionId: string) {
  const activeRounds = getActiveRounds();
  const round = activeRounds.get(sessionId);

  if (!round || round.complete) return;

  console.log(`[action-round] Timeout for session ${sessionId}, auto-submitting defaults`);

  const eventBus = getEventBus();
  const gameChannel = Channels.interrupt(sessionId);

  // Auto-submit default actions for remaining pending players and notify UI
  for (const playerId of [...round.pendingPlayers]) {
    round.actions.set(playerId, {
      playerId,
      characterName: "Unknown",
      controlType: "human",
      action: "Hesitates, unsure of what to do.",
      submittedAt: Date.now(),
    });

    // Emit ACTION_SUBMITTED so the UI shows this player as submitted
    eventBus.publish(
      gameChannel,
      createEvent(
        EventTypes.ACTION_SUBMITTED,
        gameChannel,
        {
          roundId: round.id,
          playerId,
          characterName: "Unknown",
          controlType: "human",
        },
        { type: "server" },
        sessionId
      )
    );
  }
  round.pendingPlayers = [];

  completeRoundAsync(sessionId, round);
}

// ── Complete Round ───────────────────────────────────────────────────────────

function finalizeRound(sessionId: string, round: ActionRound): SubmittedAction[] {
  round.complete = true;

  // Cancel the timeout so it doesn't fire after the round already completed
  if (round.timeoutHandle !== undefined) {
    clearTimeout(round.timeoutHandle);
    round.timeoutHandle = undefined;
  }

  const actions = serializeActions(round.actions);
  const eventBus = getEventBus();
  const gameChannel = Channels.interrupt(sessionId);

  eventBus.publish(
    gameChannel,
    createEvent(
      EventTypes.ACTION_ROUND_COMPLETE,
      gameChannel,
      { roundId: round.id, actions },
      { type: "server" },
      sessionId
    )
  );

  return actions;
}

function completeRound(sessionId: string, round: ActionRound) {
  const actions = finalizeRound(sessionId, round);
  return NextResponse.json({ complete: true, actions });
}

function completeRoundAsync(sessionId: string, round: ActionRound) {
  finalizeRound(sessionId, round);
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function serializeActions(actions: Map<string, SubmittedAction>): SubmittedAction[] {
  return Array.from(actions.values());
}
