# RPG MCP Roadmap

## In Progress

### Extensible Rules System
Allow world packs to customize game mechanics for genre-specific systems (Mothership, Call of Cthulhu, etc.).

**Status:** Phase 3 Complete, Phase 4 Pending

| Phase | Description | Status |
|-------|-------------|--------|
| Phase 1 | Schema & Types - Define rules configuration types | ✅ Complete |
| Phase 2 | Engine Parameterization - Update engine to use RulesContext | ✅ Complete |
| Phase 3 | MCP Integration - Load rules from world pack, pass to tools | ✅ Complete |
| Phase 4 | Generation Integration - Include rules in LLM prompts | ⏳ Pending |

**Spike Document:** `docs/spikes/extensible-rules-spike.md`

**New MCP Tool:** `roll_custom_test` - Perform custom tests like panic checks, sanity rolls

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
- Mothership: `d10!` for exploding damage
- D&D ability scores: `4d6dl1`
- Savage Worlds: exploding dice
- World of Darkness: dice pools

**Priority:** Medium - Useful for genre emulation but not blocking

---

### Roll-Under System Support
Full support for percentile/d100 roll-under systems.

**Current state:** Basic support in RulesContext (d100 dice, roll-under detection)

**Remaining work:**
- Update MCP `roll_test` tool to handle roll-under
- Degrees of success/failure calculation
- Pushed rolls (reroll with consequences)

**Priority:** Medium - Needed for Mothership/CoC style worlds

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
- TRIGGER_CUSTOM_TEST (auto-trigger panic check, etc.)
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

### Phase 1: Extensible Rules Schema (2025-01-29)
- Created `packages/types/src/rules/` with all configuration types
- AbilitiesConfig, DifficultiesConfig, MechanicsConfig, CustomTestDefinition
- Zod validation in `packages/worlds/src/schema/rules.ts`
- Added optional `rules` to WorldContentPack schema

### Phase 2: Engine Parameterization (2025-01-29)
- Created RulesContext in `packages/engine/src/rules/context.ts`
- Created `resolveCustomTest()` for panic rolls, sanity checks
- Updated `resolveTest()`, `resolveAttack()`, `calculateDamage()` to use rules context
- All changes backwards compatible (rules optional, defaults to base)

### Phase 3: MCP Integration (2025-01-29)
- Added `worldPackId` field to `SessionState` for tracking active world pack
- Created `getRulesForSession()` helper in `packages/mcp-server/src/state/rules.ts`
- Updated `roll_test` tool to pass rules context to engine
- Updated `attack` tool to pass rules context to engine
- Added new `roll_custom_test` tool for genre-specific tests (panic, sanity, etc.)

---

## Ideas Parking Lot

*Unvetted ideas for future consideration*

- **Voice integration** - Text-to-speech for GM narration
- **Map generation** - Procedural dungeon/hex maps
- **Character sheet export** - PDF generation
- **Campaign journaling** - Auto-generate session summaries
- **Twitch integration** - Chat-based player input (package exists but incomplete)
- **Mobile companion app** - Character sheet on phone
- **VTT integration** - Foundry/Roll20 sync
