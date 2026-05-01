# MCP Tool Inventory

> **Audit date:** 2026-05-01
> **Branch:** `docs/mcp-tool-inventory`
> **Purpose:** ground-truth list of every tool the MCP server exposes, ahead of public publish. Catches orphans, dupes, and undocumented tools.

## Executive summary

| Metric                                               | Count                                    |
| ---------------------------------------------------- | ---------------------------------------- |
| Tools claimed in CLAUDE.md                           | 116                                      |
| Shared tools defined in `@mythxengine/tools`         | **132**                                  |
| Shared tools actually registered via `toMCPTools`    | **111**                                  |
| Legacy MCP-server tools registered directly          | **15**                                   |
| **Total live MCP tools (registered + callable)**     | **126**                                  |
| Orphan shared tools (defined but **not** registered) | **31**                                   |
| Tools claimed in CLAUDE.md but not actually live     | **2** (`quick_research`, `batch_lookup`) |
| Live tools missing from CLAUDE.md                    | **12**                                   |

**Drift:** CLAUDE.md is structurally close (claims 116, reality 126 — only +10 net) but its categorization is wrong in places, and 2 of its claimed tools don't exist live.

The bigger story is the **31 orphan shared tools** — content fully implemented in `@mythxengine/tools` but never wired into the MCP server. Some of these (inventory, shop, rest) are likely intentional WIP for the upcoming web app; others (the entire `entity-lookup.ts` shadow) are silently dead code shadowed by a legacy module.

---

## Live tools by category

### Dice (3 — CLAUDE claims 2)

| Tool               | Source                         | Notes                         |
| ------------------ | ------------------------------ | ----------------------------- |
| `roll_dice`        | tools/dice/roll-dice.ts        |                               |
| `roll_test`        | tools/dice/roll-test.ts        |                               |
| `roll_custom_test` | tools/dice/roll-custom-test.ts | **undocumented** in CLAUDE.md |

### Stress (5 — CLAUDE claims 4)

| Tool                 | Source                             | Notes                         |
| -------------------- | ---------------------------------- | ----------------------------- |
| `push_roll`          | tools/stress/push-roll.ts          |                               |
| `resist_consequence` | tools/stress/resist-consequence.ts |                               |
| `recover_stress`     | tools/stress/recover-stress.ts     |                               |
| `flashback`          | tools/stress/flashback.ts          |                               |
| `get_stress`         | tools/stress/get-stress.ts         | **undocumented** in CLAUDE.md |

### Characters (5 ✓)

| Tool               | Source                               |
| ------------------ | ------------------------------------ |
| `create_character` | tools/characters/create-character.ts |
| `get_character`    | tools/characters/get-character.ts    |
| `update_character` | tools/characters/update-character.ts |
| `list_characters`  | tools/characters/list-characters.ts  |
| `delete_character` | tools/characters/delete-character.ts |

### Sessions (8 — CLAUDE claims 6)

| Tool                  | Source                                | Notes            |
| --------------------- | ------------------------------------- | ---------------- |
| `create_session`      | tools/sessions/create-session.ts      |                  |
| `load_session`        | tools/sessions/load-session.ts        |                  |
| `list_sessions`       | tools/sessions/list-sessions.ts       |                  |
| `add_note`            | tools/sessions/add-note.ts            |                  |
| `search_notes`        | tools/sessions/search-notes.ts        |                  |
| `delete_session`      | tools/sessions/delete-session.ts      |                  |
| `set_play_mode`       | tools/sessions/set-play-mode.ts       | **undocumented** |
| `update_pacing_state` | tools/sessions/update-pacing-state.ts | **undocumented** |

### Combat (8 ✓)

| Tool                   | Source                               |
| ---------------------- | ------------------------------------ |
| `start_combat`         | tools/combat/start-combat.ts         |
| `roll_initiative`      | tools/combat/roll-initiative.ts      |
| `attack`               | tools/combat/attack.ts               |
| `apply_damage`         | tools/combat/apply-damage.ts         |
| `add_combat_condition` | tools/combat/add-combat-condition.ts |
| `next_turn`            | tools/combat/next-turn.ts            |
| `end_combat`           | tools/combat/end-combat.ts           |
| `get_combat_state`     | tools/combat/get-combat-state.ts     |

