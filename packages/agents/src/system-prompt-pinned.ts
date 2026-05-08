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
  // Solo-only — multiplayer was removed. The roster lists the human
  // player's PC plus any AI companions (still GM-controlled NPCs that
  // travel with the party). We DO NOT emit `requestPartyActions`
  // guidance here: with one human at the keyboard, that tool's
  // structured-fork UX is overkill and forces a slow tool round-trip
  // for every decision the player could just type. The GM falls back
  // to open prose by default; structured tools (`showDialogue`,
  // `requestCombatAction`, `requestConfirmation`) only when the
  // moment genuinely needs them.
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
  if (allPlayers.length === 1) {
    const p = allPlayers[0];
    block += `The player's character: **${p.characterName}** (\`${p.playerId}\`).\n\n`;
    block += `This is a solo session — there is one human at the keyboard. End most turns with **open prose** so they can type their next move freely. Reach for structured interactive tools only when they fit:\n\n`;
    block += `- \`showDialogue\` when an NPC speaks and the player should pick a reply\n`;
    block += `- \`requestCombatAction\` during an active combat round\n`;
    block += `- \`requestConfirmation\` for a single yes/no with weight\n`;
    block += `\nNever use \`requestPartyActions\` — it's a multi-PC fork that doesn't apply here.\n`;
  } else {
    // Mixed solo + AI companions. Companions are GM-controlled NPCs
    // that travel with the player; the GM narrates them, not the player.
    block += `The player's character + AI companions traveling with them:\n\n`;
    block += "| playerId | Character |\n";
    block += "|----------|-----------|\n";
    for (const p of allPlayers) {
      block += `| \`${p.playerId}\` | ${p.characterName} |\n`;
    }
    block += `\nThis is still a solo session — only one human is typing. AI companions are NPCs you narrate alongside the player's PC. Default to **open prose**; pick structured tools (\`showDialogue\`, \`requestCombatAction\`, \`requestConfirmation\`) only when the moment fits. Don't use \`requestPartyActions\`.\n`;
  }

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

  // Party roster — solo-only since multiplayer was removed.
  // Lists the human's PC + any AI companions and reminds the GM that
  // open prose is the default ending; structured tools fire only
  // when the moment genuinely fits. Lives in the pinned slab because
  // party composition is stable mid-session; if a companion
  // joins/leaves the cache takes one miss.
  const roster = buildPartyRoster(opts);
  if (roster) pinned += "\n\n---\n\n" + roster;

  return pinned;
}
