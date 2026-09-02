import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";

/**
 * `suggest_actions` — the producer half of the frame's action bar.
 *
 * The consumer shipped in #573: `SuggestedAction.stakes` on the contract,
 * chips in the action bar. The producer never did — the frame executor
 * fills `frame.actions` with a static per-scene-type list (combat verbs,
 * nothing else), so outside combat the player gets free text and no
 * affordances at all.
 *
 * Issue #577 named the design and blocked it on the `runGMTurn`
 * extraction; that landed, so this is the tool the issue specified:
 * "a `suggest_actions` shared tool whose output the executor maps onto
 * `frame.actions`, mirroring the band-tool pattern."
 *
 * **Why stakes have to be set here, before the player picks.** The
 * feel-report's §(b)1 finding is that position/effect framing BEFORE the
 * dice is what makes a failure feel fair — "the desperate framing before
 * the roll is what made the failure fair". Stakes discovered after the
 * roll are GM fiat. Attaching them to the chip is what lets the player
 * read the odds and choose.
 *
 * This deliberately does NOT resolve anything: it is a presentation
 * emit, like the dialogue/shop/rest bands. The roll happens on the next
 * turn, when the player picks.
 */

const ActionStakesInputSchema = z.object({
  position: z
    .enum(["controlled", "risky", "desperate"])
    .describe("Risk level if this action is taken. Sets the consequence severity."),
  effect: z
    .enum(["limited", "standard", "great"])
    .describe("How much this action accomplishes on a success."),
  ability: z.string().optional().describe("Ability tested, e.g. 'WIT'."),
  skill: z.string().optional().describe("Skill applied, e.g. 'stealth'."),
  difficulty: z.string().optional().describe("Difficulty as display text — a level name or DC."),
});

const SuggestedActionInputSchema = z.object({
  label: z
    .string()
    .describe("Imperative, 2-5 words, in the world's voice. e.g. 'Pick the grate lock'."),
  kind: z
    .enum(["move", "attack", "dialogue_choice", "use_item", "rest", "custom"])
    .default("custom")
    .describe("Dispatch category — mirrors the player-action protocol."),
  hint: z
    .string()
    .optional()
    .describe("Free-form mechanical context. Prefer `stakes` when the action is a test."),
  stakes: ActionStakesInputSchema.optional().describe(
    "Pre-roll framing. Set this for anything that will be rolled — the player must be able to read the odds BEFORE choosing."
  ),
  disabled: z.boolean().default(false).describe("Visible but unpickable, e.g. lacking an item."),
});

export const SuggestActionsInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  actions: z
    .array(SuggestedActionInputSchema)
    .min(1)
    .max(6)
    .describe(
      "2-4 is the sweet spot. These are affordances, not a menu — the player can always type something else."
    ),
});

export type SuggestActionsInput = z.infer<typeof SuggestActionsInputSchema>;

export interface SuggestActionsOutput {
  actions: Array<{
    id: string;
    label: string;
    kind: "move" | "attack" | "dialogue_choice" | "use_item" | "rest" | "custom";
    hint?: string;
    stakes?: z.infer<typeof ActionStakesInputSchema>;
    disabled: boolean;
  }>;
  message: string;
}

/** Stable, readable chip ids: `action:pick-the-grate-lock`. */
function slugify(label: string, index: number): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `action:${slug || `option-${index + 1}`}`;
}

export const suggestActionsTool = defineSharedTool({
  name: "suggest_actions",
  description:
    "Offer the player 2-4 concrete things they could do next, as chips on the action bar. " +
    "Attach `stakes` (position + effect) to anything that will be rolled, so the player can weigh the odds BEFORE committing — stakes revealed after the dice read as GM fiat. " +
    "Presentation only: nothing is resolved here, the roll happens when the player picks. " +
    "Call once per turn, after the beat is decided. The player can always ignore these and type their own action.",
  inputSchema: SuggestActionsInputSchema,
  handler: async (input): Promise<SuggestActionsOutput> => {
    // Ids are derived rather than model-supplied: the model has no reason
    // to invent stable ones, and the frame needs them unique for React
    // keys and for matching a picked chip back on the next turn.
    const seen = new Set<string>();
    const actions = input.actions.map((a, i) => {
      let id = slugify(a.label, i);
      if (seen.has(id)) id = `${id}-${i + 1}`;
      seen.add(id);
      return {
        id,
        label: a.label,
        kind: a.kind,
        ...(a.hint ? { hint: a.hint } : {}),
        ...(a.stakes ? { stakes: a.stakes } : {}),
        disabled: a.disabled,
      };
    });

    const framed = actions.filter((a) => a.stakes).length;
    return {
      actions,
      message: `Offered ${actions.length} action${actions.length === 1 ? "" : "s"}${
        framed > 0 ? ` (${framed} with pre-roll stakes)` : ""
      }.`,
    };
  },
});
