# Chat Flow & Tool Ergonomics Audit

**Status:** Draft, written 2026-05-06.
**Trigger:** [MYTHX-14](https://linear.app/protolabsai/issue/MYTHX-14) — GM heals player in chat but party sidebar shows pre-heal state. The bug surfaced a class of issues, not a single fix; this audit covers the broader chat→tool→state→UI pipeline.

**Audience:** the engineer about to do the structural cleanup. Reads top-to-bottom; the prioritized action list at the end is what you take to work.

---

## 1. The pipeline as it stands today

```text
client                             server                                           bus + clients
──────                             ──────                                           ─────────────
useChat (DefaultChatTransport)
  ├─ POST /api/chat ──► route.ts ──► streamText({ tools })
  │                       │              │
  │                       │              ▼
  │                       │      AI SDK invokes tool ──► sharedTool.handler
  │                       │                                  │   side-effects on
  │                       │                                  │   ctx.sessions etc.
  │                       │                                  │   then emits domain
  │                       │                                  │   event on session:{id}:{domain}
  │                       │                                  ▼
  │                       │                            eventBus.publish ──► WS server-side relay
  │                       │                                                   (server.ts:431)
  │                       │                                                       │
  │                       │                                                       ▼
  │                       │                                        ws.send to subscribed clients
  │                       │                                                       │
  │                       ▼                                                       ▼
  │              streams tool-call delta back            useEventBusContext.subscribe
  │              to client over SSE                              │
  │                       │                                      ├─► useGameStateSync ──► dispatch
  │                       ▼                                      │       (GameStateContext reducer)
  │              GameChatMessages renders                        │              │
  │              CharacterUpdateCard from                        │              ▼
  │              tool-result payload                             │       PartyPanel reads
  │              ── this is path A ──                            │       state.characters
  │                                                              │       ── this is path C ──
  │                                                              ▼
  │                                                     GameEventFeed renders
  │                                                     CharacterUpdateCard from
  │                                                     bus event payload
  │                                                     ── this is path B ──
```

**Three rendering paths for the same kind of state change:**

- **Path A** — inline in chat, driven by tool-result on the AI SDK message stream. Always renders if the tool ran. Source: `apps/web/src/components/chat/GameChatMessages.tsx:419`.
- **Path B** — inline in chat, driven by WebSocket event-bus. Rendered by `GameEventFeed`. Source: `apps/web/src/components/game-events/GameEventFeed.tsx:114`.
- **Path C** — party sidebar (`PartyPanel`), reads `useGameState().characters`, mutated by `useGameStateSync` on bus events.

A and C diverge any time the bus event doesn't reach C (WebSocket dropped, channel mismatch, payload missing the `character` snapshot, etc.) — which is exactly what MYTHX-14 looks like in the screenshot.

---

## 2. Concrete bugs (causal, not speculative)

### 2.1 `apply_damage` doesn't update the sidebar

`apply_damage` emits **only** `DAMAGE_TAKEN` on the `:combat` channel with a combat-only payload (`packages/tools/src/combat/apply-damage.ts:45`). `useGameStateSync` consumes `DAMAGE_TAKEN` to dispatch `UPDATE_COMBAT` (`apps/web/src/hooks/use-game-state-sync.ts:215`), which only updates `state.combat`. **No `UPDATE_CHARACTER_HP` or `UPDATE_CHARACTER` is dispatched.**

So when the GM heals via `apply_damage` with negative damage, or applies any damage at all:

- Path A (inline tool-call card) shows the new HP — it reads the tool's return payload directly. ✓
- Path C (sidebar) keeps the old HP. ✗

This generalizes: every tool that mutates a character's `hp`/`stress`/`conditions`/`inventory` but emits a domain event (DAMAGE_TAKEN, ITEM_EQUIPPED, CONDITION_APPLIED, ITEM_PURCHASED…) instead of `CHARACTER_UPDATED` will desync the sidebar.

### 2.2 The `UPDATE_CHARACTER` reducer replaces, doesn't merge

`gameStateReducer` case `UPDATE_CHARACTER` (`apps/web/src/contexts/GameStateContext.tsx:317`) does `c.id === action.payload.id ? action.payload : c`. The emitted payload from `update_character` (`packages/tools/src/characters/update-character.ts:238`) is a **partial CharacterSnapshot** — only `id, name, hp, maxHp, conditions, isPlayer, stress`. It's missing `inventory`, `trauma`, `flags`, `level`, `traits`, `archetypeId`, `currentLocationId`, etc.

So a successful sync silently strips half the character. The sidebar in MYTHX-14 may have rendered correctly at first then lost its inventory/flags display on the next CHARACTER_UPDATED.

### 2.3 No replay on WebSocket reconnect

`useGameStateSync` only subscribes when `isConnected`. If the WS drops mid-turn (browser tab backgrounded long enough, network blip, dev-server restart), every event during the disconnect is lost. The hook never refetches `/api/sessions/{id}` on reconnect to catch up — there's no `refreshState()` call paired with the connection lifecycle.

Combined with 2.1, this is a likely contributor to MYTHX-14 even when the tool emits the right events: a dropped WS during the heal turn means C never gets the update, A still renders fine because it's inline.

### 2.4 Two HP cards in chat with subtly different shapes

`CharacterUpdateCard` is rendered from two call sites with **different prop sets**:

- `GameChatMessages.tsx:419` — passes `currentHp/maxHp` from `output.currentState.hp.current/max` and `conditionsAdded` from `currentState.conditions`. **Doesn't pass `hpChange`.**
- `GameEventFeed.tsx:114` — passes the bus event payload, which (per `emitCharacterUpdated`) includes the change deltas.

Effect: the inline tool-call card never shows the `+3` heal amount or `-2` damage badge that the same card would show when rendered from a bus event. (The screenshot's "+3 HP" is the GM's narrative text inside the tool's `changes[]` array, not the structured `hpChange` field.)

Two card paths for the same UX is also a maintenance hazard — the `update_character` tool's output shape and the `CHARACTER_UPDATED` event payload are evolving independently.

---

## 3. Tool ergonomics — why the AI fails to call tools

The user reports "lots of failed dice rolls etc." Looking at the tool surface:

### 3.1 Tools fall on a difficulty curve

| Easy for the model                                           | Hard for the model                                                                                                                                    |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `roll_dice({ expression: "2d6+3" })` — string in, result out | `roll_test({ sessionId, characterId, difficulty, position, effectLevel, modifiers, advantageSources, disadvantageSources, autoTickClockIds })`        |
| `frame_scene({ locationId })`                                | `start_combat({ combatants: [{ id, name, hp, maxHp, initiative, ... }] })`                                                                            |
| `add_note({ text })`                                         | `update_character({ characterId, addCondition, removeCondition, addTrauma, removeTrauma, hp, ... })` — many optional fields, partial-update semantics |

`roll_test`'s difficulty alone has two valid shapes — `number | "EASY" | "STANDARD" | "HARD" | "EXTREME"` — and the AI consistently passes `"medium"` or `"normal"` (not in the enum), which fails Zod validation. Symptoms reach the user as "the AI rolled but nothing happened" because the failure happens before any side-effect or event.

### 3.2 Implicit context the AI must remember

Every state-mutating tool requires `sessionId` and usually `characterId`. The system prompt mentions them, but there's no parameter-default mechanism — the AI has to thread them through every call. When the prompt context gets long (combat with many turns, dialogue history), the model occasionally drops or hallucinates them.

### 3.3 Partial-update tools with a hundred optional fields

`update_character` accepts almost every mutable character field as an optional input. The model has to (a) decide which subset to send, (b) get the field name right, (c) get the value shape right (e.g., `addCondition` is a string but `addTrauma` is `{ name, severity }`). When the model picks the wrong field — `condition` instead of `addCondition`, say — Zod silently drops it, no event is emitted, the chat says "Dutch is wounded" but nothing changes.

### 3.4 What's likely actually failing in production

The training pipeline (PR #384/385) is now logging tool-call payloads to `gameplay_events`. **You can ground this section in real failure data** — the next concrete step in this audit is to run a query like:

```sql
SELECT
  json_extract(payload, '$.tool_name') AS tool,
  json_extract(payload, '$.error') AS error,
  COUNT(*) AS n
FROM gameplay_events
WHERE event_type = 'tool_call'
  AND json_extract(payload, '$.error') IS NOT NULL
GROUP BY tool, error
ORDER BY n DESC;
```

against a real session and tier the fixes from the actual failure histogram instead of guesses. (At time of writing, no production session data exists; this is a pickup item.)

---

## 4. The bigger lever: event-bus-led state derivation

The pipeline today has a single mutation lane: the AI must call the right tool with the right args. Every other path through (text the AI generated, narration, dice-roll natural-language results) is **descriptive only** — it never reaches state.

This is the core of the user's frustration: when the AI gets it wrong, state silently falls behind. The fix isn't to make the AI more reliable — that's an LLM-quality dial we don't fully control. The fix is **to add a complementary lane that derives state from the agent's output even when the agent didn't call the right tool**.

### 4.1 What "event-bus-led derivation" means concretely

A server-side post-processor that runs after each `streamText` step (or at turn end) and:

1. Reads the agent's output text + tool calls + tool results.
2. Pattern-matches state-change phrases that should have been tool calls but weren't:
   - `"+3 HP"`, `"loses 2 HP"`, `"is healed"`, `"falls unconscious"` → enqueue an `update_character` invocation server-side.
   - `"the bandit dies"`, `"the door opens"` → enqueue a state mutation.
   - `"rolls a 17"` → enqueue a `dice_rolled` event for record-keeping even if the AI rolled in its head.
3. Executes the derived tool calls server-side before returning the turn.

This isn't a new idea — it's the "executor agent reviews the narrator agent" pattern. It's heavy to build well but pays off because the AI can be loose narratively while state stays tight.

### 4.2 What stays AI-driven vs derived

| Stays AI-driven                                                      | Derived from output                                |
| -------------------------------------------------------------------- | -------------------------------------------------- |
| Choosing **which** tool to call (semantic decisions)                 | Backstop coverage when the AI forgot               |
| Anything with side-effects beyond state (image gen, web search)      | HP / condition / inventory changes the AI narrated |
| Skill-test invocation (the AI picks the skill, position, difficulty) | Recording the roll if the AI just stated a number  |
| Combat decisions (target, action)                                    | HP/death updates that follow from those decisions  |

The principle: **the AI proposes, the server commits.** Today the AI both proposes AND commits, and when its commit fails, no one notices.

### 4.3 Lighter weight version

Before the full pattern-matching post-processor, a simpler win: **make every tool that mutates _snapshot-backed_ character state (hp / conditions / stress) also emit `CHARACTER_UPDATED`**. That fixes 2.1 (the heal-sync bug) without any new infrastructure — `apply_damage`, `take_rest`, `add_combat_condition`, and `use_item` (when the effect actually heals) gain a final `emitCharacterUpdatedFor()` call alongside their domain event. Inventory-only tools (`equip_item`, `add_item`, `remove_item`, etc.) deliberately stay on the inventory channel until the `CHARACTER_UPDATED` payload shape (and the sidebar) grow inventory fields — emitting from them today would be a no-op because the snapshot doesn't carry inventory.

This is the **P0 patch.** The post-processor in §4.1 is a P2 architectural shift.

---

## 5. Prioritized action list

### P0 — heal-sync fix (1-2 days)

1. **Add `CHARACTER_UPDATED` emission to every tool that mutates _snapshot-backed_ character state (`hp` / `conditions` / `stress`).** Today the only tools that emit it are `update_character`, `flashback`, `push_roll`, `recover_stress`, `resist_consequence`. Tools that mutate snapshot-backed state but DON'T emit it: `apply_damage`, `attack` (defender side), `take_rest`, `add_combat_condition`, and `use_item` when the effect actually heals. Each should call `emitCharacterUpdatedFor()` after persisting state — pattern in `packages/tools/src/events/character-state.ts`. **Inventory-only tools** (`equip_item`, `unequip_item`, `add_item`, `remove_item`, `transfer_item`, `buy_item`, `sell_item`) deliberately stay on the inventory channel: the snapshot payload doesn't carry inventory, so emitting `CHARACTER_UPDATED` from them would be a no-op for the sidebar and a misleading marker for future readers. Once the snapshot/sidebar grows inventory fields, fold them in.

2. **Switch the `UPDATE_CHARACTER` reducer from replace to merge.** `apps/web/src/contexts/GameStateContext.tsx:317` — change `action.payload` to `{ ...c, ...action.payload }` so partial-update payloads don't strip unrelated fields.

3. **Add WS-reconnect refresh.** `useGameStateSync` should call `refreshState()` once when `isConnected` flips false→true. Catches up on missed events without churning the bus. ~5 lines.

### P1 — tool ergonomics (1 week)

1. **Tighten `roll_test` difficulty input** — drop the union, make it `"easy" | "standard" | "hard" | "extreme"` only (lowercase to match the AI's natural casing), with a side helper for callers who genuinely have a numeric DC. Numeric DC is rare; the union is what's tripping the AI.

2. **Split `update_character` into intent-named tools** — `heal_character({ characterId, amount })`, `damage_character({ characterId, amount })`, `apply_condition({ characterId, condition })`, `remove_condition({ characterId, condition })`. Keep `update_character` for power users. Intent-named tools are easier for the AI to pick correctly than a kitchen-sink update.

3. **Audit dice/test failures from real session data** — run the SQL in §3.4 once gameplay_events has population, ship a focused fix per top-N failure mode.

### P2 — event-bus-led derivation (multi-week)

1. **Single source of truth for HP/condition cards in chat** — reconcile the two `CharacterUpdateCard` call sites (paths A and B in §1) so they consume the same shape from the same place. Dropping path A in favor of path B is the cleanest version: every state change becomes a bus event the GameEventFeed renders, no tool-result-driven inline cards.

2. **Build the post-processor in §4.1.** Start narrow — just HP changes detected from `+N HP` / `-N HP` regex in agent output. Measure with the gameplay_events training data: how often does the AI describe an HP change without calling the tool? If it's >5%, the post-processor is worth it.

3. **Make `sessionId` and `characterId` implicit.** Today the AI threads them through every call. Inject via `ToolContext` during `toAISDKTools` registration so the AI never has to pass them. Reduces the failure surface by ~half.

---

## 6. Open questions

- **Where do failed tool calls land?** Zod validation failures inside the AI SDK adapter — do they surface as visible chat errors, or silently no-op? (Reading `apps/web/src/lib/tool-adapter.ts` is the next step before P1.6.)
- **What's the right boundary for derived state?** If the AI says "you take 3 damage" and the post-processor commits a `damage_character` call, does that show up to the player as "AI did this" or as if the AI tool-called it? UX call.
- **Do paid users see the same desync?** This audit assumes the failures are model-generic. If paid users hitting different LLMs see fewer failures, the fix priority order changes (more polish on hosted-model behavior, less on derivation).

---

## 7. Pickup brief for the next engineer

If you're picking this up cold:

1. **P0.1 has shipped (PR #389).** The shared helper is `emitCharacterUpdatedFor` in `packages/tools/src/events/character-state.ts`; `apply_damage`, `attack`, `take_rest`, `add_combat_condition`, and `use_item` all call it. If you're extending coverage to a new tool, copy the pattern from `apply_damage.ts` and add a regression case to `character-state-sync.test.ts`. Inventory-only tools (`equip_item`, `add_item`, etc.) intentionally don't emit it — the sidebar doesn't read inventory yet, and the snapshot payload doesn't carry inventory fields. That's a follow-up once the sidebar grows that surface.

2. **Read this audit's §3.4 and run the SQL** before P1. The training pipeline (PR #384/385) is what makes data-driven prioritization possible — use it.

3. **Don't go straight to §4.1's post-processor.** It's tempting because it's architecturally clean, but P0 + P1 fix 80% of the user-visible pain at 10% of the cost. Validate the cheaper fixes work before building the heavy lane.

4. The Linear ticket is **MYTHX-14** — that's what closes when P0 ships.
