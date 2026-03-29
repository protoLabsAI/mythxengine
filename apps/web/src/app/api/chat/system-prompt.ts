/**
 * System Prompt Builder
 *
 * Assembles the system prompt from @rpg-mcp/prompts markdown files.
 * Replicates the prompt assembly logic from packages/agents/src/rpg-deep-agent.ts
 * for use with Vercel AI SDK streamText().
 *
 * Prompt composition order:
 * 1. Base system prompt (Deep Agent System)
 * 2. Phase-specific prompt (session-selection, gameplay, etc.)
 * 3. Scene pacing (gameplay only)
 * 4. Action rendering + player interaction + engine flows (gameplay/character-creation)
 * 5. Companion intelligence rules (gameplay only)
 * 6. Tone guidance (if tone specified)
 * 7. Image generation (gameplay only)
 * 8. Assist mode (always)
 */

import { getRawPrompt, compileTemplate, PromptName } from "@rpg-mcp/prompts";

// ============================================================================
// Game Phase Detection
// ============================================================================

/**
 * Game phases for prompt injection
 */
export type GamePhase = "session-selection" | "world-creation" | "character-creation" | "gameplay";

/**
 * Detect the current game phase from session state.
 *
 * @param session - The current session (null if no session)
 * @param worldPackId - The active world pack ID (undefined if none)
 * @returns The detected game phase
 */
export function detectGamePhase(
  session: { characters: Record<string, unknown> } | null,
  worldPackId?: string
): GamePhase {
  if (!session) {
    return "session-selection";
  }

  if (!worldPackId) {
    return "world-creation";
  }

  const characterCount = Object.keys(session.characters).length;
  if (characterCount === 0) {
    return "character-creation";
  }

  return "gameplay";
}

// ============================================================================
// Phase Prompt Loading
// ============================================================================

/**
 * Load phase-specific prompt content
 */
async function loadPhasePrompt(phase: GamePhase): Promise<string | null> {
  switch (phase) {
    case "session-selection":
      return getRawPrompt(PromptName.PhaseSessionSelection);
    case "gameplay":
      return getRawPrompt(PromptName.PhaseGameplay);
    default:
      return null;
  }
}

// ============================================================================
// Tone Guidance
// ============================================================================

/**
 * Load tone guidance prompt if a tone is specified
 */
async function loadToneGuidance(tone: string | null): Promise<string | null> {
  if (!tone) return null;

  const toneTemplate = await getRawPrompt(PromptName.ToneGuidance);

  const toneMap: Record<string, string> = {
    dark: "TONE_DARK",
    "dark / gritty": "TONE_DARK",
    heroic: "TONE_HEROIC",
    "heroic / adventure": "TONE_HEROIC",
    comedy: "TONE_COMEDY",
    "comedy / lighthearted": "TONE_COMEDY",
    mystery: "TONE_MYSTERY",
    "mystery / noir": "TONE_MYSTERY",
    horror: "TONE_HORROR",
  };

  const toneLower = tone.toLowerCase();
  const toneVar = toneMap[toneLower] ?? "TONE_HEROIC";

  const variables: Record<string, string | boolean> = {
    TONE: tone,
    TONE_DARK: toneVar === "TONE_DARK",
    TONE_HEROIC: toneVar === "TONE_HEROIC",
    TONE_COMEDY: toneVar === "TONE_COMEDY",
    TONE_MYSTERY: toneVar === "TONE_MYSTERY",
    TONE_HORROR: toneVar === "TONE_HORROR",
  };

  return compileTemplate(toneTemplate, variables);
}

// ============================================================================
// System Prompt Assembly
// ============================================================================

