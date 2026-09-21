/**
 * Chapter 1 — Foundations
 *
 * Dice notation, RNG determinism, and the roll-over vs roll-under
 * convention. The "what makes the dice work" chapter that every other
 * mechanic builds on.
 */

import type { Chapter } from "../schema/index.js";

export const foundationsChapter: Chapter = {
  id: "foundations",
  number: 1,
  title: "Foundations",
  summary:
    "Dice notation, RNG determinism, and the roll-over vs roll-under convention. Read this once and the rest of the book is just consequences.",
  sections: [
    {
      id: "dice",
      title: "Dice",
      summary: "Notation, parsing, and the determinism contract.",
      entries: [
        {
          id: "1.1-dice-notation",
          title: "Dice notation",
          kind: "mechanic",
          audience: "both",
          surfaceInQuickStart: true,
          tags: ["dice", "foundations"],
          summary:
            "Standard `NdS+M` notation (e.g. `2d6+1`). Up to 100 dice with 100 sides; the modifier is a literal integer. Abilities are added by tests, not written into dice expressions.",
          body: [
            {
              kind: "prose",
              text: "Every roll in MythxEngine is written in standard dice notation: a number of dice (`N`, optional and defaulting to 1), the letter `d`, the number of sides (`S`), and an optional literal modifier `+M` or `-M`. To add an ability to a roll, make it a test (`roll_test`), which adds the character's score for you.",
            },
            {
              kind: "table",
              caption: "Examples",
              headers: ["Expression", "Reading", "Possible total"],
              rows: [
                ["`d20`", "one twenty-sided die", "1 to 20"],
                ["`2d6`", "two six-sided dice, summed", "2 to 12"],
                ["`1d8+3`", "one d8 plus a flat 3", "4 to 11"],
                ["`d6-1`", "one d6 minus 1", "0 to 5"],
              ],
            },
            {
              kind: "callout",
              tone: "info",
              title: "Limits",
              text: "Both dice count and sides are clamped to the range **1..100**. Expressions outside that range are rejected at parse time — there's no `1d10000` escape hatch.",
            },
            {
              kind: "callout",
              tone: "info",
              title: "Ability terms",
              text: "The parser reads an ability id in the modifier's place (`d20+STR`, `d100-SAN`) and resolves it against a rolling character's scores, matching the id in any case. No roll passes a character's scores yet, so `roll_dice`, custom tests, outcome tables and the push bonus reject an expression that names an ability rather than silently rolling without it. A modifier that is itself a dice term (`d20+d6`) is rejected: dice arithmetic is not supported.",
            },
          ],
          numbers: [
            { name: "Max dice count", value: 100, source: "engine/dice/parser" },
            { name: "Max sides", value: 100, source: "engine/dice/parser" },
          ],
          canonicalSource: [{ file: "packages/engine/src/dice/parser.ts" }],
          extensibility: {
            kind: "fixed",
            reason: "Notation is a parser invariant; world packs do not redefine it.",
          },
          xref: ["1.2-rng-determinism", "1.3-roll-under"],
        },
        {
          id: "1.2-rng-determinism",
          title: "RNG determinism",
          kind: "concept",
          audience: "both",
          tags: ["dice", "foundations", "determinism"],
          summary:
            "The same seed plus the same sequence of actions always produces the same outcome. Sessions store the RNG state on disk, so a session can be replayed bit-for-bit.",
          body: [
            {
              kind: "prose",
              text: "MythxEngine uses a Mulberry32 32-bit pseudo-random number generator. The RNG state is `{ seed, cursor }`: the cursor advances by one for every die rolled, and the engine stores the latest state on the session. Replaying the same actions against the same starting state produces identical outcomes — this is the determinism contract.",
            },
            {
              kind: "callout",
              tone: "tip",
              title: "Why determinism matters",
              text: "Determinism is what lets the GM-assist agent reason about *what should have happened* without re-rolling. It's also what makes saved-game replays exact — bug reports can be reproduced from a session file alone.",
            },
            {
              kind: "prose",
              text: "Worlds **cannot** swap the RNG algorithm. That's intentional: changing the algorithm would silently invalidate every saved session.",
            },
          ],
          canonicalSource: [
            { file: "packages/engine/src/rng/mulberry32.ts" },
            { file: "packages/engine/src/rng/rng.ts" },
          ],
          extensibility: {
            kind: "fixed",
            reason: "Algorithm is a determinism-contract invariant; never world-overridable.",
          },
          xref: ["1.1-dice-notation"],
        },
        {
          id: "1.3-roll-under",
          title: "Roll-under vs roll-over",
          kind: "concept",
          audience: "both",
          tags: ["dice", "foundations", "world-overrides"],
          summary:
            "Default is roll-over d20 (higher beats target). Worlds can opt into roll-under (lower beats target, typically d100) — both modes use the same five-tier outcome ladder.",
          body: [
            {
              kind: "prose",
              text: "Most worlds use the roll-over d20 default: roll, add modifiers, succeed if `total >= difficulty`. Some genres prefer roll-under d100 (e.g. classic Mothership-style horror): roll, succeed if `total <= ability target`, with lower being better.",
            },
            {
              kind: "prose",
              text: "Both conventions feed the same five-tier outcome ladder. When `rollUnder.enabled` is true, the resolver swaps the dice expression (default `d100`) and the modifiers stop being added to the die: ability + skill + situational modifiers become the **target**, and the raw die is compared against it. The named difficulty is not used. A positive margin still means *succeeded by that much*, so the same outcome ladder applies, but the default `outcomeThresholds` are sized for a d20 (critical at margin ≥ 10, a 4-wide partial band): a d100 world should rescale them. Success is `die ≤ target`. For `die < target`, set both `outcomeThresholds.success` and `partial` to 1; with the default `partial: -4`, a die equal to the target would land as a partial. Set `rollUnder.zeroBased` for percentile readings (d100 = 00–99, d10 = 0–9). [Advantage](4.3-advantage) rolls the same die twice and keeps the lower result.",
            },
            {
              kind: "formula",
              name: "Roll-over margin",
              expression: "margin = (die + ability + skill + modifiers) - difficulty",
            },
            {
              kind: "formula",
              name: "Roll-under margin",
              expression: "margin = (ability + skill + modifiers) - die",
            },
            {
              kind: "callout",
              tone: "info",
              title: "Critical ranges",
              text: "Critical-roll detection is uniform across modes — `criticals.successOn` and `failureOn` arrays apply to the natural die regardless of comparator direction. Percentile systems add doubles, conditional criticals and always-fail bands ([2.2](2.2-criticals)).",
            },
          ],
          canonicalSource: [
            { file: "packages/engine/src/rules/context.ts" },
            { file: "packages/engine/src/resolution/test.ts" },
            { file: "packages/engine/src/rules/custom-test.ts" },
          ],
          extensibility: {
            kind: "world-overridable",
            configPath: "mechanics.rollUnder",
            fullySupported: true,
            notes:
              "Tests, attacks and initiative all roll the world's die under the target (#781, #788). Custom tests are the exception by design: they roll whatever `roll.dice` names, compare against their own `underAbility`, and are never zero-based (#785). A d100 world should also rescale `outcomeThresholds` and close the partial band by setting `partial` equal to `success` (#790).",
          },
          xref: ["2.1-outcome-tiers", "4.2-custom-tests"],
        },
      ],
    },
  ],
};
