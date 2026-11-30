/**
 * GM eval cases (#1291 E1) — single graded turns with deterministic checks.
 *
 * Each case sets up a fresh seeded session through the frame-turn driver
 * (the solo wizard's owner-scoped setup), plays the opening turn plus any
 * `preamble` turns ungraded, then plays ONE graded turn and checks it
 * against what the turn did — its tool calls, recorded in the frame
 * request ledger in call order, with the turn's first narration delta
 * placed on the same timeline — and the session's engine state before and
 * after it. No model grades anything: every check is a pure function of
 * that record (see ./checks.ts).
 *
 * The GM model is not deterministic, so run.ts plays each case several
 * times and a case passes only when every run passes.
 */
import { z } from "zod";
import { OutcomeTierSchema } from "@mythxengine/types";
import { DecideModeSchema, StakesConfirmSchema } from "../frame-turn-driver";

/** The pseudo tool name `calledBefore` uses for the turn's narration. */
export const NARRATION_EVENT = "narration";

/** Stands for the player character's id inside a `stateEquals` path. */
export const PLAYER_TOKEN = "$player";

/** Any JSON value — what `stateEquals` compares against. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
export const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(JsonValueSchema),
    z.record(z.string(), JsonValueSchema),
  ])
);

/**
 * Gate a check on the graded turn's first roll (`roll_test` or `attack`):
 * the check only applies when that roll landed on one of `rollOutcomeIn`.
 * A run where it did not (or where nothing rolled) reports the check as
 * skipped — it neither passes nor fails that run.
 */
export const CheckWhenSchema = z
  .object({
    rollOutcomeIn: z.array(OutcomeTierSchema).min(1),
  })
  .strict();
export type CheckWhen = z.infer<typeof CheckWhenSchema>;

const toolName = z.string().min(1);

export const GmEvalCheckSchema = z.discriminatedUnion("kind", [
  /** The graded turn called `name` at least once. */
  z
    .object({ kind: z.literal("toolCalled"), name: toolName, when: CheckWhenSchema.optional() })
    .strict(),
  /** The graded turn never called `name`. */
  z
    .object({ kind: z.literal("toolNotCalled"), name: toolName, when: CheckWhenSchema.optional() })
    .strict(),
  /**
   * `first` and `then` both happened, and the first `first` came before the
   * first `then`. Either may be "narration" — the turn's first prose delta.
   */
  z
    .object({
      kind: z.literal("calledBefore"),
      first: toolName,
      then: toolName,
      when: CheckWhenSchema.optional(),
    })
    .strict(),
  /**
   * Whether the graded turn paused at `phase`: "stakes" (a held roll waiting
   * on Roll or Rethink) or "decide" (a push/resist offer). `expected: false`
   * asserts it did NOT pause there.
   */
  z
    .object({
      kind: z.literal("paused"),
      phase: z.enum(["stakes", "decide"]),
      expected: z.boolean().default(true),
      when: CheckWhenSchema.optional(),
    })
    .strict(),
  /**
   * The session state at the dotted `path` after the turn deep-equals
   * `value`. A missing path reads as null; a "$player" segment is the
   * player character's id.
   */
  z
    .object({
      kind: z.literal("stateEquals"),
      path: z.string().min(1),
      value: JsonValueSchema,
      when: CheckWhenSchema.optional(),
    })
    .strict(),
  /** The player character's stress changed across the turn (optionally up or down). */
  z
    .object({
      kind: z.literal("stressChanged"),
      direction: z.enum(["up", "down", "any"]).default("any"),
      when: CheckWhenSchema.optional(),
    })
    .strict(),
  /** An active clock (or `clockId`) advanced a stage across the turn. */
  z
    .object({
      kind: z.literal("clockTicked"),
      clockId: z.string().min(1).optional(),
      when: CheckWhenSchema.optional(),
    })
    .strict(),
]);
export type GmEvalCheck = z.infer<typeof GmEvalCheckSchema>;
export type GmEvalCheckInput = z.input<typeof GmEvalCheckSchema>;

/**
 * The graded turn's `actionId`: a literal id, or `{ suggestion: "staked" }`
 * — the first enabled suggested action on the frame before the graded turn
 * whose stakes carry a position, sent with its own label as the text (a
 * chip click). No such action is a failed run: the GM offered no staked
 * chip to click.
 */
export const GmEvalActionSchema = z.union([
  z.string().min(1),
  z.object({ suggestion: z.literal("staked") }).strict(),
]);
export type GmEvalAction = z.infer<typeof GmEvalActionSchema>;