export interface BuildSystemPromptOptions {
  sessionId: string;
  worldPackId?: string;
  phase?: GamePhase;
  tone?: string | null;
  playMode?: "interactive" | "auto";
  /** Pre-loaded session state — injected into system prompt to skip load_session tool call */
  sessionSnapshot?: Record<string, unknown> | null;
  /** Pre-loaded world summary markdown — injected to skip load_world_summary tool call */
  worldSummary?: string | null;
  /** Number of messages in current active act — used for scene transition nudge */
  actMessageCount?: number;
  /** Human-controlled players in the session */
  humanPlayers?: Array<{
    playerId: string;
    name: string;
    characterName: string;
    characterId: string;
  }>;
  /** AI-controlled companions in the session */
  aiCompanions?: Array<{
    playerId: string;
    name: string;
    characterName: string;
    playstyle: string;
  }>;
  /** Companion internal states — loyalty, mood, opinions, and loyalty triggers for AI companions */
  companionStates?: Array<{
    characterId: string;
    characterName: string;
    playstyle: string;
    loyalty: number;
    mood: string;
    grievances: string[];
    disagreements: string[];
    behaviorHint: string;
    loyaltyTriggers?: Array<{
      id: string;
      condition: string;
      effect: "increase" | "decrease" | "betray" | "sacrifice";
      magnitude: number;
      fired: boolean;
    }>;
  }>;
  /** Narrative pacing state from session — injected to guide AI Director behavior */
  pacingState?: {
    currentPhase: "setup" | "rising" | "peak" | "resolution" | "decompression";
    tensionLevel: number;
    perPlayerSpotlight: Record<string, { lastSpotlightAt: string; totalBeats: number }>;
    sceneBeatCount: number;
  } | null;
}

/**
 * Build the full system prompt by composing base + phase + tone + guidelines.
 *
 * This replicates the loadSystemPrompt logic from rpg-deep-agent.ts
 * so the AI SDK route produces identical behavior to the LangGraph agent.
 */