### Time (5 ✓)

| Tool              | Source                        |
| ----------------- | ----------------------------- |
| `get_time`        | tools/time/get-time.ts        |
| `set_time`        | tools/time/set-time.ts        |
| `advance_time`    | tools/time/advance-time.ts    |
| `add_deadline`    | tools/time/add-deadline.ts    |
| `remove_deadline` | tools/time/remove-deadline.ts |

### Players (7 — CLAUDE claims 6)

| Tool                     | Source                                  | Notes            |
| ------------------------ | --------------------------------------- | ---------------- |
| `create_player`          | tools/players/create-player.ts          |                  |
| `get_player`             | tools/players/get-player.ts             |                  |
| `list_players`           | tools/players/list-players.ts           |                  |
| `update_player`          | tools/players/update-player.ts          |                  |
| `delete_player`          | tools/players/delete-player.ts          |                  |
| `assign_character`       | tools/players/assign-character.ts       |                  |
| `update_companion_state` | tools/players/update-companion-state.ts | **undocumented** |

### Turn coordination (8 ✓)

| Tool                      | Source                                 |
| ------------------------- | -------------------------------------- |
| `start_turns`             | tools/turns/start-turns.ts             |
| `get_current_turn`        | tools/turns/get-current-turn.ts        |
| `advance_turn`            | tools/turns/advance-turn.ts            |
| `end_turns`               | tools/turns/end-turns.ts               |
| `request_player_input`    | tools/turns/request-player-input.ts    |
| `submit_player_action`    | tools/turns/submit-player-action.ts    |
| `get_ai_player_context`   | tools/turns/get-ai-player-context.ts   |
| `submit_ai_player_action` | tools/turns/submit-ai-player-action.ts |

### World generation (15 — CLAUDE claims 11)

| Tool                     | Source                                  | Notes            |
| ------------------------ | --------------------------------------- | ---------------- |
| `generate_world_seed`    | tools/generation/generate-seed.ts       |                  |
| `generate_archetypes`    | tools/generation/generate-archetypes.ts |                  |
| `generate_monsters`      | tools/generation/generate-monsters.ts   |                  |
| `generate_items`         | tools/generation/generate-items.ts      |                  |
| `generate_encounters`    | tools/generation/generate-encounters.ts |                  |
| `generate_locations`     | tools/generation/generate-locations.ts  |                  |
| `generate_npcs`          | tools/generation/generate-npcs.ts       |                  |
| `generate_narrative`     | tools/generation/generate-narrative.ts  |                  |
| `generate_situations`    | tools/generation/generate-situations.ts |                  |
| `generate_arcs`          | tools/generation/generate-arcs.ts       |                  |
| `generate_conditions`    | tools/generation/generate-conditions.ts | **undocumented** |
| `generate_factions`      | tools/generation/generate-factions.ts   | **undocumented** |
| `save_generation_result` | tools/generation/save-result.ts         |                  |
| `resume_generation`      | tools/generation/resume.ts              |                  |
| `batch_generate`         | tools/generation/batch-generate.ts      | **undocumented** |

### World pack (12 ✓ but with shadowing — see Pre-publish flags)

