# MythxEngine Rulebook Audit

> Source-of-truth inventory of every game-mechanic rule currently
> implemented in the engine, types, world-rules schema, and tools.
> Structured as a chapter outline so it can directly seed (a) a
> `rulebook` schema modeled after `packages/worlds/src/schema/`, and
> (b) an in-app navigable GM/player guide.

## How to read this audit

- **Chapter / Section** maps roughly 1:1 to a chapter / entry in the
  future in-app rulebook.
- **Canonical source** is where the truth currently lives. When it
  lives in more than one place, that's drift — see the **Drift**
  field on each section and the global **Drift Summary** below.
- **Extensibility** flags what a world pack can override via
  `packages/worlds/src/schema/rules.ts → WorldRulesConfigSchema`.
- **Gaps** flag undocumented behavior, magic numbers, or schema
  coverage we don't yet have.
- File paths use `path:line` so you can jump straight to the source.
- Tools layer entries are deliberately thin — most tools are thin
  adapters over engine functions, so the engine entry is the rule
  and the tool entry is the surface area.

## Drift Summary (highest-priority consolidation opportunities)

> **Status (2026-05-07): all 10 items resolved on branch
> `consolidate/rulebook-prep`.** Each item below is annotated with
> ✅ and a one-line note describing how it was consolidated. The
> original drift descriptions are preserved as the rationale; treat
> the doc as a record of what was fixed, not a to-do list. The
> rulebook schema in the next pass should encode these one-canonical-
> answer constraints structurally so the same drift can't reappear.

The 10 places where engine, types, worlds-schema, or tools previously
disagreed. Each was resolved before / as prep for defining the rulebook
schema, because each one is a question the rulebook has to answer
with one canonical answer.

1. ✅ **`gameTimeToMinutes` / day numbering disagrees between layers.**
   _Resolved:_ the four time helpers (`gameTimeToMinutes`,
   `compareGameTime`, `minutesUntil`, `formatDuration`) now live only
   in `engine/time/expiration.ts`, using the `(day-1)*MINUTES_PER_DAY`
   convention so `{ day: 1, hour: 0, minute: 0 }` is the canonical
   epoch. Tools re-import from `@mythxengine/engine`; the duplicate
   tests in `types/__tests__/time.test.ts` were deleted.
   - `packages/types/src/game/state.ts:103` uses `(day - 1) * 24 * 60`
     and `createInitialGameTime()` returns `{ day: 1, hour: 6, minute: 0 }`
     (i.e. day 1 = epoch).
   - `packages/engine/src/time/expiration.ts:21` uses `day * 24 * 60`
     (i.e. day 0 = epoch).
   - `packages/tools/src/rest/take-rest.ts:120-129` and
     `packages/tools/src/clocks/start-situation-clock.ts:44-49`
     re-implement formatting/advancement inline rather than reusing
     either canonical helper. → **Pick one origin, delete the
     duplicate, route all formatters through it.**

2. ✅ **Three sources of stress configuration that don't quite line up.**
   _Resolved:_ `BASE_STRESS` in `types/rules/mechanics.ts` is the only
   stress config now. `DEFAULT_STRESS_CONFIG` was deleted; the engine's
   `FLASHBACK_COST` constant was deleted (cost comes from
   `StressConfig.flashbackCost`); `take-rest` reads recovery amounts
   from the world's `MechanicsConfig.stressConfig` via
   `recoverStress`. `StressConfig` gained `flashbackCost`,
   `resistSeverityCosts`, and `resistThreshold`.
   - `packages/types/src/game/stress.ts:108` defines
     `DEFAULT_STRESS_CONFIG` (`maxStress: 9`, `pushCost: 2`,
     `flashbackCost: 2`, `shortRestRecovery: 2`,
     `longRestRecovery: Infinity`).
   - `packages/types/src/rules/mechanics.ts:117` defines `BASE_STRESS`
     (`maxStress: 9`, `pushCost: 2`, `pushBonus: "1d6"`,
     `resistCost: 2`, `recoveryPerShortRest: 2`,
     `recoveryPerLongRest: "all"`). Different field names
     (`recoveryPerShortRest` vs `shortRestRecovery`,
     `flashbackCost` only in the first, `pushBonus` only in the second).
   - `packages/engine/src/resolution/stress.ts:210` hard-codes
     `FLASHBACK_COST = 2` independently of either struct.
   - `packages/tools/src/rest/take-rest.ts:48-52` hard-codes a third
     rest configuration (`short: 1 stress`, `long: 2 stress`,
     `camp: 9 stress`) that does not match either default. → **Pick
     one struct (probably `BASE_STRESS` since it's already part of
     `WorldRulesConfig`), delete the other, drive `take-rest` from it.**

3. ✅ **Resist-consequence cost has two unreconciled sources of truth.**
   _Resolved:_ `RESIST_COSTS` and the inline `severityCost` table both
   removed; the resist mechanic reads from
   `StressConfig.resistSeverityCosts` (default 1/2/3) and
   `StressConfig.resistThreshold` (default 5). `resist_consequence`
   tool dropped its own duplicate severity table and reads `baseCost`
   directly from the engine result.
   - `packages/types/src/game/stress.ts:99` defines `RESIST_COSTS`
     (`minor: 1, moderate: 2, severe: 3`) — a named export that
     world packs could in principle reference.
   - `packages/engine/src/resolution/stress.ts:131` hard-codes the
     same table inline as `severityCost` — never imported from
     types, so a world override couldn't take effect.
   - The "reduce on roll ≥ threshold" math uses
     `DEFAULT_RESIST_THRESHOLD = 5`
     (`packages/engine/src/resolution/stress.ts:116`) which is
     **not** present anywhere in `WorldRulesConfig` and therefore
     unreachable from a world pack. → **Promote both severity-cost
     table and resist threshold into `MechanicsConfig.stressConfig`.**

4. ✅ **`OutcomeThresholds` has two definitions that happen to agree
   today but aren't structurally linked.**
   _Resolved:_ `DEFAULT_OUTCOME_THRESHOLDS` in `types/game/outcome.ts`
   is the only definition now; both `BASE_OUTCOME_THRESHOLDS` (in
   `types/rules/mechanics.ts`) and `DEFAULT_THRESHOLDS` (in
   `engine/resolution/outcome.ts`) were removed and consumers
   re-imported.
   - `packages/types/src/game/outcome.ts:113`
     `DEFAULT_OUTCOME_THRESHOLDS` and
     `packages/types/src/rules/mechanics.ts:108`
     `BASE_OUTCOME_THRESHOLDS` are identical literals.
   - `packages/engine/src/resolution/outcome.ts:22` `DEFAULT_THRESHOLDS`
     is a _third_ identical literal. → **Single export, single import.**

5. ✅ **`Condition` schema in `worlds` is a different model than the
   `Condition` runtime type in `types`.**
   _Resolved:_ `WorldConditionSchema` now uses the typed
   `EffectSchema[]` and the runtime duration model
   (`number | "permanent" | "until_rest"`), so a world-pack condition
   can be applied to a character at runtime with no translation. The
   prose / sourcebook fields (`severity`, `cure`, `sources`,
   `mechanicsText`) are kept as optional display-only metadata. No
   bundled packs use conditions today, so no data migration was
   needed.
   - World-pack conditions
     (`packages/worlds/src/schema/world.ts:755-787`) carry
     `mechanics: string`, `severity: "minor" | "moderate" | "severe"`,
     `cure: string`, `sources: string[]`, and `duration:
"rounds" | "minutes" | "hours" | "permanent" | "until-cured"`.
   - Engine/types conditions
     (`packages/types/src/game/conditions.ts:11-20`) carry
     `effects: Effect[]`, `stackable: bool`, and
     `duration: number | "permanent" | "until_rest"`.
   - Today there is no defined translation step between the two —
     a world-pack condition cannot directly become a runtime
     condition without a manual mapping that doesn't exist in
     code. The discriminated `EffectSchema` in
     `packages/worlds/src/schema/rules.ts:293` covers the
     runtime model but isn't attached to `WorldConditionSchema`. →
     **Either align the two schemas or add an explicit world→engine
     condition mapper as part of pack assembly.**