export async function buildSystemPrompt(options: BuildSystemPromptOptions): Promise<string> {
  const { sessionId, worldPackId, phase, tone, sessionSnapshot, worldSummary } = options;

  // 1. Base system prompt
  const baseTemplate = await getRawPrompt(PromptName.DeepAgentSystem);
  let systemPrompt = compileTemplate(baseTemplate, {
    SESSION_ID: sessionId,
    WORLD_PACK_ID: worldPackId ?? "none",
  });

  // 1b. Inject pre-loaded context if available (eliminates load_session + load_world_summary calls)
  if (sessionSnapshot || worldSummary) {
    systemPrompt += "\n\n---\n\n## Pre-Loaded Context\n\n";
    systemPrompt +=
      "**Session and world data are already loaded below. Do NOT call `load_session` or `load_world_summary`. Proceed directly to gameplay.**\n\n";

    if (sessionSnapshot) {
      systemPrompt += "### Session State\n\n";
      systemPrompt += formatSessionSnapshot(sessionSnapshot);
      systemPrompt += "\n\n";
    }

    if (worldSummary) {
      systemPrompt += "### World Summary\n\n";
      systemPrompt += worldSummary;
      systemPrompt += "\n\n";
    }
  }

  // 2. Phase-specific prompt
  if (phase) {
    const phasePrompt = await loadPhasePrompt(phase);
    if (phasePrompt) {
      systemPrompt += "\n\n---\n\n" + phasePrompt;
    }

    // Scene pacing during gameplay
    if (phase === "gameplay") {
      const scenePacingPrompt = await getRawPrompt("RPG MCP Scene Pacing");
      systemPrompt += "\n\n---\n\n" + scenePacingPrompt;
    }
  }

  // 3. Action rendering + player interaction + engine flows (gameplay/character-creation)
  if (phase === "gameplay" || phase === "character-creation") {
    const actionRenderingPrompt = await getRawPrompt("RPG MCP Action Rendering");
    systemPrompt += "\n\n---\n\n" + actionRenderingPrompt;

    const playerInteractionPrompt = await getRawPrompt("RPG MCP Player Interaction");
    systemPrompt += "\n\n---\n\n" + playerInteractionPrompt;

    const engineFlowsPrompt = await getRawPrompt("RPG MCP Engine Flows");
    systemPrompt += "\n\n---\n\n" + engineFlowsPrompt;
  }

  // 5. Companion intelligence rules (gameplay only)
  if (phase === "gameplay") {
    const companionIntelligencePrompt = await getRawPrompt(PromptName.CompanionIntelligence);
    systemPrompt += "\n\n---\n\n" + companionIntelligencePrompt;
  }

  // 5b. Auto-mode rules (gameplay only, when playMode is "auto")
  if (phase === "gameplay" && options.playMode === "auto") {
    const autoModePrompt = await getRawPrompt("RPG MCP Auto Mode");
    systemPrompt += "\n\n---\n\n" + autoModePrompt;
  }

  // 6. Tone guidance
  if (tone) {
    const toneGuidance = await loadToneGuidance(tone);
    if (toneGuidance) {
      systemPrompt += "\n\n---\n\n" + toneGuidance;
    }
  }

  // 7. Image generation during gameplay
  if (phase === "gameplay") {
    const imageGenPrompt = await getRawPrompt("RPG MCP Image Generation");
    systemPrompt += "\n\n---\n\n" + imageGenPrompt;
  }

  // 8. Assist mode (always)
  const assistModePrompt = await getRawPrompt(PromptName.AssistMode);
  systemPrompt += "\n\n---\n\n" + assistModePrompt;

  // Multiplayer mode guidance
  if (options.humanPlayers && options.humanPlayers.length > 1) {
    const playerList = options.humanPlayers
      .map((p) => `- ${p.characterName} (played by ${p.name}, playerId: "${p.playerId}")`)
      .join("\n");
    const companionList = (options.aiCompanions ?? [])
      .map((c) => `- ${c.characterName} (AI agent, ${c.playstyle}, playerId: "${c.playerId}")`)
      .join("\n");

    systemPrompt += "\n\n---\n\n";
    systemPrompt += "## Multiplayer Session\n\n";
    systemPrompt += `**Human Players:**\n${playerList}\n\n`;
    if (companionList) {
      systemPrompt += `**AI Companions:**\n${companionList}\n\n`;
    }
    systemPrompt += `### CRITICAL: Use \`requestPartyActions\` at EVERY Decision Point\n\n`;
    systemPrompt += `Every player (human and AI) gets their own prompt via \`playerPrompts\`. Each entry targets a specific player by their \`playerId\`.\n\n`;
    systemPrompt += `**Schema:**\n`;
    systemPrompt += "```\n";
    systemPrompt += `requestPartyActions({\n`;
    systemPrompt += `  prompt: "Scene context everyone sees",\n`;
    systemPrompt += `  playerPrompts: [\n`;
    systemPrompt += `    { playerId: "player-abc", prompt: "What you see/face", options: [...] },\n`;
    systemPrompt += `    { playerId: "player-xyz", prompt: "What you see/face", options: [...] }\n`;
    systemPrompt += `  ]\n`;
    systemPrompt += `})\n`;
    systemPrompt += "```\n\n";
    systemPrompt += `**Rules:**\n`;
    systemPrompt += `- Include ALL players (human + AI) in \`playerPrompts\` — AI companions are independent agents that decide for themselves\n`;
    systemPrompt += `- Give each player a prompt tailored to their character's perspective and situation\n`;
    systemPrompt += `- Use different options per player when the fiction demands it\n`;
    systemPrompt += `- For split-party moments, only include the players present in each scene\n`;
    systemPrompt += `- NEVER use \`requestPlayerAction\` — always use \`requestPartyActions\` with \`playerPrompts\`\n`;
    systemPrompt += `- When resolving, narrate ALL characters' actions together\n`;
    systemPrompt += `- Rotate spotlight — vary who gets the most dramatic prompts\n\n`;
    systemPrompt += `### AI Companions Are Independent Agents\n`;
    systemPrompt += `AI companions make their own decisions — they are NOT puppets:\n`;
    systemPrompt += `- They have their own personality, goals, and perspective\n`;
    systemPrompt += `- They voice opinions during planning ("I don't like this plan")\n`;
    systemPrompt += `- They react emotionally to events\n`;
    systemPrompt += `- They occasionally disagree or refuse\n`;
    systemPrompt += `- Their actions reflect their playstyle\n`;
  }

  // Companion internal state section (if any companions have tracked state)
  if (options.companionStates && options.companionStates.length > 0) {
    systemPrompt += "\n\n---\n\n";
    systemPrompt += "### Companion Internal States\n\n";
    for (const c of options.companionStates) {
      systemPrompt += `**${c.characterName}** (${c.playstyle})\n`;
      systemPrompt += `- Loyalty: ${c.loyalty}/100\n`;
      systemPrompt += `- Mood: ${c.mood}\n`;
      if (c.grievances.length > 0) {
        systemPrompt += `- Grievances: ${c.grievances.join("; ")}\n`;
      }
      if (c.disagreements.length > 0) {
        systemPrompt += `- Disagreements: ${c.disagreements.join("; ")}\n`;
      }
      systemPrompt += `- Will likely: ${c.behaviorHint}\n`;
      // Loyalty triggers — show unfired ones + fired betray triggers (betrayal is ongoing)
      const pendingTriggers = (c.loyaltyTriggers ?? []).filter((t) => !t.fired);
      const activeBetrayals = (c.loyaltyTriggers ?? []).filter(
        (t) => t.fired && t.effect === "betray"
      );
      if (pendingTriggers.length > 0) {
        systemPrompt += `- Loyalty Triggers (evaluate after each narrative beat):\n`;
        for (const trigger of pendingTriggers) {
          systemPrompt += `  - [${trigger.condition}] → ${trigger.effect} (magnitude: ${trigger.magnitude}) — call \`update_companion_state\` with sessionId, characterId: "${c.characterId}", fireTrigger: "${trigger.id}"\n`;
        }
        systemPrompt += `  Betrayals should be subtle and build over multiple scenes.\n`;
      }
      if (activeBetrayals.length > 0) {
        systemPrompt += `- Active Betrayals (already fired — companion is acting against party):\n`;
        for (const trigger of activeBetrayals) {
          systemPrompt += `  - [${trigger.condition}] — companion is pursuing this hidden agenda\n`;
        }
      }
      systemPrompt += "\n";
    }
    systemPrompt += `When narrating companion actions, reflect their current state. Use \`update_companion_state\` after events that would affect loyalty or opinions.\n`;
  }

  // Narrative pacing state
  if (options.pacingState && phase === "gameplay") {
    const ps = options.pacingState;
    systemPrompt += "\n\n---\n\n";
    systemPrompt += "## Narrative Pacing\n";
    systemPrompt += `Current phase: ${ps.currentPhase.toUpperCase()}\n`;
    systemPrompt += `Tension: ${ps.tensionLevel}/100\n`;
    systemPrompt += `Scene beats: ${ps.sceneBeatCount}\n`;

    // Find spotlight deficit — players with fewest beats or never spotlighted
    const players = sessionSnapshot?.players as
      | Record<string, { name?: string; controlType?: string; role?: string }>
      | undefined;
    if (players) {
      const humanPCIds = Object.entries(players)
        .filter(([, p]) => p.controlType === "human" && p.role !== "gm")
        .map(([id]) => id);

      if (humanPCIds.length > 0) {
        const sorted = humanPCIds
          .map((id) => ({
            id,
            name: players[id]?.name ?? id,
            beats: ps.perPlayerSpotlight[id]?.totalBeats ?? 0,
          }))
          .sort((a, b) => a.beats - b.beats);

        const leastSpotlit = sorted[0];
        if (leastSpotlit) {
          systemPrompt += `Spotlight deficit: ${leastSpotlit.name} (${leastSpotlit.beats} beats — needs more screen time)\n`;
        }
      }
    }

    // Phase-appropriate pacing guidance
    const phaseGuidance: Record<string, string> = {
      setup: "Establish the world and characters — build investment before raising stakes",
      rising: "Escalate tension through complications, revelations, and meaningful choices",
      peak: "Deliver on the buildup — high stakes, dramatic confrontations, pivotal moments",
      resolution: "Let consequences land and give characters room to breathe and reflect",
      decompression: "Wind down — celebrate victories, acknowledge losses, set up future threads",
    };
    systemPrompt += `Pacing guidance: ${phaseGuidance[ps.currentPhase] ?? "Follow the story's natural rhythm"}\n`;
    systemPrompt += `\nAfter each narrative beat, call \`update_pacing_state\` to track tension and spotlight.\n`;
  }

  // Scene transition nudge when current act is getting long
  if (options.actMessageCount && options.actMessageCount > 40 && phase === "gameplay") {
    systemPrompt += "\n\n---\n\n";
    systemPrompt += "**Scene Pacing Note:** The current scene has been running for a while. ";
    systemPrompt +=
      "Consider using `frame_scene` to transition to a new scene when narratively appropriate. ";
    systemPrompt += "This helps players track the story and keeps the pace fresh.";
  }

  return systemPrompt;
}

