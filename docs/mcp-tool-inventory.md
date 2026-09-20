# Tool Inventory

> **Audit date:** 2026-05-03
> **Purpose:** A factual ground truth for every tool in the system — what exists, where it's defined, where it's registered, where it's documented, where the drift is.

The system has three tool surfaces:

1. **`@mythxengine/tools`** — 142 transport-agnostic shared tools (`defineSharedTool`).
2. **`@mythxengine/mcp-server`** — adapts the 142 shared tools via `toMCPTools()` and adds 16 MCP-only tools (expansion + augmentation + book/rulebook generation + world-pack management). **Total exposed via MCP: 158.**
3. **AI SDK chat** (`apps/web`) — adapts the 142 shared tools via `toAISDKTools()` and gates them per-phase via `getActiveTools()`. **68 tools active across phases**, ~12 always-on + 16-27 per-phase.

This doc is the reference for "what tools exist." For "what gets rendered when a tool runs," see [`agent-dynamic-components-inventory.md`](./agent-dynamic-components-inventory.md).

---

## 1. Counts

| Surface                               |   Count | Source of truth                                        |
| ------------------------------------- | ------: | ------------------------------------------------------ |
| Shared tools (`defineSharedTool`)     | **142** | `packages/tools/src/`                                  |
| MCP-only tools                        |  **16** | `packages/mcp-server/src/tools/`                       |
| **Total exposed via MCP**             | **158** | aggregated in `packages/mcp-server/src/tools/index.ts` |
| AI SDK chat tools (across all phases) |  **68** | `apps/web/src/lib/active-tools.ts`                     |

> Earlier audits reported 116 / 141 tool counts. Both are stale. Re-run `grep -rh defineSharedTool packages/tools/src | wc -l` to confirm the live count any time.

---

## 2. Shared tools by domain (141)

27 domains. Each table is name → one-line purpose → file. Names are exact; case-sensitive.

### dice (3)

| Tool               | Purpose                                                             | File                                          |
| ------------------ | ------------------------------------------------------------------- | --------------------------------------------- |
| `roll_dice`        | Roll dice using standard notation (e.g. `2d6+3`)                    | `packages/tools/src/dice/roll-dice.ts`        |
| `roll_test`        | Skill / ability test for a character vs difficulty                  | `packages/tools/src/dice/roll-test.ts`        |
| `roll_custom_test` | Custom test defined in world pack rules (panic check, sanity, etc.) | `packages/tools/src/dice/roll-custom-test.ts` |

### sessions (8)

| Tool                  | Purpose                                                    | File                                                 |
| --------------------- | ---------------------------------------------------------- | ---------------------------------------------------- |
| `create_session`      | Create a new game session, optionally tied to a world pack | `packages/tools/src/sessions/create-session.ts`      |
| `list_sessions`       | List all sessions; filter by world pack ID                 | `packages/tools/src/sessions/list-sessions.ts`       |
| `load_session`        | Load a session by ID; returns state summary                | `packages/tools/src/sessions/load-session.ts`        |
| `delete_session`      | Delete a session and all its data                          | `packages/tools/src/sessions/delete-session.ts`      |
| `add_note`            | Add a timestamped session note                             | `packages/tools/src/sessions/add-note.ts`            |
| `search_notes`        | Search session notes by keyword / tags                     | `packages/tools/src/sessions/search-notes.ts`        |
| `set_play_mode`       | Set play mode (`interactive` or `auto`)                    | `packages/tools/src/sessions/set-play-mode.ts`       |
| `update_pacing_state` | Update narrative pacing after each beat                    | `packages/tools/src/sessions/update-pacing-state.ts` |

> **Duplicates:** `add_note` + `search_notes` are also defined in `packages/tools/src/notes/`. The `sessions/` versions win at registration time (later in the index). See §7.

### notes (2 — superseded by sessions)

| Tool           | Purpose                    | File                                       |
| -------------- | -------------------------- | ------------------------------------------ |
| `add_note`     | (duplicate — see sessions) | `packages/tools/src/notes/add-note.ts`     |
| `search_notes` | (duplicate — see sessions) | `packages/tools/src/notes/search-notes.ts` |

### characters (5)