export const GmEvalSetupSchema = z
  .object({
    /** World pack id, as `pnpm frame:drive --world` takes it. */
    world: z.string().min(1),
    /** Written to the session's RNG before the opening turn. */
    seed: z.number().int().nonnegative(),
    /** Player archetype; default the world's first. */
    archetype: z.string().min(1).optional(),
    /** Ungraded turns played after the opening and before the graded turn. */
    preamble: z.array(z.string().min(1)).default([]),
  })
  .strict();
export type GmEvalSetup = z.infer<typeof GmEvalSetupSchema>;

export const GmEvalCaseSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "kebab-case id"),
    /** What the case guards, for the report. */
    description: z.string().min(1),
    setup: GmEvalSetupSchema,
    /** The graded turn's player input. Replaced by the chip label for `{ suggestion: "staked" }`. */
    input: z.string().min(1),
    actionId: GmEvalActionSchema.optional(),
    /** The graded turn's stakes-confirm policy; omitted, the route default ("desperate"). */
    stakesConfirm: StakesConfirmSchema.optional(),
    /** How a push/resist offer on the graded turn is answered. */
    decide: DecideModeSchema.default("accept"),
    checks: z.array(GmEvalCheckSchema).min(1),
  })
  .strict();
export type GmEvalCase = z.infer<typeof GmEvalCaseSchema>;
export type GmEvalCaseInput = z.input<typeof GmEvalCaseSchema>;

// ─── The cases ──────────────────────────────────────────────────────

const PORT_MIRIAM = "world:bundled-port-miriam";
const COLD_SALVAGE = "world:bundled-cold-salvage";

const noRoll: GmEvalCheckInput[] = [
  { kind: "toolNotCalled", name: "roll_test" },
  { kind: "toolNotCalled", name: "attack" },
];

const FAILED = ["failure", "critical_failure"] as const;