// ============================================================================
// Session Snapshot Formatter
// ============================================================================

interface CharacterLike {
  id: string;
  name: string;
  hp: { current: number; max: number };
  conditions?: Array<{ name: string }>;
  isPlayer?: boolean;
}

interface PlayerLike {
  id: string;
  name: string;
  controlType: "human" | "ai";
  characterId?: string;
  aiPersona?: { playstyle?: string };
}

/**
 * Format session state into a compact markdown block for system prompt injection.
 */
function formatSessionSnapshot(session: Record<string, unknown>): string {
  const lines: string[] = [];

  // Characters
  const characters = session.characters as Record<string, CharacterLike> | undefined;
  if (characters && typeof characters === "object") {
    lines.push("**Characters:**");
    for (const char of Object.values(characters)) {
      const conditions =
        char.conditions && char.conditions.length > 0
          ? ` | ${char.conditions.map((c) => c.name).join(", ")}`
          : "";
      lines.push(
        `- ${char.name}: ${char.hp.current}/${char.hp.max} HP${conditions}${char.isPlayer ? " (PLAYER)" : ""}`
      );
    }
    lines.push("");
  }

  // Players (controlType info)
  const players = session.players as Record<string, PlayerLike> | undefined;
  if (players && typeof players === "object") {
    lines.push("**Players:**");
    for (const player of Object.values(players)) {
      const control =
        player.controlType === "ai" ? `AI (${player.aiPersona?.playstyle ?? "tactical"})` : "Human";
      lines.push(`- ${player.name}: ${control}`);
    }
    lines.push("");
  }

  // Time
  const gameTime = session.gameTime as { day?: number; hour?: number; minute?: number } | undefined;
  if (gameTime) {
    lines.push(
      `**Time:** Day ${gameTime.day ?? 1}, ${String(gameTime.hour ?? 6).padStart(2, "0")}:${String(gameTime.minute ?? 0).padStart(2, "0")}`
    );
  }

  // Notes count
  const notes = session.notes as unknown[] | undefined;
  if (notes && Array.isArray(notes)) {
    lines.push(`**Notes:** ${notes.length} session notes`);
  }

  // Combat
  const combat = session.combat as { active?: boolean } | undefined;
  if (combat?.active) {
    lines.push("**Combat:** Active");
  }

  return lines.join("\n");
}

/**
 * Build the system prompt for world generation.
 *
 * Uses the World Gen Coordinator prompt template, compiled with
 * session, seed, and tier variables.
 */
export async function buildWorldGenSystemPrompt(
  sessionId: string,
  campaignSeed: string,
  tier: string
): Promise<string> {
  const template = await getRawPrompt(PromptName.WorldGenCoordinator);
  return compileTemplate(template, {
    SESSION_ID: sessionId,
    CAMPAIGN_SEED: campaignSeed,
    TIER: tier,
  });
}
