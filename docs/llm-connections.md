# LLM Connections — User Guide

User-facing reference for the **Connections** and **Assignment** tabs in
the settings overlay. For the design rationale and rollout history, see
[`llm-connections-redesign.md`](./llm-connections-redesign.md). For the
data flow and code touchpoints, see
[`llm-connections-architecture.md`](./llm-connections-architecture.md).

---

## What this is

The Connections layer lets the user wire any LLM provider into the GM
agent, world generation, scene framing, etc. — from the settings menu,
no JSON files, no env vars. A connection bundles a provider kind, an
endpoint, a credential, and the model list discovered from that
endpoint. The user picks which connection powers each tier
(`fast`/`smart`/`creative`) and, optionally, which connection powers a
specific role (e.g. pin `world-generator` to a particular creative
model).

There are three connection kinds in v1:

| Kind                | When to use it                                                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `anthropic`         | Direct Anthropic API key (`sk-ant-...`). Use this when you have your own paid Anthropic account.                                                                      |
| `anthropic-oauth`   | Reuse Claude Code's OAuth credentials (read from `~/.claude/.credentials.json` or the macOS Keychain). No API key entry; works while you're signed in to Claude Code. |
| `openai-compatible` | Any OpenAI-compatible endpoint — Protolabs gateway, Groq, Ollama, vLLM, LM Studio, an internal litellm proxy, etc. Requires a `baseUrl`.                              |

---

## Adding a connection

1. Open Settings (`Cmd + ,` / `Ctrl + ,`) → **Connections** tab.
2. Click **+ Add Connection**.
3. Pick a kind from the dropdown — the form fields adapt:
   - `anthropic`: Name + API key (+ optional baseUrl override).
   - `anthropic-oauth`: Name + OAuth source picker (Auto / Claude CLI / macOS Keychain).
     The Claude Code OAuth preset defaults to **Auto-detect**, checking the CLI
     credentials file and then macOS Keychain. Explicit source selections on
     existing connections are preserved.
   - `openai-compatible`: Name + **baseUrl** (required) + optional API key.
4. Click **Test & fetch models**. The server hits the provider's
   `/v1/models` endpoint (with `/v1`, `/api/v1`, `/openai/v1` retry
   fallbacks for openai-compatible). On success, you'll see the model
   list and a count.
5. Click **Add**. The connection is saved client-side (localStorage)
   and mirrored to disk so the chat / world-gen routes can read it.

**Save is gated on a successful fetch.** If you change the kind, baseUrl,
api key, or oauth source after a successful fetch, Save re-locks until
you re-test — that prevents you from saving credentials that were never
validated against the live endpoint.

---

## Assigning models to tiers and roles

Open Settings → **Assignment** tab. You'll see three tier dropdowns
(`fast`, `smart`, `creative`) plus an expandable per-role override section.

### Tier dropdowns

Each option in a tier dropdown is `<connection name> · <model id>`. The
empty option (`— inherit —`) clears the assignment back to the legacy
fallback (the project's hardcoded `claude-haiku-4-5` / `claude-opus-4-6`
/ `claude-sonnet-4-6` defaults, see `FALLBACK_TIERS` in
`packages/agents/src/config/llm-config-schema.ts`).

Each tier has a hint underneath explaining which roles default to it:

