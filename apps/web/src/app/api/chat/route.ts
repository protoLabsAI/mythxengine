/**
 * Chat API Route (AI SDK)
 *
 * POST /api/chat
 *
 * Vercel AI SDK v6
 * streamText()-based route. Uses the same shared tools from @mythxengine/tools
 * and the same system prompt assembly from @mythxengine/prompts.
 *
 * Request body:
 * - messages: AI SDK UIMessage array (from useChat's DefaultChatTransport)
 * - sessionId: Game session ID
 * - worldPackId?: Active world pack ID
 * - phase?: Game phase override (auto-detected if omitted)
 * - tone?: Session tone for narration adaptation
 * - toolPhase?: Tool phase override (exploration, combat, dialogue)
 *
 * The route:
 * 1. Builds a ToolContext with SQLite-backed session/world managers
 * 2. Converts shared tools to AI SDK format
 * 3. Adds client-side interactive tools (no execute, stream pauses)
 * 4. Assembles the system prompt based on game phase
 * 5. Converts UIMessages → ModelMessages (critical for v6 compatibility)
 * 6. Streams the response with up to 20 tool-call steps
 */

import {
  streamText,
  stepCountIs,
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
} from "ai";
import { allSharedTools, EventTypes, GameChannels } from "@mythxengine/tools";
import type { FrameSceneOutput } from "@mythxengine/tools";
import { createHash, randomUUID } from "crypto";
import { getModel } from "@/lib/ai-provider";
import { isCredentialResolutionError } from "@/server/llm/credential-error";
import { toAISDKTools } from "@/lib/tool-adapter";
import { channelMarkerTransform, stripChannelMarkers } from "@/lib/chat/channel-marker-filter";
import { getActiveTools, type GamePhase as ToolPhase } from "@/lib/active-tools";
import { getClientTools } from "@/lib/client-tools";
import { createDispatchSubagentTool } from "@/lib/subagents/dispatch";
import {
  runOnSessionStart,
  rebuildOpeningFraming,
  type FramingContext,
  type OnSessionStartRanResult,
} from "@/lib/lifecycle/on-session-start";
import {
  createSqliteToolContext,
  getActManager,
  getStoryPageManager,
} from "@/lib/sqlite-tool-context";
import {
  buildSystemPromptParts,
  detectGamePhase,
  type GamePhase,
} from "@mythxengine/agents/system-prompt";
import { startChatTurnSpan, endChatTurnSpan } from "@mythxengine/agents";
import { getEventBus } from "@/server/eventBus";
import { getTelemetryConfig } from "@/lib/langfuse";

/**
 * Pick the tool subset the agent should see this turn.
 *
 * Combat unlocks the combat-only tools (start_combat, roll_initiative,
 * attack, apply_damage, next_turn, etc.) when `session.combat.active` is
 * true. Anything else falls back to the exploration superset, which
 * already covers dialogue concerns (relationships, leads, shop, frame_scene).
 *
 * Dialogue mode is intentionally not auto-detected here: there's no first-
 * class session signal for "in conversation" — the closest proxy would be
 * inspecting recent messages for a pending `showDialogue` tool call, but
 * that's resolved by the time the next /api/chat request arrives. Until
 * a session field is added, dialogue is reachable via the explicit
 * `toolPhase` override on the request body.
 */
function selectToolPhase(
  gamePhase: GamePhase,
  session: { combat?: { active?: boolean } | null } | null
): ToolPhase {
  if (gamePhase === "gameplay" && session?.combat?.active) {
    return "combat";
  }
  return "exploration";
}

/**
 * Pick the canonical world pack id for this turn. Prefer the session's
 * stored value (set when the session was created); accept the body
 * only as a backup. Reject the legacy "solo" sentinel that older
 * clients shipped before SoloSessionContent was patched.
 */
function resolveWorldPackId(
  fromSession: string | null | undefined,
  fromBody: unknown
): string | undefined {
  if (fromSession) return fromSession;
  if (typeof fromBody !== "string") return undefined;
  if (fromBody === "" || fromBody === "solo") return undefined;
  return fromBody;
}

/**
 * World summary cache, keyed by worldPackId.
 *
 * World packs are immutable mid-session (they're regenerated only by the
 * world-gen workflow producing a new pack with a new ID). The route was
 * rebuilding the same markdown blob from the full pack on every chat
 * turn — fully redundant work and the most expensive single fetch in the
 * pre-loaded-context block. Memoize.
 *
 * Edits to a saved pack would invalidate this; if that becomes a real
 * editing surface, add a bust hook on save_world_pack.
 */
const _worldSummaryCache = new Map<string, string>();

async function getWorldSummary(
  worldPackId: string,
  toolContext: ReturnType<typeof createSqliteToolContext>
): Promise<string | null> {
  const cached = _worldSummaryCache.get(worldPackId);
  if (cached !== undefined) return cached;

  const pack = await toolContext.worldPacks.get(worldPackId);
  if (!pack) return null;

  const p = pack as {
    meta?: {
      name?: string;
      tagline?: string;
      aesthetic?: { tone?: string; themes?: string[] };
      settings?: { magicLevel?: string; lethality?: string };
    };
    locations?: Record<string, { name?: string }>;
    npcs?: Record<string, { name?: string }>;
    narrativeGuidance?: { plotHooks?: string[]; openingScenes?: string[] };
    situations?: Record<string, { name?: string; status?: string }>;
  };

  const lines: string[] = [];
  if (p.meta) {
    lines.push(`**${p.meta.name}** — *${p.meta.tagline}*`);
    if (p.meta.aesthetic) {
      lines.push(
        `Tone: ${p.meta.aesthetic.tone} | Themes: ${p.meta.aesthetic.themes?.join(", ") ?? "none"}`
      );
    }
    if (p.meta.settings) {
      lines.push(`Magic: ${p.meta.settings.magicLevel} | Lethality: ${p.meta.settings.lethality}`);
    }
  }
  if (p.locations) {
    lines.push(
      `\n**Locations:** ${Object.values(p.locations)
        .map((l) => l.name)
        .join(", ")}`
    );
  }
  if (p.npcs) {
    lines.push(
      `**NPCs:** ${Object.values(p.npcs)
        .map((n) => n.name)
        .join(", ")}`
    );
  }
  if (p.situations) {
    const active = Object.values(p.situations).filter((s) => s.status !== "resolved");
    if (active.length > 0) {
      lines.push(`**Situations:** ${active.map((s) => s.name).join(", ")}`);
    }
  }
  if (p.narrativeGuidance?.openingScenes?.length) {
    lines.push(`\n**Opening Scenes:** ${p.narrativeGuidance.openingScenes.join("; ")}`);
  }
  if (p.narrativeGuidance?.plotHooks?.length) {
    lines.push(`**Plot Hooks:** ${p.narrativeGuidance.plotHooks.join("; ")}`);
  }

  const summary = lines.join("\n");
  _worldSummaryCache.set(worldPackId, summary);
  return summary;
}