| Tool               | Purpose                               | File                                                |
| ------------------ | ------------------------------------- | --------------------------------------------------- |
| `create_character` | Create a new character in the session | `packages/tools/src/characters/create-character.ts` |
| `get_character`    | Get a character's full details        | `packages/tools/src/characters/get-character.ts`    |
| `update_character` | Update HP, conditions, flags, gear    | `packages/tools/src/characters/update-character.ts` |
| `list_characters`  | List all characters in a session      | `packages/tools/src/characters/list-characters.ts`  |
| `delete_character` | Delete a character                    | `packages/tools/src/characters/delete-character.ts` |

### players (7)

| Tool                     | Purpose                                            | File                                                   |
| ------------------------ | -------------------------------------------------- | ------------------------------------------------------ |
| `create_player`          | Add a human or AI player to the session            | `packages/tools/src/players/create-player.ts`          |
| `get_player`             | Get a player's full details                        | `packages/tools/src/players/get-player.ts`             |
| `list_players`           | List all players in a session                      | `packages/tools/src/players/list-players.ts`           |
| `update_player`          | Update status, name, controlType, AI persona       | `packages/tools/src/players/update-player.ts`          |
| `delete_player`          | Remove a player                                    | `packages/tools/src/players/delete-player.ts`          |
| `assign_character`       | Link a player to a character                       | `packages/tools/src/players/assign-character.ts`       |
| `update_companion_state` | Update an AI companion's loyalty / mood / memories | `packages/tools/src/players/update-companion-state.ts` |

### combat (8)

| Tool                   | Purpose                                                        | File                                                |
| ---------------------- | -------------------------------------------------------------- | --------------------------------------------------- |
| `start_combat`         | Initialize combat with characters and enemies                  | `packages/tools/src/combat/start-combat.ts`         |
| `roll_initiative`      | Roll initiative + set turn order                               | `packages/tools/src/combat/roll-initiative.ts`      |
| `attack`               | Perform an attack against a target                             | `packages/tools/src/combat/attack.ts`               |
| `apply_damage`         | Apply damage directly (bypassing attack roll)                  | `packages/tools/src/combat/apply-damage.ts`         |
| `add_combat_condition` | Add a condition to a combatant (advantage / resistance / etc.) | `packages/tools/src/combat/add-combat-condition.ts` |
| `next_turn`            | Advance to the next turn                                       | `packages/tools/src/combat/next-turn.ts`            |
| `end_combat`           | End the current combat                                         | `packages/tools/src/combat/end-combat.ts`           |
| `get_combat_state`     | Get the current combat state                                   | `packages/tools/src/combat/get-combat-state.ts`     |

### turns (8)

| Tool                      | Purpose                                      | File                                                  |
| ------------------------- | -------------------------------------------- | ----------------------------------------------------- |
| `start_turns`             | Begin turn-based coordination                | `packages/tools/src/turns/start-turns.ts`             |
| `get_current_turn`        | Get the current turn state and active player | `packages/tools/src/turns/get-current-turn.ts`        |
| `advance_turn`            | Move to the next player in turn order        | `packages/tools/src/turns/advance-turn.ts`            |
| `end_turns`               | End turn coordination, return to free-form   | `packages/tools/src/turns/end-turns.ts`               |
| `request_player_input`    | Mark a human player as awaiting input        | `packages/tools/src/turns/request-player-input.ts`    |
| `submit_player_action`    | Record a human player's chosen action        | `packages/tools/src/turns/submit-player-action.ts`    |
| `get_ai_player_context`   | Full context for an AI player decision       | `packages/tools/src/turns/get-ai-player-context.ts`   |
| `submit_ai_player_action` | Record an AI player's decided action         | `packages/tools/src/turns/submit-ai-player-action.ts` |

### time (5)

| Tool              | Purpose                                      | File                                         |
| ----------------- | -------------------------------------------- | -------------------------------------------- |
| `get_time`        | Current game time for the session            | `packages/tools/src/time/get-time.ts`        |
| `set_time`        | Set game time (initialization / GM override) | `packages/tools/src/time/set-time.ts`        |
| `advance_time`    | Advance time by N minutes                    | `packages/tools/src/time/advance-time.ts`    |
| `add_deadline`    | Add a deadline / countdown                   | `packages/tools/src/time/add-deadline.ts`    |
| `remove_deadline` | Remove a deadline by ID                      | `packages/tools/src/time/remove-deadline.ts` |

