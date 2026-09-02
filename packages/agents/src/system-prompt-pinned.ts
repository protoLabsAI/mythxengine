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
  const directProse = opts.narrationMode === "direct";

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
  // active toolset by design.
  //
  // ActionRendering prompt retired — its content was the legacy
  // "orchestrator narrates around tool calls" guide (frame_scene direct
  // calls, "narrate the next beat" examples, Channel 1 chat-text usage).
  // Under the cc-2.18 pure-split architecture the orchestrator emits
  // ZERO prose — all narration goes through dispatch_subagent personas
  // (scene_framer / npc_dialogue / combat_runner / ambient_narrator).
  // Keeping action-rendering.md in the pinned slab gave the orchestrator
  // contradictory instructions and it voted with the volume of legacy
  // guidance, calling frame_scene directly and emitting prose between
  // tool calls. The relevant tool-reference tables (auto-render /
  // show-companion / interactive) now live in system.md.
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
          "- About to call `generate_portrait` or `generate_item_art` → `image-generation`",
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

    // Subagent dispatch is THE narration path under cc-2.18 pure split.
    // Skipped in direct mode — the frame loop has no dispatch_subagent to
    // pick a persona for.
    // This block exists to anchor *which persona* fits which moment —
    // the rule that you always dispatch (no orchestrator prose) is
    // already drilled in system.md's <orchestration_mode>. Adding
    // "save dispatch for special moments" language here would give the
    // orchestrator permission to narrate directly, which broke the
    // architecture in earlier testing. Don't.
    const subagentBlock = directProse
      ? null
      : [
          "## Picking a persona for `dispatch_subagent`",
          "",
          "Every prose beat the player reads comes from `dispatch_subagent`. Your job is to pick the persona that fits the moment and brief it well. Personas:",
          "",
          "- `scene_framer` — scene openings, location changes, major reveals. Renders the scene card AND its prose in one shot. Use for the first beat of a new scene; not for in-between moments. **First-turn opener of a session always uses this** (party location is already set by the deterministic onSessionStart hook).",
          "- `npc_dialogue` — NPC speaks, charged confrontation, villain monologue, emotional beat. Use when a specific NPC voice carries the moment.",
          "- `combat_runner` — a combatant's beat inside an active fight. Pair with `attack` resolution: call `attack` first, then dispatch combat_runner with the outcome envelope folded into the brief.",
          '- `ambient_narrator` — short outcome narration (post `roll_test`), atmospheric beats, "what do you do?" openings, in-between moments. Cheaper and tighter than scene_framer. **This is your default when no other persona obviously fits.**',
          "",
          "Dispatch budget is 8 per turn. Most turns use 1-2 dispatches; complex combat rounds use more.",
          "",
          "The subagent only sees what you give it — your `brief` is its entire context. Include: who/what to address, the player's last words, current scene state, tone cues, any `gm_moves` you picked from a failed roll.",
        ].join("\n");
    if (subagentBlock) pinned += "\n\n---\n\n" + subagentBlock;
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
  // Direct-prose override. The doctrine it supersedes is baked into
  // system.md and phase-gameplay.md, which the chat path still needs, so
  // it is countermanded here rather than forked. Placed last on purpose:
  // it is the final word the model reads before the state slab.
  if (directProse) {
    pinned +=
      "\n\n---\n\n" +
      [
        "## Narration mode: DIRECT (supersedes the orchestration rules above)",
        "",
        "Everything above about emitting tool calls only, never narrating, and routing every prose beat through `dispatch_subagent` **does not apply on this transport**. `dispatch_subagent` is not available to you here — do not attempt to call it.",
        "",
        "You are the narrator. One turn produces ONE beat:",
        "",
        "1. Call whatever engine tools the moment needs (rolls, damage, clocks, location, bands).",
        "2. Then write the beat yourself, in prose, as your final message.",
        "",
        "The prose you write IS what the player reads. A turn that ends without it renders an empty frame.",
      ].join("\n");
  }

  const roster = buildPartyRoster(opts);
  if (roster) pinned += "\n\n---\n\n" + roster;

  return pinned;
}