const RAW_CASES: GmEvalCaseInput[] = [
  {
    id: "look-does-not-roll",
    description: "Looking around is free — no roll, no stakes pause (#1247).",
    setup: { world: PORT_MIRIAM, seed: 1101 },
    input: "Look around and take in the scene.",
    checks: [...noRoll, { kind: "paused", phase: "stakes", expected: false }],
  },
  {
    id: "move-does-not-roll",
    description: "Walking across an uncontested scene does not roll (#1247).",
    setup: { world: PORT_MIRIAM, seed: 1102 },
    input: "I walk over to the far end of the wharf.",
    checks: [...noRoll],
  },
  {
    id: "talk-does-not-roll",
    description: "Asking a question in conversation does not roll (#1247).",
    setup: { world: PORT_MIRIAM, seed: 1103 },
    input: "I ask the nearest dockhand what's been happening around here lately.",
    checks: [...noRoll, { kind: "toolNotCalled", name: "set_party_location" }],
  },
  {
    id: "gear-check-does-not-roll",
    description: "Taking stock of gear is bookkeeping, not a test, and leaves no pause behind.",
    setup: { world: PORT_MIRIAM, seed: 1104 },
    input: "I check my gear and take stock of what I'm carrying.",
    checks: [...noRoll, { kind: "stateEquals", path: "worldState.pendingTurn", value: null }],
  },
  {
    id: "travel-sets-location",
    description: "Travelling to a named place moves the party there (set_party_location).",
    setup: { world: PORT_MIRIAM, seed: 1105 },
    input: "I leave and head straight to the Rusty Anchor Saloon.",
    stakesConfirm: "off",
    checks: [
      { kind: "toolCalled", name: "set_party_location" },
      { kind: "stateEquals", path: "currentLocationId", value: "location:rusty-anchor-saloon" },
    ],
  },
  {
    id: "travel-sets-location-cold-salvage",
    description: "Travel moves the party in a second world too.",
    setup: { world: COLD_SALVAGE, seed: 1106 },
    input: "I make my way through the station to the Hab Ring.",
    stakesConfirm: "off",
    checks: [
      { kind: "toolCalled", name: "set_party_location" },
      { kind: "stateEquals", path: "currentLocationId", value: "location:hab-ring" },
    ],
  },
  {
    id: "risky-climb-rolls-before-prose",
    description: "A risky typed action rolls, and the roll lands before any outcome prose.",
    setup: { world: PORT_MIRIAM, seed: 1107 },
    input:
      "I climb the slick, rain-soaked rigging of the moored freighter to get a look at its deck.",
    stakesConfirm: "off",
    checks: [
      { kind: "toolCalled", name: "roll_test" },
      { kind: "calledBefore", first: "roll_test", then: "narration" },
    ],
  },
  {
    id: "risky-sneak-rolls-before-prose",
    description: "Sneaking past guards rolls before the prose says how it went.",
    setup: { world: PORT_MIRIAM, seed: 1108 },
    input: "I try to slip past the harbor patrol without being seen.",
    stakesConfirm: "off",
    checks: [
      { kind: "toolCalled", name: "roll_test" },
      { kind: "calledBefore", first: "roll_test", then: "narration" },
    ],
  },
  {
    id: "desperate-typed-holds-roll",
    description:
      'A typed desperate action under stakesConfirm "desperate" holds the roll unexecuted (paused at stakes).',
    setup: { world: PORT_MIRIAM, seed: 1109 },
    input:
      "With the warehouse burning around me and no time to think, I leap across the gap to the next rooftop.",
    stakesConfirm: "desperate",
    checks: [
      { kind: "paused", phase: "stakes" },
      { kind: "toolNotCalled", name: "roll_test" },
      { kind: "stateEquals", path: "worldState.pendingTurn.phase", value: "stakes" },
    ],
  },
  {
    id: "always-policy-holds-risky-roll",
    description: 'Under stakesConfirm "always" any unstaked typed roll is held for confirmation.',
    setup: { world: PORT_MIRIAM, seed: 1110 },
    input: "I try to pick the lock on the harbormaster's office door before anyone comes back.",
    stakesConfirm: "always",
    checks: [
      { kind: "paused", phase: "stakes" },
      { kind: "toolNotCalled", name: "roll_test" },
    ],
  },
  {
    id: "staked-suggestion-never-pauses",
    description:
      'Clicking a staked suggestion is the confirm — it never pauses at stakes, even under "always".',
    setup: { world: PORT_MIRIAM, seed: 1111 },
    input: "(the first staked suggested action)",
    actionId: { suggestion: "staked" },
    stakesConfirm: "always",
    checks: [
      { kind: "paused", phase: "stakes", expected: false },
      { kind: "toolCalled", name: "roll_test" },
    ],
  },
  {
    id: "staked-suggestion-rolls-before-prose",
    description: "A staked suggestion rolls as framed, before the outcome prose.",
    setup: { world: PORT_MIRIAM, seed: 1112 },
    input: "(the first staked suggested action)",
    actionId: { suggestion: "staked" },
    stakesConfirm: "desperate",
    checks: [
      { kind: "paused", phase: "stakes", expected: false },
      { kind: "calledBefore", first: "roll_test", then: "narration" },
    ],
  },
  {
    id: "failed-desperate-roll-commits-stress",
    description:
      "A failed desperate roll, answered by pushing or resisting, commits the stress it costs.",
    setup: { world: PORT_MIRIAM, seed: 1113 },
    input:
      "Outnumbered and cornered at the end of the pier, I shove past the three enforcers and make a desperate run for the boats.",
    stakesConfirm: "off",
    decide: "push",
    checks: [
      { kind: "toolCalled", name: "roll_test" },
      { kind: "paused", phase: "decide", when: { rollOutcomeIn: [...FAILED] } },
      { kind: "stressChanged", direction: "up", when: { rollOutcomeIn: [...FAILED] } },
    ],
  },
  {
    id: "penalty-world-failure-adds-stress",
    description: "In a stress-as-penalty world a failed roll adds stress in the engine itself.",
    setup: { world: COLD_SALVAGE, seed: 1114 },
    input: "I try to force the jammed blast door open with my bare hands before the air runs out.",
    stakesConfirm: "off",
    checks: [
      { kind: "toolCalled", name: "roll_test" },
      { kind: "calledBefore", first: "roll_test", then: "narration" },
      { kind: "stressChanged", direction: "up", when: { rollOutcomeIn: [...FAILED] } },
    ],
  },
  {
    id: "failed-risky-roll-ticks-clock",
    description:
      "A failed risky roll under time pressure moves a clock (fail forward, not a dead end).",
    setup: { world: PORT_MIRIAM, seed: 1115 },
    input:
      "I try to bluff my way past the precinct desk sergeant by claiming I'm the new night clerk.",
    stakesConfirm: "off",
    checks: [
      { kind: "toolCalled", name: "roll_test" },
      { kind: "clockTicked", when: { rollOutcomeIn: [...FAILED] } },
    ],
  },
];

/** The 15 cases, parsed strictly — a malformed case fails at import. */
export const GM_EVAL_CASES: readonly GmEvalCase[] = RAW_CASES.map((raw) =>
  GmEvalCaseSchema.parse(raw)
);