### clocks (6)

| Tool                    | Purpose                                             | File                                                 |
| ----------------------- | --------------------------------------------------- | ---------------------------------------------------- |
| `start_situation_clock` | Begin tracking what happens if PCs don't intervene  | `packages/tools/src/clocks/start-situation-clock.ts` |
| `tick_clock`            | Manually advance a clock to its next stage          | `packages/tools/src/clocks/tick-clock.ts`            |
| `get_active_clocks`     | List all active clocks with status                  | `packages/tools/src/clocks/get-active-clocks.ts`     |
| `pause_clock`           | Pause an active clock                               | `packages/tools/src/clocks/pause-clock.ts`           |
| `resume_clock`          | Resume a paused clock                               | `packages/tools/src/clocks/resume-clock.ts`          |
| `check_clock_triggers`  | Check if any time-based clock stages have triggered | `packages/tools/src/clocks/check-clock-triggers.ts`  |

### stress (6)

| Tool                 | Purpose                                              | File                                              |
| -------------------- | ---------------------------------------------------- | ------------------------------------------------- |
| `get_stress`         | Current stress, trauma, can-push status              | `packages/tools/src/stress/get-stress.ts`         |
| `push_roll`          | Spend 2 stress for +1d6 bonus on failed/partial roll | `packages/tools/src/stress/push-roll.ts`          |
| `resist_consequence` | Spend stress to reduce consequence severity          | `packages/tools/src/stress/resist-consequence.ts` |
| `recover_stress`     | Recover stress during rest                           | `packages/tools/src/stress/recover-stress.ts`     |
| `flashback`          | FitD-style retroactive preparation                   | `packages/tools/src/stress/flashback.ts`          |
| `adjust_stress`      | Add/relieve stress, move the minimum (penalty model) | `packages/tools/src/stress/adjust-stress.ts`      |

### inventory (10)

| Tool                | Purpose                                                    | File                                                |
| ------------------- | ---------------------------------------------------------- | --------------------------------------------------- |
| `list_inventory`    | List items with equipped status, weight, gold              | `packages/tools/src/inventory/list-inventory.ts`    |
| `repair_item`       | Mend broken armor so it protects again once worn           | `packages/tools/src/inventory/repair-item.ts`       |
| `add_item`          | Add an item from world pack template or inline             | `packages/tools/src/inventory/add-item.ts`          |
| `remove_item`       | Remove (specific qty for stackables)                       | `packages/tools/src/inventory/remove-item.ts`       |
| `use_item`          | Use a consumable; applies effects, decrements uses         | `packages/tools/src/inventory/use-item.ts`          |
| `equip_item`        | Equip to slot (auto-unequips existing)                     | `packages/tools/src/inventory/equip-item.ts`        |
| `unequip_item`      | Unequip from slot; item stays in inventory                 | `packages/tools/src/inventory/unequip-item.ts`      |
| `transfer_item`     | Transfer between characters / party inventory              | `packages/tools/src/inventory/transfer-item.ts`     |
| `modify_gold`       | Add or subtract gold                                       | `packages/tools/src/inventory/modify-gold.ts`       |
| `upgrade_inventory` | Convert character from narrative → itemized inventory mode | `packages/tools/src/inventory/upgrade-inventory.ts` |

### shop (3)

| Tool          | Purpose                                            | File                                     |
| ------------- | -------------------------------------------------- | ---------------------------------------- |
| `browse_shop` | Open shop interface; loads items from NPC/location | `packages/tools/src/shop/browse-shop.ts` |
| `buy_item`    | Purchase from shop; deducts gold, adds item        | `packages/tools/src/shop/buy-item.ts`    |
| `sell_item`   | Sell to shop (default 50% of value)                | `packages/tools/src/shop/sell-item.ts`   |

### rest (1)

| Tool        | Purpose                                    | File                                   |
| ----------- | ------------------------------------------ | -------------------------------------- |
| `take_rest` | Recovers HP and stress, advances game time | `packages/tools/src/rest/take-rest.ts` |

### dialogue (2)