- **fast** — `player-researcher`, `ai-player`, `deep-roleplay`,
  `combat-narrator`, `scene-framer`, `ambient-narrator`, and `gm-narrator`.
  Quick responses, low cost. `gm-narrator` is reserved for the frame turn's
  NARRATE prose; nothing resolves it yet (the frame turn still writes its
  prose on the orchestrator model until #863 part 2 splits the turn), so
  overriding it has no effect today.
- **smart** — no role defaults here; point a role at it with a role override.
  Maximum capability. If you assign the smart tier but leave creative unset,
  the orchestrator uses your smart-tier connection rather than falling back
  to the shipped defaults (fast-tier roles never borrow a pricier tier).
- **creative** — `orchestrator` (the main GM: flow, mechanics, tool calls,
  and for now the prose), `world-generator`.

The shipped gateway configs (`config/llm-config.staging.json` and the
desktop build's `llm-config.json`) map `creative` to `protolabs/fast`, so
they pin the orchestrator to `protolabs/smart` with a `roles.orchestrator`
entry.

### Role overrides

Toggle **Show role overrides** to expose one dropdown per role.
Default for each role is "inherit" (use the tier dropdown above).

Use a role override when you want one role to break from its tier — for
example, pinning `world-generator` to a specific `claude-sonnet-4-6`
model on Anthropic even when the rest of the creative tier runs on a
gateway model.

### Edge cases the UI surfaces

- **Disabled connections** render as `(disabled)` in the dropdown but
  stay selectable so you can see the existing pin without losing it.
  The resolver skips disabled connections at runtime, so a tier pinned
  to a disabled connection falls through to the next step (legacy
  config / hardcoded fallback) until you re-enable.
- **Stale references** (e.g. you deleted a connection that a tier was
  pinned to) show as `(missing connection) · <model>`. Clear the
  dropdown or pick a different connection.

### Clearing everything

The **Clear all assignments** button below the panel wipes both tier
and role assignments in one click. Useful for a clean reset before
re-pinning.

---

## Where credentials live

**Client-side** (your browser / desktop install):

- localStorage key `rpg-mcp-settings`, under `llm.connections`. Plaintext
  today (acceptable for a single-user desktop app).
- The desktop build also reads from macOS Keychain for license tokens —
  the connections themselves are still in localStorage.

**Server-side**:

- Mirror file at `$RPG_MCP_DATA_DIR/llm-connections.json`.
- Permissions: `0o600` (owner read/write only). The directory is `0o700`.
- Written atomically via temp-file + rename so a crash mid-write can't
  leave half-flushed JSON behind.

The client is the source of truth. The server's mirror gets re-synced on
every settings change. On fresh install (empty client, populated
server), the client hydrates from the server on first mount.

---

## Resolution order at use-time

When a chat / world-gen route calls `getModel(modelId, role)`, the
resolver in `packages/agents/src/config/connections-resolver.ts`
walks four steps and returns the first match:

1. **User role override** — `assignment.roles[role]` if present.
2. **User tier** — `assignment.tiers[ROLE_TO_TIER[role]]`.
3. **Legacy `llm-config.json`** — the pre-redesign config file. Still
   honored as a fallback for headless/CI/docker scenarios.
4. **Hardcoded `FALLBACK_TIERS`** — emits a warn log (once per role per
   process) and uses the built-in defaults. This is the panic path.

Each step also resolves the credential — Connection's apiKey / OAuth
token detection / env-var chain (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`,
`RPG_LLM_API_KEY_*`). If no credential surfaces, `auth.type === "none"`
and the SDK wrapper throws with a 503-mapped error message.

---

## Common scenarios

### "I want to use my own Claude Code OAuth for everything"

1. Add an `anthropic-oauth` connection. Pick **Auto** for the source.
2. Click **Test & fetch models**. (Server reads
   `~/.claude/.credentials.json` or the macOS Keychain.)
3. Save.
4. In **Assignment**, set `smart` and `creative` to that connection
   (pick whatever model you want for each).

### "I want fast tier on Groq, everything else on Anthropic"

1. Add an `openai-compatible` connection — name "Groq",
   `baseUrl: https://api.groq.com/openai/v1`, paste your Groq API key.
2. Add an `anthropic` connection — name "Anthropic", paste your
   Anthropic key.
3. In **Assignment**:
   - `fast` → Groq · llama-3.3-70b
   - `smart` → Anthropic · claude-opus-4-6
   - `creative` → Anthropic · claude-sonnet-4-6

### "I want world-gen specifically on a different creative model"

1. Set the `creative` tier to whichever Connection × model you use most.
2. Open **Show role overrides**.
3. Set `world-generator` to a specific Connection × model. Other
   creative-tier roles (scene-framer, combat-narrator, deep-roleplay)
   continue to use the tier setting.

### "I'm running Ollama locally"

1. Add an `openai-compatible` connection — name "Ollama",
   `baseUrl: http://localhost:11434/v1`, leave API key blank.
2. **Test & fetch models** auto-discovers your locally-pulled models.
3. Save and assign as normal.

---

## Debugging

### "The chat says 503"

The route returns 503 when the resolver's chosen connection has no
credential. The error message tells you which role failed:

> [ai-provider] No Anthropic credential for role "orchestrator" (source: user-tier).

`source` tells you which step in the resolution chain produced this:

- `user-role-override` / `user-tier` — your saved Connection has no
  apiKey set. Open the connection in the settings UI and re-enter it.
- `legacy-config` — the legacy `llm-config.json` doesn't have a key
  and no env var is set. Assign a Connection in the Assignment tab.
- `fallback-default` — no config anywhere. Add a Connection.

### "The model picker is empty after fetch"

The provider responded but didn't return any models (or returned a
non-`{data: [...]}` shape). Common cases:

- `openai-compatible`: the gateway is returning models in a different
  envelope. Check the raw response — `apps/web/src/server/llm/fetch-models.ts`
  expects `{ data: Array<{ id }> }`.
- `anthropic-oauth`: the Claude CLI session expired. Run `claude auth`
  to refresh and re-fetch.

### "The OAuth test in tests is touching my real Keychain"

The resolver's OAuth lookup is hermetic in tests now (sets `$HOME` to a
tmpdir in `beforeEach`, pins `oauthSource: claude-cli`). If you're
seeing real Keychain access in CI, make sure your test sets
`oauthSource: "claude-cli"` explicitly to skip the macOS branch.

---

## What's not in v1

- **Health check ping per model** (latency probe). Tracked in a
  follow-up issue.
- **Capability badges in assignment dropdowns**. Capabilities are
  detected on fetch but only shown in the modal's model list, not in
  the assignment dropdowns yet.
- **First-run seeding** of a built-in gateway connection. Currently the
  user starts empty; the demo build's gateway flows through the
  legacy `llm-config.json` until they add a Connection.
- **`baseUrl` normalization** for openai-compatible discovery — see
  issue #369. Workaround: enter the full URL ending with the working
  prefix (e.g. `https://gateway.example/v1`) rather than the host root.
- **MCP / ACP user-config surface** (the AionUi parity). Out of scope.

---

## Code touchpoints (quick reference)

| Concern                                   | File                                                       |
| ----------------------------------------- | ---------------------------------------------------------- |
| Connection / TierRoleAssignment schemas   | `packages/agents/src/config/connections-schema.ts`         |
| Resolver (`resolveModelForRole`)          | `packages/agents/src/config/connections-resolver.ts`       |
| LangChain SDK wrapper (`getModelForRole`) | `packages/agents/src/config/llm-config.ts`                 |
| Vercel AI SDK wrapper (`getModel`)        | `apps/web/src/lib/ai-provider.ts`                          |
| Server-side mirror endpoints              | `apps/web/src/app/api/config/llm/route.ts`                 |
| Per-kind model-list fetch                 | `apps/web/src/server/llm/fetch-models.ts`                  |
| Capability auto-detection                 | `apps/web/src/server/llm/capabilities.ts`                  |
| SettingsContext slice                     | `apps/web/src/contexts/SettingsContext.tsx` (`llm` slice)  |
| Connections tab UI                        | `apps/web/src/components/settings/tabs/ConnectionsTab.tsx` |
| Add/edit modal                            | `apps/web/src/components/settings/AddConnectionModal.tsx`  |
| Assignment tab UI                         | `apps/web/src/components/settings/tabs/AssignmentTab.tsx`  |