6. ✅ **Critical-roll detection is duplicated.**
   _Resolved:_ the `critical?: "success" | "failure"` field was
   removed from `DiceResult` entirely — critical status is a function
   of the world's `CriticalsConfig` and only the resolution layer
   has the context to determine it. Tools surface critical state via
   the new `criticalFromOutcome(outcome)` helper or read the
   layer-specific result fields (`AttackResult.critical`,
   `TestResult.critical: boolean`).
   - `packages/engine/src/dice/roller.ts:39-43` flags `critical:
"success" | "failure"` on `DiceResult` purely from `nat 20 / 1`,
     unaware of `CriticalsConfig`.
   - `packages/engine/src/resolution/test.ts:187-188` and
     `combat.ts:261-262` re-do the check using
     `checkCriticalSuccess/Failure` against `CriticalsConfig`.
   - The `roll.critical` field on the lower-level dice result
     therefore disagrees with the higher-level outcome under any
     non-default critical config (e.g. crit on 19-20). → **Either
     remove the critical flag from `DiceResult` (it's not the
     dice layer's concern) or have it accept a `CriticalsConfig`.**

7. ✅ **GM-move suggestion logic is duplicated and slightly diverges.**
   _Resolved:_ `getGMMoves()` now returns `undefined` when the
   outcome doesn't warrant moves — the gate is inside the helper
   itself. Two new helpers in `types/game/gm-moves.ts` —
   `buildConsequenceGuidance(outcome, position, outcomeLabel)` and
   `getConsequenceSeverity(position)` — own the composition logic;
   `roll-test` and `attack` tools became dumb callers.
   - `packages/types/src/game/gm-moves.ts:69-88` `GM_MOVE_MATRIX`
     covers `partial / failure / critical_failure` for all three
     positions.
   - `packages/tools/src/dice/roll-test.ts:222-228` and
     `packages/tools/src/combat/attack.ts:247-254` independently
     decide which outcomes warrant suggesting moves (both _do_
     gate on `partial | failure | critical_failure`, so they
     agree today, but the gate lives in two places). → **Pull the
     gate into `getGMMoves()` itself — return `undefined` when
     the outcome doesn't warrant moves — and let callers be dumb.**

8. ✅ **Defense ability is inconsistently configurable.**
   _Resolved:_ `getInitiativeAbility(rules)` in `engine/rules/context.ts`
   walks the resolved abilities and returns the first one with
   `usage.initiative === true`, defaulting to AGI. `rollInitiative` /
   `rollInitiativeDetailed` now accept a `RulesContext` and use this.
   The `roll_initiative` tool threads world rules through.
   - `MechanicsConfig.defense.ability` exists
     (`packages/types/src/rules/mechanics.ts:17-28`) and
     `calculateDefenseTarget()` honors it
     (`packages/engine/src/rules/context.ts:137-145`).
   - But `packages/engine/src/resolution/initiative.ts:23-24`
     hard-codes `combatant.abilities.AGI` for initiative, ignoring
     rules context entirely. The `AbilityUsage.initiative` flag
     defined in `packages/types/src/rules/abilities.ts:22` is
     never consulted at runtime. → **Initiative should respect
     `AbilityUsage.initiative` (or a dedicated
     `MechanicsConfig.initiative.ability`).**

9. ✅ **Equipment / weapon parsing has world-coupled defaults that
   aren't world-overridable.**
   _Resolved:_ added
   `MechanicsConfig.equipmentParsing: EquipmentParsingConfig` with
   `rangedKeywords`, `abilityKeywords`, `defaultMeleeAbility`,
   `defaultRangedAbility`, and `defaultDamage`. Engine helper
   `getWeaponParseOptions(rules)` builds `WeaponParseOptions` from
   resolved rules. `attack` and `start_combat` tools now thread
   world rules into the parser; the bespoke regex in `start_combat`
   for inline-enemy attacks was replaced with `parseWeaponString`.
   - `packages/engine/src/equipment/parser.ts:30,35-44` hard-codes
     `RANGED_KEYWORDS` (en, fantasy-leaning: "bow", "crossbow",
     "sling") and `ABILITY_KEYWORDS` (English, fantasy + sci-fi
     mix). A sci-fi or non-English world pack has no way to
     declare its own keyword set. → **Move these tables into
     `MechanicsConfig.equipmentParsing` or similar.**
   - `parseWeaponString` uses `defaultDamage = "d4"` and
     `defaultAbility = "STR"` as parser defaults — fine for a
     fantasy default, but again opaque to world packs.

10. ✅ **Hard-coded graze damage multiplier.**
    _Resolved:_ added `DamageConfig.grazeMultiplier` (default 0.5);
    `resolveAttack` now reads it from `rules.rules.mechanics.damage.grazeMultiplier`
    instead of the module-level `GRAZE_DAMAGE_MULTIPLIER` constant.
    Worlds-schema `DamageConfigSchema` was updated to require it.
    - `packages/engine/src/resolution/outcome.ts:101` says any
      `partial | failure | critical_failure` should tick.
    - `packages/tools/src/clocks/auto-tick.ts:52` calls that
      helper, so the clock-tick rule is uniform. ✓
    - However, the **damage** model on `attack` treats `partial`
      as `hit: false` for legacy reasons
      (`packages/engine/src/resolution/combat.ts:312-321`) but
      still applies `grazeDamage` (50% of full,
      `combat.ts:31`). The "graze damage = 50% multiplier" is a
      hard-coded magic number and is not exposed in
      `MechanicsConfig`. → **Promote `grazeDamageMultiplier`
      into `MechanicsConfig.damage`.**

---

## Chapter 1 — Foundations

### 1.1 Dice notation

- **Canonical source:** `packages/engine/src/dice/parser.ts`
- **Current behavior:** `NdS` with an optional `+M`/`-M` modifier.
  - `d20`, `2d6`, `1d8+3`, `d6-1` all valid.
  - `count` clamped to 1..100, `sides` clamped to 1..100.
  - The modifier may be a literal or any identifier (`d20+SAN`), read
    as an ability id and resolved against the roller's scores in any
    case (#780). A dice term as the modifier (`d20+d6`) is rejected.
  - No roll passes a character's scores yet, so `roll_dice`, custom
    tests, outcome tables and the push bonus reject an ability term
    rather than rolling without it. Adding abilities is what tests do.
- **Drift:** Resolved for custom ids (#780). Remaining: a world's
  rules config can still write an ability term into a custom test's
  or outcome table's dice, which fails only at roll time (tracked
  with #780's generation slice, M1c).
- **Extensibility:** ✅ — any id the world defines.
- **Gaps:** No support for keep-highest/lowest (`4d6kh3`), exploding,
  or roll-under syntax inline. Roll-under is bolted on at the
  resolution layer
  (`packages/engine/src/rules/context.ts:184-188`), not the dice
  layer.

### 1.2 RNG determinism

- **Canonical source:** `packages/engine/src/rng/mulberry32.ts`,
  `packages/engine/src/rng/rng.ts`
- **Current behavior:** Mulberry32 PRNG, 32-bit. `RNGState =
{ seed: number, cursor: number }` — cursor advances by 1 per
  draw. State is replayable: `createRNG(state)` re-runs cursor
  draws to fast-forward. Stored on `SessionState.rng`.
- **Drift:** None.
- **Extensibility:** ❌ — algorithm is fixed; not in `WorldRulesConfig`.
  This is intentional (determinism contract).
- **Gaps:** None worth flagging.

### 1.3 Roll-under vs. roll-over

- **Canonical source:**
  `packages/types/src/rules/mechanics.ts` (`RollUnderConfig`),
  `packages/engine/src/rules/context.ts` (`isRollUnder`, `getTestDice`),
  `packages/engine/src/resolution/test.ts` (roll-under target),
  `packages/engine/src/rules/custom-test.ts` (custom-test comparator)
- **Current behavior:** Default is roll-over d20; world packs can
  enable roll-under by setting
  `mechanics.rollUnder = { enabled: true, dice: "d100" }`.
  - `resolveTest` picks dice via `getTestDice()`. When
    `rollUnder.enabled`, ability + skill + modifiers are the target
    and the raw die is compared against it: `margin = target - die`,
    so the same five-tier ladder applies (positive margin = succeeded
    by that much). The named difficulty is not used. `rollUnder.zeroBased`
    reads the die 0-based (d100 = 00–99). (#781)
  - Custom tests still use the explicit under-the-target comparator
    when `roll.underAbility` is set (`custom-test.ts`).
  - Attacks and initiative follow the same die when the world asks
    them to (`mechanics.combat`, Ch.6) — an attack is an ordinary
    check of the weapon's ability (#788).
- **Drift:** Custom tests do not read `RollUnderConfig`: they roll
  whatever `roll.dice` names, compare against their own
  `underAbility`, and are never zero-based (#785). That is usually
  what you want — a panic check on a d20 inside a d100 world — but a
  custom test that _is_ meant to be the world's own d100 check reads
  1–100 while every other roll reads 00–99.
- **Extensibility:** ✓ — `resolveTest`, `attack` and `rollInitiative`
  all honour `enabled`, `dice` and `zeroBased`. A d100 world must
  also rescale `outcomeThresholds`, whose defaults are sized for a
  d20, and **close the partial band by setting `partial` equal to
  `success`** — a lower value opens a band that swallows every
  failure, and stress accrues only on a `failure` outcome (#790).

---

## Chapter 2 — The Five-Tier Outcome System

### 2.1 Outcome tiers and thresholds

- **Canonical source:**
  `packages/types/src/game/outcome.ts` (type + thresholds + helpers),
  `packages/engine/src/resolution/outcome.ts:37-62`
  (`determineOutcome`)
- **Current behavior:** Five-tier outcome from
  `(margin, natural, thresholds, criticalRolls)`:
  - margin ≥ `criticalSuccess` (default 10) → `critical_success`
  - margin ≥ `success` (default 0) → `success`
  - margin ≥ `partial` (default −4) → `partial`
  - else → `failure`
  - any natural in `criticalRolls.success` overrides → `critical_success`
  - any natural in `criticalRolls.failure` overrides → `critical_failure`
- Helpers: `isSuccessful`, `isPartialOrWorse`, `outcomeAllowsEffect`,
  `outcomeSeverity` (severity 0..4), `outcomeShouldTickClock`
  (= `isPartialOrWorse`).
- Backwards-compat `success: boolean` on `TestResult` /
  `hit: boolean` on `AttackResult` are explicitly marked
  `@deprecated` (`packages/types/src/game/dice.ts:88-90`,
  `combat.ts:49-51`).
- **Drift:** Three identical default-threshold literals (see
  Drift item 4).
- **Extensibility:** ✓ — `MechanicsConfig.outcomeThresholds` is
  resolved into `ResolvedMechanics.outcomeThresholds`
  (`packages/types/src/rules/mechanics.ts:213`). Engine respects it.
- **Gaps:** No documented derivation for why `partial = -4` (the
  comment at `outcome.ts:113` says "~20% of failures become
  partial" but the math is uncited).

### 2.2 Critical success / critical failure

- **Canonical source:**
  `packages/types/src/rules/mechanics.ts:45-56` (`CriticalsConfig`),
  `packages/engine/src/rules/context.ts:92-101`
  (`checkCriticalSuccess/Failure`),
  `packages/engine/src/dice/roller.ts:39-43` (legacy detection)
- **Current behavior:**
  - Default: nat 20 = critical success, nat 1 = critical failure.
  - Critical hit damage multiplier defaults to `2x`.
  - `autoSuccess: true` / `autoFailure: true` mean nat-20/nat-1
    _override the margin_ (always succeed/fail). When `false`,
    margin alone decides.
  - Percentile criticals for tests (#782): `doubles` and
    `conditionalOn` are criticals whose kind follows the check;
    `alwaysFail` / `alwaysSucceed` ranges force the result without a
    critical. Precedence: unconditional lists, the always ranges, the
    margin, then a conditional critical upgrades the result
    (`determineOutcomeFromConfig` in `resolution/outcome.ts`).
    `alwaysSucceed` floors at success; a partial is not a success
    for a double; a band-failed roll can't be pushed (`roll_test`
    offers none; `push_roll` refuses with `originalNatural`); doubles
    need a d100 test die. An attack that rolls the test die
    (`mechanics.combat.attack: "check"`) carries the same rules,
    doubles included; one left on `"d20"` keeps only the
    unconditional lists, as do custom tests, which roll their own
    dice (#788).
- **Drift:** `DiceResult.critical` set by the dice roller is
  unaware of `CriticalsConfig` (Drift item 6).
- **Extensibility:** ✓ — `successOn` / `failureOn` arrays,
  `damageMultiplier`, `autoSuccess`, `autoFailure`, `doubles`,
  `conditionalOn`, `alwaysFail`, `alwaysSucceed` all per-world.
- **Gaps:** No "double-down crit" model (e.g. roll bonus dice on
  crit is hard-coded as `damage * 2`). Not currently a problem.

### 2.3 Margin math

- **Canonical source:**
  `packages/engine/src/resolution/test.ts:184-191`,
  `packages/engine/src/resolution/combat.ts:255-258`
- **Current behavior:**
  - Test margin = `(natural + abilityMod + skillBonus +
otherMods + conditionMods) − difficulty`.
  - Attack margin = `(natural + abilityMod + skillBonus +
conditionMods + otherMods) − defenseTarget`.
- **Gaps:** "otherMods" includes condition mods on attacks but
  the field comment in test.ts says it's just user-passed
  modifiers (`packages/engine/src/resolution/test.ts:160-163`
  bundles condition mods into `conditionMods` and reports
  `otherMods + conditionMods` as `otherMods` on the result).
  This makes the result field name mildly misleading — the
  documented book entry should clarify.

---

## Chapter 3 — Position & Effect

### 3.1 Position (risk level)

- **Canonical source:** `packages/types/src/game/outcome.ts:67`
  (type), `packages/types/src/game/gm-moves.ts:69-88`
  (matrix), `packages/engine/src/resolution/test.ts:218-219`,
  `combat.ts:48-49,287` (default `"risky"`)
- **Current behavior:** Tri-state `controlled | risky |
desperate`. Set per-call on `roll_test` and `attack`. Default
  is `risky`. Engine accepts position as input but does **not**
  use it to alter mechanics — only to attach to the result and
  drive GM-move suggestions in the tools layer.
- **Engine vs Tools boundary:** documented in `CLAUDE.md`
  ("Engine: just mechanics; Tools: derives moves").
- **Drift:** None — boundary is honored.
- **Extensibility:** ❌ — the three position labels are baked into
  the type system (string-literal union). Not in
  `WorldRulesConfig`.

### 3.2 Effect level (impact)

- **Canonical source:** `packages/types/src/game/outcome.ts:93`
  (type), `packages/engine/src/resolution/test.ts:220` (default)
- **Current behavior:** Tri-state `limited | standard | great`.
  Defaults to `standard`. **Currently informational only** —
  no engine code branches on `effectLevel`. It's surfaced to
  the GM/agent but does not change damage, margin, or rewards.
- **Drift:** None — but this means it has zero mechanical
  weight today. The doc-string claim ("limited: partial
  progress even on success") is aspirational.
- **Gaps:** Either wire `effectLevel` into damage/effect
  scaling, or document explicitly that it is descriptive metadata.

---

## Chapter 4 — Tests & Custom Tests

### 4.1 Standard skill / ability test

- **Canonical source:**
  `packages/engine/src/resolution/test.ts:137-222`
- **Current behavior:**
  - Inputs: `character, skill?, ability?, difficulty,
modifiers?, advantageSources, disadvantageSources, position?,
effectLevel?, rules?`.
  - Resolution: dice = `getTestDice(rules)` (default `d20`);
    rolled with advantage state;
    `total = natural + abilityMod + skillBonus + otherMods + conditionMods`;
    `margin = total − difficulty`; outcome from
    `determineOutcomeFromConfig`. (For roll-under systems the margin
    flips to `difficulty − total` — see §1.3.)
  - If skill is provided but no ability, the skill's ability is
    used; otherwise default ability is `WIT`.
- **Tools surface:** `roll_test`
  (`packages/tools/src/dice/roll-test.ts`) wraps it. Input
  accepts the lowercase enum (`"easy" | "standard" | "hard" |
"extreme"`); the tool resolves the target by looking the id
  up in `ResolvedRules.difficultyMap` first, falling back to
  the hard-coded `DIFFICULTY` enum (`packages/types/src/game/dice.ts`)
  only if the world hasn't defined that level. Custom numeric
  DCs require `roll_custom_test`.
- **Drift:** None functionally. `DIFFICULTY` and
  `BASE_DIFFICULTIES` (`packages/types/src/rules/difficulties.ts`)
  still both exist — the former as a fallback, the latter as the
  per-world overridable source — but world overrides via
  `difficulties.replace` / `add` now actually take effect on
  `roll_test`.
- **Extensibility:** ✓ — `DifficultiesConfig` is honored.

### 4.2 Custom tests (panic, sanity, …)

- **Canonical source:**
  `packages/types/src/rules/custom-tests.ts` (full type model),
  `packages/engine/src/rules/custom-test.ts` (resolver),
  `packages/tools/src/dice/roll-custom-test.ts` (tool)
- **Current behavior:**
  - Defined per world via `WorldRulesConfig.customTests.tests[]`.
  - Each test has: `id, name, description, triggers[], roll
(dice, ability?, underAbility?, difficulty?, difficultyFormula?,
skill?), outcomes (criticalSuccess/success/failure/criticalFailure),
retryable?, cooldownMinutes?`.
  - Roll-under: when `roll.underAbility` is set, target =
    `abilities[underAbility]` + modifiers (#785); success =
    `natural ≤ target`.
  - Roll-over: target from `roll.difficulty` or `parseFormula(
roll.difficultyFormula)(abilities)`; success = `total ≥ target`.
  - Outcome may include an `OutcomeTable` rolled after success
    determination (e.g. panic-table); `useCheckRoll` reads it with
    the check's own roll (#785).
  - Formulas read the roller's trackers too: `{STRESS}`,
    `{STRESS_MIN}` (#784), `{HEALTH}`, `{HEALTH_MAX}` (#785).
  - Effects from outcome and table entry are applied to the roller
    (`packages/tools/src/custom-tests/apply-effects.ts`) and
    reported per effect; condition-only effects are reported as not
    applied (#785).
- **Triggers** are declarative strings: `manual, combat_start,
combat_end, take_damage, critical_failure, witness_death,
witness_horror, ability_threshold, rest, scene_start, …`.
  `critical_failure` fires automatically after a critical failure
  on `roll_test` or `attack` (#785,
  `packages/tools/src/custom-tests/triggers.ts`); the rest are
  still manual.
- **Drift:** `cooldownMinutes` and `retryable` are stored but
  not enforced by the tool / engine.
- **Extensibility:** ✓ this is the world-pack rules system's
  most fully-built feature.
- **Gaps:** Trigger automation is unimplemented; cooldown and
  retry semantics undefined at runtime.

### 4.3 Modifiers, advantage, disadvantage

- **Canonical source:**
  `packages/engine/src/dice/advantage.ts` (5e-style),
  `packages/engine/src/resolution/test.ts:86-123` (condition-derived
  sources)
- **Current behavior:**
  - Net advantage = sources cancel; multiple ad/dis don't stack.
  - Implementation: roll the test die twice and keep the better
    result. "Better" follows the direction of the test (#783): the
    higher die in roll-over, the **lower** die in roll-under, so
    advantage helps in both. Works on the world's die, not only a
    d20; multi-die expressions are still rolled normally.
  - Sources: explicit (via tool input), or derived from active
    `Condition.effects` of type `GRANT_ADVANTAGE` / `GRANT_DISADVANTAGE`
    matching scope (`attacks | defense | skill_tests | all`).
- **Extensibility:** ✓. The declared-but-unimplemented
  `advantage.advantageMethod` / `bonusAmount` that this section used
  to warn about were removed rather than implemented — `best_of_two`
  is the only method, and now it is the only one a world can ask for.

---

## Chapter 5 — Stress & Meta-Currency

### 5.1 Stress tracker, max, trauma threshold

- **Canonical source:**
  `packages/types/src/game/stress.ts:36-41` (`StressTracker`),
  `packages/types/src/rules/mechanics.ts:117-124` (`BASE_STRESS`),
  `packages/engine/src/resolution/stress.ts:258-281`
  (`ensureStressTracker`, `canAffordStress`)
- **Current behavior:**
  - `StressTracker = { current, max, minimum? }`. Default `max = 9`;
    rest and recovery never take `current` below `minimum` (#784).
  - When `current + cost > max`, the excess triggers
    `traumaTriggered = true`. Engine clamps stress to `max` and
    surfaces the flag; the tool layer is responsible for
    appending a `Trauma` entry.
- **Drift:** Two stress configs (Drift item 2). `max` is read
  from `BASE_STRESS.maxStress` in some paths, from
  `DEFAULT_STRESS_CONFIG.maxStress` in others.
- **Extensibility:** ✓ via `MechanicsConfig.stressConfig.maxStress`.
- **Gaps:** Trauma names are auto-generated as `"Pushed Too
Far"` (`packages/tools/src/stress/push-roll.ts:91`) — there's
  no curated list and no GM/world-pack hook to set trauma
  options.

### 5.2 Push roll

- **Canonical source:**
  `packages/engine/src/resolution/stress.ts:75-92`
- **Current behavior:**
  - Costs `pushCost` stress (default 2).
  - Adds bonus = `rollDice(pushBonus)` (default `1d6`) to the
    pushed roll's total.
  - Triggers trauma if `current + cost > max`.
- **Tool surface:** `push_roll` — input `originalRoll`,
  `originalMargin`; output `newTotal = original + bonus`
  (`original - bonus` in a roll-under world, where the total is the
  die), `newMargin = original + bonus`.
- **Drift:** Both `pushCost` and `pushBonus` live in `BASE_STRESS`
  (per-world overridable) but `DEFAULT_STRESS_CONFIG` has
  `pushCost: 2` only and no `pushBonus`. Engine reads from
  `BASE_STRESS` so this works in practice — but it's confusing.
- **Extensibility:** ✓.

### 5.3 Resist consequence

- **Canonical source:**
  `packages/engine/src/resolution/stress.ts:127-165`
- **Current behavior:**
  - Severity (`minor | moderate | severe`) → base cost (1 / 2 / 3).
  - Roll d6 + chosen ability mod. If total ≥ `resistThreshold`
    (default 5), reduce cost by 1 (floor at 1).
  - Apply final cost to stress, surface `traumaTriggered` if
    overflow.
- **Drift:** Severity table duplicated (Drift item 3). The
  resist threshold is _not_ in `WorldRulesConfig`.
- **Extensibility:** Partial — `resistCost` exists in
  `BASE_STRESS` but is unused by the engine; the engine uses
  the severity table instead.

### 5.4 Flashback

- **Canonical source:**
  `packages/engine/src/resolution/stress.ts:210-253`
- **Current behavior:** Fixed cost of 2 stress (`FLASHBACK_COST
= 2`, hard-coded). Returns `{ stressCost, newStress,
traumaTriggered }`. No mechanical effect — it's a narrative
  hook so the GM can retcon a prep step.
- **Drift:** `flashbackCost` is in `DEFAULT_STRESS_CONFIG` but
  not in `BASE_STRESS`, and the engine ignores both anyway.
- **Extensibility:** ❌.

### 5.5 Stress recovery (rest)

- **Canonical source:**
  `packages/engine/src/resolution/stress.ts:183-205` (engine),
  `packages/tools/src/rest/take-rest.ts:48-52` (tool config)
- **Current behavior (engine):** `restType: "short" | "long"`;
  recovery from `BASE_STRESS.recoveryPerShortRest` (default 2)
  or `BASE_STRESS.recoveryPerLongRest` (default `"all"` →
  recover all current stress).
- **Current behavior (tool):** `take_rest` ignores the engine
  helper and uses its own table:
  `short → 1 stress, 25% HP, 1h`,
  `long → 2 stress, 50% HP, clears non-permanent conditions, 8h`,
  `camp → 9 stress (full), 100% HP, clears non-permanent
conditions, 12h`.
- **Drift:** Tool and engine disagree on short-rest recovery
  (1 vs 2). Tool also defines a `camp` rest type the engine
  has no concept of. (Drift item 2.)
- **Extensibility:** ❌ at the tool layer. ✓ at the engine
  layer via `BASE_STRESS`, but the tool doesn't call it.

### 5.6 Trauma

- **Canonical source:**
  `packages/types/src/game/stress.ts:80-89` (`Trauma`)
- **Current behavior:** Permanent narrative consequence —
  `{ id, name, description, acquiredAt }`. Stored on
  `Character.trauma[]`. **Not mechanically enforced** — purely
  a roleplay hook.
- **Extensibility:** ❌ (no enum / list of canonical trauma
  names).

### 5.7 Stress as a penalty (#784)

- **Canonical source:**
  `packages/engine/src/resolution/stress.ts` (`changeStress`,
  `changeStressMinimum`, `stressFormulaValues`),
  `packages/tools/src/stress/penalty.ts` (`gainStress`),
  `packages/tools/src/stress/adjust-stress.ts`,
  `packages/tools/src/dice/roll-test.ts`
- **Current behavior:** `stressConfig.model` is `"currency"`
  (default) or `"penalty"`. In the penalty model a failed or
  critically failed `roll_test` adds `gainOnFailure` (default 1),
  reported as `state_delta.stress_gained`; every character gets a
  tracker from `startingStress` / `startingMinimum` / `maxStress`;
  stress past the max follows `overflow` (`"cap"` drops it,
  `"reduce_ability"` takes it off the tested ability).
  `adjust_stress` adds (number or dice), relieves (floored at the
  minimum) and moves the minimum. Custom-test formulas read
  `{STRESS}` / `{STRESS_MIN}`.
- **Extensibility:** ✓ via `MechanicsConfig.stressConfig`.
- **Gaps:** `roll_test` and `attack` both add stress on a failed
  roll (#788). A failed **custom** test does not add stress on its
  own — the test's own outcome or table effects do, which is what a
  panic table wants. A world whose `outcomeThresholds.partial` sits
  below `success` gains no stress at all, because nothing ever
  resolves as `failure` (#790).

---

## Chapter 6 — Combat

### 6.1 Initiative

- **Canonical source:**
  `packages/engine/src/resolution/initiative.ts`
- **Current behavior:** Each combatant rolls `d20`; total =
  `roll + AGI`. Sort descending; ties broken by raw AGI.
- **Drift:** Hard-codes `AGI` ignoring rules context (Drift
  item 8). `AbilityUsage.initiative` flag is unused.
- **Extensibility:** ❌.
- **Gaps:** No surprise / ambush rules; no group initiative.

### 6.2 Attack resolution

- **Canonical source:**
  `packages/engine/src/resolution/combat.ts:208-338`
- **Current behavior:**
  - Attack roll: `d20 (with ad/dis) + abilityMod (weapon.ability,
default STR) + combatSkillBonus + conditionMods + otherMods`.
  - Defense target: `MechanicsConfig.defense.base (default 10) +
defender.abilities[defense.ability ?? "AGI"]`.
  - Margin → outcome via `determineOutcomeFromConfig`.
  - On `failure / critical_failure`: returns hit=false, no damage.
  - On `partial`: `grazeDamage = floor(baseDamage * 0.5)`,
    hit=false (legacy), defender HP reduced.
  - On `success / critical_success`: full damage; `critical_success`
    applies `criticals.damageMultiplier` (default 2x) before
    resistance/vulnerability.
  - Resistance / vulnerability matched against
    `damageType` (default `"physical"`); R+V cancel; default
    multipliers from rules context (R=0.5, V=2.0); per-condition
    overrides allowed.
- **Drift:** `GRAZE_DAMAGE_MULTIPLIER = 0.5` is a hard-coded
  module constant (Drift item 10).
- **Extensibility:** ✓ defense, damage formula, criticals, R/V
  multipliers. ❌ graze multiplier.

### 6.3 Damage calculation

- **Canonical source:**
  `packages/engine/src/resolution/damage.ts`
- **Current behavior:**
  - `rawDamage = rollDice(weapon.damage) + (addAbility ?
abilityMod : 0)`.
  - `damage = max(minimumDamage, rawDamage − (subtractArmor ?
armor : 0))`.
  - Defaults: `addAbility=true, subtractArmor=true,
minimumDamage=0, armorBreaks=false`.
  - A defender's `damageReduction` (Character and Enemy, default 0)
    comes off every hit first (#787).
  - `armorBreaks` (#787): armor is a threshold. Below it a hit is
    ignored; at or above it the armor is destroyed and the rest goes
    through. `AA` / `anti-armor` weapons ignore and destroy armor.
    Only a full hit breaks armor, and the `attack` tool zeroes the
    armor value combat read.
- **Armor source order**
  (`packages/engine/src/resolution/combat.ts:171-189`):
  1. `defender.armor` (Enemy or new Character `armor` field).
  2. `Character.equipment.armorValue`.
  3. Parse from `Character.equipment.armor` string for `+(\d+)`.
  4. 0.
- **Extensibility:** ✓ via `MechanicsConfig.damage`.
- **Gaps:** No damage-type → resistance interaction at the
  _weapon_ level (only at the condition level). Item-level
  weapon damage type
  (`packages/types/src/game/items.ts:133-136`,
  WeaponItemSchema) is not consumed by the engine — `Weapon`
  (the runtime/narrative type at
  `packages/types/src/game/character.ts:130-136`) carries no
  damage-type field. Itemized inventory's damage-type is
  effectively dead at the combat layer.

### 6.4 Conditions in combat

See Chapter 7. Combat-specific behavior:

- Condition mods of type `MODIFY_SKILL` with `skillId === "combat"`
  add to the attack roll
  (`packages/engine/src/resolution/combat.ts:75-82`).
- `MODIFY_DEFENSE` is part of the `Effect` union but is **not
  consumed anywhere in the engine** — defense math reads only
  raw `abilities[defenseAbility]`. Effectively dead.
- Condition-derived advantage/disadvantage on attacks is honored
  (scope `"attacks"` or `"all"`).
- Resistance / vulnerability uses condition effects of type
  `RESISTANCE` / `VULNERABILITY` filtered by `damageType`.

### 6.5 Combat lifecycle (tool layer)

- **Canonical source:**
  `packages/tools/src/combat/start-combat.ts`,
  `roll-initiative.ts`, `next-turn.ts`, `end-combat.ts`
- **Current behavior:**
  - `start_combat` may receive inline enemy definitions; creates
    them with `threat: "standard"` and weapons parsed from
    `"Name (damage)"` strings, hard-coding ability `STR` for
    every parsed enemy attack.
  - `roll_initiative` mutates `combat.turnOrder` to sorted
    initiative result. Sets round=1, turnIndex=0.
  - State is on `SessionState.combat` (`{active, round,
turnOrder, currentTurnId, turnIndex}`).
- **Gaps:** No documented "round economy" (actions per turn,
  bonus action, reaction). No movement / range / cover rules.

### 6.6 Health and Wounds (#786)

- **Canonical source:**
  `packages/engine/src/resolution/health.ts` (`applyHealthDamage`,
  `applyWounds`, `rollWound`), `packages/tools/src/health/suffer-damage.ts`
  (the one damage path for `attack`, `damage_character`, `apply_damage`
  and `resist_consequence`)
- **Current behavior:** `mechanics.health.model` is `"hp"` (default:
  HP floors at 0) or `"health_wounds"`: damage reaching 0 Health deals a
  Wound (rolled on `woundTables[damageType]` with the session RNG),
  resets Health to max and carries the excess; Wounds stop at max,
  where Health is 0 and a death save is due. `wounds` on
  `damage_character` / `apply_damage` deals Wounds directly;
  `heal_character` treats them. `Weapon.damageType` picks resistance
  and the wound table.
- **Extensibility:** ✓ via `MechanicsConfig.health`.
- **Guards:** `validateRulesConfig` rejects wound tables with gaps,
  overlaps or bad dice, a `defaultDamageType` without a table and a
  `deathSaveTestId` that isn't a custom test. A type without a table
  uses the default type's; a weapon property naming a table types an
  equipment string ("Revolver (2d10, gunshot)"). At max Wounds Health
  is 0, and `heal_character` restores Health only once a Wound is
  treated.
- **Gaps:** The death save isn't rolled automatically (M6, #785).
  Wound-table rows carry text and a death-save flag, not applied
  effects. The web frame's party HUD shows Health, not Wounds (M1d).

---

## Chapter 7 — Conditions

### 7.1 Condition shape

- **Canonical source:**
  `packages/types/src/game/conditions.ts:11-20`
- **Current behavior:**
  ```
  Condition {
    id, name, description,
    duration: number | "permanent" | "until_rest",
    effects: Effect[],
    stackable: boolean,
    expiresAtGameTime?: GameTime
  }
  ```
- **Effect union (14 types)** at `conditions.ts:30-49`:
  `MODIFY_ABILITY, MODIFY_SKILL, MODIFY_HP, MODIFY_DEFENSE,
ADD_CONDITION, REMOVE_CONDITION, SET_FLAG, DEAL_DAMAGE,
HEAL, NARRATIVE, GRANT_ADVANTAGE, GRANT_DISADVANTAGE,
RESISTANCE, VULNERABILITY`.
- **Effects consumed by engine today:**
  - `MODIFY_ABILITY` — yes (test mods, if `ability` matches).
  - `MODIFY_SKILL` (`skillId === "combat"`) — yes (attack mods).
  - `GRANT_ADVANTAGE` / `GRANT_DISADVANTAGE` — yes (scope-matched).
  - `RESISTANCE` / `VULNERABILITY` — yes (damageType-matched).
  - All others (`MODIFY_HP, MODIFY_DEFENSE, ADD_CONDITION,
REMOVE_CONDITION, SET_FLAG, DEAL_DAMAGE, HEAL, NARRATIVE`) —
    **not consumed**. They exist in the type union and the
    discriminated zod schema (`worlds/src/schema/rules.ts:293`)
    but no engine code branches on them. They serve as
    intent-carriers for the agent / tools to act on.

### 7.2 COMMON_CONDITIONS catalog

- **Canonical source:**
  `packages/types/src/game/conditions.ts:56-147`
- **Catalog:** `WOUNDED, STUNNED, FRIGHTENED, INSPIRED, BLESSED,
CURSED, HIDDEN, FIRE_RESISTANT, FIRE_VULNERABLE, PRONE`.
  Hard-coded as a `const` map; not exported via
  `WorldRulesConfig`. World packs supply their own conditions
  via `WorldContentPack.conditions` (different shape — see Drift
  item 5).
- **Extensibility:** ❌ for the catalog itself (baked into types).
  ✓ for additional world conditions (but with the schema
  mismatch).

### 7.3 Stacking

- **Canonical source:**
  `packages/engine/src/conditions/stacking.ts`
- **Current behavior:**
  - `addCondition`: if a non-stackable condition with the same
    `id` is already active, refuse to add (returns `added:
false`); if `stackable: true`, append regardless.
  - `removeCondition`: removes the first matching `id`.
  - `removeAllConditionsById`: removes every instance.
  - `tickConditionDurations`: decrement numeric durations,
    return expired list. `permanent` and `until_rest` skipped.
  - `clearRestConditions`: removes all `until_rest` conditions
    (called by rest flow).
- **Gaps:** No stacking-rule semantics for "stacks of N up to a
  cap" — `stackable: true` means unbounded.

### 7.4 Time-based expiration

- **Canonical source:**
  `packages/engine/src/conditions/stacking.ts:148-166`
- **Current behavior:** If
  `condition.expiresAtGameTime` is set,
  `compareGameTime(currentTime, expiresAtGameTime) >= 0`
  marks expired. Round-based numeric durations expire only via
  explicit `tickConditionDurations()` calls.
- **Tool integration:** `advance_time`
  (`packages/tools/src/time/advance-time.ts:158-193`) walks
  every character + enemy, drops conditions whose
  `expiresAtGameTime` has passed, and returns them in
  `expiredConditions`.

---

## Chapter 8 — Equipment & Gear

### 8.1 Two inventory modes (narrative vs itemized)

- **Canonical source:**
  `packages/types/src/game/inventory.ts:25-98`
- **Current behavior:** `CharacterInventory.mode = "narrative" |
"itemized"`.
  - Narrative: free-text strings (`weapons[]: string`,
    `armor: string|null`, optional `armorValue`).
  - Itemized: full `Item` objects, `EquipmentLoadout` mapping
    8 slots to item ids, gold, weight tracking.
  - Legacy `Character.equipment` still exists in parallel; new
    `inventory` field, when present, takes precedence.
- **Equipment slots** (8):
  `mainHand, offHand, head, body, hands, feet, accessory1,
accessory2`.
- **Drift:** Combat reads `Character.equipment.armor`, the legacy
  field, _not_ `Character.inventory.equipped`. Itemized armor's
  `armorValue` is not piped back to the combat resolver.

### 8.2 Weapon parsing

- **Canonical source:**
  `packages/engine/src/equipment/parser.ts:61-132`
- **Current behavior:** `parseWeaponString("Name (props)")` →
  extract dice from first prop matching `\d*d\d+(?:[+-]\d+)?`,
  detect ability via keyword (`str/agi/wit/con` + aliases),
  detect ranged via keyword (`ranged/thrown/bow/crossbow/sling`),
  fall back to STR for melee or AGI for ranged.
- **Drift:** Hard-coded English/fantasy keyword sets (Drift
  item 9).
- **Extensibility:** ❌.

### 8.3 Item rarity, types, modifiers

- **Canonical source:**
  `packages/types/src/game/items.ts:10-227`
- **Current behavior:**
  - `ItemRarity = common | uncommon | rare | epic | legendary`.
  - `ItemType = weapon | armor | consumable | key | quest | misc
| material | accessory`.
  - `ItemStatModifier = { stat, value, type: flat|percent }`.
  - Damage types: `physical | fire | ice | lightning | poison
| holy | dark`.
  - `Inventory.maxSlots` default 20; `gold` default 0.
- **Drift:** None internal; but as noted in §6.3, none of the
  itemized stat modifiers, damage types, or weapon categories
  are read by the combat engine. The itemized model is a
  display-layer model today.
- **Extensibility:** ❌ — rarity, types, and damage-type enums are
  TS literals.

### 8.4 Encumbrance

- **Canonical source:**
  `packages/types/src/game/inventory.ts:240-265`
- **Current behavior:** Optional `weight: { current, max }`;
  status thresholds `light ≤ 0.33`, `normal ≤ 0.66`, `heavy ≤
1.0`, else `overloaded`. **Not enforced mechanically** (no
  movement/check penalty hook).
- **Extensibility:** ❌.

---

## Chapter 9 — Time, Clocks & Deadlines

### 9.1 Game time model

- **Canonical source:**
  `packages/types/src/game/state.ts:23-138` (auth, but with
  `(day-1)*` math),
  `packages/engine/src/time/expiration.ts` (parallel impl
  with `day*` math)
- **Current behavior:**
  - `GameTime = { day, hour, minute }`.
  - `createInitialGameTime()` = `{ day: 1, hour: 6, minute: 0 }`.
  - `advanceGameTime(time, minutes)` rolls hour/day correctly.
  - Helpers in two places (Drift item 1).

### 9.2 Deadlines

- **Canonical source:**
  `packages/types/src/game/state.ts:32-42` (type),
  `packages/engine/src/time/expiration.ts:78-100` (helpers),
  `packages/tools/src/time/add-deadline.ts`,
  `advance-time.ts:117-153` (firing)
- **Current behavior:** `Deadline = { id, name, description,
expiresAt, onExpireFlag?, warnOnApproach }`. `advance_time`
  fires expired deadlines (sets the flag, removes from list)
  and reports any deadline within 60 minutes if
  `warnOnApproach`.

### 9.3 Situation clocks

- **Canonical source:** `ActiveClock` type (in
  `@mythxengine/types`),
  `packages/tools/src/clocks/start-situation-clock.ts`,
  `tick-clock.ts`, `auto-tick.ts`
- **Current behavior:**
  - Clocks are defined on world-pack `situations[].clock`
    with named stages, each carrying `consequences:
{ setFlags?, removeFlags?, narrative? }`.
  - `start_situation_clock` instantiates an `ActiveClock`
    on `SessionState.activeClocks` with `currentStage = 0`,
    timestamp, `paused: false`.
  - `tick_clock` advances stage by 1, applies stage
    consequences (set/remove flags), emits a
    `clock_ticked` event.
  - At the final stage, the clock is removed and a "doom"
    event fires.
- **Auto-tick on partial/failure**: `roll_test` and `attack`
  accept `autoTickClockIds[]`; if outcome triggers
  `outcomeShouldTickClock` (= partial-or-worse), each named
  clock advances one stage.
  (`packages/tools/src/clocks/auto-tick.ts`.)
- **Drift:** None internal — but clock stages are not
  modelled in the rules-config schema (they live in
  world-content), so a "what is a clock?" definition is split
  across the situations schema and runtime tool.

---

## Chapter 10 — GM Moves & Consequences

### 10.1 The move catalog

- **Canonical source:**
  `packages/types/src/game/gm-moves.ts:33-43`
- **Catalog (10 moves):**
  `reveal_unwelcome_truth, show_signs_of_doom, offer_hard_bargain,
tick_clock, separate_party, put_someone_in_spot, use_their_flaw,
drain_resources, turn_move_against_them, inflict_harm`.
- **Descriptions** at `gm-moves.ts:48-60`.

### 10.2 Move matrix (Position × Outcome)

- **Canonical source:** `gm-moves.ts:69-88` (`GM_MOVE_MATRIX`)
- **Current behavior:** Dense table; only `partial`,
  `failure`, `critical_failure` outcomes have entries (success
  outcomes never trigger moves).
  - `controlled.partial → drain_resources, reveal_unwelcome_truth`
  - `controlled.failure → show_signs_of_doom, offer_hard_bargain`
  - `controlled.critical_failure → tick_clock, separate_party`
  - `risky.partial → inflict_harm, drain_resources, offer_hard_bargain`
  - `risky.failure → inflict_harm, put_someone_in_spot, tick_clock`
  - `risky.critical_failure → inflict_harm, use_their_flaw, separate_party`
  - `desperate.partial → inflict_harm, tick_clock`
  - `desperate.failure → inflict_harm, use_their_flaw, show_signs_of_doom`
  - `desperate.critical_failure → inflict_harm, turn_move_against_them, tick_clock`
- **Narrative guidance** templates at `gm-moves.ts:117-143`.

### 10.3 Consequence-guidance composition

- **Canonical source:**
  `packages/tools/src/dice/roll-test.ts:222-246`,
  `combat/attack.ts:247-268`
- **Current behavior:** Tool layer composes a one-line
  `consequenceGuidance` from `outcomeDesc` + `position` +
  first two suggested moves. This is duplicated between the
  two tools.
- **Drift:** Yes (Drift item 7).
- **Extensibility:** ❌.

---

## Chapter 11 — World-Specific Overrides

What `WorldRulesConfig`
(`packages/worlds/src/schema/rules.ts:395-402`) actually lets a
world tune today, mapped to whether the engine respects it:

| Knob                                                                                                                                              | Where defined           | Engine respects                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| `abilities.replace / add / override`                                                                                                              | `rules/abilities.ts`    | ✓ via `ResolvedRules.abilityMap` (custom-test resolver, defense calc); `initiative` now honors it (Ch.6.1) |
| `difficulties.replace / add`                                                                                                                      | `rules/difficulties.ts` | ✓ — `roll_test` resolves via `difficultyMap` (Ch.4.1)                                                      |
| `mechanics.defense.base / ability`                                                                                                                | `rules/mechanics.ts`    | ✓ (`formula` was removed as it was never honored)                                                          |
| `mechanics.damage.addAbility / subtractArmor / minimumDamage / grazeMultiplier`                                                                   | same                    | ✓ (in `calculateDamage` and combat resolver)                                                               |
| `mechanics.criticals.successOn / failureOn / damageMultiplier / autoSuccess / autoFailure / doubles / conditionalOn / alwaysFail / alwaysSucceed` | same                    | ✓ — percentile criticals land too (#782): doubles take the kind of the roll, bands override the margin     |
| `mechanics.rollUnder.enabled / dice / zeroBased`                                                                                                  | same                    | ✓ — `roll_test`, `attack` and `rollInitiative` all roll the world's die under the target (#781, #788)      |
| `mechanics.resistanceMultiplier / vulnerabilityMultiplier`                                                                                        | same                    | ✓ (combat damage path)                                                                                     |
| `mechanics.outcomeThresholds.criticalSuccess / success / partial`                                                                                 | same                    | ✓ — schema also enforces `criticalSuccess >= success >= partial`                                           |
| `mechanics.stressConfig.model / gainOnFailure / startingStress / startingMinimum / overflow` + the currency knobs above                           | same                    | ✓ — `model: "penalty"` gains stress on a failed roll and reduces an ability on overflow (#784)             |
| `mechanics.equipmentParsing.rangedKeywords / abilityKeywords / defaultMeleeAbility / defaultRangedAbility / defaultDamage`                        | same                    | ✓ — `attack` and `start_combat` thread these through `parseWeapons`                                        |
| `mechanics.combat.attack / defense / initiative / defenseAbility / initiativeAbility`                                                             | same                    | ✓ — attacks as checks, defense none/target/opposed, initiative by check (#788)                             |
| `mechanics.damage.armorBreaks`                                                                                                                    | same                    | ✓ — a hit meeting the armor value breaks it; the item is marked broken, `repair_item` restores it (#787)   |
| `mechanics.health.model / maxWounds / woundDice / woundTables / defaultDamageType / deathSaveTestId`                                              | same                    | ✓ — Health, then a Wound off the type's table, then a death save (#786)                                    |
| `mechanics.fitd.positionEffect / gmMoves / stressSpends / clockAutoTick`                                                                          | same                    | ✓ — each turns its part of the Forged-in-the-Dark layer off per world (#789)                               |
| `customTests.tests[]`                                                                                                                             | `rules/custom-tests.ts` | ✓ manual; `critical_failure` fires from `roll_test` and `attack` (#785). `thresholdTrigger` is still inert |

**Not in `WorldRulesConfig` today (deferred — would change the type
system significantly):**

- Position labels (controlled/risky/desperate are baked in as a string-literal union)
- Effect-level labels (limited/standard/great are baked in similarly)
- GM move catalog and matrix (entirely fixed in `types/game/gm-moves.ts`)
- Common condition catalog (`COMMON_CONDITIONS`)
- Trauma name pool
- Itemized inventory rarity, type, damage-type, slot enums
- Encumbrance thresholds
- Custom-test triggers other than `critical_failure` (`thresholdTrigger`, cooldowns and retry semantics are declared but have no runtime)

---

## Chapter 12 — Runtime GM Support (workflow layer)

These are _tools_ that don't introduce new mechanics — they
operate on session state and produce narrative guidance. They
should appear in the rulebook as one chapter ("How the GM and
agent get help at runtime") but **should not** be modeled as
overrideable rules.

| Domain                                  | Tools dir                   | Role                                                                           |
| --------------------------------------- | --------------------------- | ------------------------------------------------------------------------------ |
| Leads / clues (Three Clue Rule support) | `tools/src/leads/`          | Workflow — query/reveal/search lead state                                      |
| Portable clues                          | `tools/src/portable-clues/` | Workflow — flexible revelation packaging                                       |
| NPC relationships                       | `tools/src/relationships/`  | Workflow — attitude + knowledge tracking; emits events but no engine mechanics |
| GM guidance                             | `tools/src/gm-guidance/`    | Workflow — context-aware advice (5 modes: stuck/resolution/pacing/tone/npc)    |
| Scene framing                           | `tools/src/scene-framing/`  | Workflow — pacing analysis, scene cuts, scene framing                          |
| Encounter generation                    | `tools/src/encounters/`     | Workflow — pulls from world pack, no engine mechanics                          |
| Investigation board                     | `tools/src/investigation/`  | Workflow — evidence/hypothesis/null-result tracking                            |
| Engagement hooks                        | `tools/src/engagement/`     | Workflow — personalization, treasurification, mystification                    |

---

## Schema Implications (for the upcoming `rulebook` schema)

Things the rulebook schema will need to model, derived from
the chapter structure above:

- **Chapter → Section → Entry hierarchy** with stable ids (so
  in-app navigation can deep-link to e.g. `5.2 Push Roll`).
- **Ordered sections** within a chapter; ordered entries within
  a section. (Mirror `WorldContentPack`'s `z.record` shape but
  with explicit ordering metadata, since Object iteration order
  is not a contract.)
- **Cross-references** between entries (e.g. `2.1 Outcome tiers`
  is referenced from `4.1 Standard test` and `6.2 Attack`).
  Either a typed `xref: string[]` (entry-id list) or rich-text
  with link tokens.
- **Per-entry `canonicalSource` field** — file paths + optional
  line numbers — to keep the rulebook honest as code drifts.
  (Could be an array; some entries have multiple.)
- **Per-entry `extensibility` discriminated union:**
  `{ kind: "fixed" }` | `{ kind: "world-overridable", configPath:
string, fullySupported: boolean }` — `configPath` is a dotted
  path into `WorldRulesConfig` (e.g.
  `mechanics.criticals.damageMultiplier`). `fullySupported: false`
  flags the partial-support cases (e.g. roll-under, advantage
  methods).
- **Per-entry `numbers` block** — list of magic numbers /
  defaults the entry depends on, each with a name and source
  citation, so the rulebook can render a "Defaults" sidebar
  consistently. Example: `5.1` lists `maxStress=9` from
  `BASE_STRESS.maxStress`.
- **Tags** (e.g. `combat`, `meta-currency`, `time`,
  `gm-support`) for filtering and search.
- **A `kind` discriminator at the entry level**:
  `mechanic | catalog | workflow | concept` — concept entries
  (Position, Effect Level) are explanatory; mechanic entries
  have a deterministic procedure; catalog entries are lists
  (conditions, GM moves, traumas, item rarities); workflow
  entries are GM-support tools.
- **A "world override hint" field** for catalog entries —
  whether the catalog itself is overridable by a world pack
  (today: GM moves no, conditions partial/different schema,
  traumas no, difficulties yes-but-unused).
- **Validation** that rulebook entries claiming
  `world-overridable` actually point to a real
  `WorldRulesConfig` path — this would catch future drift
  automatically.
- **Rendering metadata** (optional) — code blocks (for formulas),
  tables (for matrices like position × outcome), and glossary
  links — so the in-app book renderer doesn't have to guess.

When we later edit a rule, we want exactly one place to edit:
the rulebook entry. The schema should make it possible (and
ideally enforce) that every rule the engine implements has a
one-to-one mapping to a rulebook entry, and vice versa. That
makes the audit's drift items 1-10 above the _first_ migration
batch.

---

## Additional consolidations (beyond the 10 drift items)

Resolved alongside the drift items on `consolidate/rulebook-prep`:

- **Roll-under comparator (Ch. 1.3 / Ch. 11).** `resolveTest` now
  flips its margin (`difficulty - total`) when `rollUnder.enabled`,
  so `roll_test` produces correct outcomes in d100 systems and
  matches the comparator already used in `resolveCustomTest`.
  _Correction (#781): that flip still added the modifiers to the die
  and compared against a fixed difficulty, so bonuses made success
  harder. `resolveTest` now uses ability + skill + modifiers as the
  target._
- **Dead `MechanicsConfig` options pruned (Ch. 4.3 / Ch. 11).**
  Removed `defense.formula`, `advantage.advantageMethod`,
  `advantage.bonusAmount`, `rollUnder.criticalSuccessRange`, and
  `rollUnder.criticalFailureRange` — all declared but never
  consumed. Worlds-schema and the prompt builder were updated to
  match. `criticals.successOn` / `failureOn` already cover the
  range case for both roll-over and roll-under systems.
- **Dead `Effect` types pruned (Ch. 7.1).** Removed
  `MODIFY_HP`, `MODIFY_DEFENSE`, `ADD_CONDITION`,
  `REMOVE_CONDITION`, `SET_FLAG`, `DEAL_DAMAGE`, `HEAL`, and
  `NARRATIVE` from the `Effect` union and the worlds-schema
  `EffectSchema`. None had an engine consumer; the
  `add_combat_condition` tool's input schema was the only other
  surface and was updated.
- **`take-rest` honors world rules (Ch. 5.5).** Stress recovery
  now reads from `MechanicsConfig.stressConfig` via the engine's
  `recoverStress`; the inline rest-config table in the tool keeps
  HP-percent and duration (tool-domain policy) but no longer
  duplicates stress amounts. Time advancement uses
  `advanceGameTime` instead of inline math.
- **`roll_test` honors world difficulties (Ch. 4.1 / Ch. 11).**
  Difficulty is resolved from `ResolvedRules.difficultyMap`
  first, falling back to the hard-coded `DIFFICULTY` enum only
  when the world hasn't defined the requested level. World packs
  using `difficulties.replace` / `add` now actually take effect
  on `roll_test`.
- **`StressConfig` schemas added to worlds-schema.**
  `OutcomeThresholdsConfigSchema`, `StressConfigSchema`, and
  `EquipmentParsingConfigSchema` were missing from
  `worlds/src/schema/rules.ts → MechanicsConfigSchema`, so worlds
  could not actually override these knobs even though they were
  in `types/rules/mechanics.ts`. Now aligned.

## Verified post-consolidation

- `pnpm --filter @mythxengine/types test` — 36 / 36 ✓
- `pnpm --filter @mythxengine/engine test` — 212 / 212 ✓
- `pnpm --filter @mythxengine/tools test` — 202 / 202 ✓
- `pnpm --filter @mythxengine/storage test` — 206 / 206 ✓
- `pnpm --filter @mythxengine/mcp-server test` — 6 / 6 ✓
- `tsc --noEmit` clean across `types`, `engine`, `tools`,
  `worlds`, `mcp-server`, `storage`. The `agents` package is
  intentionally skipped from typecheck (per CLAUDE.md, due to
  LangChain OOM); pre-existing errors in `apps/web` are
  unrelated to this consolidation.
