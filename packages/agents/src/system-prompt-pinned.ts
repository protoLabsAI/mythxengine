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

import { getRawPrompt, compileTemplate, listSkills, PromptName } from "@mythxengine/prompts";
import { toPromptDataBlock } from "./system-prompt-snapshot.js";
import type { BuildSystemPromptOptions, GamePhase } from "./system-prompt-types.js";

async function loadPhasePrompt(phase: GamePhase): Promise<string | null> {
  switch (phase) {
    case "session-selection":
      return getRawPrompt(PromptName.PhaseSessionSelection);
    // Gameplay layers no phase prompt — the Frame GM base IS the
    // gameplay prompt.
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
  // Solo-only — multiplayer was removed and `requestPartyActions` is
  // no longer in the tool catalog. The roster lists the player's PC
  // plus any AI companions (GM-controlled NPCs that travel with the
  // party) so the model knows who is in the scene. No anti-tool
  // guardrails here: if the tool isn't surfaced to the model, there's
  // nothing to talk it out of using.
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
    block += toPromptDataBlock(
      "Party identities",
      `The player's character: **${p.characterName}** (\`${p.playerId}\`).\n`
    );
  } else {
    // Mixed: human PC + AI companions. Companions are GM-controlled
    // NPCs traveling with the player; the GM narrates them.
    block += `The player's character plus AI companions traveling with them:\n\n`;
    let identities = "| playerId | Character |\n";
    identities += "|----------|-----------|\n";
    for (const p of allPlayers) {
      identities += `| \`${p.playerId}\` | ${p.characterName} |\n`;
    }
    block += toPromptDataBlock("Party identities", identities);
    block += `\nAI companions are NPCs you narrate alongside the player's PC.\n`;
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

  // The frame loop is the only play surface, and it runs on the
  // purpose-built Frame GM prompt (#863 §3.5 / §10.5): the GM narrates
  // the beat itself. The chat-era deep-agent orchestration slab
  // (system.md + phase-gameplay.md, "no orchestrator prose, dispatch
  // everything") lost its last caller when /api/chat was retired (#874).
  const baseTemplate = await getRawPrompt(PromptName.FrameGm);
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
  // active toolset by design.
  //
  // player-interaction and engine-flows guidance both migrated to
  // load-on-demand skills — most turns don't trigger their flows, so
  // inlining every turn was wasteful.

  // companion-intelligence guidance migrated to a load-on-demand
  // skill — solo-no-companion sessions don't need it. The agent
  // calls `load_skill({ name: "companion-intelligence" })` when its
  // party roster includes AI companions or it's about to resolve a
  // companion-driven action.

  if (phase === "gameplay" && opts.playMode === "auto") {
    const autoModePrompt = await getRawPrompt(PromptName.AutoMode);
    pinned += "\n\n---\n\n" + autoModePrompt;
  }

  if (tone) {
    const toneGuidance = await loadToneGuidance(tone);
    if (toneGuidance) pinned += "\n\n---\n\n" + toneGuidance;
  }

  // Image-gen guidance migrated to a load-on-demand skill (#first
  // adopter of the skills system). The agent calls `load_skill` with
  // an entry from the skills index below when it's about to generate
  // images. Same for any future skill — moving content out of the
  // pinned slab keeps the prompt-cache tight without losing access.

  if (phase === "gameplay") {
    // Fail-soft: a malformed frontmatter on any skill file would
    // otherwise abort the entire pinned-slab build. Skills are an
    // enhancement, not a requirement — log + continue without the
    // section so gameplay still runs while we fix the bad skill.
    let skills: ReturnType<typeof listSkills> = [];
    try {
      skills = listSkills();
    } catch (err) {
      console.warn(
        `[system-prompt] listSkills() failed; rendering without skills index. Error: ${(err as Error).message}`
      );
    }
    if (skills.length > 0) {
      // One compact line per skill: name + the trigger phrase that
      // should make the agent load it. The verbose per-skill trigger
      // bullets and the full catalog descriptions lived in the pinned
      // slab every turn (~740 tokens, #907 §2); the skill's own body
      // carries the detail, so the index only has to get the agent to
      // reach for the right one.
      //
      // The index is built from the registry list, so every line names a
      // skill that is present — we never tell the LLM to
      // `load_skill({ name: "deleted-skill" })` if a skill is
      // renamed/dropped (the pinned slab is the agent's ground truth and
      // instructing it to call a non-existent skill would reintroduce the
      // load failures this block exists to avoid — CodeRabbit on #527). A
      // short trigger is hand-written per known skill; any skill without
      // one falls back to its registry description so a newly-added skill
      // is still listed rather than silently dropped.
      //
      // Compress the wording, never the triggers: every cue the verbose
      // block carried is still here, and system-prompt.test.ts asserts
      // each one per skill so a later trim can't drop one silently.
      const SHORT_TRIGGERS: Record<string, string> = {
        "combat-runner":
          "hostile contact (enemies ready weapons, charge or attack), the player draws a weapon and closes, or the player names a tactical parameter (desperate position, effect=great, a target or weapon)",
        "engine-flows":
          "merchant or buy/sell/trade/browse goods; rest, make camp or take a breather, or party HP is critical; a named NPC starts a structured back-and-forth conversation",
        "image-generation":
          "introducing a new named NPC mid-session, or describing a portrait, item art or a new scene (scene art is generated automatically; this governs the visual description)",
        "player-interaction":
          "about to ask the player a structured question (dialogue choice, shop transaction, combat action, yes/no)",
        "companion-intelligence":
          "session has AI companions and you're about to narrate or resolve a companion's action",
      };
      const indexLines = skills.map(
        (s) => `- \`${s.name}\` — ${SHORT_TRIGGERS[s.name] ?? s.description}`
      );

      const skillsBlock = [
        "## Available skills (load on demand)",
        "",
        "Detailed playbooks held out of this prompt. When a trigger below fires, call `load_skill({ name })` first — the skill body has the exact tool sequence.",
        "",
        ...indexLines,
      ].join("\n");
      pinned += "\n\n---\n\n" + skillsBlock;
    }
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