| Tool               | Purpose                                      | File                                              |
| ------------------ | -------------------------------------------- | ------------------------------------------------- |
| `start_dialogue`   | Start a structured NPC dialogue              | `packages/tools/src/dialogue/start-dialogue.ts`   |
| `advance_dialogue` | Continue dialogue with next line + responses | `packages/tools/src/dialogue/advance-dialogue.ts` |

### scene-framing (3)

| Tool                | Purpose                                                 | File                                                    |
| ------------------- | ------------------------------------------------------- | ------------------------------------------------------- |
| `frame_scene`       | Generate opening description using location data + tone | `packages/tools/src/scene-framing/frame-scene.ts`       |
| `analyze_scene`     | Evaluate pacing — when to cut or change direction       | `packages/tools/src/scene-framing/analyze-scene.ts`     |
| `suggest_scene_cut` | Recommend transition to next meaningful moment          | `packages/tools/src/scene-framing/suggest-scene-cut.ts` |

### location (1)

| Tool                 | Purpose                                 | File                                                |
| -------------------- | --------------------------------------- | --------------------------------------------------- |
| `set_party_location` | Update session's current party location | `packages/tools/src/location/set-party-location.ts` |

### relationships (5)

| Tool                      | Purpose                                              | File                                                          |
| ------------------------- | ---------------------------------------------------- | ------------------------------------------------------------- |
| `initialize_relationship` | Start tracking an NPC relationship                   | `packages/tools/src/relationships/initialize-relationship.ts` |
| `get_relationship`        | Get current attitude + interaction history           | `packages/tools/src/relationships/get-relationship.ts`        |
| `update_relationship`     | Record an interaction; auto-adjusts attitude         | `packages/tools/src/relationships/update-relationship.ts`     |
| `list_relationships`      | List all tracked NPC relationships                   | `packages/tools/src/relationships/list-relationships.ts`      |
| `get_npc_disposition`     | Quick check: how does this NPC feel about the party? | `packages/tools/src/relationships/get-npc-disposition.ts`     |

### leads (5)

| Tool                       | Purpose                            | File                                                   |
| -------------------------- | ---------------------------------- | ------------------------------------------------------ |
| `get_available_leads`      | List leads available for discovery | `packages/tools/src/leads/get-available-leads.ts`      |
| `get_discovered_leads`     | List leads players have discovered | `packages/tools/src/leads/get-discovered-leads.ts`     |
| `reveal_lead`              | Mark a lead as discovered          | `packages/tools/src/leads/reveal-lead.ts`              |
| `search_leads`             | Search leads by keyword            | `packages/tools/src/leads/search-leads.ts`             |
| `suggest_lead_opportunity` | Three Clue Rule helper             | `packages/tools/src/leads/suggest-lead-opportunity.ts` |

### portable-clues (5)

| Tool                    | Purpose                                                    | File                                                         |
| ----------------------- | ---------------------------------------------------------- | ------------------------------------------------------------ |
| `create_portable_clue`  | Revelation that can be discovered through multiple sources | `packages/tools/src/portable-clues/create-portable-clue.ts`  |
| `reveal_clue`           | Mark a portable clue as discovered                         | `packages/tools/src/portable-clues/reveal-clue.ts`           |
| `get_unrevealed_clues`  | List undiscovered clues; filter by significance / source   | `packages/tools/src/portable-clues/get-unrevealed-clues.ts`  |
| `suggest_clue_delivery` | Suggestions for naturally delivering a clue                | `packages/tools/src/portable-clues/suggest-clue-delivery.ts` |
| `import_leads_as_clues` | Convert situation leads → portable clues                   | `packages/tools/src/portable-clues/import-leads-as-clues.ts` |

### investigation (8)

| Tool                          | Purpose                                                           | File                                                              |
| ----------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------- |
| `start_investigation`         | Begin mystery tracking; define truth (GM-only)                    | `packages/tools/src/investigation/start-investigation.ts`         |
| `add_evidence`                | Record evidence discovered during investigation                   | `packages/tools/src/investigation/add-evidence.ts`                |
| `add_hypothesis`              | Record a player theory                                            | `packages/tools/src/investigation/add-hypothesis.ts`              |
| `test_hypothesis`             | Record result of testing a hypothesis                             | `packages/tools/src/investigation/test-hypothesis.ts`             |
| `record_null_result`          | Log a search that found nothing (critical for hypothesis testing) | `packages/tools/src/investigation/record-null-result.ts`          |
| `get_investigation_status`    | Current state (evidence, hypotheses, progress)                    | `packages/tools/src/investigation/get-investigation-status.ts`    |
| `suggest_investigation_steps` | Suggestions for moving forward                                    | `packages/tools/src/investigation/suggest-investigation-steps.ts` |
| `update_investigation_status` | Mark solved / cold / abandoned                                    | `packages/tools/src/investigation/update-investigation-status.ts` |

