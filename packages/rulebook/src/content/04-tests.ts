/**
 * Chapter 4 — Tests & Custom Tests
 *
 * Standard skill / ability tests, the world-defined custom-test system
 * (panic, sanity, etc.), and the advantage / disadvantage model. The
 * test resolver is the most-called code path in the engine; everything
 * else (combat, resists, pushes) is a thin wrapper over its margin
 * machinery.
 */

import type { Chapter } from "../schema/index.js";

export const testsChapter: Chapter = {
  id: "tests",
  number: 4,
  title: "Tests & Custom Tests",
  summary:
    "How rolls are framed, resolved, and modified. The standard test is the engine's workhorse; custom tests let world packs define genre-specific procedures (panic, sanity); advantage and disadvantage are the universal nudge.",
  sections: [
    {
      id: "tests",
      title: "Tests",
      summary: "Standard tests, world-defined custom tests, and the modifier model.",
      entries: [
        {
          id: "4.1-standard-test",
          title: "Standard skill / ability test",
          kind: "mechanic",
          audience: "both",
          surfaceInQuickStart: true,
          tags: ["dice", "foundations"],
          summary:
            "Roll a die (default `d20`) plus ability and skill modifiers, compare to the named difficulty, and return a [five-tier outcome](2.1-outcome-tiers). Difficulty names resolve through the world's `difficultyMap` first, then a hard-coded fallback.",
          body: [
            {
              kind: "prose",
              text: "The standard test is the engine's most-called procedure. The caller supplies a character, an optional skill, an optional ability, a difficulty (named or numeric), optional modifiers, and the [position / effect framing](3.1-position). The resolver picks the test dice from the world's rules (default `d20`), rolls with the net advantage state, sums the modifiers, computes margin, and walks the [outcome ladder](2.1-outcome-tiers).",
            },
            {
              kind: "flowchart",
              caption: "Test resolution",
              steps: [
                {
                  id: "input",
                  label:
                    "Inputs: character, skill?, ability?, difficulty, modifiers, advantage state, position, effectLevel",
                  next: ["dice"],
                },
                {
                  id: "dice",
                  label: "Pick test dice via `getTestDice(rules)` (default `d20`)",
                  next: ["roll"],
                },
                {
                  id: "roll",
                  label: "Roll with advantage / disadvantage selection",
                  next: ["sum"],
                },
                {
                  id: "sum",
                  label: "total = natural + abilityMod + skillBonus + conditionMods + otherMods",
                  next: ["margin"],
                },
                {
                  id: "margin",
                  label:
                    "margin = total − difficulty (roll-under: target − die, where target = ability + skill + modifiers)",
                  next: ["outcome"],
                },
                {
                  id: "outcome",
                  label: "Determine outcome from margin + critical naturals",
                },
              ],
            },
            {
              kind: "table",
              caption: "Default difficulty levels",
              headers: ["Name", "Target"],
              rows: [
                ["`easy`", "8"],
                ["`standard`", "12"],
                ["`hard`", "16"],
                ["`extreme`", "20"],
              ],
            },
            {
              kind: "callout",
              tone: "info",
              title: "Default ability",
              text: "If a skill is provided but no ability, the skill's declared ability is used. If no skill is given either, the default ability is `WIT`. Custom numeric DCs require the dedicated `roll_custom_test` tool.",
            },
            {
              kind: "callout",
              tone: "tip",
              title: "World difficulty overrides",
              text: "World packs can replace or extend the difficulty list via `WorldRulesConfig.difficulties`. The tool resolves the named level through the resolved `difficultyMap` first, falling back to the hard-coded enum only when the world hasn't defined that name.",
            },
          ],
          examples: [
            {
              title: "Picking a lock at standard difficulty",
              scenario:
                "A character with AGI +2 and the `tinker` skill (+1) attempts to pick a lock. Difficulty `standard` (12), risky position.",
              inputs: {
                ability: "AGI",
                skill: "tinker",
                difficulty: "standard",
                position: "risky",
              },
              expectedOutputs: {
                "natural 13": "total 16, margin +4 → success",
                "natural 9": "total 12, margin 0 → success",
                "natural 6": "total 9, margin −3 → partial",
                "natural 1": "critical_failure (auto-failure)",
              },
            },
          ],
          numbers: [
            { name: "Default test die", value: "d20", source: "engine/rules/context.getTestDice" },
            { name: "Easy difficulty", value: 8, source: "BASE_DIFFICULTIES.easy.target" },
            { name: "Standard difficulty", value: 12, source: "BASE_DIFFICULTIES.standard.target" },
            { name: "Hard difficulty", value: 16, source: "BASE_DIFFICULTIES.hard.target" },
            { name: "Extreme difficulty", value: 20, source: "BASE_DIFFICULTIES.extreme.target" },
          ],
          canonicalSource: [
            { file: "packages/engine/src/resolution/test.ts" },
            { file: "packages/tools/src/dice/roll-test.ts" },
          ],
          extensibility: {
            kind: "world-overridable",
            configPath: "difficultyMap",
            fullySupported: true,
            notes:
              "Difficulties resolved through `ResolvedRules.difficultyMap`. Test dice come from `mechanics.rollUnder.dice` when roll-under is enabled.",
          },
          xref: [
            "1.3-roll-under",
            "2.1-outcome-tiers",
            "2.3-margin-math",
            "3.1-position",
            "4.2-custom-tests",
            "4.3-advantage",
          ],
        },
        {
          id: "4.2-custom-tests",
          title: "Custom tests",
          kind: "mechanic",
          audience: "both",
          tags: ["dice", "world-overrides"],
          summary:
            "World-defined test types (panic checks, sanity rolls, fear saves) with their own dice, comparator, outcomes, and optional outcome tables. The GM runs them with `roll_custom_test`; tests with the `critical_failure` trigger also run on their own after a critical failure. Outcome effects are applied to the roller.",
          body: [
            {
              kind: "prose",
              text: "A custom test is a named, world-defined resolution procedure. World packs declare custom tests under `rules.customTests.tests[]`; the engine resolves them through a dedicated path that supports both roll-over and roll-under comparators, dynamic difficulty formulas, and per-outcome tables.",
            },
            {
              kind: "table",
              caption: "Custom test schema (highlights)",
              headers: ["Field", "Purpose"],
              rows: [
                ["`id, name, description`", "Identification + display"],
                [
                  "`triggers[]`",
                  "`critical_failure` fires automatically; other ids are manual for now",
                ],
                ["`roll.dice`", "Dice expression for the test (e.g. `d100`, `2d6`)"],
                [
                  "`roll.ability` / `roll.underAbility`",
                  "Roll-over ability mod, OR roll-under target (lower than ability = success)",
                ],
                [
                  "`roll.difficulty` / `roll.difficultyFormula`",
                  "Target as literal or formula evaluated against the character's abilities, plus its trackers: `{STRESS}`, `{STRESS_MIN}`, `{HEALTH}`, `{HEALTH_MAX}`, `{WOUNDS}`, `{WOUNDS_MAX}`",
                ],
                [
                  "`outcomes`",
                  "Effects keyed by `criticalSuccess / success / failure / criticalFailure`",
                ],
                [
                  "`outcomes.*.table`",
                  "Optional outcome table, rolled after success is decided; `useCheckRoll: true` reads it with the check's own roll",
                ],
                ["`retryable, cooldownMinutes`", "Stored but **not enforced** at runtime today"],
              ],
            },
            {
              kind: "callout",
              tone: "info",
              title: "Critical failures fire tests",
              text: "After a `roll_test` or `attack` that critically fails, every custom test with the `critical_failure` trigger runs for the roller (a character), on the same roll's RNG and after any stress the failure added. The result lists them in `state_delta.triggered_tests` with what each did, and the summary names the outcome. Other triggers (`combat_start`, `take_damage`, `witness_horror`, …) are still data for the GM to act on with `roll_custom_test`.",
            },
            {
              kind: "callout",
              tone: "tip",
              title: "Roll-under tests",
              text: "When `roll.underAbility` is set, the comparator flips to `natural ≤ target`, where the target is `abilities[underAbility]` plus the test's modifiers. Useful for saves where the target is the character's stat.",
            },
            {
              kind: "prose",
              text: "Effects from the matched outcome and any table row are applied to the roller when the result lands, and reported one by one as `applied`. `MODIFY_ABILITY` changes the score within the ability's range, `MODIFY_STRESS` adds stress (a whole number or plain dice like `1d10`; a leading minus, as in `-1d6`, relieves the whole roll, never below the minimum; `validateRulesConfig` rejects anything else), `MODIFY_MIN_STRESS` moves the minimum, and `ADD_CONDITION` gives the roller a condition. Effects that only mean something on a condition (advantage, resistance, skill modifiers) are reported as not applied: wrap them in `ADD_CONDITION`. A triggered test that can't run (say, a formula naming a value the roller doesn't have) is reported with its error and applies nothing; the roll that set it off, and the other tests, still stand.",
            },
          ],
          canonicalSource: [
            { file: "packages/types/src/rules/custom-tests.ts" },
            { file: "packages/engine/src/rules/custom-test.ts" },
            { file: "packages/tools/src/dice/roll-custom-test.ts" },
            { file: "packages/tools/src/custom-tests/triggers.ts" },
            { file: "packages/tools/src/custom-tests/apply-effects.ts" },
          ],
          extensibility: {
            kind: "world-overridable",
            configPath: "customTestMap",
            fullySupported: false,
            notes:
              "Manual invocation works, and `roll_test` and `attack` both fire the critical_failure trigger, applying the outcome's effects. Other triggers, `thresholdTrigger`, retry semantics and `cooldownMinutes` are unimplemented: the data is stored but nothing enforces it.",
          },
          xref: ["4.1-standard-test", "1.3-roll-under", "2.1-outcome-tiers"],
        },
        {
          id: "4.3-advantage",
          title: "Modifiers, advantage, and disadvantage",
          kind: "mechanic",
          audience: "both",
          tags: ["dice", "combat"],
          summary:
            "Best-of-two on the test die (`d20` by default; the roll-under die when a world enables it). Sources cancel — net advantage decides; conditions can grant ad/dis automatically through scope-matched effects.",
          body: [
            {
              kind: "prose",
              text: "Advantage and disadvantage are tallied as **sources** rather than stacked bonuses. Multiple sources of advantage do not stack; one source of disadvantage cancels one of advantage. Net positive = roll twice, keep the better die; net negative = roll twice, keep the worse die; net zero = single die. The better die is the higher one in roll-over and the lower one in [roll-under](1.3-roll-under).",
            },
            {
              kind: "formula",
              name: "Net advantage",
              expression: "net = (advantage sources) − (disadvantage sources)",
              variables: {
                "net > 0": "best of two",
                "net < 0": "worst of two",
                "net = 0": "single die",
              },
            },
            {
              kind: "callout",
              tone: "info",
              title: "Single-die only",
              text: "Best-of-two applies to any single-die test (`d20`, `d100`, …). Multi-die expressions (`2d6+3`) are rolled normally regardless of advantage state — the dice expression already absorbs the variance.",
            },
            {
              kind: "prose",
              text: "Advantage sources can come from explicit tool input or from active conditions whose effects are `GRANT_ADVANTAGE` / `GRANT_DISADVANTAGE` with a matching scope (`attacks`, `defense`, `skill_tests`, or `all`). The resolver collects scope-matched condition effects automatically — no separate plumbing needed at the call site.",
            },
            {
              kind: "table",
              caption: "Scope filter",
              headers: ["Scope", "Applies to"],
              rows: [
                ["`attacks`", "Attack rolls only"],
                [
                  "`defense`",
                  "Defender's effective defense (currently unused — defense isn't rolled)",
                ],
                ["`skill_tests`", "`roll_test` calls"],
                ["`all`", "Every roll"],
              ],
            },
          ],
          examples: [
            {
              title: "Climbing while bleeding and inspired",
              scenario:
                "A character has the `inspired` condition (advantage on skill tests) and the `bleeding` condition (disadvantage on skill tests). They climb a wall.",
              expectedOutputs: {
                "net advantage": 0,
                "rolled with": "single d20",
              },
              commentary:
                "Sources cancel; the dice are normal. The fictional state still matters narratively — both conditions are active and either could drive a future complication.",
            },
          ],
          canonicalSource: [
            { file: "packages/engine/src/dice/advantage.ts" },
            { file: "packages/engine/src/resolution/test.ts" },
          ],
          extensibility: {
            kind: "fixed",
            reason:
              "Advantage always rolls the test die, so it follows `mechanics.rollUnder.dice`; there is no separate advantage knob.",
          },
          xref: ["4.1-standard-test", "6.2-attack-resolution", "7.1-condition-shape"],
        },
      ],
    },
  ],
};
