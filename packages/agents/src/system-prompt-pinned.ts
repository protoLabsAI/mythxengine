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
    block += `The player's character: **${p.characterName}** (\`${p.playerId}\`).\n`;
  } else {
    // Mixed: human PC + AI companions. Companions are GM-controlled
    // NPCs traveling with the player; the GM narrates them.
    block += `The player's character plus AI companions traveling with them:\n\n`;
    block += "| playerId | Character |\n";
    block += "|----------|-----------|\n";
    for (const p of allPlayers) {
      block += `| \`${p.playerId}\` | ${p.characterName} |\n`;
    }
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

    // player-interaction guidance (showDialogue / showShop /
    // requestCombatAction / requestConfirmation usage rules)
    // migrated to a load-on-demand skill — most turns don't have
    // a structured fork (open prose is the default ending), so
    // inlining the playbook every turn was wasteful.
    //
    // engine-flows guidance same treatment — episodic flows
    // (shop / rest / dialogue / image gen) load only when a flow
    // actually triggers.
  }

  // companion-intelligence guidance migrated to a load-on-demand
  // skill — solo-no-companion sessions don't need it. The agent
  // calls `load_skill({ name: "companion-intelligence" })` when its
  // party roster includes AI companions or it's about to resolve a
  // companion-driven action.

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
      // Trigger lines reference specific skill names. Gate each line
      // on the skill being present in the registry so we never tell
      // the LLM to `load_skill({ name: "deleted-skill" })` if a
      // skill is renamed/dropped — the pinned slab is the agent's
      // ground truth and instructing it to call a non-existent skill
      // would reintroduce the load failures this whole block exists
      // to avoid (CodeRabbit on #527).
      const have = new Set(skills.map((s) => s.name));
      const triggerLines: string[] = [];
      if (have.has("combat-runner")) {
        triggerLines.push(
          "- Hostile contact established (enemies ready weapons, charge, or attack) OR player draws a weapon and closes → `combat-runner`",
          '- Player names a tactical parameter ("desperate position", "effect=great", a specific target or weapon) → `combat-runner`'
        );
      }
      if (have.has("engine-flows")) {
        triggerLines.push(
          '- Player approaches a merchant or says "buy / sell / trade / browse goods" → `engine-flows`',
          '- Player says "rest / make camp / take a breather" OR party HP is critical → `engine-flows`',
          "- Named NPC starts a structured back-and-forth conversation → `engine-flows`"
        );
      }
      if (have.has("image-generation")) {
        triggerLines.push(
          "- About to call `frame_scene`, `generate_portrait`, or `generate_item_art` → `image-generation`",
          "- Introducing a new named NPC mid-session → `image-generation` (governs the add_npc → portrait → showDialogue contract)"
        );
      }
      if (have.has("player-interaction")) {
        triggerLines.push(
          "- About to ask the player a structured question (dialogue choice, shop transaction, combat action, yes/no) → `player-interaction`"
        );
      }
      if (have.has("companion-intelligence")) {
        triggerLines.push(
          "- Active session has AI companions AND about to narrate or resolve a companion's action → `companion-intelligence`"
        );
      }

      const skillsBlock = [
        "## Available skills (load on demand)",
        "",
        "Skills are detailed playbooks held out of the pinned slab. Call `load_skill({ name })` first when one of the triggers below fires; the skill body is markdown with the exact tool sequence and rules for that flow.",
        "",
        ...(triggerLines.length > 0 ? ["**Trigger → skill:**", ...triggerLines, ""] : []),
        "**Skill catalog (descriptions for cross-reference):**",
        ...skills.map((s) => `- \`${s.name}\` — ${s.description}`),
      ].join("\n");
      pinned += "\n\n---\n\n" + skillsBlock;
    }

    // Subagent dispatch guidance — sits BELOW the skills block since
    // delegation is a higher-leverage move (whole side-loop, not just
    // a doc lookup) and the agent should consider it less often. The
    // dispatch_subagent tool's own description has the persona list;
    // this block exists to anchor *when* to reach for it. Without
    // this, the orchestrator narrates everything itself even when a
    // moment would clearly benefit from focused-subagent handling.
    const subagentBlock = [
      "## Delegating beats to a subagent",
      "",
      "`dispatch_subagent` hands a single beat to a focused worker (narrowed tool surface + persona-specific voice). One tool call gets you a sharper voice and offloads side-task context.",
      "",
      "**Reach for it when:**",
      '- A villain monologue, charged confrontation, emotional beat, or major NPC revelation is landing → `dispatch_subagent({ persona: "npc_dialogue", brief })`',
      "- A boss's combat turn, a wounded companion's defensive choice, or any single combatant deserving tactical thought → `dispatch_subagent({ persona: \"combat_runner\", brief })`",
      '- The party arrives at a new location, or a scene needs a cinematic re-open → `dispatch_subagent({ persona: "scene_framer", brief })` (renders the scene card)',
      "",
      "Reserve dispatch for moments that earn it — a charged beat, a tactical choice, a fresh scene. Mechanical rolls go through `roll_test` / `attack`; image generation goes through `generate_*`; everyday narration goes in your direct prose.",
      "",
      "The subagent only sees what you give it — your `brief` is its entire context. Include: who/what to address, the player's last words, current scene state, tone cues. Limit: 3 dispatches per turn.",
    ].join("\n");
    pinned += "\n\n---\n\n" + subagentBlock;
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
