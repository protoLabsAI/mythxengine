# MythxEngine

An AI-powered tabletop RPG engine. Play solo adventures with an AI Game Master, generate entire worlds from a prompt, and experience deep RPG mechanics through a chat-first interface.

Built with [CopilotKit](https://copilotkit.ai), [LangGraph](https://langchain-ai.github.io/langgraph/), and [Claude](https://anthropic.com).

## What It Does

**You talk. The AI GM runs the game.**

MythxEngine turns natural conversation into full RPG sessions. Dice rolls, combat, NPC dialogue, inventory management, and narrative consequences all happen inline in the chat. No menus, no character sheets to juggle -- just tell the GM what your character does.

### Key Features

- **Chat-First Gameplay** -- CopilotKit powers a conversational interface where dice results, combat cards, shop interactions, and dialogue choices render inline
- **World Generation** -- Describe a setting in a sentence, get a complete world pack with NPCs, monsters, locations, encounters, factions, and narrative arcs
- **Five-Tier Outcomes** -- Every roll resolves to critical success, success, partial, failure, or critical failure -- not just pass/fail
- **Position & Effect** -- Set risk level (controlled/risky/desperate) and effect scope (limited/standard/great) before rolling, like Forged in the Dark
- **Stress Mechanics** -- Push rolls, resist consequences, trigger flashbacks. Exceed your stress limit and gain trauma
- **Situation Clocks** -- Countdown timers that auto-tick on partial successes and failures, creating mounting tension
- **AI Party Members** -- AI-controlled companions that make their own tactical decisions
- **Investigation Mode** -- Evidence boards, hypothesis testing, portable clues, and Three Clue Rule enforcement
- **Scene Pacing** -- The GM detects when scenes are dragging or rushing and adapts
- **Pixel Art Aesthetic** -- GlyphKit theme system with 16-bit retro styling across 5 genre themes
- **PWA Installable** -- Install directly from Chrome/Edge/Opera as a standalone app; self-hosted pixel fonts (Press Start 2P, VT323) load offline

## Quick Start

### Prerequisites

- Node.js 22.13+ (`nvm use` selects the CI-aligned Node 22 release line)
- [pnpm](https://pnpm.io/) 9.15.0 (pinned in `packageManager`)
- A protoLabs gateway API key (for the AI GM — get one from the team)

### Install & Run

```bash
# Clone and install
git clone https://github.com/proto-labs-ai/mythxengine.git
cd mythxengine
pnpm install        # postinstall builds all @mythxengine/* packages automatically

# Set up environment
cp apps/web/.env.example apps/web/.env
# Edit .env — set OPENAI_API_KEY to your gateway key (sk-gateway-...)

# Start the web app
pnpm dev
```

Open [localhost:3000](http://localhost:3000) and click **PLAY** to start a session.

> **Stale build?** If you see "cannot find module @mythxengine/..." after pulling:
> `find packages -name '*.tsbuildinfo' -delete && pnpm build`

### Desktop App (Tauri)

The Tauri app wraps the web UI in a native macOS/Windows window with OS keychain integration for license storage. The web server must be running first — Tauri loads `localhost:3000`.

**Additional prerequisite:** [Rust](https://rustup.rs/) (install via `rustup`)

```bash
# Terminal 1 — start the web server (keep running)
pnpm dev

# Terminal 2 — launch the desktop window (first run compiles Rust, ~2 min)
cd apps/desktop && npx tauri dev
```

> **Blank window?** The web server may still be compiling on first load. Wait 10–15 seconds and press Cmd+R (Mac) / Ctrl+R (Windows) to reload.

### Alternative: Claude Desktop (MCP)

If you prefer using Claude Desktop directly instead of the web UI:

```json
{
  "mcpServers": {
    "rpg": {
      "command": "node",
      "args": ["/path/to/mythxengine/packages/mcp-server/dist/index.js"]
    }
  }
}
```

This gives Claude access to all 116 game tools without the web interface.

## Architecture

```
mythxengine/
├── apps/
│   ├── web/             # Next.js 15 -- player-facing UI
│   └── agent/           # LangGraph -- AI GM orchestration
├── packages/
│   ├── types/           # Zod schemas (zero deps)
│   ├── engine/          # Pure game mechanics (dice, combat, RNG)
│   ├── tools/           # 116 transport-agnostic game tools
│   ├── agents/          # Agent flows and subagent definitions
│   ├── mcp-server/      # MCP server for Claude Desktop
│   ├── prompts/         # GM and world creator prompt templates
│   ├── mythx-theme/     # GlyphKit pixel-art design system
│   └── worlds/          # World pack schemas and content types
├── stories/             # Storybook stories (102 stories)
└── docs/                # Architecture, guides, research
```

### How It Fits Together

```
Player (browser)
    │
    ▼
┌─────────────┐    CopilotKit     ┌──────────────┐
│  Next.js UI  │ ◄──────────────► │ LangGraph GM │
│  (apps/web)  │   actions/chat   │ (apps/agent) │
└─────────────┘                   └──────┬───────┘
                                         │
                                    uses tools
                                         │
                                         ▼
                              ┌─────────────────────┐
                              │  @mythxengine/tools      │
                              │  (116 game tools)    │
                              │  ┌─────────────────┐ │
                              │  │ @mythxengine/engine  │ │
                              │  │ (pure mechanics) │ │
                              │  └─────────────────┘ │
                              └─────────────────────┘
```

The AI GM agent receives player messages via CopilotKit, calls game tools to resolve mechanics, and renders results back into the chat as rich cards (dice rolls, combat outcomes, dialogue choices, shop interfaces).

### Package Dependency Graph

```
@mythxengine/types          (zod only)
     ↑
@mythxengine/engine         (depends on types)
     ↑
@mythxengine/tools          (depends on types, engine)
     ↑
@mythxengine/agents         (depends on tools, types, engine)
@mythxengine/mcp-server     (depends on tools, types, engine, worlds)

@mythxengine/prompts        (standalone -- Langfuse integration)
@mythxengine/mythx-theme    (standalone -- design system)
@mythxengine/worlds         (depends on types)
```

### Context compaction (story pages)

Long sessions used to bloat the model's context with raw transcripts.
The chat route now injects **story pages** — narrator-voice summaries
of ~8-turn windows, generated in the background after each
message-save and persisted in `story_pages`. The agent reads these
under the "Story so far" block of the system prompt instead of
re-reading every prior message.

The system prompt is assembled from three conceptual slabs:

| Slab        | What it carries                                         | Lifecycle                         |
| ----------- | ------------------------------------------------------- | --------------------------------- |
| **Pinned**  | Rules, templates, party roster                          | Stable per-session, prompt-cached |
| **State**   | Pre-loaded session/world snapshot, PC internals, pacing | Per-turn, always-included         |
| **History** | Story pages — the "Story so far" block                  | Per-turn, _compressible_          |

See [`docs/context-compaction-architecture.md`](./docs/context-compaction-architecture.md)
for the full design, component map, and operational notes.

## Game Mechanics

### Five-Tier Outcomes

Every `roll_test` and `attack` returns one of five outcomes, replacing binary pass/fail:

| Outcome          | Trigger                | What Happens                                 |
| ---------------- | ---------------------- | -------------------------------------------- |
| Critical Success | Margin >= 10 or nat 20 | Full success + bonus effect                  |
| Success          | Margin >= 0            | Full intended effect                         |
| Partial          | Margin -4 to -1        | "Yes, but..." -- succeed with a complication |
| Failure          | Margin < -4            | No success + GM makes a move against you     |
| Critical Failure | Nat 1                  | Disaster -- severe consequences              |

### Position & Effect

Before rolling, the GM frames the situation:

**Position** (how dangerous is this?)

- **Controlled** -- safe approach, minor consequences on failure
- **Risky** -- standard stakes (default)
- **Desperate** -- high danger, severe consequences

**Effect** (how much do you accomplish?)

- **Limited** -- partial progress even on success
- **Standard** -- full intended result (default)
- **Great** -- bonus effects beyond expectation

### GM Moves

On partial success or failure, the system suggests contextual GM moves based on position:

| Position   | Suggested Moves                                                     |
| ---------- | ------------------------------------------------------------------- |
| Controlled | Drain resources, reveal unwelcome truth                             |
| Risky      | Inflict harm, put someone in a spot, tick clock, offer hard bargain |
| Desperate  | Severe harm, use their flaw, turn their move against them           |

### Stress System

Characters track stress (max 9) as a meta-currency for player agency:

| Action        | Cost       | Effect                              |
| ------------- | ---------- | ----------------------------------- |
| **Push**      | 2 stress   | +1d6 bonus after failure or partial |
| **Resist**    | 1-3 stress | Reduce consequence severity         |
| **Flashback** | 2 stress   | Retroactive preparation scene       |
| **Trauma**    | --         | Triggered when stress exceeds max   |

### Situation Clocks

Clocks create mounting tension. They auto-tick on partial/failure outcomes:

- **Countdown clocks** -- "Reinforcements arrive in 6 ticks"
- **Progress clocks** -- "Pick the lock: 4/6 segments filled"
- Clocks tick automatically when attached to rolls via `autoTickClockIds`

## Tools Reference

116 tools organized by domain:

| Domain             | Count | Examples                                                          |
| ------------------ | ----- | ----------------------------------------------------------------- |
| Dice & Tests       | 2     | `roll_dice`, `roll_test`                                          |
| Stress             | 5     | `push_roll`, `resist_consequence`, `flashback`                    |
| Characters         | 5     | `create_character`, `update_character`                            |
| Sessions           | 6     | `create_session`, `add_note`, `search_notes`                      |
| Combat             | 8     | `start_combat`, `attack`, `next_turn`                             |
| Time               | 5     | `advance_time`, `add_deadline`                                    |
| Players            | 6     | `create_player`, `assign_character`                               |
| Turns              | 8     | `start_turns`, `request_player_input`                             |
| World Generation   | 11    | `generate_world_seed`, `generate_npcs`, `generate_situations`     |
| World Packs        | 14    | `load_world_pack`, `validate_world_pack`                          |
| Clocks             | 6     | `start_situation_clock`, `tick_clock`                             |
| Leads & Clues      | 10    | `reveal_lead`, `suggest_lead_opportunity`, `create_portable_clue` |
| Relationships      | 5     | `update_relationship`, `get_npc_disposition`                      |
| Investigation      | 8     | `add_evidence`, `test_hypothesis`                                 |
| Scene & Encounters | 6     | `analyze_scene`, `generate_encounter`                             |
| Engagement         | 4     | `personalize_content`, `treasurify_information`                   |
| Lookup             | 2     | `quick_research`, `batch_lookup`                                  |
| GM Guidance        | 1     | `get_gm_guidance` (5 modes)                                       |

See [CLAUDE.md](CLAUDE.md) for the complete tool reference.

## Development

### Commands

```bash
pnpm install          # Install dependencies
pnpm build            # Build all packages (Turbo)
pnpm dev              # Dev mode with watch
pnpm test             # Run all tests
pnpm typecheck        # Full type check
pnpm storybook        # Launch Storybook (port 6006)
pnpm build-storybook  # Build static Storybook
```

### Adding a Game Tool

All game tools are transport-agnostic -- they work with both MCP and LangGraph:

```typescript
// packages/tools/src/dice/roll-dice.ts
import { z } from "zod";
import { defineSharedTool } from "../helpers.js";

export const rollDiceTool = defineSharedTool({
  name: "roll_dice",
  description: "Roll dice using standard notation",
  inputSchema: z.object({
    expression: z.string().describe("Dice expression like '2d6+3'"),
    sessionId: z.string().optional(),
  }),
  handler: async (input, ctx) => {
    // ctx provides sessions, worldPacks, eventBus
    const result = rollDice(input.expression);
    return { expression: input.expression, total: result.total };
  },
});
```

The MCP adapter automatically converts Zod schemas to JSON Schema. The LangGraph adapter wraps tools as LangChain tools with dependency injection.

### Tech Stack

| Layer         | Technology                                                     |
| ------------- | -------------------------------------------------------------- |
| Frontend      | Next.js 15, React 19, Tailwind CSS 4                           |
| PWA           | Web App Manifest, Service Worker (`/sw.js`), self-hosted fonts |
| Chat          | CopilotKit                                                     |
| Agent         | LangGraph, LangChain, Claude                                   |
| Design System | GlyphKit (`@mythxengine/mythx-theme`)                          |
| Validation    | Zod (all schemas, no `any` types)                              |
| Build         | Turbo, Tsup, pnpm workspaces                                   |
| Testing       | Vitest, Storybook, Playwright                                  |
| Type Checking | tsgo (native TypeScript compiler)                              |

### Design Principles

1. **Deterministic Engine** -- Seeded RNG (Mulberry32) ensures same inputs produce same outputs
2. **Pure Game Logic** -- Engine package has zero I/O, fully unit testable
3. **Transport Agnostic** -- Tools work across MCP, LangGraph, and any future transport
4. **Type Safety** -- Full TypeScript with Zod validation at boundaries, no `any`
5. **Alexandrian GM Design** -- Three Clue Rule, fail forward, node-based situations
6. **Chat is the Game** -- All game interactions flow through the conversational interface

## Battle-Testing the Chat — `chat-harness`

`scripts/chat-harness.ts` is a UI-faithful test client for `/api/chat`. It mirrors what `useChat` does in the real SoloView (loads message history from `/acts/active`, posts the full conversation, folds the SSE stream into `UIMessage` parts, auto-responds to client-side blocking tools, persists back to the active act) so battle-tests reflect what production users see, not a worst-case "no history" approximation.

### Pre-reqs

- `pnpm dev` running on `localhost:3000` (override with `HARNESS_BASE_URL`)
- `apps/web/.env` with Langfuse keys (already configured for proto-labs)

### Quick start

```bash
# 1. Spin up a session + Tester PC
$ tsx scripts/chat-harness.ts start <worldPackId> --name battle-test
session=4a728906-...
player=3910725d-...
worldPack=6428c75d-...

# 2. Drive a turn
$ tsx scripts/chat-harness.ts turn <sid> <pid> "I look around" --model protolabs/smart

# 3. Replay a scripted multi-turn conversation
$ echo '["I look around", "I ask the driver where we are headed"]' > script.json
$ tsx scripts/chat-harness.ts script <sid> <pid> script.json --out-dir ./out

# 4. Pull final Langfuse trace (if usage hadn't been computed inline)
$ tsx scripts/chat-harness.ts trace <sid>
```

### Eval mode — compare models

Fans out N parallel sessions across multiple models and aggregates per-session telemetry:

```bash
tsx scripts/chat-harness.ts eval <worldPackId> script.json \
  --models protolabs/fast,protolabs/smart \
  --repeat 3 \
  --concurrency 2 \
  --out-dir ./out
```

Prints a tab-separated summary table (model, turns, duration, tokens, cost, errors, per-tool counts, auto-respond counts) and writes `eval-<ts>.json` with the full per-session detail for diffing.

### Flags

| Flag                 | Default   | Description                                                                      |
| -------------------- | --------- | -------------------------------------------------------------------------------- |
| `--model <id>`       | resolver  | Per-request model override via `x-mythx-model-override` (dev-only)               |
| `--models a,b,c`     | —         | Eval mode: comma-separated list of models to fan out across                      |
| `--auto-tool <s>`    | `first`   | `first` (deterministic) / `random` (seed via `--seed`) / `skip`                  |
| `--seed <N>`         | —         | Mulberry32 seed for `--auto-tool random` (reproducible runs)                     |
| `--out-dir <dir>`    | —         | Write per-turn `<sid>.turn-NNN.json` and per-session `<sid>.session.json`        |
| `--repeat <N>`       | 1         | Eval: repeat each model N times                                                  |
| `--concurrency <K>`  | 2         | Eval: max parallel sessions in flight                                            |
| `--harness-run <id>` | (auto)    | Override the synthetic-traffic tag (see "Relationship to the training corpus")   |
| `--no-harness-tag`   | off       | Disable synthetic tagging — harness traffic blends into the training corpus      |
| `--rate -1\|0\|+1`   | —         | After the turn, POST `/api/training/rate` to thumb the narrator output (Phase 4) |
| `--regenerate`       | off       | After the turn, POST `/api/training/regenerate` to mark every event `was_undone` |
| `--name <name>`      | `harness` | `start` only — session display name                                              |

### Per-turn telemetry record

Every turn in `--out-dir` mode writes a JSON record:

```jsonc
{
  "turnNumber": 1,
  "timestamp": "2026-05-07T07:50:54Z",
  "userMessage": "I look around",
  "assistantText": "...",
  "toolCalls": [{ "name": "frame_scene", "input": {...}, "output": {...} }],
  "autoResponded": [{ "toolName": "showDialogue", "input": {...}, "output": {...}, "strategy": "first" }],
  "messageCountBefore": 0,
  "messageCountAfter": 2,
  "durationMs": 8453,
  "rawEventCount": 142,
  "errors": [],
  "modelOverride": "protolabs/smart",
  "correlation": {
    "turnId": "...",                     // joins to gameplay_events.turn_id
    "systemPromptHash": "sha256:...",    // partitions SFT corpus by prompt rev
    "traceId": "...",                    // OTel/Langfuse trace
    "activeActNumber": 1,
    "harnessRunId": "harness-..."        // synthetic-traffic tag
  },
  "trace": { "id": "...", "url": "...", "tokensIn": 4231, "tokensOut": 312, "totalCost": 0.012, "latencyMs": 2841 }
}
```

`messageCountAfter - messageCountBefore` is the per-turn context-growth signal — useful for measuring when conversations approach the auto-act-break thresholds (25 / 37) without explicit `frame_scene` calls.

### Relationship to the training corpus

The harness's per-turn JSON files are for **ad-hoc analysis** (eval diffs, regression spots). The canonical training data lives in the on-device `gameplay_events` SQLite table — see [`docs/finetuning-data-pipeline.md`](docs/finetuning-data-pipeline.md) for the full spec.

The two stores cross-reference via `correlation.turnId` (= `gameplay_events.turn_id`). The harness never writes to `gameplay_events` directly — every turn it drives goes through `/api/chat` and the existing event-bus → sink path captures it like any other turn.

**Synthetic-traffic tagging** is on by default: every harness invocation auto-generates a `harnessRunId` (UUID-shaped) and sends it via `x-mythx-harness-run`. The chat route stamps every `chat_turn_started` row with this id. The Phase-3 training-export CLI can then filter:

```sql
-- training corpus (real users only)
WHERE json_extract(payload, '$.harnessRunId') IS NULL;

-- harness eval set
WHERE json_extract(payload, '$.harnessRunId') = '<run-id>';
```

Override the run id with `--harness-run <id>` to group multiple invocations under one tag. Disable tagging entirely with `--no-harness-tag` when you intentionally want the harness's traffic in the training corpus (eval baselines, regression suites).

### Known limitations

- **Langfuse trace usage is async** — `tokensIn` / `tokensOut` / `totalCost` may come back zero if the harness fetches before Langfuse finalizes. The trace URL is always captured; pull final usage post-hoc via `trace <sessionId>`.
- **Auto-respond is capped at 5 iterations per turn** — a model that loops on `requestPartyActions` can't burn the harness, but you'll see the cap hit in the `autoResponded` array.
- **System prompt hash + active act number aren't captured yet** — would need the chat route to emit them in response headers as a follow-up.

## Cutting a Release

The release pipeline is gated and intentional — only PRs explicitly tagged for release trigger a desktop build. Day-to-day work merges to `main` without ever firing the macOS sign + notarize flow.

### Tag patterns

| Tag pattern          | Triggers                                                            |
| -------------------- | ------------------------------------------------------------------- |
| `release-vX.Y.Z`     | `build-desktop.yml` (signed `.dmg`) + `release.yml` (Discord notes) |
| `vX.Y.Z` (any other) | Nothing. Ad-hoc tags are inert.                                     |

The `release-v` prefix is the trigger contract. Only `prepare-release.yml` produces these tags; manual tags should not use this prefix.

### Standard flow — release a PR

1. Open a PR as normal.
2. When the PR is ready to ship, add the **`release`** label. Optionally add `release:patch` (default) / `release:minor` / `release:major` to control the bump kind.
3. Merge the PR. `prepare-release.yml` fires automatically:
   - Bumps `apps/desktop/src-tauri/tauri.conf.json` + `apps/desktop/package.json` from `max(tauri.version, latest release-v* tag)`.
   - Opens a `chore: release release-vX.Y.Z` PR, auto-merges it.
   - Tags the merge commit `release-vX.Y.Z` (using `GH_PAT`, not `GITHUB_TOKEN`, so downstream workflows fire).
4. The tag fires `build-desktop.yml` (universal macOS build, signed + notarized, draft GH release with `.dmg`) and `release.yml` (gateway-polished notes via `protoLabsAI/release-tools@v1`, posted to Discord and the GH release body).
5. Manually un-draft the GH release once you've verified the build.

### Emergency / recovery flow

If the auto-fire path is broken or you need to cut a release outside the PR cycle:

```
gh workflow run prepare-release.yml --field bump=patch
```

Same chain runs, just kicked off manually.

### Required secrets

| Secret                       | Where | Purpose                                           |
| ---------------------------- | ----- | ------------------------------------------------- |
| `GH_PAT`                     | repo  | Tag pushes that need to fire downstream workflows |
| `OPENAI_API_KEY`             | repo  | Aliased as `GATEWAY_API_KEY` for `release-tools`  |
| `OPENAI_BASE_URL`            | repo  | proto-labs gateway endpoint                       |
| `DISCORD_RELEASE_WEBHOOK`    | repo  | Posts polished notes to Discord                   |
| `APPLE_*`, `TAURI_SIGNING_*` | org   | macOS notarization + Tauri updater signing        |

### What does NOT trigger a release

- Pushing a `v*` tag manually
- Merging a PR without the `release` label
- Pushing directly to `main`

This is intentional — alpha-stage, no release should be automatic without an explicit human signal.

## Documentation

| Document                                                          | Description                         |
| ----------------------------------------------------------------- | ----------------------------------- |
| [CLAUDE.md](CLAUDE.md)                                            | Complete tool reference (116 tools) |
| [Quick Start](docs/quick-start.md)                                | 10-minute setup guide               |
| [Architecture Patterns](docs/architecture-patterns.md)            | Design decisions                    |
| [Play Flow](docs/play-flow-diagram.md)                            | Session flow visualization          |
| [GM Mastery 101](docs/gm/gm-mastery-101.md)                       | How the AI GM runs games            |
| [Agent Architecture](docs/dev/langgraph/rpgagent-architecture.md) | LangGraph agent design              |
| [Design System](docs/dev/design-system.md)                        | GlyphKit tokens and themes          |
| [Storybook Guide](docs/dev/storybook-guide.md)                    | Component documentation             |
| [Prompt Engineering](docs/prompt-engineering/)                    | Writing and managing prompts        |

## Environment Variables

All vars go in `apps/web/.env` (copy from `apps/web/.env.example`).

| Variable              | Description                                                  | Required               |
| --------------------- | ------------------------------------------------------------ | ---------------------- |
| `OPENAI_API_KEY`      | protoLabs gateway key (`sk-gateway-...`) for the AI GM       | Yes                    |
| `ANTHROPIC_API_KEY`   | Direct Anthropic key — used if no gateway key is set         | No                     |
| `PAYLOAD_SECRET`      | Any 32+ char string (session signing)                        | Yes (any value works)  |
| `RPG_MCP_DATA_DIR`    | Session data directory                                       | No (default: `./data`) |
| `RPG_LLM_CONFIG`      | Path to alternate `llm-config.json` (gateway/model override) | No                     |
| `LANGFUSE_PUBLIC_KEY` | Langfuse observability                                       | No                     |
| `LANGFUSE_SECRET_KEY` | Langfuse observability                                       | No                     |

## License

MIT

---

Made with [protoLabs](https://protolabs.studio)