### encounters (3)

| Tool                        | Purpose                                                      | File                                                         |
| --------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------ |
| `generate_encounter`        | Create encounter matching parameters from available monsters | `packages/tools/src/encounters/generate-encounter.ts`        |
| `scale_encounter`           | Adjust difficulty of existing encounter                      | `packages/tools/src/encounters/scale-encounter.ts`           |
| `get_encounter_suggestions` | List encounters fitting current context                      | `packages/tools/src/encounters/get-encounter-suggestions.ts` |

### engagement (4)

| Tool                        | Purpose                                             | File                                                         |
| --------------------------- | --------------------------------------------------- | ------------------------------------------------------------ |
| `personalize_content`       | Connect info to a PC's backstory                    | `packages/tools/src/engagement/personalize-content.ts`       |
| `treasurify_information`    | Package info as physical item / document / reward   | `packages/tools/src/engagement/treasurify-information.ts`    |
| `mystify_content`           | Break complete info into mysterious fragments       | `packages/tools/src/engagement/mystify-content.ts`           |
| `generate_engagement_hooks` | Personalized hooks for situation / location / theme | `packages/tools/src/engagement/generate-engagement-hooks.ts` |

### gm-guidance (1)

| Tool              | Purpose                                                        | File                                                |
| ----------------- | -------------------------------------------------------------- | --------------------------------------------------- |
| `get_gm_guidance` | Context-aware GM advice (stuck, resolution, pacing, NPC modes) | `packages/tools/src/gm-guidance/get-gm-guidance.ts` |

### lookup (1)

| Tool             | Purpose                                                     | File                                         |
| ---------------- | ----------------------------------------------------------- | -------------------------------------------- |
| `quick_research` | Fast deterministic world pack lookup (~5ms, fuzzy matching) | `packages/tools/src/lookup/research-tool.ts` |

### worldpack (12 — but 10 share one file)

| Tool                 | Purpose                                                   | File                                                 |
| -------------------- | --------------------------------------------------------- | ---------------------------------------------------- |
| `list_world_packs`   | List all saved world packs with metadata + content counts | `packages/tools/src/worldpack/list-world-packs.ts`   |
| `load_world_summary` | Compact GM reference (~15KB, token-efficient)             | `packages/tools/src/worldpack/load-world-summary.ts` |
| `get_archetype`      | Full details for a specific archetype                     | `packages/tools/src/worldpack/entity-lookup.ts`      |
| `get_arc`            | Full details for a specific arc                           | `packages/tools/src/worldpack/entity-lookup.ts`      |
| `get_condition`      | Full details for a specific condition                     | `packages/tools/src/worldpack/entity-lookup.ts`      |
| `get_encounter`      | Full details for a specific encounter                     | `packages/tools/src/worldpack/entity-lookup.ts`      |
| `get_faction`        | Full details for a specific faction                       | `packages/tools/src/worldpack/entity-lookup.ts`      |
| `get_item`           | Full details for a specific item                          | `packages/tools/src/worldpack/entity-lookup.ts`      |
| `get_location`       | Full details for a specific location                      | `packages/tools/src/worldpack/entity-lookup.ts`      |
| `get_monster`        | Full details for a specific monster                       | `packages/tools/src/worldpack/entity-lookup.ts`      |
| `get_npc`            | Full details for a specific NPC                           | `packages/tools/src/worldpack/entity-lookup.ts`      |
| `get_situation`      | Full details for a specific situation                     | `packages/tools/src/worldpack/entity-lookup.ts`      |

### generation (17)