export async function POST(req: Request) {
  // Outer-scope refs for the synthetic CHAT_TURN_FINISHED safety net.
  // Set inside the try block once we know the training-turn id and
  // channel. Read in the outer catch so a synchronous throw between
  // CHAT_TURN_STARTED and the streamText callbacks still emits a
  // paired close (cc-2.18 finding from CodeRabbit on #514).
  let pendingFinish: {
    turnId: string;
    sessionId: string;
    stateChannel: string;
    emitted: boolean;
    /**
     * The OTel chat-turn span. Hoisted so the outer catch can close
     * it on the synchronous-throw path. Without this the trace stays
     * open ("stuck open" in Langfuse) for exactly the failure mode
     * this safety net is meant to harden.
     */
    span: Parameters<typeof endChatTurnSpan>[0] | null;
  } | null = null;
  try {
    const body = await req.json();
    const {
      messages,
      sessionId,
      worldPackId: bodyWorldPackId,
      phase: phaseOverride,
      tone,
      toolPhase: toolPhaseOverride,
    } = body;

    if (!messages || !Array.isArray(messages)) {
      return new Response(JSON.stringify({ error: "messages array is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (!sessionId || typeof sessionId !== "string") {
      return new Response(JSON.stringify({ error: "sessionId is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Build tool context with SQLite backend. Forward the request's
    // abort signal so tools that do their own long work (image
    // generation, dispatch_subagent's inner generateText, fetches to
    // remote models) can honor a stop-button click without waiting
    // out their full work. cc-2.18 pattern #5.
    //
    // `loadedSkills` is a live Set we populate from history below
    // (after modelMessages is built). Skill-prerequisite gates read
    // it via `requireSkill(name)`; load_skill's postTool hook mutates
    // it in place so within-turn retries succeed in the same multi-
    // step loop. cc-2.18 pattern: load_skill is load-bearing.
    const toolContext: ReturnType<typeof createSqliteToolContext> & {
      sessionId: string;
      abortSignal: AbortSignal;
      loadedSkills: Set<string>;
      streamWriter?: import("@mythxengine/types").ChatStreamWriter;
    } = {
      ...createSqliteToolContext(),
      // Active session for this request. The AI SDK tool adapter
      // overrides every tool input's `sessionId` field with this
      // value before Zod validation, so subagents (whose only context
      // is the orchestrator's brief) can't fabricate placeholder
      // session IDs and stall their tool calls. See tool-adapter.ts.
      sessionId,
      abortSignal: req.signal,
      loadedSkills: new Set<string>(),
      // `streamWriter` is assigned inside createUIMessageStream's
      // execute callback below — by the time any tool actually runs
      // its handler the field is populated. Tools that don't need it
      // (every tool except dispatch_subagent today) ignore it.
      streamWriter: undefined,
    };

    // Fetch session once and reuse for phase / tool-phase / playMode reads.
    // Was previously fetched 2-3 times in this route body.
    let session: Awaited<ReturnType<typeof toolContext.sessions.get>> | null = null;
    try {
      session = await toolContext.sessions.get(sessionId);
    } catch (error) {
      // Session may not exist yet — phase detection handles null.
      // Keep observability for unexpected storage failures so a real
      // SQLite error doesn't quietly degrade to a null-session fallback.
      console.warn(`[Chat:phase] session load failed for ${sessionId}`, error);
    }

    // Trust the session's stored worldPackId over the body — the body
    // can race the GameStateContext hydration (and used to send the
    // literal "solo" sentinel before the client was fixed).
    const resolvedWorldPackId = resolveWorldPackId(session?.worldPackId, bodyWorldPackId);

    // Detect game phase (auto-detect from session state or use override)
    let phase: GamePhase;
    if (phaseOverride) {
      phase = phaseOverride as GamePhase;
    } else {
      const charCount = session ? Object.keys(session.characters).length : 0;
      const playerCount = session?.players ? Object.keys(session.players).length : 0;
      console.log(
        `[Chat:phase] session=${sessionId} characters=${charCount} players=${playerCount} worldPack=${resolvedWorldPackId ?? "none"} combat=${session?.combat?.active ?? false}`
      );
      phase = detectGamePhase(session, resolvedWorldPackId);
    }

    // Read play mode from session state
    const playMode: "interactive" | "auto" | undefined =
      (session?.playMode as "interactive" | "auto") ?? undefined;

    // Convert all shared tools to AI SDK format
    const allAITools = toAISDKTools(allSharedTools, toolContext);

    // Select phase-appropriate tool subset.
    // Auto-detects combat from session.combat.active; explicit body override
    // wins but is validated against the union — req.json() returns unknown,
    // so trusting any truthy value would let bad input bypass phase filtering.
    const VALID_TOOL_PHASES: ReadonlySet<ToolPhase> = new Set([
      "exploration",
      "combat",
      "dialogue",
      "world-gen",
    ]);
    const requestedToolPhase: ToolPhase | undefined =
      typeof toolPhaseOverride === "string" && VALID_TOOL_PHASES.has(toolPhaseOverride as ToolPhase)
        ? (toolPhaseOverride as ToolPhase)
        : undefined;
    const toolPhase: ToolPhase = requestedToolPhase ?? selectToolPhase(phase, session);
    const activeTools = getActiveTools(allAITools, toolPhase);

    // Merge in client-side interactive tools (no execute = stream pauses)
    const clientTools = getClientTools();
    // Server-side dispatch_subagent tool — runs a focused sub-loop
    // with a narrowed tool surface and a persona-specific voice.
    // cc-2.18 pattern #3 (coordinator/coordinatorMode.ts:111-369).
    // Defined inline because it needs the same toolContext as the
    // shared tools and stays out of @mythxengine/tools (which is
    // transport-agnostic and can't import streamText).
    const subagentTools = { dispatch_subagent: createDispatchSubagentTool(toolContext) };
    const tools = { ...activeTools, ...clientTools, ...subagentTools };

    // Pre-load session + world for system prompt injection (eliminates agent tool calls)
    let sessionSnapshot: Record<string, unknown> | null = null;
    let worldSummaryMarkdown: string | null = null;

    if (phase === "gameplay") {
      // Reuse the session fetched above; no need to hit storage twice.
      if (session) {
        sessionSnapshot = session as unknown as Record<string, unknown>;
      }

      if (resolvedWorldPackId) {
        try {
          worldSummaryMarkdown = await getWorldSummary(resolvedWorldPackId, toolContext);
        } catch {
          // Fall back to agent loading via tools
        }
      }
    }

    // Deterministic `onSessionStart` lifecycle hook.
    //
    // Runs once per session, before the orchestrator's first prompt is
    // assembled. Resolves the starting location from the world pack,
    // primes any active-situation clocks, and stamps the result on
    // `session.worldState.lifecycle.onSessionStart`. The point: keep the
    // LLM out of state-setting glue work (today's symptoms are a leaked
    // scene/party breakdown and a failed `set_party_location` tool call
    // on turn 1). Hook is idempotent — re-firing returns
    // `{ ran: false, reason: "already-completed" }` without writing.
    //
    // Gate: we use the client-side `startContext.newSession === true`
    // signal as the primary trigger (already on the wire from
    // SoloSessionContent.tsx). The hook's own idempotency flag is the
    // durable guard against retries and races.
    const startContext = (body as { startContext?: { newSession?: boolean } }).startContext;
    const isNewSessionStart =
      phase === "gameplay" && startContext?.newSession === true && !!resolvedWorldPackId;
    let framingContext: FramingContext | null = null;
    // Scene card produced by the hook. The chat route writes this into
    // the response stream as a synthetic `tool-frame_scene` part on
    // turn 1 so the cinematic card renders deterministically before
    // the orchestrator emits a token. `frame_scene` is no longer a
    // turn-1 tool the orchestrator calls — the deterministic hook owns
    // the card; the orchestrator only dispatches scene_framer for
    // opening prose.
    let openingSceneCard: FrameSceneOutput | null = null;
    let openingSceneLocationId: string | null = null;
    if (isNewSessionStart) {
      try {
        const hookResult = await runOnSessionStart(toolContext, {
          worldPackId: resolvedWorldPackId,
        });
        if (hookResult.ran) {
          const ran = hookResult as OnSessionStartRanResult;
          framingContext = ran.framingContext;
          openingSceneCard = ran.sceneCard;
          openingSceneLocationId = ran.currentLocationId;
          console.log(
            `[Chat:onSessionStart] session=${sessionId} ran=true location=${ran.currentLocationId} resolvedFrom=${ran.resolvedFrom} clocks=${ran.startedClocks.length} sceneCardImage=${ran.sceneCard.imageUrl ? "yes" : "no"}`
          );
          // Refresh the snapshot so the prompt + downstream tools see
          // the deterministic state (currentLocationId, activeClocks).
          const refreshed = await toolContext.sessions.get(sessionId);
          if (refreshed) sessionSnapshot = refreshed as unknown as Record<string, unknown>;
        } else {
          console.log(
            `[Chat:onSessionStart] session=${sessionId} ran=false reason=${hookResult.reason}`
          );
          // Already-completed retry: the hook fast-pathed because a prior
          // request committed the lifecycle flag. The flag commits BEFORE
          // the synthetic scene card streams, so a concurrent duplicate
          // request (or a retry after a mid-stream failure) would
          // otherwise lose the deterministic turn-1 card. Refresh the
          // session and rebuild framingContext + sceneCard from
          // worldPack + currentLocationId — both are pure functions of
          // those inputs, so the rebuild matches the original payload.
          if (hookResult.reason === "already-completed") {
            const refreshed = await toolContext.sessions.get(sessionId);
            if (refreshed) {
              sessionSnapshot = refreshed as unknown as Record<string, unknown>;
              const rebuilt = await rebuildOpeningFraming(toolContext, {
                worldPackId: resolvedWorldPackId,
                session: refreshed,
              });
              if (rebuilt) {
                framingContext = rebuilt.framingContext;
                openingSceneCard = rebuilt.sceneCard;
                openingSceneLocationId = rebuilt.currentLocationId;
                console.log(
                  `[Chat:onSessionStart] session=${sessionId} rebuilt framing on already-completed path (location=${rebuilt.currentLocationId})`
                );
              }
            }
          }
        }
      } catch (err) {
        // Don't let a hook failure break turn 1 — log and continue
        // with the pre-hook snapshot. The orchestrator will see un-
        // populated state and fall back to its old tool-call path.
        console.error(`[Chat:onSessionStart] hook threw, falling back to pre-hook state`, err);
      }
    }

    // Build multiplayer player lists
    let humanPlayers:
      | Array<{ playerId: string; name: string; characterName: string; characterId: string }>
      | undefined;
    let aiCompanions:
      | Array<{ playerId: string; name: string; characterName: string; playstyle: string }>
      | undefined;

    type LoyaltyTrigger = {
      id: string;
      condition: string;
      effect: "increase" | "decrease" | "betray" | "sacrifice";
      magnitude: number;
      fired: boolean;
    };

    type PlayerSnapshot = {
      id?: string;
      name?: string;
      controlType?: string;
      characterId?: string;
      role?: string;
      aiPersona?: { playstyle?: string };
      companionState?: {
        loyalty?: {
          toParty?: number;
          hiddenAgenda?: string | null;
          triggers?: LoyaltyTrigger[];
        };
        opinions?: { currentMood?: string; grievances?: string[]; disagreements?: string[] };
      };
    };

    let companionStates:
      | Array<{
          characterId: string;
          characterName: string;
          playstyle: string;
          loyalty: number;
          mood: string;
          grievances: string[];
          disagreements: string[];
          behaviorHint: string;
          loyaltyTriggers?: LoyaltyTrigger[];
        }>
      | undefined;

    if (sessionSnapshot?.players && typeof sessionSnapshot.players === "object") {
      const players = Object.values(sessionSnapshot.players as Record<string, PlayerSnapshot>);

      const chars = sessionSnapshot.characters as Record<string, { name?: string }> | undefined;

      // Include ALL human players — the GM/host is also a player with a character
      // in multiplayer sessions. Only exclude spectators.
      humanPlayers = players
        .filter((p) => p.controlType === "human" && p.role !== "spectator" && p.characterId)
        .map((p) => ({
          playerId: p.id ?? "",
          name: p.name ?? "Unknown",
          characterName: chars?.[p.characterId ?? ""]?.name ?? p.name ?? "Unknown",
          characterId: p.characterId ?? "",
        }));

      aiCompanions = players
        .filter((p) => p.controlType === "ai" && p.characterId)
        .map((p) => ({
          playerId: p.id ?? "",
          name: p.name ?? "AI",
          characterName: chars?.[p.characterId ?? ""]?.name ?? p.name ?? "AI",
          playstyle: p.aiPersona?.playstyle ?? "tactical",
        }));

      // Build companion state summaries for AI companions that have tracked state
      const companionsWithState = players.filter((p) => p.controlType === "ai" && p.companionState);
      if (companionsWithState.length > 0) {
        companionStates = companionsWithState.map((p) => {
          const cs = p.companionState!;
          const loyalty = cs.loyalty?.toParty ?? 50;
          const mood = cs.opinions?.currentMood ?? "neutral";
          const grievances = cs.opinions?.grievances ?? [];
          const disagreements = cs.opinions?.disagreements ?? [];
          const characterName = chars?.[p.characterId ?? ""]?.name ?? p.name ?? "AI";
          const playstyle = p.aiPersona?.playstyle ?? "tactical";

          // Derive a behavior hint from loyalty + mood
          let behaviorHint: string;
          if (loyalty >= 75) {
            behaviorHint = "act loyally and support the party";
          } else if (loyalty >= 50) {
            behaviorHint = "cooperate but voice concerns";
          } else if (loyalty >= 25) {
            behaviorHint = "act cautiously, prioritise self-interest";
          } else {
            behaviorHint = "be uncooperative and may act against party interests";
          }
          if (mood === "angry" || mood === "furious") {
            behaviorHint += " — currently angry, may snap or refuse";
          } else if (mood === "frightened" || mood === "scared") {
            behaviorHint += " — currently frightened, may hesitate or flee";
          }

          const loyaltyTriggers = cs.loyalty?.triggers;

          return {
            characterId: p.characterId ?? "",
            characterName,
            playstyle,
            loyalty,
            mood,
            grievances,
            disagreements,
            behaviorHint,
            loyaltyTriggers,
          };
        });
      }
    }

    // Get current act message count for the scene-transition nudge, and
    // load all complete story pages — the canonical history-summary
    // unit. The chat history visible to the model is just the active
    // act, so without pages the model loses narrative memory at every
    // act break. `listCompleteForSession` filters out pending/failed
    // pages so they never enter the prompt.
    let actMessageCount: number | undefined;
    let activeActNumber: number | undefined;
    let storyPages: Array<{
      pageNumber: number;
      actNumber: number;
      title?: string;
      text: string;
      keyEvents?: string[];
    }> = [];
    try {
      const actManager = getActManager();
      const activeAct = await actManager.getActiveAct(sessionId);
      actMessageCount = activeAct?.messageCount;
      activeActNumber = activeAct?.actNumber;
    } catch {
      // Act system not initialized — no nudge.
    }
    try {
      const pageManager = getStoryPageManager();
      const pages = await pageManager.listCompleteForSession(sessionId);
      storyPages = pages.map((p) => ({
        pageNumber: p.pageNumber,
        actNumber: p.actNumber,
        title: p.title,
        text: p.text,
        keyEvents: p.keyEvents,
      }));
    } catch (err) {
      // Page system not initialized for this session — render without history.
      console.warn("[/api/chat] story-page load failed:", err);
    }

    // Extract pacing state from session snapshot
    const pacingState =
      (sessionSnapshot?.pacingState as
        | {
            currentPhase: "setup" | "rising" | "peak" | "resolution" | "decompression";
            tensionLevel: number;
            perPlayerSpotlight: Record<string, { lastSpotlightAt: string; totalBeats: number }>;
            sceneBeatCount: number;
          }
        | undefined
        | null) ?? null;

    // Build the system prompt as two halves so the static slab can be
    // pinned for Anthropic prompt caching (the dynamic tail changes
    // every turn so it sits after the cache breakpoint).
    const { staticPart, dynamicPart } = await buildSystemPromptParts({
      sessionId,
      worldPackId: resolvedWorldPackId,
      phase,
      tone,
      playMode,
      sessionSnapshot,
      worldSummary: worldSummaryMarkdown,
      actMessageCount,
      humanPlayers,
      aiCompanions,
      companionStates,
      pacingState,
      storyPages,
      framingContext,
    });

    // Opening shot override: first gameplay message must start with frame_scene.
    // Goes in the dynamic tail since it depends on the user-message count
    // (only appears for turn 1, then disappears) — highest salience and
    // doesn't poison the cached static slab.
    //
    // Gate on `hasCharacters` because detectGamePhase no longer returns
    // "character-creation" — a session with worldPackId but no PCs now
    // resolves to "gameplay", and we don't want to skip character creation
    // by jumping straight to a scene. The character-creation flow inside
    // gameplay can run before this override fires (next turn).
    //
    // Count only VISIBLE user turns. The route filters [SYSTEM:*] user
    // messages out before sending history to the model, so a control
    // message preceding the first real player turn shouldn't suppress
    // the opening-shot — the model still sees its first gameplay input.
    const hasCharacters =
      sessionSnapshot &&
      typeof sessionSnapshot.characters === "object" &&
      sessionSnapshot.characters !== null &&
      Object.keys(sessionSnapshot.characters as Record<string, unknown>).length > 0;
    const visibleUserMessageCount = (
      messages as Array<{ role?: string; parts?: Array<{ type?: string; text?: string }> }>
    ).filter((msg) => {
      if (msg.role !== "user") return false;
      const textPart = msg.parts?.find((p) => p.type === "text");
      return !textPart?.text?.startsWith("[SYSTEM:");
    }).length;
    let dynamicTail = dynamicPart;
    if (phase === "gameplay" && hasCharacters && visibleUserMessageCount === 1) {
      if (framingContext) {
        // Hook fired this turn. The scene card has ALREADY been
        // rendered to the player as a synthetic `tool-frame_scene`
        // part — see the createUIMessageStream block below. The
        // orchestrator's only job on turn 1 is to dispatch
        // scene_framer for the opening prose; `frame_scene` is not
        // in its tool surface here.
        if (dynamicTail) dynamicTail += "\n\n---\n\n";
        dynamicTail +=
          "## RIGHT NOW: Open the scene with prose\n\n" +
          "The player just said START. The deterministic `onSessionStart` hook has already:\n" +
          "- set the party's location\n" +
          "- primed any active-situation clocks\n" +
          "- rendered the scene card to the player (location image, name, time, opening line)\n\n" +
          "See **Framing Context** in the Pre-Loaded Context block for the data. You do NOT need to call `set_party_location`, `start_situation_clock`, or any scene-framing tool — that's all done.\n\n" +
          "Your ONE output this turn is a single tool call: `dispatch_subagent({ persona: 'scene_framer', brief: <one paragraph that gives scene_framer everything it needs to write the opening prose — the location name and atmosphere, the opening scene hint, the active clocks, the party roster, the tone> })`.\n\n" +
          "DO NOT emit prose yourself. DO NOT describe the scene. DO NOT call `frame_scene` (it's no longer in your toolset). After the dispatch returns, end your turn — let the player drive their first move.";
      } else {
        // Hook didn't run — legacy caller (no `startContext.newSession`)
        // OR a resumed session where the hook fast-pathed as
        // `already-completed`. Either way the orchestrator should hand
        // off to scene_framer for the opening prose. `frame_scene` is
        // not in the orchestrator's tool surface (it lives only on the
        // deterministic hook path), so we don't tell the model to call
        // it directly.
        if (dynamicTail) dynamicTail += "\n\n---\n\n";
        dynamicTail +=
          "## RIGHT NOW: Open the scene with prose\n\n" +
          "The player just said START. Read the session snapshot to find the current location and any active clocks. Your ONE output this turn is a single tool call: `dispatch_subagent({ persona: 'scene_framer', brief: <one paragraph: location name, tone, party roster, any active situation hook, and what the player should react to> })`.\n\n" +
          "DO NOT emit prose yourself. DO NOT describe the scene. After the dispatch returns, end your turn.";
      }
    }

    console.log(
      `[/api/chat] Session: ${sessionId}, Phase: ${phase}, ` +
        `HumanPlayers: ${humanPlayers?.length ?? 0}, AICompanions: ${aiCompanions?.length ?? 0}, ` +
        `Tools: ${Object.keys(tools).length}`
    );

    // Filter UIMessages: drop system-role and [SYSTEM:*] user messages.
    // Messages arrive in UIMessage format (parts[]) from DefaultChatTransport.
    const filteredUIMessages = messages.filter(
      (msg: { role?: string; parts?: Array<{ type?: string; text?: string }> }) => {
        // Drop system-role messages — they don't belong in the messages array
        if (msg.role === "system") return false;
        // Drop [SYSTEM:*] user messages (internal control messages)
        if (msg.role === "user" && msg.parts) {
          const textPart = msg.parts.find((p) => p.type === "text");
          if ((textPart as { text?: string })?.text?.startsWith("[SYSTEM:")) return false;
        }
        return true;
      }
    );

    // Convert UIMessage[] → ModelMessage[] for streamText.
    // DefaultChatTransport sends UIMessage format (with parts, id, etc.) but
    // streamText expects ModelMessage format (with content as string/array).
    const modelMessages = await convertToModelMessages(filteredUIMessages, { tools });

    // Populate the loadedSkills Set from history. Two-pass walk:
    //   1. Index every assistant `load_skill` tool_use by toolCallId
    //      → skillName
    //   2. Walk tool-result blocks; for each matching call id whose
    //      result didn't fail or get denied, mark the skill loaded.
    //
    // Why both passes: a tool_use without a successful tool-result
    // means the call errored/was denied/never returned — counting it
    // as loaded would let `requireSkill` pass on history alone and
    // bypass the prerequisite (CodeRabbit Major on #531). Gates
    // downstream read this set via `requireSkill(name)`; load_skill's
    // postTool keeps it fresh within the current turn's loop.
    const pendingSkillLoads = new Map<string, string>();
    for (const msg of modelMessages) {
      if (msg.role !== "assistant" || !Array.isArray(msg.content)) continue;
      for (const block of msg.content as Array<Record<string, unknown>>) {
        if (block.type !== "tool_use" && block.type !== "tool-call") continue;
        const name = (block.toolName ?? block.name) as string | undefined;
        if (name !== "load_skill") continue;
        const callId = (block.toolCallId ?? block.tool_use_id ?? block.id) as string | undefined;
        const input = block.input as { name?: string } | undefined;
        if (callId && input?.name) pendingSkillLoads.set(callId, input.name);
      }
    }
    for (const msg of modelMessages) {
      if (msg.role !== "tool" || !Array.isArray(msg.content)) continue;
      for (const block of msg.content as Array<Record<string, unknown>>) {
        if (block.type !== "tool-result" && block.type !== "tool_result") continue;
        const callId = (block.toolCallId ?? block.tool_use_id ?? block.id) as string | undefined;
        if (!callId) continue;
        const skillName = pendingSkillLoads.get(callId);
        if (!skillName) continue;
        // Require an explicit success marker on the result before
        // marking the skill loaded. "Not failed" isn't enough —
        // malformed or empty tool-result blocks would bypass the
        // gate on restored history (CodeRabbit Major on #531).
        // load_skill returns `{ status: "ok", name, body }`; the
        // postTool path mutates ctx in-memory and never reaches
        // this scanner, so we only look at the canonical handler
        // result shape here.
        const output = block.output as Record<string, unknown> | undefined;
        if (output?.status === "ok") toolContext.loadedSkills.add(skillName);
      }
    }

    // Sanitize tool_use blocks: Anthropic requires input to be a valid dictionary.
    // Corrupted or null inputs from saved messages cause 400 errors.
    for (const msg of modelMessages) {
      if (!Array.isArray(msg.content)) continue;
      for (const block of msg.content as Array<Record<string, unknown>>) {
        if (
          block.type === "tool_use" &&
          (block.input == null || typeof block.input !== "object" || Array.isArray(block.input))
        ) {
          block.input = {};
        }
      }
    }

    // Patch dangling tool_use blocks: every tool_use in an assistant
    // message must have a matching tool_result somewhere later in the
    // conversation, otherwise the chat-completion API rejects with
    // "Tool result is missing for tool call X" — observed in the v2
    // battle test turn 7 after the auto-respond loop hit its cap.
    //
    // The harness's `sanitizeOrphanToolParts` (#440) flips the
    // UIMessage tool part to `output-error`, but `convertToModelMessages`
    // can leave the resulting tool_use block without an emitted tool
    // result depending on the part shape — so we synthesize the missing
    // results here as a defensive fallback. This is what we'd want even
    // in production: a stranded tool_use becomes a recorded error
    // result rather than a request-level rejection.
    {
      const seenResults = new Set<string>();
      for (const msg of modelMessages) {
        if (!Array.isArray(msg.content)) continue;
        if (msg.role === "tool") {
          for (const block of msg.content as Array<Record<string, unknown>>) {
            const id = block?.toolCallId ?? block?.tool_use_id;
            if (typeof id === "string") seenResults.add(id);
          }
        }
      }
      const orphans: Array<{ toolCallId: string; toolName: string }> = [];
      for (const msg of modelMessages) {
        if (msg.role !== "assistant" || !Array.isArray(msg.content)) continue;
        for (const block of msg.content as Array<Record<string, unknown>>) {
          if (block.type !== "tool_use" && block.type !== "tool-call") continue;
          const id = (block.toolCallId ?? block.tool_use_id ?? block.id) as string | undefined;
          const name = (block.toolName ?? block.name) as string | undefined;
          if (typeof id !== "string" || !name) continue;
          if (!seenResults.has(id)) orphans.push({ toolCallId: id, toolName: name });
        }
      }
      if (orphans.length > 0) {
        console.warn(
          `[/api/chat] synthesizing ${orphans.length} missing tool_result(s) for orphaned tool_use blocks: ${orphans.map((o) => `${o.toolName}#${o.toolCallId.slice(-8)}`).join(", ")}`
        );
        modelMessages.push({
          role: "tool",
          content: orphans.map((o) => ({
            type: "tool-result" as const,
            toolCallId: o.toolCallId,
            toolName: o.toolName,
            output: {
              type: "error-text" as const,
              value:
                "Tool call did not complete — auto-respond loop cap or stream step cap was hit. Treat as failed and continue.",
            },
          })),
        });
      }
    }

    // Anthropic requires conversations to end with a user message.
    // If the conversation ends with assistant/tool messages (e.g. after a tool
    // call loop or restored history), append a continuation prompt instead of
    // stripping context — deleting trailing messages destroys conversation history.
    if (modelMessages.length === 0) {
      modelMessages.push({ role: "user", content: "Continue." });
    } else if (modelMessages[modelMessages.length - 1].role !== "user") {
      modelMessages.push({ role: "user", content: "Continue." });
    }

    console.log(
      `[/api/chat] Session: ${sessionId}, Phase: ${phase}, Tools: ${Object.keys(tools).length}, UIMessages: ${filteredUIMessages.length}, ModelMessages: ${modelMessages.length}`
    );

    // Dev-only escape hatch: chat-harness can pass `x-mythx-model-override`
    // to test a specific model without changing the user's UI assignments.
    // Honored only outside production so prod traffic always uses the
    // resolver's choice.
    const modelOverride =
      process.env.NODE_ENV !== "production"
        ? req.headers.get("x-mythx-model-override")?.trim() || undefined
        : undefined;
    if (modelOverride) {
      console.log(`[/api/chat] model override (dev): ${modelOverride}`);
    }
    const model = getModel(modelOverride, "orchestrator");

    // Broadcast any client-side tool results (e.g. showDialogue responses) that
    // were resolved between requests. Joiners only see streaming events, so they'd
    // miss the player's dialogue choice without this.
    const chatChannel = `session:${sessionId}:chat`;
    try {
      const eventBus = getEventBus();
      const CLIENT_TOOLS = new Set([
        "showDialogue",
        "showShop",
        "requestCombatAction",
        "requestConfirmation",
      ]);
      for (const msg of filteredUIMessages) {
        if (msg.role !== "assistant") continue;
        for (const part of msg.parts) {
          if (
            "type" in part &&
            part.type === "tool-invocation" &&
            "toolName" in part &&
            CLIENT_TOOLS.has(part.toolName as string) &&
            "state" in part &&
            part.state === "result" &&
            "result" in part
          ) {
            eventBus.publish(chatChannel, {
              id: `client-tool-result-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              type: "CHAT_STREAM_TOOL_RESULT",
              channel: chatChannel,
              timestamp: Date.now(),
              source: { type: "server" },
              sessionId,
              payload: {
                toolCallId: (part as Record<string, unknown>).toolCallId,
                toolName: (part as Record<string, unknown>).toolName,
                result: (part as Record<string, unknown>).result,
              },
            });
          }
        }
      }
    } catch {
      // EventBus not available — non-fatal
    }

    // System prompt as two messages: the cached static slab + the
    // uncached dynamic tail. cache_control on the static one tells
    // Anthropic to cache that prefix (5-min TTL by default); subsequent
    // turns within the window pay ~10% of the input tokens for the
    // cached portion. Worth ~15K tokens per turn at gameplay sizes.
    const systemMessages = dynamicTail
      ? [
          {
            role: "system" as const,
            content: staticPart,
            providerOptions: {
              anthropic: { cacheControl: { type: "ephemeral" as const } },
            },
          },
          { role: "system" as const, content: dynamicTail },
        ]
      : [
          {
            role: "system" as const,
            content: staticPart,
            providerOptions: {
              anthropic: { cacheControl: { type: "ephemeral" as const } },
            },
          },
        ];

    // Open a parent OTel span for this chat turn. The AI SDK's
    // experimental_telemetry creates its own `ai.streamText` span and
    // child spans for each LLM call + tool call — those nest under our
    // parent via OTel context propagation. The parent carries
    // langfuse.trace.name + the session ID so Langfuse renders a named,
    // session-grouped trace instead of an anonymous one.
    //
    // Manual end: the span MUST be closed in onFinish (success) or in
    // the catch (route-level failure). Closing it before streamText
    // returns the response would orphan the AI SDK's child spans.
    const turnSpan = startChatTurnSpan(sessionId, {
      "chat.phase": phase,
      ...(resolvedWorldPackId ? { "chat.world_pack_id": resolvedWorldPackId } : {}),
      ...(tone ? { "chat.tone": String(tone) } : {}),
    });

    // Training-corpus marker — emit at the start of the turn so the
    // gameplay-events sink can group every downstream event (tool
    // calls, dice rolls, narrator output) under the same `turnId`.
    // The system-prompt hash partitions the dataset by prompt version
    // so a future prompt change doesn't invalidate prior data.
    const trainingTurnId = randomUUID();
    // Stamp the toolContext so any tool that emits a BusEvent (e.g.
    // frame_scene → SCENE_FRAMED, future emit sites) can pass
    // `meta.causedBy = trainingTurnId` and group its row under this
    // turn in `gameplay_events`. See ToolContext.currentTurnId in
    // packages/types/src/tools/shared.ts.
    toolContext.currentTurnId = trainingTurnId;
    const systemPromptHash = `sha256:${createHash("sha256")
      .update(systemMessages.map((m) => (typeof m === "string" ? m : JSON.stringify(m))).join("\n"))
      .digest("hex")
      .slice(0, 16)}`;
    const traceId = turnSpan.span.spanContext().traceId;
    // Opt-in: synthetic / battle-test traffic from the chat-harness sets
    // `x-mythx-harness-run` so future training-data export can filter
    // these out (or include them, deliberately) instead of mixing them
    // into the SFT corpus by accident. See docs/finetuning-data-pipeline.md.
    const harnessRunId =
      process.env.NODE_ENV !== "production"
        ? req.headers.get("x-mythx-harness-run")?.trim() || undefined
        : undefined;
    const stateChannel = GameChannels.state(sessionId);
    try {
      const eventBus = getEventBus();
      eventBus.publish(stateChannel, {
        id: `chat-turn-started-${trainingTurnId}`,
        type: EventTypes.CHAT_TURN_STARTED,
        channel: stateChannel,
        timestamp: Date.now(),
        source: { type: "server" },
        sessionId,
        // `meta.causedBy = trainingTurnId` is what the gameplay-events
        // sink reads to populate `gameplay_events.turn_id` (see
        // packages/storage/src/training/sink.ts:166). Without it,
        // every chat-route-emitted row goes in with `turn_id = NULL`
        // and the export pipeline can't group events by turn.
        meta: { causedBy: trainingTurnId },
        payload: {
          turnId: trainingTurnId,
          systemPromptHash,
          messageCount: modelMessages.length,
          role: "orchestrator",
          ...(resolvedWorldPackId ? { worldPackId: resolvedWorldPackId } : {}),
          ...(activeActNumber !== undefined ? { activeActNumber } : {}),
          ...(harnessRunId ? { harnessRunId } : {}),
        },
      });
    } catch {
      // EventBus unavailable — non-fatal, training capture is best-effort
    }

    // Stream the response inside the span's active context so AI SDK
    // spans nest under the parent.
    // Step cap mirrors cc-2.18's max-turns guard. Captured as a
    // local so onFinish can detect cap-out: when finishReason is
    // "tool-calls" AND steps.length === STEP_CAP, the agent ran out
    // of budget rather than wrapping up cleanly.
    const STEP_CAP = 50;
    // Pairing context for CHAT_TURN_STARTED → CHAT_TURN_FINISHED.
    // The success path in onFinish / error path in onError flips
    // `emitted = true`; if neither fires (streamText() construction
    // or response creation threw synchronously), the outer catch
    // reads `pendingFinish` and emits a synthetic finish, so
    // subscribers always see a paired close.
    pendingFinish = {
      turnId: trainingTurnId,
      sessionId,
      stateChannel,
      emitted: false,
      span: turnSpan.span,
    };
    // Wrap streamText in createUIMessageStream so we can hand the
    // writer to subagent tools (dispatch_subagent in particular). The
    // writer's `merge()` method splices a subagent's own
    // `streamText(...).toUIMessageStream()` directly into the parent
    // response, so the subagent's prose appears in real time between
    // the orchestrator's tool calls — instead of returning prose as a
    // tool result the orchestrator would have to relay.
    //
    // This is the "pure split" plumbing: smart orchestrator emits
    // tool calls only; fast subagents push prose into the same stream
    // the user is already reading.
    const responseStream = createUIMessageStream({
      execute: async ({ writer }) => {
        // Populate the writer onto the same toolContext object the
        // tools were constructed with above (object identity is
        // preserved, so the field mutation is visible to every tool
        // when its execute eventually fires). Tools that don't need
        // a writer (everything except dispatch_subagent today) just
        // ignore it.
        toolContext.streamWriter = writer as import("@mythxengine/types").ChatStreamWriter;

        // Synthetic frame_scene tool part on turn 1.
        //
        // The deterministic `onSessionStart` hook produced a scene
        // card from the world pack (location, atmosphere, image url).
        // Write it into the stream as a `tool-frame_scene` UI part
        // before the orchestrator runs, so the cinematic card renders
        // immediately and the orchestrator can focus on dispatching
        // scene_framer for the opening prose.
        //
        // Persistence: the chunks land as a tool part on the same
        // assistant message the orchestrator's stream then extends.
        // On the next turn, the model sees the tool_use + tool_result
        // pair in its conversation history (as if it had called
        // frame_scene itself) — which is the same view it would have
        // had under the old behaviour, just produced deterministically.
        // SCENE_FRAMED is emitted as a BusEvent for the gameplay-
        // events sink so the training corpus captures it too.
        if (openingSceneCard && openingSceneLocationId) {
          const syntheticCallId = `frame_scene-onSessionStart-${trainingTurnId}`;
          writer.write({ type: "start-step" });
          writer.write({
            type: "tool-input-available",
            toolCallId: syntheticCallId,
            toolName: "frame_scene",
            input: {
              sessionId,
              locationId: openingSceneLocationId,
            },
          });
          writer.write({
            type: "tool-output-available",
            toolCallId: syntheticCallId,
            output: openingSceneCard as unknown,
          });
          writer.write({ type: "finish-step" });
          try {
            const eventBus = getEventBus();
            const descriptionText = [
              openingSceneCard.description.opening,
              openingSceneCard.description.atmosphere,
              openingSceneCard.description.details,
            ]
              .filter(Boolean)
              .join(" ");
            // Mirror the synthetic tool part onto chatChannel so
            // joiners and reconnecting viewers — which re-render
            // from event-bus replay, not the writer's response
            // stream — see the same opening card the requesting
            // client just got. The orchestrator's later tool calls
            // are already mirrored by the onChunk path below; this
            // closes the gap for the deterministic turn-1 chunks
            // that bypass onChunk entirely.
            const ts = Date.now();
            eventBus.publish(chatChannel, {
              id: `tool-call-${ts}-onSessionStart`,
              type: "CHAT_STREAM_TOOL_CALL",
              channel: chatChannel,
              timestamp: ts,
              source: { type: "server" },
              sessionId,
              meta: { causedBy: trainingTurnId },
              payload: {
                toolCallId: syntheticCallId,
                toolName: "frame_scene",
                args: { sessionId, locationId: openingSceneLocationId },
              },
            });
            eventBus.publish(chatChannel, {
              id: `tool-result-${ts}-onSessionStart`,
              type: "CHAT_STREAM_TOOL_RESULT",
              channel: chatChannel,
              timestamp: ts,
              source: { type: "server" },
              sessionId,
              meta: { causedBy: trainingTurnId },
              payload: {
                toolCallId: syntheticCallId,
                toolName: "frame_scene",
                args: { sessionId, locationId: openingSceneLocationId },
                result: openingSceneCard,
              },
            });
            eventBus.publish(GameChannels.gm(sessionId), {
              id: `scene-framed-onSessionStart-${trainingTurnId}`,
              type: EventTypes.SCENE_FRAMED,
              channel: GameChannels.gm(sessionId),
              timestamp: ts,
              source: { type: "server" },
              sessionId,
              meta: { causedBy: trainingTurnId },
              payload: {
                locationId: openingSceneLocationId,
                description: descriptionText,
                tone: openingSceneCard.framing.atmosphere,
              },
            });
          } catch {
            // EventBus unavailable — non-fatal; the synthetic part
            // already streamed to the UI regardless.
          }
        }
        const result = turnSpan.runInContext(() =>
          streamText({
            model,
            system: systemMessages,
            messages: modelMessages,
            tools,
            stopWhen: stepCountIs(STEP_CAP),
            // Forward the request's abort signal so the chat UI's stop
            // button (useChat's `stop()`) actually halts the orchestrator
            // mid-step instead of letting it run out the full step cap.
            // The signal also reaches every tool via `ctx.abortSignal`.
            // cc-2.18 pattern #5.
            abortSignal: req.signal,
            ...getTelemetryConfig("chat-gameplay", { sessionId, phase }),
            // Strip Harmony / channel special-token leaks before they
            // reach the user. Some open-weight models (gpt-oss family,
            // some quantized local builds) occasionally leak tokenizer
            // tokens like `<|channel>thought<channel|>` into the
            // visible output; this transform removes them per
            // text-delta. See lib/chat/channel-marker-filter.
            experimental_transform: channelMarkerTransform(),
            onChunk: ({ chunk }) => {
              // Broadcast stream chunks to all connected clients (joiners render in real-time)
              try {
                const eventBus = getEventBus();
                const ts = Date.now();
                const rand = Math.random().toString(36).slice(2, 6);

                if (chunk.type === "text-delta") {
                  // The experimental_transform above already strips
                  // channel markers from the user-visible primary
                  // stream, but onChunk fires on the pre-transform
                  // chunk too. Re-strip here so the event-bus
                  // broadcast (used by joiner clients) doesn't leak
                  // markers a fresh viewer would see.
                  const delta = stripChannelMarkers(chunk.text);
                  if (delta.length === 0) return;
                  eventBus.publish(chatChannel, {
                    id: `token-${ts}-${rand}`,
                    type: "CHAT_STREAM_DELTA",
                    channel: chatChannel,
                    timestamp: ts,
                    source: { type: "server" },
                    sessionId,
                    payload: { delta },
                  });
                } else if (chunk.type === "tool-call") {
                  eventBus.publish(chatChannel, {
                    id: `tool-call-${ts}-${rand}`,
                    type: "CHAT_STREAM_TOOL_CALL",
                    channel: chatChannel,
                    timestamp: ts,
                    source: { type: "server" },
                    sessionId,
                    meta: { causedBy: trainingTurnId },
                    payload: {
                      toolCallId: chunk.toolCallId,
                      toolName: chunk.toolName,
                      args: chunk.input,
                    },
                  });
                } else if (chunk.type === "tool-result") {
                  // CHAT_STREAM_TOOL_RESULT is the row the gameplay-events
                  // sink turns into a `tool_call` row — see TYPE_MAP at
                  // packages/storage/src/training/sink.ts. Args + result +
                  // toolName all in one payload so the export shaper doesn't
                  // have to stitch tool-call + tool-result pairs.
                  eventBus.publish(chatChannel, {
                    id: `tool-result-${ts}-${rand}`,
                    type: "CHAT_STREAM_TOOL_RESULT",
                    channel: chatChannel,
                    timestamp: ts,
                    source: { type: "server" },
                    sessionId,
                    meta: { causedBy: trainingTurnId },
                    payload: {
                      toolCallId: chunk.toolCallId,
                      toolName: chunk.toolName,
                      args: chunk.input,
                      result: chunk.output,
                    },
                  });
                }
              } catch {
                // EventBus not available — non-fatal
              }
            },
            onStepFinish: ({ toolCalls, finishReason }) => {
              console.log(
                `[Chat:step] session=${sessionId} tools=${toolCalls?.length ?? 0} finish=${finishReason}`
              );
              try {
                const eventBus = getEventBus();
                eventBus.publish(chatChannel, {
                  id: `step-done-${Date.now()}`,
                  type: "CHAT_STREAM_STEP_DONE",
                  channel: chatChannel,
                  timestamp: Date.now(),
                  source: { type: "server" },
                  sessionId,
                  payload: {},
                });
              } catch {
                // non-fatal
              }
            },
            onFinish: ({ steps, finishReason }) => {
              const toolNames = steps.flatMap(
                (s) => s.toolCalls?.map((t: { toolName: string }) => t.toolName) ?? []
              );
              // Detect step-cap exhaustion: AI SDK reports finishReason
              // "tool-calls" when stopWhen halts mid-flow. If we also hit
              // the cap, the model wanted to keep going but ran out of
              // budget — distinct from a clean "stop". Subscribers care.
              const hitStepCap = finishReason === "tool-calls" && steps.length >= STEP_CAP;
              const turnOutcome: "success" | "step_cap" = hitStepCap ? "step_cap" : "success";
              console.log(
                `[Chat:done] session=${sessionId} steps=${steps.length} finish=${finishReason} outcome=${turnOutcome} tools=[${toolNames.join(",")}]`
              );
              // Close the chat-turn parent OTel span. Children (AI SDK spans)
              // have already ended by this point — closing the parent now lets
              // the Langfuse processor flush the complete trace tree.
              turnSpan.span.setAttributes({
                "chat.steps": steps.length,
                "chat.finish_reason": String(finishReason ?? "unknown"),
                "chat.tools_used": toolNames.join(",") || "(none)",
                "chat.turn_outcome": turnOutcome,
              });
              endChatTurnSpan(turnSpan.span, "ok");
              // Publish CHAT_STREAM_COMPLETE and CHAT_TURN_FINISHED in
              // SEPARATE try blocks. If the stream-complete publish ever
              // throws (transport error, malformed event, etc.), the
              // turn-finished pair-closure must still fire — otherwise
              // subscribers see an unpaired started event and the
              // synthetic-finish safety net can't tell whether to
              // emit on the throw path. CodeRabbit on #516.
              const eventBus = getEventBus();
              try {
                eventBus.publish(chatChannel, {
                  id: `stream-complete-${Date.now()}`,
                  type: "CHAT_STREAM_COMPLETE",
                  channel: chatChannel,
                  timestamp: Date.now(),
                  source: { type: "server" },
                  sessionId,
                  payload: {},
                });
              } catch {
                // non-fatal — clients re-render on the next chat-turn-started
              }
              try {
                // Typed termination envelope (cc-2.18 pattern #4). Pair-
                // closure for CHAT_TURN_STARTED with structured outcome
                // so subscribers (story-page generator, training sink,
                // future automation) can react instead of polling.
                eventBus.publish(stateChannel, {
                  id: `chat-turn-finished-${trainingTurnId}-${Date.now()}`,
                  type: EventTypes.CHAT_TURN_FINISHED,
                  channel: stateChannel,
                  timestamp: Date.now(),
                  source: { type: "server" },
                  sessionId,
                  meta: { causedBy: trainingTurnId },
                  payload: {
                    turnId: trainingTurnId,
                    outcome: turnOutcome,
                    finishReason: String(finishReason ?? "unknown"),
                    stepCount: steps.length,
                    stepCap: STEP_CAP,
                    toolsUsed: toolNames,
                  },
                });
                if (pendingFinish) pendingFinish.emitted = true;
              } catch (publishErr) {
                // Local-only handler: this catch lives inside the
                // onFinish callback, which streamText() invokes
                // asynchronously after the route's outer try/catch has
                // already returned. The outer catch will NOT see throws
                // raised in here — that's why we swallow + log instead
                // of re-throwing. Practical impact: if the bus is
                // unreachable, this turn ends with an orphan
                // CHAT_TURN_STARTED on the bus and no synthetic finish.
                // Log so the failure is visible in server output even
                // though we can't surface it to the HTTP response.
                console.warn(
                  `[/api/chat] CHAT_TURN_FINISHED publish failed; turn may appear orphaned to subscribers. session=${sessionId} turn=${trainingTurnId}`,
                  publishErr
                );
              }

              // Training-corpus emit — concatenate the assistant-text from
              // every step to capture the full narrator output for the turn.
              // Tool calls + tool results are already on the bus as their
              // own events; this is specifically the narration the model
              // produced for the player.
              try {
                const text = steps
                  .map((s) => (typeof s.text === "string" ? s.text : ""))
                  .filter(Boolean)
                  .join("\n\n");
                if (text.length > 0) {
                  const eventBus = getEventBus();
                  eventBus.publish(stateChannel, {
                    id: `narrator-generated-${trainingTurnId}-${Date.now()}`,
                    type: EventTypes.NARRATOR_GENERATED,
                    channel: stateChannel,
                    timestamp: Date.now(),
                    source: { type: "server" },
                    sessionId,
                    // Group narrator output with its parent turn in
                    // gameplay_events — see causedBy comment on the
                    // CHAT_TURN_STARTED emit above.
                    meta: { causedBy: trainingTurnId },
                    payload: {
                      turnId: trainingTurnId,
                      trigger: "chat",
                      text,
                    },
                  });
                }
              } catch {
                // non-fatal
              }

              // Story-page generation runs from /api/sessions/.../acts/active POST,
              // not here — the chat route fires before the new turn's messages get
              // saved back to the act, so triggering here always sees a stale
              // messageCount (one turn behind). Moved upstream so the trigger
              // reads the up-to-date count.
            },
            onError: ({ error: streamError }) => {
              // streamText errors (e.g. provider 500s) — close the span as
              // failed so the trace shows red in Langfuse instead of stuck-open.
              console.error("[/api/chat] streamText error:", streamError);
              endChatTurnSpan(turnSpan.span, streamError);
              // Typed termination envelope (cc-2.18 pattern #4) — emit
              // the same paired-closure event on the error path so
              // subscribers always see a CHAT_TURN_FINISHED for every
              // CHAT_TURN_STARTED. errorKind discriminator lets consumers
              // distinguish credential failures from provider errors
              // without parsing the message.
              try {
                const errorMessage =
                  streamError instanceof Error ? streamError.message : String(streamError);
                const errorKind = isCredentialResolutionError(errorMessage)
                  ? "credential"
                  : "provider";
                const eventBus = getEventBus();
                eventBus.publish(stateChannel, {
                  id: `chat-turn-finished-${trainingTurnId}-${Date.now()}`,
                  type: EventTypes.CHAT_TURN_FINISHED,
                  channel: stateChannel,
                  timestamp: Date.now(),
                  source: { type: "server" },
                  sessionId,
                  meta: { causedBy: trainingTurnId },
                  payload: {
                    turnId: trainingTurnId,
                    outcome: "error",
                    errorKind,
                    errorMessage,
                  },
                });
                if (pendingFinish) pendingFinish.emitted = true;
              } catch (publishErr) {
                // Local-only handler — same async-callback caveat as
                // the onFinish path: the route's outer catch has
                // already returned by the time onError fires, so this
                // is the last line of defense for publish failures.
                // Log so the failure is observable; the user-facing
                // 5xx is already in flight.
                console.warn(
                  `[/api/chat] CHAT_TURN_FINISHED (error path) publish failed; turn may appear orphaned. session=${sessionId} turn=${trainingTurnId}`,
                  publishErr
                );
              }
            },
          })
        );

        // Splice the orchestrator's own stream into the writer. Once
        // merged, any subagent that calls `writer.merge(...)` later
        // (from inside a tool's execute) splices its prose into the
        // same response — interleaved with the orchestrator's tool
        // events in arrival order.
        writer.merge(result.toUIMessageStream());
      },
    });

    // Echo training-corpus correlation IDs in response headers so the
    // chat-harness (or any introspection tool) can cross-reference its
    // per-turn record against `gameplay_events` and the Langfuse trace.
    // These are read-only metadata; nothing in the route depends on the
    // client doing anything with them.
    return createUIMessageStreamResponse({
      stream: responseStream,
      headers: {
        "x-mythx-turn-id": trainingTurnId,
        "x-mythx-system-prompt-hash": systemPromptHash,
        "x-mythx-trace-id": traceId,
        ...(activeActNumber !== undefined ? { "x-mythx-active-act": String(activeActNumber) } : {}),
        // Per-turn act-message-count BEFORE this turn's writes — useful
        // compaction telemetry for spotting when conversations approach
        // the auto-act-break thresholds (~25 soft, 37 hard) without an
        // explicit frame_scene.
        ...(actMessageCount !== undefined
          ? { "x-mythx-act-message-count": String(actMessageCount) }
          : {}),
        ...(harnessRunId ? { "x-mythx-harness-run": harnessRunId } : {}),
      },
    });
  } catch (error) {
    console.error("[/api/chat] Error:", error);

    const message = error instanceof Error ? error.message : "Unknown error";
    // Map any provider's missing-credential error to 503 so the client can
    // prompt the user to add a Connection. See credential-error.ts.
    const status = isCredentialResolutionError(message) ? 503 : 500;

    // Synthetic CHAT_TURN_FINISHED for the synchronous-throw path
    // (streamText() construction or response creation threw before
    // any callback fired). Without this, CHAT_TURN_STARTED would
    // never be paired and subscribers would see an orphan event;
    // the OTel span would stay open in Langfuse for the same path.
    if (pendingFinish && !pendingFinish.emitted) {
      try {
        const errorKind = isCredentialResolutionError(message) ? "credential" : "provider";
        const eventBus = getEventBus();
        eventBus.publish(pendingFinish.stateChannel, {
          id: `chat-turn-finished-${pendingFinish.turnId}-${Date.now()}`,
          type: EventTypes.CHAT_TURN_FINISHED,
          channel: pendingFinish.stateChannel,
          timestamp: Date.now(),
          source: { type: "server" },
          sessionId: pendingFinish.sessionId,
          meta: { causedBy: pendingFinish.turnId },
          payload: {
            turnId: pendingFinish.turnId,
            outcome: "error",
            errorKind,
            errorMessage: message,
            phase: "setup",
          },
        });
        pendingFinish.emitted = true;
      } catch {
        // non-fatal — the user-facing 5xx response below carries
        // the failure regardless of bus emit success.
      }
      // Close the OTel span on the synchronous-throw path so the
      // trace doesn't stay open in Langfuse. Same try/catch posture
      // as the bus emit — failing to close is non-fatal at the
      // request level, and we already have the user-facing 5xx.
      if (pendingFinish.span) {
        try {
          endChatTurnSpan(pendingFinish.span, error instanceof Error ? error : new Error(message));
        } catch {
          // non-fatal
        }
      }
    }

    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }
}
