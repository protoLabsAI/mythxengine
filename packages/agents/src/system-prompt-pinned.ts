/**
 * Pinned slab — the static, prompt-cacheable system prompt content.
 *
 * Rules + phase prompt + per-phase templates + tone + party roster.
 * Stable per-session: varies only by sessionId / worldPackId / phase /
 * tone / playMode / party composition. Anthropic prompt caching applies
 * here.
 *
 * Composition order is preserved from the original monolithic assembly
 * so existing per-section behaviors still hold.
 */

import { getRawPrompt, compileTemplate, PromptName } from "@mythxengine/prompts";
import type { BuildSystemPromptOptions, GamePhase } from "./system-prompt-types.js";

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

  const toneVar = toneMap[tone.toLowerCase()] ?? "TONE_HEROIC";

  return compileTemplate(toneTemplate, {
    TONE: tone,
    TONE_DARK: toneVar === "TONE_DARK",
    TONE_HEROIC: toneVar === "TONE_HEROIC",
    TONE_COMEDY: toneVar === "TONE_COMEDY",
    TONE_MYSTERY: toneVar === "TONE_MYSTERY",
    TONE_HORROR: toneVar === "TONE_HORROR",
  });
}

function buildPartyRoster(opts: BuildSystemPromptOptions): string {
  const allPlayers = [
    ...(opts.humanPlayers ?? []).map((p) => ({
      playerId: p.playerId,
      characterName: p.characterName,
    })),
    ...(opts.aiCompanions ?? []).map((c) => ({
      playerId: c.playerId,
      characterName: c.characterName,
    })),
  ];

  if (allPlayers.length === 0) return "";

  let block = "";
  block += "## Party Roster\n\n";
  block += "These are the PCs in the party. Use EXACT playerIds in `requestPartyActions`:\n\n";
  block += "| playerId | Character |\n";
  block += "|----------|-----------|\n";
  for (const p of allPlayers) {
    block += `| \`${p.playerId}\` | ${p.characterName} |\n`;
  }

  block += `\n### CRITICAL: Use \`requestPartyActions\` at EVERY Decision Point\n\n`;
  block += "```json\n";
  block += `{\n`;
  block += `  "prompt": "Scene context everyone sees",\n`;
  block += `  "playerPrompts": [\n`;
  for (let i = 0; i < allPlayers.length; i++) {
    const p = allPlayers[i];
    const comma = i < allPlayers.length - 1 ? "," : "";
    block += `    { "playerId": "${p.playerId}", "prompt": "What ${p.characterName} faces" }${comma}\n`;
  }
  block += `  ]\n`;
  block += `}\n`;
  block += "```\n\n";
  block += `**Rules:**\n`;
  block += `- Use ONLY the playerIds from the roster — never invent IDs\n`;
  block += `- Include ALL PCs in \`playerPrompts\` for party-wide decisions\n`;
  block += `- Give each PC a prompt tailored to their character's perspective\n`;
  block += `- For split-party moments, include only the PCs present\n`;
  block += `- Use \`revealPrivateInfo\` to keep non-active PCs engaged\n`;
  block += `- When an NPC addresses one PC, give others "observe" or "interject" options\n`;

  return block;
}

/**
 * Build the pinned slab — base + phase + templates + tone + party.
 *
 * The order is preserved from the pre-refactor monolithic implementation
 * so the cache key (which depends on byte-identical content) doesn't
 * shift unnecessarily.
 */
export async function buildPinnedSlab(opts: BuildSystemPromptOptions): Promise<string> {
  const { sessionId, worldPackId, phase, tone } = opts;

  const baseTemplate = await getRawPrompt(PromptName.DeepAgentSystem);
  let pinned = compileTemplate(baseTemplate, {
    SESSION_ID: sessionId,
    WORLD_PACK_ID: worldPackId ?? "none",
  });

  if (phase) {
    const phasePrompt = await loadPhasePrompt(phase);
    if (phasePrompt) pinned += "\n\n---\n\n" + phasePrompt;
  }

  // Scene pacing template intentionally not loaded — its only behavioral
  // hook (analyze_scene / suggest_scene_cut tools) is excluded from the
  // active toolset by design. The valid frame_scene rule it contained is
  // already covered by system.md + phase-gameplay.md + action-rendering.md.

  if (phase === "gameplay") {
    const actionRenderingPrompt = await getRawPrompt(PromptName.ActionRendering);
    pinned += "\n\n---\n\n" + actionRenderingPrompt;

    const playerInteractionPrompt = await getRawPrompt(PromptName.PlayerInteraction);
    pinned += "\n\n---\n\n" + playerInteractionPrompt;

    const engineFlowsPrompt = await getRawPrompt(PromptName.EngineFlows);
    pinned += "\n\n---\n\n" + engineFlowsPrompt;
  }

  if (phase === "gameplay") {
    const companionIntelligencePrompt = await getRawPrompt(PromptName.CompanionIntelligence);
    pinned += "\n\n---\n\n" + companionIntelligencePrompt;
  }

  if (phase === "gameplay" && opts.playMode === "auto") {
    // No PromptName enum entry for Auto Mode yet — keep the raw string until
    // it gets generated. Other gameplay-only prompts above use the enum.
    const autoModePrompt = await getRawPrompt("RPG MCP Auto Mode");
    pinned += "\n\n---\n\n" + autoModePrompt;
  }

  if (tone) {
    const toneGuidance = await loadToneGuidance(tone);
    if (toneGuidance) pinned += "\n\n---\n\n" + toneGuidance;
  }

  if (phase === "gameplay") {
    const imageGenPrompt = await getRawPrompt(PromptName.ImageGeneration);
    pinned += "\n\n---\n\n" + imageGenPrompt;
  }

  // Assist mode template intentionally not loaded — its only behavioral
  // hook (startGeneratingSuggestions / showSuggestions tools) is not
  // implemented on this transport.

  // Party roster + requestPartyActions guidance.
  // The GM sees ALL PCs identically — no human/AI distinction.
  // Lives in the pinned slab because party composition is stable
  // mid-session; if a player joins/leaves the cache takes one miss.
  const roster = buildPartyRoster(opts);
  if (roster) pinned += "\n\n---\n\n" + roster;

  return pinned;
}