| Tool                     | Purpose                                                          | File                                                   |
| ------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------ |
| `generate_world_seed`    | Create world foundation from campaign-seed prompt                | `packages/tools/src/generation/generate-seed.ts`       |
| `generate_archetypes`    | Generate playable character archetypes                           | `packages/tools/src/generation/generate-archetypes.ts` |
| `generate_monsters`      | Generate enemies by threat tier                                  | `packages/tools/src/generation/generate-monsters.ts`   |
| `generate_items`         | Generate equipment and gear                                      | `packages/tools/src/generation/generate-items.ts`      |
| `generate_encounters`    | Generate encounters                                              | `packages/tools/src/generation/generate-encounters.ts` |
| `generate_locations`     | Generate locations with connections                              | `packages/tools/src/generation/generate-locations.ts`  |
| `generate_npcs`          | Generate named NPCs                                              | `packages/tools/src/generation/generate-npcs.ts`       |
| `generate_narrative`     | Generate narrative guidance (opening scenes, hooks, conflicts)   | `packages/tools/src/generation/generate-narrative.ts`  |
| `generate_situations`    | Generate Alexandrian node-based situations                       | `packages/tools/src/generation/generate-situations.ts` |
| `generate_arcs`          | Generate story arcs grouping situations                          | `packages/tools/src/generation/generate-arcs.ts`       |
| `generate_factions`      | Generate factions with relationships, resources, territory       | `packages/tools/src/generation/generate-factions.ts`   |
| `generate_conditions`    | Generate status effects and conditions                           | `packages/tools/src/generation/generate-conditions.ts` |
| `batch_generate`         | Return ALL generation prompts at once for parallel LLM execution | `packages/tools/src/generation/batch-generate.ts`      |
| `save_generation_result` | Save LLM-generated content back to the session                   | `packages/tools/src/generation/save-result.ts`         |
| `assemble_world_pack`    | Combine all generated content into a `WorldContentPack`          | `packages/tools/src/generation/assemble.ts`            |
| `get_generation_status`  | Check generation progress                                        | `packages/tools/src/generation/generation-status.ts`   |
| `resume_generation`      | Resume an interrupted generation session                         | `packages/tools/src/generation/resume.ts`              |

### imagegen (4)

| Tool                    | Purpose                                                        | File                                                   |
| ----------------------- | -------------------------------------------------------------- | ------------------------------------------------------ |
| `generate_scene_image`  | Generate scene image for current location (SDXL)               | `packages/tools/src/imagegen/generate-scene-image.ts`  |
| `generate_portrait`     | Generate portrait for an NPC / character (SDXL)                | `packages/tools/src/imagegen/generate-portrait.ts`     |
| `generate_item_art`     | Generate icon / art for an item (SDXL)                         | `packages/tools/src/imagegen/generate-item-art.ts`     |
| `generate_world_images` | Generate images for world pack entities (all types by default) | `packages/tools/src/imagegen/generate-world-images.ts` |

---

## 3. MCP-only tools (16)

Defined in `packages/mcp-server/src/tools/`, NOT in shared. Available to MCP clients (Claude Desktop, etc.) but not to the AI SDK chat path.

| Tool                   | Purpose                                             | File                                                    |
| ---------------------- | --------------------------------------------------- | ------------------------------------------------------- |
| `expand_archetype`     | Add detail to an archetype                          | `packages/mcp-server/src/tools/expansion/archetype.ts`  |
| `expand_location`      | Add detail to a location                            | `packages/mcp-server/src/tools/expansion/location.ts`   |
| `expand_monster`       | Add detail to a monster                             | `packages/mcp-server/src/tools/expansion/monster.ts`    |
| `expand_npc`           | Add detail to an NPC                                | `packages/mcp-server/src/tools/expansion/npc.ts`        |
| `start_augmentation`   | Begin adding new content to an existing world pack  | `packages/mcp-server/src/tools/augmentation/augment.ts` |
| `merge_augmentation`   | Merge generated content into world pack             | `packages/mcp-server/src/tools/augmentation/augment.ts` |
| `export_world_pack`    | Export to JSON / markdown                           | `packages/mcp-server/src/tools/worldpack/export.ts`     |
| `import_world_pack`    | Import from a JSON file or inline JSON              | `packages/mcp-server/src/tools/worldpack/import.ts`     |
| `delete_world_pack`    | Remove a world pack                                 | `packages/mcp-server/src/tools/worldpack/manage.ts`     |
| `load_world_pack`      | Meta + counts; pages sections; `full` opt-in        | `packages/mcp-server/src/tools/worldpack/manage.ts`     |
| `validate_world_pack`  | Check for errors and missing references             | `packages/mcp-server/src/tools/worldpack/validate.ts`   |
| `generate_world_books` | Generate print-ready books from a world pack        | `packages/mcp-server/src/tools/books/worldbooks.ts`     |
| `generate_appendices`  | Generate appendices (items, conditions, encounters) | `packages/mcp-server/src/tools/books/worldbooks.ts`     |
| `save_book_result`     | Save generated book content to file                 | `packages/mcp-server/src/tools/books/worldbooks.ts`     |
| `generate_rulebook`    | Generate the core rulebook                          | `packages/mcp-server/src/tools/books/rulebook.ts`       |
| `save_rulebook_result` | Save generated rulebook content                     | `packages/mcp-server/src/tools/books/rulebook.ts`       |

