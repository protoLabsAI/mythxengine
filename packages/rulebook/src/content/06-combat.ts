/**
 * Chapter 6 — Combat
 *
 * Initiative, attack resolution, damage calculation, condition
 * interactions in combat, and the tool-layer combat lifecycle. Combat
 * is mostly the test resolver with a different target (defense
 * instead of difficulty) plus the damage step.
 */

import type { Chapter } from "../schema/index.js";

export const combatChapter: Chapter = {
  id: "combat",
  number: 6,
  title: "Combat",
  summary:
    "Initiative orders the round; attacks are tests against a defense target; damage applies after the outcome lands. Conditions feed into all three stages — the rest is the same five-tier outcome ladder.",
  sections: [
    {
      id: "round",
      title: "The combat round",
      summary: "Initiative and attack resolution.",
      entries: [
        {
          id: "6.1-initiative",
          title: "Initiative",
          kind: "mechanic",
          audience: "both",
          tags: ["combat", "dice"],
          summary:
            "Each combatant rolls `d20 + initiative ability`; sort descending, ties broken by raw ability score. The world's resolved abilities decide which one is the initiative ability via the `usage.initiative` flag (default `AGI`).",
          body: [
            {
              kind: "prose",
              text: "Initiative is rolled once at the start of combat. The resolver walks the world's resolved abilities and picks the first one whose `usage.initiative` flag is `true`; if none is flagged, it falls back to `AGI`. Ties break on raw ability score — characters who tied on the roll resolve in the order their initiative ability ranks them.",
            },
            {
              kind: "formula",
              name: "Initiative total",
              expression: "total = d20 + abilities[initiativeAbility]",
            },
            {
              kind: "callout",
              tone: "info",
              title: "World override",
              text: "Worlds with custom ability sets can flag a different ability for initiative — e.g. a sci-fi world where `SPD` drives reaction time. The flag lives on the ability definition, not in `mechanics`, because it's an ability-set concern.",
            },
            {
              kind: "callout",
              tone: "warning",
              title: "No surprise / ambush rules",
              text: "There is no built-in surprise round or group-initiative model. Surprise narratively translates to a free action before initiative, or to a `desperate` position on the first round — the GM owns the framing.",
            },
            {
              kind: "prose",
              text: 'A world can make initiative a check instead (`mechanics.combat.initiative: "check"`). Each character then tests the initiative ability — `mechanics.combat.initiativeAbility`, or the `usage.initiative` ability — and those who pass act before the enemies while those who fail act after. The enemies keep their own order between them, so turn order falls out of the checks rather than a separate roll.',
            },
          ],
          numbers: [
            { name: "Initiative die", value: "d20", source: "engine/resolution/initiative" },
            { name: "Default initiative ability", value: "AGI", source: "BASE_ABILITIES.AGI" },
          ],
          canonicalSource: [
            { file: "packages/engine/src/resolution/initiative.ts" },
            { file: "packages/engine/src/rules/context.ts" },
            { file: "packages/types/src/rules/abilities.ts" },
          ],
          extensibility: {
            kind: "world-overridable",
            configPath: "abilityMap",
            fullySupported: true,
            notes:
              "Initiative ability is selected by the `usage.initiative` flag on each resolved ability definition.",
          },
          xref: ["4.3-advantage", "6.2-attack-resolution"],
        },
        {
          id: "6.2-attack-resolution",
          title: "Attack resolution",
          kind: "mechanic",
          audience: "both",
          surfaceInQuickStart: true,
          tags: ["combat", "dice"],
          summary:
            "An attack is a test against a defense target. Roll `d20 + ability + skillBonus + mods`, compare to `defense.base + defender.abilities[defense.ability]`, then apply [damage](6.3-damage) keyed on the [outcome tier](2.1-outcome-tiers).",
          body: [
            {
              kind: "prose",
              text: "Attack resolution mirrors the [standard test](4.1-standard-test) — same advantage handling, same modifier sum, same outcome ladder — but compares against a defense target instead of a difficulty.",
            },
            {
              kind: "prose",
              text: "A world can make the attack an ordinary check instead (`mechanics.combat.attack: \"check\"`). It then rolls the world's test die in the world's direction — roll-under included ([4.2](4.2-roll-under)) — against the weapon ability's target, and carries that die's critical rules, doubles and always-ranges included ([2.2](2.2-criticals)). A critical is a fact about the roll either way: `outcomeThresholds.criticalSuccess` names the outcome **tier** a wide margin reaches, and does not multiply damage. A d20 attack carries only the explicit critical numbers, because the percentile rules belong to a die it isn't rolling. Where stress is a penalty, a failed attack check adds stress exactly as a failed test does ([5.7](5.7-stress-as-penalty)).",
            },
            {
              kind: "prose",
              text: '`mechanics.combat.defense` says what the check is measured against. `"target"` keeps the defense target below. `"none"` lets the attack check alone decide — the defender\'s numbers live in the fiction rather than in a target — and is what a roll-under world normally uses, since there the target comes from the attacker (`validateRulesConfig` refuses `"target"` with attack checks in a roll-under world). `"opposed"` has the defender test `combat.defenseAbility` too: the attacker lands only by succeeding with the better margin, so a defender who also succeeds turns a hit into a miss, and one who fails can\'t rescue an attack that already missed. **A tie goes to the attacker** — the defender has to beat the margin, not match it. The defender\'s roll is a plain check of the ability: the defender\'s own advantage and disadvantage don\'t apply to it. The attack reports its `target`, its `margin`, and the defender\'s roll when opposed.',
            },
            {
              kind: "formula",
              name: "Defense target",
              expression:
                "defenseTarget = mechanics.defense.base + defender.abilities[defense.ability]",
              variables: {
                "mechanics.defense.base": "default 10",
                "defense.ability": "default AGI",
              },
            },
            {
              kind: "formula",
              name: "Attack margin",
              expression:
                "margin = (natural + abilityMod + combatSkillBonus + conditionMods + otherMods) − defenseTarget",
            },
            {
              kind: "table",
              caption: "Outcome → damage mapping",
              headers: ["Outcome", "Hit?", "Damage applied"],
              rows: [
                [
                  "`critical_success`",
                  "yes",
                  "Full damage × `criticals.damageMultiplier` (default 2×)",
                ],
                ["`success`", "yes", "Full damage"],
                [
                  "`partial`",
                  "graze (`hit: false`, legacy)",
                  "`floor(baseDamage × grazeMultiplier)` (default 50%)",
                ],
                ["`failure`", "no", "0"],
                ["`critical_failure`", "no", "0"],
              ],
            },
            {
              kind: "callout",
              tone: "info",
              title: "Resistance and vulnerability",
              text: "Damage type (default `physical`) is matched against active conditions of type `RESISTANCE` and `VULNERABILITY`. Matching pairs cancel; one without the other applies the world's `resistanceMultiplier` (0.5) or `vulnerabilityMultiplier` (2.0) before reaching the defender.",
            },
            {
              kind: "callout",
              tone: "warning",
              title: "`hit: false` on partial is legacy",
              text: "`AttackResult.hit` reports `false` on a partial outcome even though graze damage applies. Branch on `outcome` instead — `partial` means the strike landed but cost something.",
            },
          ],
          examples: [
            {
              title: "A partial sword strike",
              scenario:
                "Attacker rolls 11 + STR (+2) + combat (+1) = 14 against defense 16 (10 base + AGI 6). Margin −2 → partial.",
              expectedOutputs: {
                outcome: "partial",
                "hit (legacy)": false,
                "graze damage": "floor(weaponDamage × 0.5)",
              },
            },
          ],
          numbers: [
            { name: "Default defense base", value: 10, source: "BASE_DEFENSE.base" },
            { name: "Default defense ability", value: "AGI", source: "BASE_DEFENSE.ability" },
            {
              name: "Graze damage multiplier",
              value: 0.5,
              source: "BASE_DAMAGE.grazeMultiplier",
            },
            {
              name: "Resistance multiplier",
              value: 0.5,
              source: "ResolvedMechanics.resistanceMultiplier",
            },
            {
              name: "Vulnerability multiplier",
              value: 2,
              source: "ResolvedMechanics.vulnerabilityMultiplier",
            },
          ],
          canonicalSource: [
            { file: "packages/engine/src/resolution/combat.ts" },
            { file: "packages/tools/src/combat/attack.ts" },
          ],
          extensibility: {
            kind: "world-overridable",
            configPath: "mechanics.defense",
            fullySupported: true,
          },
          xref: [
            "2.1-outcome-tiers",
            "2.2-criticals",
            "2.3-margin-math",
            "4.3-advantage",
            "6.3-damage",
            "6.4-conditions-in-combat",
          ],
        },
      ],
    },
    {
      id: "damage",
      title: "Damage",
      summary: "How a successful hit translates into HP loss.",
      entries: [
        {
          id: "6.3-damage",
          title: "Damage calculation",
          kind: "mechanic",
          audience: "both",
          tags: ["combat"],
          summary:
            "`damage = max(minimumDamage, rollDice(weapon.damage) + ability − damageReduction − armor)`, with each addend toggleable via `mechanics.damage`. Armor is sourced in a fixed precedence: an enemy's own `armor`, then the armor a character wears (equipped, unbroken items), then the legacy equipment fields. A world can make armor a threshold that breaks instead (`armorBreaks`).",
          body: [
            {
              kind: "formula",
              name: "Damage",
              expression:
                "damage = max(minimumDamage, rollDice(weapon.damage) + (addAbility ? abilityMod : 0) − damageReduction − (subtractArmor ? armor : 0))",
              variables: {
                "weapon.damage": "the weapon's damage expression (e.g. `1d8`)",
                abilityMod: "the attacker's relevant ability score",
                damageReduction:
                  "the defender's `damageReduction` (default 0), taken off every hit first and never below 0. Nothing sets it yet: pack and tool inputs come with the ability-set work (#780). An armor item's `armorValue` in a world pack is that armor's threshold, not this.",
                armor: "the defender's armor value (see precedence below)",
                addAbility: "default true",
                subtractArmor: "default true",
                minimumDamage: "default 0",
              },
            },
            {
              kind: "table",
              caption: "Armor source precedence",
              headers: ["Order", "Source", "Notes"],
              rows: [
                ["1", "`defender.armor`", "Numeric — used by Enemy and modern Character shape"],
                ["2", "`Character.equipment.armorValue`", "Numeric on the legacy equipment object"],
                [
                  "3",
                  "Parse `+(\\d+)` from `Character.equipment.armor` string",
                  'e.g. `"chain mail +3"` → 3',
                ],
                ["4", "0", "Fall-through default"],
              ],
            },
            {
              kind: "callout",
              tone: "warning",
              title: "Itemized armor is not piped through",
              text: "Combat reads `Character.equipment.armor` (the legacy field), **not** `Character.inventory.equipped`. If a character has armor in their itemized inventory but nothing in legacy equipment, the combat resolver will see armor 0. See [equipment modes](8.1-inventory-modes).",
            },
            {
              kind: "callout",
              tone: "info",
              title: "Worlds can make armor break",
              text: "With `mechanics.damage.armorBreaks: true`, armor is a threshold rather than a subtraction, and `subtractArmor` no longer applies. After damage reduction, a hit below the armor value is ignored entirely (no `minimumDamage`). A hit at or above it destroys the armor, and the damage beyond the armor goes through, at least `minimumDamage`. A weapon with an `AA` or `anti-armor` property ignores armor and destroys it, also dealing at least `minimumDamage`. A graze meets the threshold too: the graze is taken from the damage before armor, and under the armor it does nothing while at or above it breaks the armor like any other hit. Crits multiply after the armor step. When armor breaks, the `attack` tool marks the character's worn armor broken — it keeps its name and value, and `repair_item` mends it — and for a character without itemized armor it zeroes the legacy armor values and marks the armor `(destroyed)`. Either way the summary gains `(armor destroyed)` and the state delta reports `armor_destroyed`.",
            },
            {
              kind: "callout",
              tone: "info",
              title: "Critical hit interaction",
              text: "Critical-hit multiplication happens *before* resistance / vulnerability multiplication and *before* armor subtraction is reapplied — armor is subtracted once, on the raw damage roll, not after the crit multiplier.",
            },
          ],
          numbers: [
            { name: "Add ability default", value: true, source: "BASE_DAMAGE.addAbility" },
            { name: "Subtract armor default", value: true, source: "BASE_DAMAGE.subtractArmor" },
            { name: "Armor breaks default", value: false, source: "BASE_DAMAGE.armorBreaks" },
            { name: "Minimum damage", value: 0, source: "BASE_DAMAGE.minimumDamage" },
          ],
          canonicalSource: [
            { file: "packages/engine/src/resolution/damage.ts" },
            { file: "packages/engine/src/resolution/combat.ts" },
          ],
          extensibility: {
            kind: "world-overridable",
            configPath: "mechanics.damage",
            fullySupported: true,
          },
          xref: [
            "6.2-attack-resolution",
            "6.6-health-wounds",
            "8.1-inventory-modes",
            "8.2-weapon-parsing",
          ],
        },
        {
          id: "6.6-health-wounds",
          title: "Health and Wounds",
          kind: "mechanic",
          audience: "both",
          tags: ["combat"],
          summary:
            'By default damage comes off HP, which stops at 0. With `mechanics.health.model: "health_wounds"`, damage that reaches 0 Health deals a Wound, rolled on the wound table for the damage type; Health resets to its max and the excess carries over. At max Wounds a death save is due.',
          body: [
            {
              kind: "prose",
              text: "In a Health and Wounds world, `hp` is Health. Each time damage reaches the target's Health it takes a Wound, Health resets to its max and the rest of the damage carries on, so one big hit can deal several Wounds. Wounds stop at the target's max (`wounds.max`, from `maxWounds` unless a character or enemy sets its own). There Health is 0, the target is down, and a death save is due. Some harm skips Health: `damage_character` and `apply_damage` take `wounds` to deal Wounds directly, and `heal_character` takes `wounds` to treat them. A character at max Wounds gets Health back only once a Wound is treated: rest and healing items restore none until then. `resist_consequence` can't refund damage that may already have dealt a Wound, so resist before the damage lands. `validateRulesConfig` rejects a wound table whose rows leave a gap or overlap across its dice.",
            },
            {
              kind: "table",
              caption: "Health settings (mechanics.health)",
              headers: ["Setting", "Default", "Effect"],
              rows: [
                ["`model`", '`"hp"`', '`"health_wounds"` turns on everything below'],
                ["`maxWounds`", "2", "Max Wounds for a new character or enemy"],
                ["`woundDice`", '`"1d10"`', "Dice for a wound table that doesn't set its own"],
                [
                  "`woundTables`",
                  "none",
                  "Tables keyed by damage type: `{ dice?, entries: [{ min, max, result, deathSave? }] }`",
                ],
                ["`defaultDamageType`", "none", "The table for damage without a type"],
                ["`deathSaveTestId`", "none", "The custom test the GM runs for a death save"],
              ],
            },
            {
              kind: "callout",
              tone: "info",
              title: "Damage types",
              text: 'A weapon\'s `damageType` (or `attack`\'s `damageType` input, which overrides it) picks both resistance/vulnerability and the wound table; an equipment string can carry it as a property naming a table ("Revolver (2d10, gunshot)"). Types match in any case, and a type without a table uses `defaultDamageType`\'s. Each Wound is rolled on the session RNG and reported with its roll and result; a row with `deathSave: true` also calls for a death save. The tools report `woundsTaken`, `wounds`, `deathSaveRequired`, and the world\'s `deathSaveTestId` when one is due, and summaries end with a note like "(1 wound)" or "(2 wounds, death save)". The death save itself is the GM\'s call: nothing rolls it automatically yet (#785).',
            },
          ],
          numbers: [
            { name: "Max Wounds", value: 2, source: "BASE_HEALTH.maxWounds" },
            { name: "Wound dice", value: "1d10", source: "BASE_HEALTH.woundDice" },
          ],
          canonicalSource: [
            { file: "packages/engine/src/resolution/health.ts" },
            { file: "packages/tools/src/health/suffer-damage.ts" },
          ],
          extensibility: {
            kind: "world-overridable",
            configPath: "mechanics.health",
            fullySupported: true,
          },
          xref: ["6.3-damage", "4.2-custom-tests"],
        },
      ],
    },
    {
      id: "interactions",
      title: "Interactions",
      summary: "Conditions in combat and the tool-layer combat lifecycle.",
      entries: [
        {
          id: "6.4-conditions-in-combat",
          title: "Conditions in combat",
          kind: "mechanic",
          audience: "both",
          tags: ["combat"],
          summary:
            'Combat reads three families of [condition effects](7.1-condition-shape): `MODIFY_SKILL` with `skillId === "combat"` adjusts the attack roll; `GRANT_ADVANTAGE`/`GRANT_DISADVANTAGE` with matching scope adjusts the dice; `RESISTANCE`/`VULNERABILITY` adjusts damage by type.',
          body: [
            {
              kind: "prose",
              text: "The engine treats conditions as a side-channel input to combat — the call site doesn't enumerate effects, the resolver does. This keeps combat tools dumb (just attacker, target, weapon) while still honoring the fictional state.",
            },
            {
              kind: "table",
              caption: "Combat-consumed condition effects",
              headers: ["Effect type", "Where it applies", "Filter"],
              rows: [
                ["`MODIFY_SKILL`", "Attack roll modifier", '`skillId === "combat"`'],
                ["`MODIFY_ABILITY`", "Attack roll modifier", "Matching ability id"],
                ["`GRANT_ADVANTAGE`", "Attack dice (best of two)", "Scope `attacks` or `all`"],
                ["`GRANT_DISADVANTAGE`", "Attack dice (worst of two)", "Scope `attacks` or `all`"],
                ["`RESISTANCE`", "Damage applied", "Matching `damageType`"],
                ["`VULNERABILITY`", "Damage applied", "Matching `damageType`"],
              ],
            },
            {
              kind: "callout",
              tone: "warning",
              title: "Defense effects are dead",
              text: "`MODIFY_DEFENSE` was pruned from the `Effect` union when the audit consolidated dead effect types. Defense math reads only the raw ability score plus base — there's no condition-driven defense modifier today.",
            },
          ],
          canonicalSource: [
            { file: "packages/engine/src/resolution/combat.ts" },
            { file: "packages/types/src/game/conditions.ts" },
          ],
          extensibility: {
            kind: "fixed",
            reason:
              "The set of consumed effect types is a fixed contract between the engine and the condition system; world packs add new conditions, not new effect kinds.",
          },
          xref: ["6.2-attack-resolution", "7.1-condition-shape", "4.3-advantage"],
        },
        {
          id: "6.5-combat-lifecycle",
          title: "Combat lifecycle (tool layer)",
          kind: "workflow",
          audience: "gm",
          tags: ["combat", "gm-support"],
          summary:
            "`start_combat` → `roll_initiative` → repeated `attack` / `apply_damage` / `next_turn` → `end_combat`. State lives on `SessionState.combat = { active, round, turnOrder, currentTurnId, turnIndex }`.",
          body: [
            {
              kind: "prose",
              text: "The tools layer wraps the engine with a state machine. `start_combat` accepts inline enemy definitions; weapons are parsed via [parseWeaponString](8.2-weapon-parsing). `roll_initiative` mutates `combat.turnOrder` to the sorted result and sets `round = 1, turnIndex = 0`. `next_turn` advances the turn index, looping to the next round when it overflows. `end_combat` clears the combat state and emits a final outcome event.",
            },
            {
              kind: "callout",
              tone: "warning",
              title: "No round economy",
              text: "There's no built-in concept of action / bonus action / reaction — a turn is whatever the GM lets a combatant do before calling `next_turn`. Movement and range are similarly narrative-only; there's no grid or zone model.",
            },
          ],
          canonicalSource: [
            { file: "packages/tools/src/combat/start-combat.ts" },
            { file: "packages/tools/src/combat/roll-initiative.ts" },
            { file: "packages/tools/src/combat/next-turn.ts" },
            { file: "packages/tools/src/combat/end-combat.ts" },
          ],
          extensibility: {
            kind: "fixed",
            reason:
              "The combat state machine is part of the session-state shape, not world-tunable.",
          },
          xref: ["6.1-initiative", "6.2-attack-resolution", "8.2-weapon-parsing"],
        },
      ],
    },
  ],
};
