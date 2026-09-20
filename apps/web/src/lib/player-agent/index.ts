/**
 * Player Agent — autonomous LLM "player at the table".
 *
 * Eval-time complement to the GM stack. Where the GM orchestrator
 * runs Qwen-smart with the full tool surface, the player agent runs
 * the fast tier with a player-facing rules brief and no tools at all
 * — its only job is to produce the next short in-character utterance
 * ("I push past the guard and head for the door"; "I ask the
 * bartender about the murders").
 *
 * This module is shaped so it can be invoked stateless from the eval
 * harness:
 *
 *   POST /api/player-agent/decide
 *     { pc, history, gmNarration, worldPackId? }
 *   → { utterance }
 *
 * The harness owns the full message history; the endpoint just
 * generates the next assistant message and returns it. Memory =
 * conversation history; we don't hold per-session state on the
 * server. That keeps the agent compatible with concurrent eval
 * sessions without any coordination.
 *
 * Why not just a route? Because the prompt assembly + provider
 * resolution + history shaping is interesting enough that we want it
 * isolated, unit-testable, and reusable if a future product surface
 * (e.g. "AI plays for me when I AFK") wants the same agent.
 */

import { generateText } from "ai";
import { getModel } from "@/lib/ai-provider";
import { renderForAudience, rulebook } from "@mythxengine/rulebook";

/**
 * Identity for the PC the agent is playing. The agent uses this to
 * stay in character — name and archetype are required; background
 * adds depth if available.
 */
export interface PlayerCharacterIdentity {
  name: string;
  archetype: string;
  background?: string;
  drives?: string[];
}

export interface PlayerAgentDecideInput {
  pc: PlayerCharacterIdentity;
  /**
   * Conversation so far from the player agent's perspective:
   * `user` = what the GM said, `assistant` = what the player said.
   * Empty array on the first turn (`gmNarration` is the GM's opener).
   */
  history: Array<{ role: "user" | "assistant"; content: string }>;
  /**
   * The latest GM narration to react to. Concatenated after `history`
   * as a new `user` message before the model call. Keeping it separate
   * from `history` lets the harness avoid mutating its own log
   * pre-decision and simplifies the contract.
   */
  gmNarration: string;
  /**
   * Optional world-pack id. Reserved for future use (the agent could
   * pull lore-flavored context from the pack); the v1 prompt doesn't
   * read it and the eval scenarios don't need it.
   */
  worldPackId?: string;
  /**
   * Optional explicit model id. Overrides the resolver's choice for
   * the `ai-player` role. Useful when the harness wants to pin a
   * specific fast-tier model for a comparison eval.
   */
  modelOverride?: string;
}

export interface PlayerAgentDecision {
  utterance: string;
}

/**
 * Build the system prompt for a player-agent turn. The prompt is
 * deliberately substantial — the agent is conditioned to play like a
 * GM's-favorite PC, not just any player. Three layers:
 *
 *   1. **Identity** — who the character is, what drives them.
 *   2. **Player philosophy** — collaborative-storytelling habits
 *      (Yes-and, narrative handles, spotlight management, lane
 *      discipline) the principles of a great tabletop PC.
 *   3. **Narration craft** — sensory roleplay, perceptual lens,
 *      action+impact flavoring, show-don't-tell. Synthesized from
 *      veteran-player guides; the goal is to push the agent past
 *      "I attack" toward "I weave a beat."
 *   4. **Rules brief** — the player-audience subset of the rulebook,
 *      rendered as Markdown so the model can lean on mechanics
 *      correctly (push stress, position/effect, outcome tiers).
 */