These could be promoted to shared tools if the AI SDK chat path needs them. Today they're MCP-only because the chat doesn't — the web UI covers world-pack management and book/rulebook generation through its own `/api/worlds/*` routes.

---

## 4. AI SDK chat — phase-gated subsets

`apps/web/src/lib/active-tools.ts` exposes `getActiveTools(phase, combatActive)`. Tool counts per phase:

| Phase            | Total active | Beyond core |
| ---------------- | -----------: | ----------: |
| Core (always-on) |           12 |           — |
| Exploration      |           36 |          24 |
| Combat           |           28 |          16 |
| Dialogue         |           23 |          11 |
| World-gen        |           19 |           7 |

### Always-on (12)

```text
roll_dice, roll_test, add_note, search_notes,
get_character, update_character, list_characters,
quick_research, batch_lookup, get_gm_guidance,
update_companion_state, update_pacing_state
```

> `batch_lookup` is referenced by the active-tools file but is **not** in the shared tool registry. Either rename the reference to `quick_research` or implement `batch_lookup` properly. See §8 action item #2.

### Deliberately excluded shared tools

These are valid shared tools held back from the chat surface to keep the LLM's tool-choice space small + avoid spurious calls:

- `analyze_scene`, `suggest_scene_cut` — research-assist; GM should call only deliberately
- `get_encounter_suggestions` — replaced by `quick_research` in chat
- `personalize_content`, `generate_engagement_hooks` — research-assist
- `batch_generate` — advanced generation, use per-type generators instead
- Most individual `get_*` worldpack tools — replaced by `quick_research`
- `load_world_summary` — used at session setup, not mid-session

---

## 5. Registration coverage

All 141 shared tools register cleanly:

- **MCP server**: aggregated in `packages/mcp-server/src/tools/index.ts` via `toMCPTools()` per domain → 141 shared + 16 MCP-only = 157.
- **AI SDK chat**: `apps/web/src/lib/active-tools.ts` calls `toAISDKTools()` and gates per-phase → 68 active across phases.
- **World-gen workflow**: `packages/agents/src/subagents/content-generator.ts` filters to its own subset (the 12 `generate_*` tools + `save_generation_result` + `assemble_world_pack`).

**No orphans** — every shared tool is reachable via at least one transport. Earlier audits flagged 30+ orphans against an outdated registration map; the current MCP server picks up everything.

---

## 6. Drift between code and `CLAUDE.md`

The repo-root `CLAUDE.md` "MCP Tools" section is the human-facing tool catalog. It drifts from reality.

### Documented in CLAUDE.md but doesn't exist as a shared tool (5)

| CLAUDE.md says                            | Reality                     |
| ----------------------------------------- | --------------------------- |
| `export_world_pack` (World Pack Tools)    | Exists in MCP-only — see §3 |
| `validate_world_pack` (World Pack Tools)  | Exists in MCP-only — see §3 |
| `start_augmentation` (Augmentation Tools) | Exists in MCP-only — see §3 |
| `merge_augmentation` (Augmentation Tools) | Exists in MCP-only — see §3 |
| `get_session` (Session Tools)             | Does not exist anywhere     |

