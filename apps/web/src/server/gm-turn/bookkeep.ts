/**
 * BOOKKEEP — the third phase of a frame GM turn (#863 latency, part 3).
 *
 * The tools below change nothing the player reads in the narration: the next
 * action chips, the pacing tracker, the GM's notes and the clock. A turn used
 * to spend RESOLVE steps (4-9 s each) on them before NARRATE could start, so
 * RESOLVE no longer advertises them; one short tool-only call on the narrate
 * model records them after the prose has streamed.
 */

/** Tools RESOLVE never offers; BOOKKEEP offers only these. */
export const BOOKKEEPING_TOOLS = [
  "suggest_actions",
  "update_pacing_state",
  "add_note",
  "advance_time",
] as const;

export type BookkeepingToolName = (typeof BOOKKEEPING_TOOLS)[number];

const BOOKKEEPING_TOOL_SET: ReadonlySet<string> = new Set(BOOKKEEPING_TOOLS);

export function isBookkeepingTool(name: string): boolean {
  return BOOKKEEPING_TOOL_SET.has(name);
}

/** BOOKKEEP's model steps: the tool calls, then at most one follow-up. */
export const BOOKKEEP_STEP_CAP = 2;

/**
 * BOOKKEEP's closing instruction, appended after the narration. It carries
 * the guidance the RESOLVE prompt used to give for these tools, so RESOLVE's
 * instructions only describe tools it can call.
 */
export function buildBookkeepPrompt({ positionEffect }: { positionEffect: boolean }): string {
  return [
    "Record the turn: call suggest_actions with 2-4 next actions, " +
      "update_pacing_state, and advance_time/add_note if warranted. No prose.",
    "",
    "- `suggest_actions`: 2-4 concrete things the player could do next, in",
    "  the world's voice. These render as chips on the action bar; free text",
    "  stays available alongside them.",
    ...(positionEffect
      ? [
          "- Attach `stakes` (position + effect) to anything you would roll. The",
          "  player has to be able to read the odds BEFORE committing — stakes",
          "  revealed after the dice land as fiat, and a failure framed up front",
          "  is the one that feels fair.",
        ]
      : [
          "- Attach `stakes` (the ability or skill, and the difficulty) to",
          "  anything you would roll, so the player can read the odds BEFORE",
          "  committing. This world has no position or effect.",
        ]),
    "- Call `advance_time` after meaningful actions (scenes, travel,",
    "  rests, lengthy tasks) — the HUD clock only moves when you do.",
  ].join("\n");
}