| Tool                  | Source                                 | Notes                   |
| --------------------- | -------------------------------------- | ----------------------- |
| `list_world_packs`    | mcp-server/tools/worldpack/manage.ts   | legacy                  |
| `load_world_pack`     | mcp-server/tools/worldpack/manage.ts   | legacy                  |
| `load_world_summary`  | mcp-server/tools/worldpack/summary.ts  | legacy                  |
| `delete_world_pack`   | mcp-server/tools/worldpack/manage.ts   | legacy                  |
| `validate_world_pack` | mcp-server/tools/worldpack/validate.ts | legacy                  |
| `export_world_pack`   | mcp-server/tools/worldpack/export.ts   | legacy                  |
| `get_archetype`       | mcp-server/tools/worldpack/lookup.ts   | legacy (shadows shared) |
| `get_location`        | mcp-server/tools/worldpack/lookup.ts   | legacy (shadows shared) |
| `get_npc`             | mcp-server/tools/worldpack/lookup.ts   | legacy (shadows shared) |
| `get_monster`         | mcp-server/tools/worldpack/lookup.ts   | legacy (shadows shared) |
| `get_item`            | mcp-server/tools/worldpack/lookup.ts   | legacy (shadows shared) |
| `get_encounter`       | mcp-server/tools/worldpack/lookup.ts   | legacy (shadows shared) |
| `get_condition`       | mcp-server/tools/worldpack/lookup.ts   | legacy (shadows shared) |
| `get_situation`       | mcp-server/tools/worldpack/lookup.ts   | legacy (shadows shared) |
| `get_arc`             | mcp-server/tools/worldpack/lookup.ts   | legacy (shadows shared) |
| `get_faction`         | mcp-server/tools/worldpack/lookup.ts   | legacy (shadows shared) |

### Lookup (0 — CLAUDE claims 2 ⚠️)

CLAUDE.md says `quick_research` and `batch_lookup` exist. They're defined in `tools/lookup/research-tool.ts` but **never registered**. Either ship them or strike from docs.

### Clocks (6 ✓)

| Tool                    | Source                                |
| ----------------------- | ------------------------------------- |
| `start_situation_clock` | tools/clocks/start-situation-clock.ts |
| `tick_clock`            | tools/clocks/tick-clock.ts            |
| `get_active_clocks`     | tools/clocks/get-active-clocks.ts     |
| `pause_clock`           | tools/clocks/pause-clock.ts           |
| `resume_clock`          | tools/clocks/resume-clock.ts          |
| `check_clock_triggers`  | tools/clocks/check-clock-triggers.ts  |

### Leads (5 ✓)

| Tool                       | Source                                  |
| -------------------------- | --------------------------------------- |
| `get_available_leads`      | tools/leads/get-available-leads.ts      |
| `reveal_lead`              | tools/leads/reveal-lead.ts              |
| `search_leads`             | tools/leads/search-leads.ts             |
| `get_discovered_leads`     | tools/leads/get-discovered-leads.ts     |
| `suggest_lead_opportunity` | tools/leads/suggest-lead-opportunity.ts |

### Relationships (5 ✓)

| Tool                      | Source                                         |
| ------------------------- | ---------------------------------------------- |
| `get_relationship`        | tools/relationships/get-relationship.ts        |
| `initialize_relationship` | tools/relationships/initialize-relationship.ts |
| `update_relationship`     | tools/relationships/update-relationship.ts     |
| `list_relationships`      | tools/relationships/list-relationships.ts      |
| `get_npc_disposition`     | tools/relationships/get-npc-disposition.ts     |

### GM guidance (1 ✓)

| Tool              | Source                               |
| ----------------- | ------------------------------------ |
| `get_gm_guidance` | tools/gm-guidance/get-gm-guidance.ts |

### Scene framing (3 ✓)

| Tool                | Source                                   |
| ------------------- | ---------------------------------------- |
| `analyze_scene`     | tools/scene-framing/analyze-scene.ts     |
| `suggest_scene_cut` | tools/scene-framing/suggest-scene-cut.ts |
| `frame_scene`       | tools/scene-framing/frame-scene.ts       |

### Encounters (3 ✓)

| Tool                        | Source                                        |
| --------------------------- | --------------------------------------------- |
| `generate_encounter`        | tools/encounters/generate-encounter.ts        |
| `scale_encounter`           | tools/encounters/scale-encounter.ts           |
| `get_encounter_suggestions` | tools/encounters/get-encounter-suggestions.ts |

### Investigation (8 ✓)