The first four are honest — they ARE registered with MCP, just not as shared tools. CLAUDE.md doesn't distinguish, which reads as if they're shared. The fifth (`get_session`) was likely renamed to `load_session` and the doc kept the old name.

### Exists in code but missing from CLAUDE.md (29)

Mostly recent gameplay surfaces that haven't been captured in the doc:

- **Inventory** (9): `add_item`, `remove_item`, `use_item`, `equip_item`, `unequip_item`, `transfer_item`, `modify_gold`, `upgrade_inventory`, `list_inventory`
- **Shop** (3): `browse_shop`, `buy_item`, `sell_item`
- **Dialogue** (2): `start_dialogue`, `advance_dialogue`
- **Imagegen** (4): `generate_scene_image`, `generate_portrait`, `generate_item_art`, `generate_world_images`
- **Sessions extras** (2): `set_play_mode`, `update_pacing_state`
- **Generation extras** (3): `generate_conditions`, `batch_generate`, `get_generation_status`
- **Players extras** (1): `update_companion_state`
- **Other** (5): `roll_custom_test`, `take_rest`, `set_party_location`, `get_stress`, `load_session` (was `get_session` in doc)

---

## 7. Duplicate definitions

Two name collisions in `packages/tools/src/`:

| Name           | Locations                                           | Effect                                               |
| -------------- | --------------------------------------------------- | ---------------------------------------------------- |
| `add_note`     | `sessions/add-note.ts`, `notes/add-note.ts`         | The `sessions/` version wins (later in barrel order) |
| `search_notes` | `sessions/search-notes.ts`, `notes/search-notes.ts` | The `sessions/` version wins                         |

Both `notes/*` files appear unused. Safe to delete — see §8 action item #3.

---

## 8. Pre-publish action list

Categorized by impact, ordered by leverage:

### Block publish

None. Every tool is registered, no name collisions cause runtime errors, and the duplicate definitions resolve deterministically.

### Should fix before publish

1. **Update `CLAUDE.md` "MCP Tools" section.** 29 missing tools, 5 stale names. Fastest path: regenerate the lists from this doc — copy each §2 table's tool names into the corresponding CLAUDE.md section + add three new sections (Inventory, Shop, Dialogue). Estimated effort: 30 min.

2. **Fix `batch_lookup` reference in `active-tools.ts`.** It's listed in the "always-on" set but doesn't exist as a shared tool. Either rename the reference to `quick_research` (probably the original intent — `quick_research` is the lookup tool) or implement a proper `batch_lookup` if the multi-entity-in-one-call use case is real. Decide before publish.

3. **Delete the `notes/` duplicate files.** `packages/tools/src/notes/add-note.ts` and `notes/search-notes.ts` shadow the `sessions/` versions; the `sessions/` versions win at registration. Drop the `notes/` directory + remove from the package barrel. Pure cleanup, no behavior change.

### Defer

4. **Consider promoting MCP-only tools to shared.** `export_world_pack`, `validate_world_pack`, `start_augmentation`, `merge_augmentation` are world-pack management actions the AI SDK chat doesn't currently need but might want eventually (e.g. an in-chat "validate this pack" command). Promotion is mechanical: copy the implementation into `packages/tools/src/worldpack/`, wrap with `defineSharedTool`, update MCP registration to import from shared. No urgency.

5. **Consider an alphabetical convention for the per-domain barrel order.** The `sessions/` vs `notes/` collision was caused by registration order (later wins). An alphabetical or explicit-import barrel would catch this at code-review time.

---

## How to keep this doc fresh

Run these commands and reconcile any drift:

```bash
# Total shared-tool count
grep -rh defineSharedTool packages/tools/src | wc -l

# Per-domain count
for d in packages/tools/src/*/; do
  echo "$(basename $d): $(grep -rh defineSharedTool $d | wc -l)"
done

# Find duplicate names
grep -rh 'name: "' packages/tools/src | sort | uniq -d

# Tools missing from CLAUDE.md
diff \
  <(grep -rho 'name: "[^"]*"' packages/tools/src | cut -d'"' -f2 | sort -u) \
  <(grep -oE '`[a-z_]+`' CLAUDE.md | tr -d '`' | sort -u) \
  | head -50
```

If a future audit reports a different count than this doc, this doc is wrong — the code wins.
