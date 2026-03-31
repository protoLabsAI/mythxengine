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

  // Always go straight to gameplay when a world pack exists.
  // Characters should be created in the lobby. If they weren't,
  // the gameplay system prompt tells the GM to create them silently
  // via tools — no separate character-creation phase needed.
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

  // Player roster + action routing (all sessions with players)
  // The GM sees ALL PCs identically — no human/AI distinction.
  // The game loop handles the response mechanism transparently.
  const allPlayers = [
    ...(options.humanPlayers ?? []).map((p) => ({
      playerId: p.playerId,
      characterName: p.characterName,
    })),
    ...(options.aiCompanions ?? []).map((c) => ({
      playerId: c.playerId,
      characterName: c.characterName,
    })),
  ];

  if (allPlayers.length > 0) {
    systemPrompt += "\n\n---\n\n";
    systemPrompt += "## Party Roster\n\n";
    systemPrompt +=
      "These are the PCs in the party. Use EXACT playerIds in `requestPartyActions`:\n\n";
    systemPrompt += "| playerId | Character |\n";
    systemPrompt += "|----------|-----------|\n";
    for (const p of allPlayers) {
      systemPrompt += `| \`${p.playerId}\` | ${p.characterName} |\n`;
    }

    systemPrompt += `\n### CRITICAL: Use \`requestPartyActions\` at EVERY Decision Point\n\n`;
    systemPrompt += "```json\n";
    systemPrompt += `{\n`;
    systemPrompt += `  "prompt": "Scene context everyone sees",\n`;
    systemPrompt += `  "playerPrompts": [\n`;
    for (let i = 0; i < allPlayers.length; i++) {
      const p = allPlayers[i];
      const comma = i < allPlayers.length - 1 ? "," : "";
      systemPrompt += `    { "playerId": "${p.playerId}", "prompt": "What ${p.characterName} faces" }${comma}\n`;
    }
    systemPrompt += `  ]\n`;
    systemPrompt += `}\n`;
    systemPrompt += "```\n\n";
    systemPrompt += `**Rules:**\n`;
    systemPrompt += `- Use ONLY the playerIds from the roster — never invent IDs\n`;
    systemPrompt += `- Include ALL PCs in \`playerPrompts\` for party-wide decisions\n`;
    systemPrompt += `- Give each PC a prompt tailored to their character's perspective\n`;
    systemPrompt += `- For split-party moments, include only the PCs present\n`;
    systemPrompt += `- Use \`revealPrivateInfo\` to keep non-active PCs engaged\n`;
    systemPrompt += `- When an NPC addresses one PC, give others "observe" or "interject" options\n`;
  }

  // PC internal state — GM-only knowledge about character psychology/loyalty
  if (options.companionStates && options.companionStates.length > 0) {
    systemPrompt += "\n\n---\n\n";
    systemPrompt += "### PC Internal States (GM Notes — hidden from players)\n\n";
    systemPrompt +=
      "These are your GM notes about each PC's inner world. Use them to write authentic character-specific prompts, reveal private observations, and create meaningful narrative moments.\n\n";
    for (const c of options.companionStates) {
      systemPrompt += `**${c.characterName}** (${c.playstyle})\n`;
      systemPrompt += `- Loyalty to party: ${c.loyalty}/100\n`;
      systemPrompt += `- Mood: ${c.mood}\n`;
      if (c.grievances.length > 0) {
        systemPrompt += `- Grievances: ${c.grievances.join("; ")}\n`;
      }
      if (c.disagreements.length > 0) {
        systemPrompt += `- Disagreements: ${c.disagreements.join("; ")}\n`;
      }
      systemPrompt += `- Likely behavior: ${c.behaviorHint}\n`;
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
        systemPrompt += `- Active Betrayals (in progress):\n`;
        for (const trigger of activeBetrayals) {
          systemPrompt += `  - [${trigger.condition}] — pursuing hidden agenda\n`;
        }
      }
      systemPrompt += "\n";
    }
    systemPrompt += `Reflect these internal states when writing prompts for each PC. Use \`update_companion_state\` after events that would shift loyalty or opinions.\n`;
  }

  // Narrative pacing state
  if (options.pacingState && phase === "gameplay") {
    const ps = options.pacingState;
    systemPrompt += "\n\n---\n\n";
    systemPrompt += "## Narrative Pacing\n";
    systemPrompt += `Current phase: ${ps.currentPhase.toUpperCase()}\n`;
    systemPrompt += `Tension: ${ps.tensionLevel}/100\n`;
    systemPrompt += `Scene beats: ${ps.sceneBeatCount}\n`;

    // Find spotlight deficit — ALL PCs (human + AI) with fewest beats
    const players = sessionSnapshot?.players as
      | Record<string, { name?: string; controlType?: string; role?: string }>
      | undefined;
    if (players) {
      const allPCIds = Object.entries(players)
        .filter(([, p]) => p.role !== "gm" && p.role !== "spectator")
        .map(([id]) => id);

      if (allPCIds.length > 0) {
        const sorted = allPCIds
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
  archetypeId?: string;
  background?: string;
  hp: { current: number; max: number };
  conditions?: Array<{ name: string }>;
  skills?: Array<{ name: string; bonus: number }>;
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
          ? ` | Conditions: ${char.conditions.map((c) => c.name).join(", ")}`
          : "";
      const archetype = char.archetypeId ? ` | ${char.archetypeId}` : "";
      const skills =
        char.skills && char.skills.length > 0
          ? ` | Skills: ${char.skills.map((s) => `${s.name} +${s.bonus}`).join(", ")}`
          : "";
      lines.push(
        `- ${char.name}${archetype}: ${char.hp.current}/${char.hp.max} HP${conditions}${skills}${char.isPlayer ? " (PLAYER)" : ""}`
      );
      if (char.background) {
        lines.push(`  Background: ${char.background}`);
      }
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