| Tool                          | Source                                             |
| ----------------------------- | -------------------------------------------------- |
| `start_investigation`         | tools/investigation/start-investigation.ts         |
| `add_evidence`                | tools/investigation/add-evidence.ts                |
| `add_hypothesis`              | tools/investigation/add-hypothesis.ts              |
| `test_hypothesis`             | tools/investigation/test-hypothesis.ts             |
| `record_null_result`          | tools/investigation/record-null-result.ts          |
| `get_investigation_status`    | tools/investigation/get-investigation-status.ts    |
| `suggest_investigation_steps` | tools/investigation/suggest-investigation-steps.ts |
| `update_investigation_status` | tools/investigation/update-investigation-status.ts |

### Portable clues (5 ✓)

| Tool                    | Source                                        |
| ----------------------- | --------------------------------------------- |
| `create_portable_clue`  | tools/portable-clues/create-portable-clue.ts  |
| `get_unrevealed_clues`  | tools/portable-clues/get-unrevealed-clues.ts  |
| `reveal_clue`           | tools/portable-clues/reveal-clue.ts           |
| `suggest_clue_delivery` | tools/portable-clues/suggest-clue-delivery.ts |
| `import_leads_as_clues` | tools/portable-clues/import-leads-as-clues.ts |

### Engagement (4 ✓)

| Tool                        | Source                                        |
| --------------------------- | --------------------------------------------- |
| `personalize_content`       | tools/engagement/personalize-content.ts       |
| `treasurify_information`    | tools/engagement/treasurify-information.ts    |
| `mystify_content`           | tools/engagement/mystify-content.ts           |
| `generate_engagement_hooks` | tools/engagement/generate-engagement-hooks.ts |

### Expansion (4 ✓ — all legacy)

| Tool               | Source                                  |
| ------------------ | --------------------------------------- |
| `expand_location`  | mcp-server/tools/expansion/location.ts  |
| `expand_archetype` | mcp-server/tools/expansion/archetype.ts |
| `expand_npc`       | mcp-server/tools/expansion/npc.ts       |
| `expand_monster`   | mcp-server/tools/expansion/monster.ts   |

### Augmentation (2 ✓ — all legacy)

| Tool                 | Source                                   |
| -------------------- | ---------------------------------------- |
| `start_augmentation` | mcp-server/tools/augmentation/augment.ts |
| `merge_augmentation` | mcp-server/tools/augmentation/augment.ts |

### Books (5 — undocumented in CLAUDE)

| Tool                   | Source                               | Notes            |
| ---------------------- | ------------------------------------ | ---------------- |
| `generate_rulebook`    | mcp-server/tools/books/rulebook.ts   | **undocumented** |
| `save_rulebook_result` | mcp-server/tools/books/rulebook.ts   | **undocumented** |
| `generate_world_books` | mcp-server/tools/books/worldbooks.ts | **undocumented** |
| `save_book_result`     | mcp-server/tools/books/worldbooks.ts | **undocumented** |
| `generate_appendices`  | mcp-server/tools/books/worldbooks.ts | **undocumented** |

---

## Orphan shared tools (defined but **not** registered)

These exist in `@mythxengine/tools`, are exported from its index, but never wired into the MCP server's `createToolRegistry()`. They ship in the npm package but no MCP client can call them.

### Likely-intentional WIP (kept, but document or move)

