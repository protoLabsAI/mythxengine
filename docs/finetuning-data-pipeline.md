# Fine-Tuning Data Pipeline — Capturing Gameplay for Model Training

**Status:** **Phase 2 shipped + extended (full corpus capture incl. tool calls, `turn_id` grouping, correlation IDs, synthetic-traffic tagging — last extended via #418 + #421).** **Phase 3 shipped via #417** — `packages/training-export/` package with OpenAI-SFT and DPO shapers. **Phase 4 (thumbs UI + regenerate signal) is in flight.** Phase 5 (upload pipeline) is not yet started — see §11 below for the pickup brief.

**Audience:** The engineer who's going to wire up post-RC training data collection. Pairs with [`docs/telemetry-system-spec.md`](./telemetry-system-spec.md) (product analytics, separate concern) and the existing OTel/Langfuse setup in `apps/web/src/instrumentation.ts` + `packages/agents/src/telemetry.ts`.

**Decision context:**

- We ship the v0.2.0-rc demo with **bundled gateway key** + **forced telemetry on** so closed-beta testers play through our proxy. Every LLM call lands in Langfuse with a per-install fingerprint, full session grouping, token counts, and tool-call payloads.
- This gives us observability _now_. It does **not** give us a fine-tuning corpus _automatically_. The gap is the subject of this doc.
- The long-term goal is a model fine-tuned (or LoRA'd) on gameplay traces that knows how to GM in our specific style — calling our tools, voicing our narrator, pacing scenes the way our system prompt asks for. That model becomes a moat: nobody else has 10k hours of "what good play looks like in this engine."

---

## 1. Goal and non-goals

### Goal

Build a pipeline that turns live gameplay into a labeled training corpus, suitable for:

- **SFT** on narrator voice + system-prompt adherence (cheapest, fastest signal).
- **DPO / preference pairs** on tool-call quality (chose the right tool, in the right order, with the right args).
- Eventually: **reward modeling** for whole-session "did this play well?" judgments — but only after we have signal that the simpler approaches plateau.

### Non-goals

- We are **not** trying to replace the gateway model. The fine-tune is a fallback and a differentiator, not the primary inference path during the demo.
- We are **not** capturing data for general-purpose chat training. Every datum is gameplay-shaped.
- We are **not** building a feedback marketplace. Reward signals stay implicit + lightweight unless a user explicitly thumbs a turn.

---

## 2. What Langfuse gives us today (and where it falls short)

### 2.1 The good

After this RC, every chat turn / world-gen run / AI-companion decision / narrator generation / act summary lands in Langfuse with:

- Full prompt and completion text (`gen_ai.*` semconv attributes).
- Tool-call payloads (the AI SDK auto-instruments these).
- Token usage + cost.
- A parent span per game (`withSessionSpan`) so a whole session is one trace.
- `langfuse.user.id` = per-install UUID (anonymous fingerprint).
- `langfuse.session.id` = our `sessionId` so a single game is groupable.

You can already query Langfuse for "all chat turns where the model called `apply_damage` then immediately called `end_combat`" or "all narrator outputs longer than 200 tokens" or "all turns where token cost exceeded $0.05." That's enough for _observability_. It is not enough for _training_.

### 2.2 The gaps

Three things are missing if you want to hand a JSONL to a fine-tuning job:

1. **No outcome labels.** Langfuse captures inputs/outputs but doesn't know whether a turn was _good gameplay_. Training on the raw stream means the model learns the average of every turn — including the ones the user immediately undid, the ones they laughed at as bad, the ones that crashed. SFT on garbage is worse than no SFT.
2. **OTel JSON shape is verbose and lossy.** Spans nest, attributes flatten, prompt strings get truncated by some collectors. Reconstructing a clean `(messages[], chosen, rejected)` tuple for DPO requires meaningful ETL — possible, not free.
3. **Spans aren't gameplay-aware.** A trace shows you "AI companion called these tools in this order." It doesn't show you the _session state diff_ — what changed in the world because of those calls, what dice came up, what the narrator said next. Without the surrounding gameplay context, the model can't learn the cause/effect chain that makes a good GM.

The fix isn't to replace Langfuse. The fix is to add a **structured gameplay event log** that lives alongside it.

---

## 3. The gameplay event log

A SQLite append-only table per session that captures every domain-level event in one canonical shape. This becomes our primary training corpus. Langfuse stays for observability and post-hoc QA.

### 3.1 Schema

```sql
CREATE TABLE gameplay_events (
  -- Identity
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id      TEXT    NOT NULL,
  turn_id         TEXT,             -- groups events that happened in one chat turn
  trace_id        TEXT,             -- OTel trace_id, links to Langfuse
  span_id         TEXT,             -- OTel span_id of the originating span

  -- What happened
  event_type      TEXT    NOT NULL, -- enum, see §3.2
  actor           TEXT    NOT NULL, -- 'gm' | 'player' | 'ai_companion' | 'narrator' | 'system'
  actor_id        TEXT,             -- characterId / playerId / 'narrator' / etc.

  -- Payload — JSON, shape varies by event_type
  payload         TEXT    NOT NULL, -- JSON

  -- Optional reward signals attached at write time
  -- (most events leave these NULL; we attach later via UPDATE)
  was_undone      BOOLEAN,          -- did the player rewind/regenerate?
  was_thumbed     INTEGER,          -- -1 / 0 / +1 if the player rated this turn
  caused_crash    BOOLEAN,          -- did the next event raise an unhandled error?

  -- Time
  created_at      INTEGER NOT NULL  -- epoch ms
);

CREATE INDEX idx_gameplay_events_session ON gameplay_events(session_id, created_at);
CREATE INDEX idx_gameplay_events_turn    ON gameplay_events(turn_id);
CREATE INDEX idx_gameplay_events_trace   ON gameplay_events(trace_id);
CREATE INDEX idx_gameplay_events_type    ON gameplay_events(event_type);
```

This table lives in the same SQLite database the rest of the desktop runtime uses (`packages/storage`). Append-only — no UPDATEs to payload, no DELETEs. Reward signals get attached via UPDATE on the dedicated columns only. This buys us reproducibility: "what did the model see at turn N?" has a single answer forever.

### 3.2 Event types

The enum is closed. Anything that doesn't fit one of these is either (a) not interesting for training or (b) a sign the enum needs to grow — but only by deliberate addition, not free-form strings.

| `event_type`         | `actor`         | What it captures                                                                  |
| -------------------- | --------------- | --------------------------------------------------------------------------------- |
| `chat_turn_started`  | gm              | Beginning of a `/api/chat` call. Payload: `{ messages, system_prompt_hash }`.     |
| `tool_call`          | gm/ai_companion | One tool invocation. Payload: `{ tool_name, args, result, duration_ms }`.         |
| `narrator_generated` | narrator        | One narrator output. Payload: `{ trigger_tool, text, prompt }`.                   |
| `dice_rolled`        | system          | Every roll. Payload: `{ expression, total, components, outcome, position }`.      |
| `combat_event`       | system          | start/end/turn/damage. Payload: `{ subtype, combatant_id, hp_before, hp_after }`. |
| `character_event`    | system          | `CHARACTER_UPDATED`: `{ characterId, characterName, changes }`. `STRESS_CHANGED`: `{ characterId, characterName, previousStress, newStress, maxStress, reason, cost?, recovered? }`. |
| `clock_ticked`       | system          | Situation clock advance. Payload: `{ clock_id, stage_before, stage_after }`.      |
| `time_advanced`      | system          | `advance_time` resolved. Payload: `{ minutes, day_before, day_after }`.           |
| `scene_framed`       | gm              | `frame_scene` output. Payload: `{ location_id, description }`.                    |
| `player_action`      | player          | Free-text input from a human player. Payload: `{ text, character_id }`.           |
| `player_regenerated` | player          | Player hit "regenerate." Payload: `{ regenerated_event_id }`.                     |
| `player_rated`       | player          | Thumbs up/down. Payload: `{ rated_event_id, score }`.                             |
| `session_milestone`  | system          | "Player reached act 2," "first combat won." Payload: `{ milestone, context }`.    |
| `session_ended`      | system          | Final event for the session. Payload: `{ duration_ms, turn_count, reason }`.      |

We've already got most of these flowing through the EventBus — `eventBus.publish("session:*:state", …)` etc. The work is **subscribe once at the storage layer and write each one to `gameplay_events`**. A single sink module, not 50 callsite changes.

### 3.3 What we deliberately don't capture

- **PII:** character names the user typed, free-text player actions get stored only if the user opts in (see §6). Default-off.
- **System prompt full text:** stored as a **hash** + version reference. The prompt itself lives in `packages/prompts` under git, so a hash is enough to look it up. Saves 2-5 KB per turn.
- **World pack contents:** referenced by `world_pack_id` + `compiled_version` only. Same logic.
- **Tool call results larger than ~10 KB:** truncated with a marker. We rarely need the full payload for training; the args + first chunk is enough.

### 3.4 Why SQLite, why not just Langfuse?

| Concern                              | Langfuse alone                          | SQLite event log                |
| ------------------------------------ | --------------------------------------- | ------------------------------- |
| Lives where users play               | Cloud, requires network                 | Local, works offline            |
| Survives Langfuse outage / migration | No                                      | Yes                             |
| Queryable with SQL for ETL           | Has API but rate-limited + JSON munging | `SELECT … WHERE event_type = …` |
| Captures full tool result payloads   | Truncated by some collectors            | Bounded by us (10 KB/event)     |
| Cost                                 | Per-event pricing scales w/ users       | Free, on-device                 |
| Reward-signal attachment             | Custom scores API (extra hop)           | UPDATE one column               |
| User can inspect/delete their data   | Hard (cloud)                            | Trivial (local file)            |

The local-first store is also the right answer for the **trust story**. We can ship "your gameplay log lives on your machine; uploads happen only when you opt into the training program" as a single sentence. With Langfuse alone we can't, because traces leave the device by default.

---

## 4. Reward signals — turning the log into preferences

A raw event stream is SFT-grade data. To get DPO pairs, we need _preferences_: "given this state, output A was preferred over output B."

### 4.1 Implicit signals (no UI work needed)

Every signal below is computable from the event log alone.

| Signal                     | Computed from                                               | What it tells us                              |
| -------------------------- | ----------------------------------------------------------- | --------------------------------------------- |
| **Regeneration**           | `player_regenerated` events                                 | The output was bad enough to retry. Strong.   |
| **Session length**         | time between first and last event                           | Long session = engaging. Weak but cheap.      |
| **Returning user**         | new `session_started` from same `install_id` after >24h gap | The product hooked them. Cohort signal.       |
| **Crashed turn**           | tool result + immediate session end / error span            | Don't train on broken outputs. Negative.      |
| **Player undo**            | session save → load older snapshot                          | Same as regenerate, weaker signal.            |
| **Tool-call success rate** | `tool_call` payloads with non-error results                 | Good GM = tools succeed. Per-tool stratified. |

Implicit signals are what make this feasible. We can build a usable preference dataset purely from "what did the player do next" without ever asking them to rate anything.

### 4.2 Explicit signals (small UI surface, high quality)

Two affordances, ship together post-RC:

1. **Thumbs on narrator output.** Every `narrator_generated` event renders a tiny ⬆/⬇ in the chat. Click writes a `player_rated` event. We get gold-standard preference pairs.
2. **"Bookmark this moment."** A user marks a turn they thought was great. Used as a SFT positive example (and a marketing pull-quote source).

Don't ship more than these two until they prove signal. Every UI element is a thing that can be ignored or worse, gamed.

### 4.3 Reward signal attachment timing

Rewards land **after** the event they reward. The pipeline is:

1. Event written. `was_undone` / `was_thumbed` / `caused_crash` are NULL.
2. Player takes a follow-up action (regenerate, thumb, crash, session ends).
3. A small reconciler (`packages/storage/src/training/reward-attacher.ts`) reads recent events and back-fills the reward columns based on rules in §4.1.

Run the reconciler on a debounced timer (every 30s during play) and once at session end. Cheap.

---

## 5. Pipeline: raw events → curated dataset

Three stages. Each is a separate module, each is independently runnable.

### 5.1 Stage 1: capture (lives in the desktop app)

- Subscribe `EventBus` → write to `gameplay_events`.
- Run reward reconciler on a timer.
- Single module, ~150 LOC. **This is the only thing the RC build needs.** Everything below runs offline / in a notebook / after data has been uploaded.

### 5.2 Stage 2: export (offline tool, runs against an uploaded SQLite or against the local one)

```bash
# Pseudocode CLI
mythx-training export \
  --db ~/Library/Application\ Support/mythxengine/gameplay.db \
  --since 2026-04-01 \
  --out ./data/raw-2026-04.jsonl
```

Outputs one JSONL line per turn:

```jsonc
{
  "turn_id": "abc123",
  "session_id": "xyz",
  "install_id": "anon-uuid",
  "system_prompt_hash": "sha256:...",
  "world_pack_id": "the-drowned-cathedral",
  "events": [
    /* ordered events from this turn */
  ],
  "rewards": {
    "regenerated": false,
    "thumbed": null,
    "next_session_within_24h": true,
  },
}
```

This is the canonical intermediate form. All downstream training-data formats derive from it.

### 5.3 Stage 3: format-specific shapers (one per training method)

| Trainer       | Input format                                  | Shaper                     |
| ------------- | --------------------------------------------- | -------------------------- |
| OpenAI SFT    | `{messages: [...]}`                           | `shapers/openai-sft.ts`    |
| HF SFT        | `{prompt, completion}`                        | `shapers/hf-sft.ts`        |
| DPO           | `{prompt, chosen, rejected}` from regen pairs | `shapers/dpo-pairs.ts`     |
| Tool-call SFT | `{messages, tools[], expected_tool_calls[]}`  | `shapers/tool-call-sft.ts` |

Shapers are pure functions over the canonical JSONL. Add new ones as new fine-tuning targets emerge.

---

## 6. Privacy and consent

Three levels of opt-in. Default is the most conservative setting that still gets us useful data.

| Level         | What's captured                                        | What's uploaded                | Default       |
| ------------- | ------------------------------------------------------ | ------------------------------ | ------------- |
| **Off**       | Nothing                                                | Nothing                        | (post-demo)   |
| **Anonymous** | All events, free-text scrubbed, character names hashed | Aggregated counts only         | Demo build ✅ |
| **Full**      | All events including free-text and character names     | Full event log w/ install UUID | Opt-in only   |

For the v0.2.0-rc demo, we're at **Anonymous** with telemetry forced on (testers get free inference; that's the trade). After the demo the default flips to **Off** and full data collection becomes a "join the training program" opt-in with a clear value-exchange (perks? early-access models? credits?).

Free-text scrubbing happens **at write time**, not at export time. If a user opts up to Full later, we don't retroactively reveal what they typed — we start capturing it from then on.

---

## 7. Training methodology — what to actually do with the data

Stratified by signal-to-noise ratio and effort.

### 7.1 First fine-tune: narrator voice (SFT, easy)

- **Target:** A 7-13B model (Llama-3.1-8B or Mistral-Nemo) LoRA-fine-tuned on `narrator_generated` events with `was_thumbed != -1`.
- **Why first:** Narrator output is bounded (50-120 words), self-contained (no tool-calling), and has a clear voice in our system prompt. Easy to evaluate, easy to A/B against the gateway model.
- **Data needed:** ~5k thumbs-positive narrations. At even 1% thumb-rate that's 500k narrations played, which is 5k-10k sessions. Achievable in a few months of beta.
- **Eval:** Hold out 200 thumbs-positive narrations, measure perplexity + win-rate vs. gateway model in human comparison.

### 7.2 Second fine-tune: tool-call discipline (SFT or DPO)

- **Target:** Same base model, fine-tuned on `chat_turn → tool_call` chains where the turn wasn't regenerated and didn't crash.
- **Why second:** Tool calling is where smaller open models are weakest. If we can get an 8B model calling our 116 tools correctly, the cost story changes meaningfully.
- **Data:** Every non-regenerated turn is positive. Every regenerated turn gives us a DPO pair (rejected = first attempt, chosen = the one the player accepted).

### 7.3 Don't bother yet

- **RLHF / PPO:** Reward model needs preference data we don't have at scale. Defer until SFT plateaus.
- **Whole-session reward modeling:** Same. The signal is too sparse and too noisy at < 10k sessions.

---

## 8. Phased plan

### Phase 1 — RC demo (now, already shipped)

- ✅ Langfuse forced on, per-install fingerprint, session grouping.
- ✅ Demo gateway key bundled.

Everything below is post-RC, sized as 1-2 day chunks unless noted.

### Phase 2 — Capture (shipped — PR #384 + #385, extended through #421)

- [x] `gameplay_events` SQLite table + migration → `packages/storage/src/sqlite/schema.ts`
- [x] EventBus → table sink module → `packages/storage/src/training/sink.ts`
- [x] Reward reconciler → `packages/storage/src/training/reward-attacher.ts`
- [x] Privacy filter at write time (Anonymous level — free-text + character-name hashing, 10 KB tool-result truncation)
- [x] Unit tests on the sink + reconciler (~26 tests in `packages/storage/src/__tests__/training.test.ts`)
- [x] **Initial emit sites** wired up: `CHAT_TURN_STARTED` + `NARRATOR_GENERATED` (chat route), `SCENE_FRAMED` (frame_scene tool). `SESSION_ENDED` emitter exists, no production emit site yet.
- [x] Reconciler scheduled on every persisted event via `onEventInserted` hook → debounce kicks in during play, not just on shutdown.
- [x] `MYTHX_TRAINING_CAPTURE` env var (`off | anonymous | full`) — defaults to `anonymous`. Validates against the union with a fall-through to `anonymous` on typo.
- [x] **Tool-call corpus completeness (#418):** `CHAT_STREAM_TOOL_RESULT` from the `chat` channel now maps to `tool_call` rows with `{ tool_name, args, result }` payload. Sink subscribes to `session:*:chat`. Closes the gap that previously left tool-call discipline (the most valuable DPO signal) absent from the corpus.
- [x] **`turn_id` grouping (#416 + #421):** Chat-route emits set `meta.causedBy = trainingTurnId`; tool emits read `ctx.currentTurnId` from `ToolContext` and pass it through (e.g. `emitSceneFramed`'s new `causedBy` param). `BusEvent.meta` is now formalized in the type. `frame_scene` now correctly groups `scene_framed` rows under their parent chat turn. Generic pattern — any future tool emit can opt in by reading `ctx.currentTurnId`.
- [x] **Correlation IDs in response headers (#416):** chat route echoes `x-mythx-turn-id`, `x-mythx-system-prompt-hash`, `x-mythx-trace-id`, `x-mythx-active-act`, `x-mythx-harness-run` so any caller can cross-reference into Langfuse + `gameplay_events` without round-tripping.
- [x] **Synthetic-traffic tag (#416):** `harnessRunId` from `x-mythx-harness-run` request header (dev-only) lands in the `chat_turn_started` payload. Phase-3 export filters via `WHERE json_extract(payload, '$.harnessRunId') IS NULL` to keep harness battle-tests out of the SFT corpus by default.

### Phase 3 — Export tooling (shipped — #417)

- [x] CLI: `packages/training-export/` package — `mythx-training export` reads `gameplay_events` and emits the canonical intermediate JSONL per §5.2.
- [x] `mythx-training shape --format openai-sft` — narrator-only, `{messages: [...]}` lines.
- [x] `mythx-training shape --format dpo-pairs` — pairs `was_undone=1` events with their replacements.
- [x] Synthetic-data unit tests covering both shapers.
- [ ] Notebook template that pulls the JSONL and computes basic stats. (deferred — the `mythx-training export --stats` mode covers the 90% case)

### Phase 4 — Explicit signals (in flight)

- [ ] ⬆/⬇ on narrator output in the chat UI.
- [ ] "Bookmark this moment" affordance.
- [ ] Wire both to `PLAYER_RATED` BusEvent (`{ rated_event_id, score }`).
- [ ] Wire `PLAYER_REGENERATED` emit (`{ regenerated_turn_id }`) when the user hits regenerate — without it, the reconciler's regen back-fill rules in §4.1 never fire.
- [ ] Sink TYPE_MAP entries for both event types (`player_rated`, `player_regenerated`).
- [ ] `POST /api/training/rate` and `POST /api/training/regenerate` route handlers.

A first attempt landed in #419 (CLOSED, conflicts piled up). Re-dispatch in flight. The reward-attacher already has the back-fill logic — it's been waiting on the emit sites.

### Phase 5 — Upload pipeline (1 week, gated on user count)

- [ ] User-facing "join the training program" opt-in flow.
- [ ] Upload endpoint (probably presigned-URL → object storage, processed offline).
- [ ] Server-side dedup / quality filter / dataset assembly.

Don't build phase 5 until you have ≥50 users running phase 2 locally. The data stays on-device until we know it's worth shipping.

### Phase 6 — First fine-tune (when you have ~1k thumbs-positive narrations)

- [ ] Pick base model (Llama-3.1-8B-Instruct is the obvious starting point).
- [ ] LoRA training run on narration corpus.
- [ ] A/B eval vs. gateway in a small panel.

---

## 9. Open questions

These don't block phase 2 but want answers before phase 5:

1. **Do we need to disambiguate "regenerated because the model was bad" from "regenerated because the player wanted to explore"?** Probably yes — second case is not a negative signal. The UI affordance ("regenerate" vs. "try a different angle") might give us this for free.
2. **How does the system prompt evolve affect training-data validity?** Every change to `packages/prompts` invalidates some prior data. The hash field lets us partition the dataset by prompt version, but at some point old data gets too stale to use. Set a 90-day rolling window? Tied to a prompt-version cutoff? Decide before phase 6.
3. **Can we share data across installs without a cloud upload?** Bittorrent-style sneakernet for a sovereign-data community? Probably overengineering, but worth a 30-minute thought experiment.
4. **What's our story for users who paid for the lifetime license but don't want to contribute training data?** They paid; their data is not for sale. The opt-in must be genuinely optional with no silent price (no degraded model in the app, no nag screens).

---

## 10. References

- `apps/web/src/instrumentation.ts` — Langfuse OTel wiring.
- `packages/agents/src/telemetry.ts` — `withWorldGenSpan`, `withSessionSpan`, `withLLMSpan`.
- `apps/web/src/server/eventBus.ts` — the existing event bus we'll subscribe to.
- `packages/storage/src/sqlite/queries.ts` — SQLite query helpers, where the new `gameplay_events` queries belong.
- [`docs/telemetry-system-spec.md`](./telemetry-system-spec.md) — product analytics; **separate concern**, do not conflate.
- [`docs/license-system-spec.md`](./license-system-spec.md) — the consent/value-exchange story for opt-in upload.
- Anthropic — [Claude fine-tuning docs](https://docs.claude.com/en/docs/build-with-claude/fine-tuning) (kept here for the engineer who picks this up).
- HuggingFace — [TRL library](https://huggingface.co/docs/trl) for SFT/DPO training scripts.

---

## 11. Pickup brief (Phase 3 + 4)

> **You are here.** Phase 2 is fully shipped + extended (last extension #418 + #421 on 2026-05-07): every chat turn, narrator output, scene framing, dice roll, combat event, clock tick, time advance, player action, **and tool call** lands in `gameplay_events`, **all grouped under their parent `turn_id`** via `meta.causedBy`. Reward reconciler debounces 30s-per-session during play and flushes on shutdown. Correlation IDs flow back to callers via response headers (`x-mythx-turn-id`, `x-mythx-system-prompt-hash`, `x-mythx-trace-id`, `x-mythx-active-act`, `x-mythx-harness-run`). Synthetic-traffic tagging is on the chat-harness side by default. **Phase 3 (export CLI) shipped via #417** as `packages/training-export/`. Only Phase 4 (thumbs UI + regenerate button) is still in flight.

### Quick verification before you start

```bash
# Run a session, then:
sqlite3 ~/.mythxengine/mythx.db "SELECT event_type, actor, turn_id, was_undone, was_thumbed FROM gameplay_events ORDER BY id DESC LIMIT 20;"
```

You should see a stream of `chat_turn_started`, `narrator_generated`, `scene_framed`, `tool_call`, `dice_rolled`, `player_action` rows — **all with `turn_id` populated** (was NULL pre-#421). Reward columns will be NULL until Phase 4 wires the explicit signals.

### Phase 3 — Export tooling (shipped via #417)

`packages/training-export/` is in the workspace with `mythx-training export` (canonical JSONL writer) and `mythx-training shape` (OpenAI-SFT and DPO output formats). See the package README for usage. Synthetic-data unit tests in place.

The only deferred piece: a notebook template that pulls the JSONL and computes basic stats. The CLI's stats output covers most of what we'd need anyway.

**Don't bother yet:** tool-call SFT shaper. Defer until Phase 6 evaluates whether SFT on tool calls actually improves the gateway model.

### Phase 4 — Explicit signals (~3 days, IN FLIGHT)

Goal: wire the two missing emit sites that the reward reconciler needs.

**Files to touch:**

1. **`apps/web/src/components/chat/AssistantTextBubble.tsx`** (or the GameChatMessages narrator render path) — add a small ⬆/⬇ widget per message. On click, POST to a new `/api/training/rate` endpoint that emits a `PLAYER_RATED` BusEvent with `{ rated_event_id, score: -1|0|1 }` payload. The sink already maps `PLAYER_RATED` → `player_rated`; the reconciler already back-fills `was_thumbed` from these.
2. **The chat regenerate button** (wherever in the chat UI lets the user retry the last turn) — POST to `/api/training/regenerate` that emits a `PLAYER_REGENERATED` event with `{ regenerated_turn_id }` payload. Reconciler will mark every event in that turn as `was_undone=1`.

**Optional but recommended:**

- A "Bookmark this moment" affordance — same emit shape as a thumbs-up but with a different score signal (`score: 2` could be a "this was great"-grade bookmark). Use as SFT positive example, not for DPO.

**Tests to add:**

- Sink tests for `PLAYER_RATED` and `PLAYER_REGENERATED` mapping (the reconciler tests already cover the back-fill; what's missing is the sink TYPE_MAP entries).

### What's NOT pickup work right now

- **Phase 5 (Upload pipeline)** — gated on having ≥50 users running Phase 2 locally per the spec. We're at zero (RC just shipped). Don't build until the data is worth shipping.
- **Phase 6 (First fine-tune)** — gated on ≥1k thumbs-positive narrations. Only meaningful after Phase 4 thumbs UI ships.
- **Tool-call SFT shaper** — defer until simpler narrator-SFT plateaus (per spec §7.3).

### Open questions still relevant before you ship Phase 4

(Same questions as §9, but #1 and #2 specifically affect Phase 4 design):

1. The "explore vs. bad output" disambiguation matters most when wiring the regenerate button. If you ship "Try a different angle" as a separate affordance, those clicks should NOT emit `PLAYER_REGENERATED` — they emit something neutral or get ignored.
2. The system-prompt-hash partition logic is in the canonical JSONL but no shaper enforces it. Phase 3 export should probably grow a `--prompt-version` filter before Phase 6.

### How to bisect a problem during pickup

If you see no rows in `gameplay_events`:

- Check `MYTHX_TRAINING_CAPTURE` env var — if set to `off`, sink no-ops.
- Check the dev server log for `[gameplay-sink] failed to persist…` warns.
- Verify the EventBus is publishing at all — `eventBus.psubscribe("session:*:state", console.log)` from a dev REPL.

If reward columns stay NULL:

- Reconciler runs only when `onEventInserted` fires — that's wired in `apps/web/server.ts`. Crash there silently swallows.
- The reconciler back-fill rules require specific payload shapes (`regenerated_event_id` / `regenerated_turn_id` / `rated_event_id` + `score`). See `packages/storage/src/training/reward-attacher.ts` for the parser.
