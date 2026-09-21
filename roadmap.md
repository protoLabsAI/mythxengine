# MythxEngine Roadmap

## In Progress

_No active work items_

---

## Backlog

### Enhanced Dice System

Extend dice parser to support advanced rolling mechanics.

**Features to add:**

- Exploding dice (`d6!` - reroll and add on max)
- Keep highest/lowest (`4d6kh3` - roll 4, keep highest 3)
- Drop lowest (`4d6dl1` - roll 4, drop lowest 1)
- Rerolls (`d20r1` - reroll 1s)
- Dice pools with success counting (`6d10>=7` - count successes)
- Compound exploding (`d6!!` - explode but don't add, replace)

**Use cases:**

- D&D ability scores: `4d6dl1`
- Savage Worlds: exploding dice
- World of Darkness: dice pools

**Priority:** Medium - Useful for genre emulation but not blocking

---

### Roll-Under System Support — shipped

Full support for percentile/d100 roll-under systems landed with the
d100-horror ruleset epic (#778).

**Current state:** `mechanics.rollUnder` (`enabled`, `dice`, `zeroBased`)
is honoured by `roll_test`, `attack` and `rollInitiative`; the margin
gives degrees of success against `outcomeThresholds`; percentile
criticals (doubles, conditional criticals, always-fail bands) are in
`mechanics.criticals`. A reference world and end-to-end tests live in
`packages/engine/src/__tests__/fixtures/d100-horror-rules.ts` and
`packages/mcp-server/src/__tests__/d100-horror-world.test.ts`.

**Remaining work:**

- Pushed rolls in a roll-under world. `push_roll` belongs to the
  Forged-in-the-Dark layer and spends stress, so a world with
  `fitd.stressSpends` off has no push at all — a d100 horror world
  wanting its own reroll needs a different mechanism.
- Custom tests still roll their own `roll.dice` and are never
  zero-based, so a custom test meant to be the world's own d100 check
  reads 1–100 while every other roll reads 00–99.

**Priority:** Low - the systems this was for now run

---

### Custom Effect Types

Allow world packs to define new effect types beyond the base 14.

**Current effects:**

- MODIFY_ABILITY, MODIFY_SKILL, MODIFY_HP, MODIFY_DEFENSE
- GRANT_ADVANTAGE, GRANT_DISADVANTAGE
- RESISTANCE, VULNERABILITY
- ADD_CONDITION, REMOVE_CONDITION
- DEAL_DAMAGE, HEAL
- NARRATIVE, SET_FLAG

**Potential additions:**

- TRIGGER_CUSTOM_TEST. The use case it was filed for — a panic check firing on its own — is covered: a custom test declares `triggers: ["critical_failure"]` and `roll_test`/`attack` fire it (#785). An effect type would extend that to any outcome or table row.
- MODIFY_RESOURCE (for custom resources like Stress)
- TRANSFORM (polymorph, shapechange)

**Priority:** Low - Current effects cover most cases

---

### Faction System

Track faction relationships and reputation.

**Features:**

- Faction definitions in world pack
- PC reputation per faction
- Faction-to-faction relationships
- Reputation effects on NPC disposition

**Priority:** Low - Nice to have for political campaigns

---

### Inventory & Encumbrance

Proper item tracking with weight/slot limits.

**Features:**

- Container support (backpack, belt pouch)
- Weight-based or slot-based encumbrance
- Quick-access slots
- Consumable tracking

**Priority:** Low - Current gear is narrative-only

---

## Completed

### Character Equipment Support (2025-01-29)

Allow characters to be created with weapons and manage equipment during gameplay.

**Changes:**

- `create_character` now accepts `weapons`, `armor`, and `gear` parameters
- `update_character` now supports `addWeapon`, `removeWeapon`, and `setArmor`
- Weapons should be in format `"Name (damage)"` e.g. `"Plasma Cutter (d8)"`
- The `attack` tool parses this format to extract damage dice

**Example:**

```json
{
  "weapons": ["Plasma Cutter (d8)", "Vibro-knife (d6)"],
  "armor": "Standard Vacsuit",
  "gear": ["Flashlight", "Medkit"]
}
```

---

### Extensible Rules System (2025-01-29)

Allow world packs to customize game mechanics for genre-specific systems (Mothership, Call of Cthulhu, etc.).

| Phase   | Description                                                 |
| ------- | ----------------------------------------------------------- |
| Phase 1 | Schema & Types - Define rules configuration types           |
| Phase 2 | Engine Parameterization - Update engine to use RulesContext |
| Phase 3 | MCP Integration - Load rules from world pack, pass to tools |
| Phase 4 | Generation Integration - Include rules in LLM prompts       |

**Spike Document:** `docs/spikes/extensible-rules-spike.md`

**New MCP Tool:** `roll_custom_test` - Perform custom tests like panic checks, sanity rolls

#### Phase 1: Extensible Rules Schema

- Created `packages/types/src/rules/` with all configuration types
- AbilitiesConfig, DifficultiesConfig, MechanicsConfig, CustomTestDefinition
- Zod validation in `packages/worlds/src/schema/rules.ts`
- Added optional `rules` to WorldContentPack schema

#### Phase 2: Engine Parameterization

- Created RulesContext in `packages/engine/src/rules/context.ts`
- Created `resolveCustomTest()` for panic rolls, sanity checks
- Updated `resolveTest()`, `resolveAttack()`, `calculateDamage()` to use rules context
- All changes backwards compatible (rules optional, defaults to base)

#### Phase 3: MCP Integration

- Added `worldPackId` field to `SessionState` for tracking active world pack
- Created `getRulesForSession()` helper in `packages/mcp-server/src/state/rules.ts`
- Updated `roll_test` tool to pass rules context to engine
- Updated `attack` tool to pass rules context to engine
- Added new `roll_custom_test` tool for genre-specific tests (panic, sanity, etc.)

#### Phase 4: Generation Integration

- Created `buildRulesPromptSection()` in `packages/mcp-server/src/tools/generation/rules-prompt.ts`
- Added `rulesConfig` input parameter to `generate_world_seed` tool
- Updated mechanical generation tools to read rules from world seed and inject into LLM prompts:
  - `generate_archetypes` - includes rules for ability modifiers, HP guidelines
  - `generate_monsters` - includes rules for combat mechanics, HP guidelines
  - `generate_items` - includes rules for abilities (weapon attacks)
  - `generate_locations` - includes rules for context
  - `generate_npcs` - includes rules for context
  - `generate_encounters` - includes rules for abilities, difficulties
- Narrative tools (`generate_situations`, `generate_arcs`, `generate_narrative`) do not include rules (not mechanically relevant)
- Updated `assemble_world_pack` to include rules in final world pack output

---

## Ideas Parking Lot

_Unvetted ideas for future consideration_

- **Voice integration** - Text-to-speech for GM narration
- **Map generation** - Procedural dungeon/hex maps
- **Character sheet export** - PDF generation
- **Campaign journaling** - Auto-generate session summaries
- **Twitch integration** - Chat-based player input (package exists but incomplete)
- **Mobile companion app** - Character sheet on phone
- **VTT integration** - Foundry/Roll20 sync