| Category      | Tools                                                                                                                                      | Probable status                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| Inventory (9) | `add_item`, `equip_item`, `list_inventory`, `modify_gold`, `remove_item`, `transfer_item`, `unequip_item`, `upgrade_inventory`, `use_item` | Web app feature, MCP exposure deferred          |
| Shop (3)      | `browse_shop`, `buy_item`, `sell_item`                                                                                                     | Same                                            |
| Dialogue (2)  | `start_dialogue`, `advance_dialogue`                                                                                                       | Web app feature                                 |
| Rest (1)      | `take_rest`                                                                                                                                | Likely WIP                                      |
| Imagegen (4)  | `generate_portrait`, `generate_item_art`, `generate_scene_image`, `generate_world_images`                                                  | Web app only (MCP doesn't have image transport) |

**19 tools** total in this group.

### Likely-unintentional dead code

| Category               | Tools                                                                                                                                                                           | Why                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| World-pack lookup (10) | `get_archetype`, `get_location`, `get_npc`, `get_monster`, `get_item`, `get_encounter`, `get_condition`, `get_situation`, `get_arc`, `get_faction` (the **shared** definitions) | Live registration uses the legacy duplicate at `mcp-server/src/tools/worldpack/lookup.ts`. The shared `tools/src/worldpack/entity-lookup.ts` is shadowed dead code. |
| Lookup (2)             | `quick_research`, `batch_lookup`                                                                                                                                                | CLAUDE.md claims them; never registered. Either ship or remove.                                                                                                     |

**12 tools** total in this group. Recommend removing or wiring before publish.

---

## Pre-publish flags

Issues to address (or knowingly defer) before tagging the npm publish.

### Block-publish issues

1. **Decide on the 12 unintentional-orphan tools.** Either delete the shadow `entity-lookup.ts` and the unused `lookup/research-tool.ts`, or wire them in. Shipping shadow code embarrasses on first contributor read.
2. **CLAUDE.md claims `quick_research` and `batch_lookup` exist.** Either implement the registration or strike them from docs.

### Should-fix-before-publish

3. **Add the 12 missing tools to CLAUDE.md** (or whichever doc becomes the public README): `roll_custom_test`, `get_stress`, `set_play_mode`, `update_pacing_state`, `update_companion_state`, `generate_conditions`, `generate_factions`, `batch_generate`, plus the 5 book tools (`generate_rulebook`, `save_rulebook_result`, `generate_world_books`, `save_book_result`, `generate_appendices`). Public users discovering tools via MCP `list_tools` will see them; docs should not lag.
4. **Update CLAUDE.md tool count from 116 → actual count.** Whatever the final number is after addressing #1 (likely 124–126).

### Defer-but-document

5. **The 19 likely-intentional WIP orphans** (inventory / shop / dialogue / rest / imagegen). These read as a coherent web-app-feature group not yet exposed via MCP. Either:
   - Add a one-paragraph note in CLAUDE.md explaining "these are defined for future MCP exposure but not currently registered," or
   - Move them to a `tools/_unregistered/` subfolder so the boundary is unmistakable.
6. **Imagegen orphans specifically.** MCP's stdio transport doesn't have a great image-payload story; these may _never_ be MCP-callable. Worth confirming and documenting accordingly.

### Architectural cleanups (post-publish)

7. **Migrate the 15 legacy MCP-server tools to shared format.** Expansion (4), augmentation (2), worldpack management (6), books (5). The shared format is the documented "Recommended" path in CLAUDE.md but the legacy ones predate it. Not blocking publish; worth a tracking issue.
8. **Resolve the entity-lookup shadowing definitively.** The shared `entity-lookup.ts` and the legacy `lookup.ts` implement the same 10 tools. Pick one source of truth. Probably keep the legacy one (it works, is registered, and uses the same `worldPackManager` the rest of mcp-server uses) and delete the shared shadow.

---

## Summary table by registration type

| Registration                            | Count | Where defined                                   |
| --------------------------------------- | ----- | ----------------------------------------------- |
| **shared, registered via `toMCPTools`** | 111   | `packages/tools/src/<category>/*.ts`            |
| **legacy MCP-server-direct**            | 15    | `packages/mcp-server/src/tools/<category>/*.ts` |
| **shared, orphan (defined unused)**     | 31    | `packages/tools/src/<category>/*.ts`            |
| **claimed-but-not-implemented**         | 0     | (none)                                          |

Live MCP surface: **126 tools**. Total surface (live + orphan): **157**.

---

## Verification approach

Findings verified by:

- `grep -rn "defineSharedTool" packages/tools/src` → 132 shared definitions
- `grep -rn "lookupTools\|expansionTools\|...etc" packages/mcp-server/src/tools/index.ts` → registry assembly traced
- Cross-referenced each shared-tool name against the MCP registry's actual `toMCPTools` calls
- Counted live tools by category against CLAUDE.md's claimed counts
- Spot-checked the duplicate `get_*` claim by reading both source files (confirmed: only legacy is wired, shared is shadowed)

Audit produced by Explore agent on 2026-05-01, then refined here against direct source verification.