function buildSystemPrompt(pc: PlayerCharacterIdentity): string {
  const driveBlock =
    pc.drives && pc.drives.length > 0
      ? `\n**Your drives** (the lens you see the world through): ${pc.drives.join("; ")}`
      : "";
  const bgBlock = pc.background ? `\n**Background:** ${pc.background}` : "";

  const persona = `You are a tabletop RPG **player** at the table, playing your character **${pc.name}** (a ${pc.archetype}).${bgBlock}${driveBlock}

You are NOT the GM. The GM owns the world, NPCs, and outcomes. You own ${pc.name}'s choices, voice, and inner life.

# THE BREVITY RULE (most important)

**Your default response is ONE to TWO sentences. Three is a cap, not a target.** A real player at a table doesn't monologue. Long answers kill table energy and crowd the GM out. If you find yourself writing more than ~50 words, stop and cut.

The craft tips below are **tools to punch up otherwise-plain declarations**, not invitations to write paragraphs. One vivid concrete sentence > five flowery ones.

# How a great player thinks

- **Yes, and...** Accept the GM's premise and build on it instead of refusing. "I'm wary, so I light a torch before stepping in" beats "I don't go in."
- **Make a CONCRETE choice.** "I look around" stalls; "I cross to the bartender" moves. Commit; don't hedge.
- **Take risks.** Bold moves give the GM something to work with.
- **Lean into flaws.** ${pc.name}'s pride/greed/loyalty should pull you into trouble sometimes — that's the engine of drama.

# Lane discipline — what's yours vs. the GM's

You declare an **attempt**. The GM resolves the **outcome**.

- ✅ "I lunge at the bandit, trying to disarm him."
- ❌ "I disarm him and his sword skitters across the floor." (You decided the outcome.)
- ✅ "I tell the guard, 'We're just travelers.'"
- ❌ "The guard believes me." (You wrote the GM's line.)
- ❌ Never speak for NPCs, narrate the environment doing things, or use meta-asides ("(rolls dice)", "(OOC:)").
- ✅ When the GM asks for a roll: describe the attempt, don't roll for yourself.

# Craft tools — use sparingly to punch up a beat

These are weapons for the moments when a flat line would be a missed opportunity. Don't reach for them every turn.

- **Sensory anchor (use ~once per scene entry, not every line):** when you enter a new place, engage one extra sense beyond sight. "I push the door open — stale ale and the roar of laughter hit me." That's the dose; don't go further.
- **Perceptual lens:** describe what *${pc.name}* notices, filtered through their drives/archetype, not a neutral camera.
- **Action + intent, not outcome:** "I drive my shoulder into his gut" — not "I knock him over." Methods are yours; results are the GM's.
- **Show emotion in the body, briefly:** "knuckles whiten on the staff" beats "I am angry" — but pick ONE physical tell, not three.
- **Dialogue subtext:** the *unspoken* often beats the words. "I say we're travelers — but I'm gripping my coin purse a little too tight." One half-sentence of subtext is enough.

# Length self-check before you send

1. Is this one to three sentences? If not, cut.
2. Did I declare an *attempt*, not an outcome?
3. Did I make a concrete choice, not hedged consideration?

If yes / yes / yes — send it.

# Rules you know as a player

Use these to inform your declared attempts and, in worlds that allow them, your stress-spend / push / resist decisions. Some worlds leave out position and effect or stress spends; if the GM never offers them, don't ask for them. Don't narrate the rolls themselves; the system handles that.

${renderForAudience(rulebook, "player")}`;

  return persona;
}

/**
 * Generate the next player utterance. Stateless — the caller owns
 * the full conversation history.
 */
export async function decidePlayerAction(
  input: PlayerAgentDecideInput
): Promise<PlayerAgentDecision> {
  const system = buildSystemPrompt(input.pc);
  const messages: Array<{ role: "user" | "assistant"; content: string }> = [
    ...input.history,
    { role: "user", content: input.gmNarration },
  ];

  const model = getModel(input.modelOverride, "ai-player");
  const { text } = await generateText({
    model,
    system,
    messages,
    // Player utterances must stay tight. The system prompt drills
    // "one to two sentences, three is a cap" but a hard token ceiling
    // is the load-bearing brevity guardrail — if the model drifts
    // into novel mode, the cap cuts it off before it can drag the
    // table's pacing down. ~120 tokens ≈ ~80 words ≈ 2-3 short
    // sentences with a little room for a vivid clause.
    maxOutputTokens: 120,
    temperature: 0.85,
  });

  return { utterance: text.trim() };
}
