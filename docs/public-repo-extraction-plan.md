# Public Repo Extraction Plan — MCP Server + Demo

**Status:** Proposal / execution plan. No code changes yet.
**Builds on:** [docs/mcp-distribution-plan.md](./mcp-distribution-plan.md) — that doc answered _how users install_; this one answers _how we split the repos_ so those channels can ship.
**Decision context (KJ, 2026-06):** the MCP server goes to a **public repo with a MythxEngine demo** as the free funnel. The $29 desktop app ([license-system-spec.md](./license-system-spec.md), parked workstream) stays the paid, private product.
**Audit date:** 2026-06-11 — all repo facts below verified against `main` on that date.

---

## TL;DR

- **Split:** new public repo (working name **`protoLabsAI/mythx-mcp`**) created with **fresh history**, containing a small pnpm monorepo: `mcp-server` + 7 vendored workspace packages (trimmed), the `world-builder` plugin, marketplace manifest at repo root, and the 4 bundled packs.
- **Why fresh history is non-negotiable:** the private repo's history contains **live secrets** (commit `cc34120a` committed a real `.env.staging` with Cloudflare API key + tunnel token, Langfuse secret key, OpenAI API key, and a service auth token). The repo can never be flipped public or subtree-pushed. Rotate those keys regardless (§2.4).
- **Sync:** one-way export script in the private repo (`scripts/export-public.sh`), run manually per release. No subtree push, no published-internal-packages scheme.
- **Bonus:** GitHub Actions is **free for public repos** — npm publish + `.mcpb` CI lives in the public repo and sidesteps the org's depleted Actions quota.
- **Already public anyway:** `@mythxengine/mcp-server@0.1.3` was published to npm on 2026-01-31 (by `mabrycodes`) and `@mythxengine/glyphkit` is live. The npm scope is ours and a snapshot of the server is already out there — extraction formalizes a door that's already ajar.
- **Flag for KJ (not decided here):** LICENSE choice — MIT vs Apache-2.0 vs BSL (§7). This is the only blocking product decision.

---

## 1. Dependency reality (verified)

### 1.1 What a standalone public mcp-server actually needs

`packages/mcp-server` depends on five `workspace:*` packages; `tools` transitively adds two more. Full closure (sizes are `src/`):

| Package      | Size | Direct deps                                                                          | Verdict                                                                                                   |
| ------------ | ---- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `types`      | 208K | zod                                                                                  | Vendor whole                                                                                              |
| `engine`     | 236K | types                                                                                | Vendor whole (pure, no I/O)                                                                               |
| `worlds`     | 80K  | types, zod                                                                           | Vendor whole                                                                                              |
| `rulebook`   | 212K | types, worlds, zod                                                                   | Vendor whole (pulled by `tools/src/lookup/rule-lookup.ts`)                                                |
| `prompts`    | 840K | **langfuse**, **@langchain/core**                                                    | **Vendor trimmed:** only `skills.ts` + `skills/*.md` (see §1.2)                                           |
| `storage`    | 356K | types, worlds, zod                                                                   | **Vendor whole** — license code extracted at source into private `packages/license-store` (§1.3, PR #586) |
| `tools`      | 1.6M | types, engine, worlds, **prompts**, **rulebook**, zod, zod-to-json-schema, lodash-es | Vendor whole (one import to repoint, §1.2)                                                                |
| `mcp-server` | —    | all of the above + @modelcontextprotocol/sdk, zod, lodash-es                         | The product                                                                                               |

External runtime deps in the public tree end up being just: `@modelcontextprotocol/sdk`, `zod`, `zod-to-json-schema`, `lodash-es`. Clean.

**Not in the closure (stays private, confirmed by grep):** `license-kit` (Ed25519 sign/verify/payload/wire — zero imports from the mcp chain), `license-store` (licenses table + quota helpers, split out of storage per §1.3), `agents` (LangGraph generation pipeline), `training-export`, `mythx-theme`/glyphkit (separately published to npm already), all of `apps/*` (web, desktop, agent, cms).

**Prerequisite from the distribution plan:** the `bun:sqlite` → runtime-adaptive `node:sqlite` fix is in flight on `feat/adaptive-sqlite`. The public repo should be cut **after** that merges — it's the keystone for `npx`/`.mcpb` (distribution plan §3).

### 1.2 The langfuse drag (the one real surgery)

`tools/src/skills/load-skill.ts` imports `getSkill`/`listSkills` from `@mythxengine/prompts` — but prompts has a **single `"."` export** whose `index.ts` re-exports `langfuse-executor.ts`. So the static import graph drags `langfuse` + `@langchain/core` into the public dependency tree, plus our prompt-management internals (`generated/prompt-names.ts` enumerates every internal prompt) and `raw/` (the actual GM / deep-agent / world-creator prompt bodies — product IP).

**Fix (small, do in the private repo first so the export script stays dumb):**

1. Add a subpath export `@mythxengine/prompts/skills` → `skills.ts` only.
2. Repoint `load-skill.ts` to it.
3. Export script ships only `skills.ts`, `skills/*.md`, and a stub `index.ts`/`package.json` for the public copy. `langfuse-executor.ts`, `generated/`, and `raw/` never leave the private repo.

The five runtime skills (`combat-runner`, `companion-intelligence`, `engine-flows`, `image-generation`, `player-interaction`) **must** ship — the public `load_skill` tool reads them at runtime.

### 1.3 Paid-product / internal leak audit

| Surface                                                                   | Finding                                                                                                                                                                                                  | Action                                                                                                                                                      |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage/src/managers/license-manager.ts`, `storage/src/license/quota.ts` | License DB schema + quota logic for the paid rollout, exported from `storage/index.ts` (so statically loaded even though mcp-server only uses `getDb`, `SqliteSessionManager`, `SqliteWorldPackManager`) | **Done (PR #586):** moved into private `packages/license-store` (self-applies its DDL via `ensureLicenseSchema`); storage src greps clean for license/quota |
| `storage` misc managers (act, chat-history, story-page, media, config)    | Web/desktop concerns riding along; harmless but dead weight in the public tree                                                                                                                           | Optional trim — fine to ship v1, tighten later                                                                                                              |
| `tools/src/imagegen/pixelgen-client.ts`                                   | Mentions "LiteLLM gateway" generically; URL comes from `IMAGE_API_URL` env. **No hardcoded gateway URLs or keys anywhere in the closure** (grepped for `proto-labs`, `api.proto`, key patterns)          | Ship as-is                                                                                                                                                  |
| `prompts/raw/`, `prompts/generated/`                                      | Agent prompt bodies + internal prompt name registry                                                                                                                                                      | Excluded by §1.2                                                                                                                                            |
| Hardcoded secrets in the 8-package closure                                | **None found** — all credentials are env-driven (`LANGFUSE_*`, `IMAGE_API_KEY`, etc.)                                                                                                                    | —                                                                                                                                                           |
| `plugins/world-builder`                                                   | Only hardcoded-path offender is `plugin.json` (`/Users/kj/...`); hooks already use `${CLAUDE_PLUGIN_ROOT}`; `settings.json` is just model names                                                          | Fix per §6 step 5                                                                                                                                           |

### 1.4 Git-history hygiene — why we don't flip the repo public

A brief `git log` sweep found **real, live secrets in history**:

- **`cc34120a` ("recovery: WIP preserved on server restart") committed an actual `.env.staging`** containing: `CLOUDFLARE_API_KEY`, `CLOUDFLARE_TUNNEL_TOKEN`, `LANGFUSE_PUBLIC_KEY`/`LANGFUSE_SECRET_KEY` (`sk-lf-…`), `OPENAI_API_KEY`, `SERVICE_AUTH_TOKEN`. Verified present in the blob.
- `e85d132a` shipped a "demo gateway key" baked into the desktop RC build.
- Various `.env.example` files in history (fine), but the above are not examples.

**Consequences:**

1. The monorepo can **never** go public, and `git subtree push` (which carries history) is off the table. Fresh-history extraction sidesteps the whole problem — this is the deciding argument for the copy-subtree approach, independent of everything else.
2. **Rotate the `cc34120a` credentials anyway** (Cloudflare, Langfuse, OpenAI, service token). The private repo has had multiple collaborators/agents and clones; treat them as burned. Check Orbis first per the shared-credentials convention.
3. Add a secret-scanning pre-commit (gitleaks) to the **public** repo from day one, and run a full gitleaks pass over the export output as a release gate in the export script.

### 1.5 Bundled packs

4 packs in `packages/mcp-server/bundled-packs/packs/`: aethelgard 3.0M, port-miriam 2.8M, threshold-deep 3.0M, treehouse-anthology 3.8M — **13 MB raw**, ~2–4 MB gzipped. Per distribution plan §4: 1–2 packs in the npm tarball, all 4 in the `.mcpb` and in the public repo (they ARE the demo). Pack JSON contains world content only — no credentials (spot-checked).

---

## 2. Recommended split

### 2.1 The shape

New public repo **`protoLabsAI/mythx-mcp`** (alternatives: `mythxengine-oss`, `mythx-engine`; pick one, §7) — a minimal pnpm monorepo with fresh history:

```
mythx-mcp/
├── .claude-plugin/marketplace.json   # at ROOT (relocated from private plugins/.claude-plugin/; marketplace name: mythx-plugins)
├── world-builder/                    # portable plugin (§6 step 5) — ROOT sibling of .claude-plugin/, see invariant below
├── packages/
│   ├── types/ engine/ worlds/ rulebook/   # vendored verbatim
│   ├── prompts/                            # skills-only subset (§1.2)
│   ├── storage/                            # vendored verbatim (license code already extracted, §1.3)
│   ├── tools/
│   └── mcp-server/                         # private:false, mcpName field, bundled-packs/
├── .github/workflows/release.yml           # npm publish + mcpb pack on tag (free minutes)
├── LICENSE                                 # KJ's call, §7
└── README.md                               # the demo walkthrough, §3
```

**Marketplace layout invariant (load-bearing for the flagship install path):** plugin `source` paths in marketplace.json resolve relative to the **marketplace root** — the directory containing `.claude-plugin/` (distribution plan §2.1). Privately that root is `plugins/`, so `"source": "./world-builder"` resolves to `plugins/world-builder/` — the working directory-source install. Publicly, `/plugin marketplace add protoLabsAI/mythx-mcp` requires the manifest at the **repo root**. The export therefore relocates the _contents_ of `plugins/` to the public root — `rsync plugins/ <public>/`, landing `.claude-plugin/` and `world-builder/` as root siblings — so the same `"source": "./world-builder"` resolves identically in both repos. The source string is **never rewritten** (pre-fixing it to `./plugins/world-builder` in the private repo would break the private install), and the export stays a pure rsync.

### 2.2 Vendored copy-subtree vs publish-internals-from-private-CI

|                   | **(A) Copy-subtree public monorepo** (recommended)                                                                                                                                       | (B) Publish all 7 `@mythxengine/*` packages from private CI; public repo holds only mcp-server                            |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Secrets/history   | Fresh history; gitleaks gate on export                                                                                                                                                   | Private history still burned; npm tarballs are snapshots (fine), but private CI uses depleted org Actions minutes         |
| Funnel value      | **Full engine source readable** — the actual OSS draw; issues/PRs possible against real code                                                                                             | "Open" server importing 7 closed-source packages — hollow OSS optics, weak funnel                                         |
| Release mechanics | One export + one public-CI release; npm package tsup-bundles workspace deps so **only `@mythxengine/mcp-server` is ever published** (distribution plan §2.3 already recommends bundling) | 7-package changeset/version dance on every internal refactor; version-skew matrix between private main and published deps |
| CI cost           | Free (public repo)                                                                                                                                                                       | Burns private org minutes (currently zero)                                                                                |
| Drift risk        | Public lags private between exports — acceptable; exports are cheap                                                                                                                      | Published deps lag private main constantly; mcp-server in public repo can silently break against them                     |
| Surgery needed    | §1.2 + §1.3 trims, encoded once in the export script                                                                                                                                     | Same trims, plus publishing infra ×7                                                                                      |

**Recommendation: (A).** The only real cost is that community PRs against the public repo must be manually replayed into the private monorepo (declare the public repo a downstream mirror in CONTRIBUTING.md; with funnel-scale traffic this is minutes per month). (B)'s only advantage — no vendored copies — buys nothing once the npm artifact bundles its deps anyway.

---

## 3. The demo, concretely

"A demo of mythxengine" =

1. **4 bundled starter worlds** (Port Miriam, Aethelgard, Meridian Anchorage, Yellow Hollow) — auto-imported on first run by `state/bundled-packs.ts`. This is real content, not lorem ipsum: four complete settings with NPCs, factions, situations, arcs.
2. **The `rpg` Claude Code plugin** — skills (play, combat-mode, world-building-mode, session-management, augment-world, generate-books, …) + agents (ai-player, deep-roleplay, content-generator, …) + lifecycle hooks. One `/plugin install rpg@mythx-plugins` delivers the full play loop.
3. **README walkthrough**: install (the three commands from distribution plan §2.5) → "create a character in Port Miriam" → first `roll_test` with position/effect → a combat round → a clock ticking. Capture as a terminal GIF (vhs/asciinema). This is the highest-leverage marketing artifact in the repo.
4. **Funnel hooks in the README**: "Want the full experience — UI, scene imagery, generated books, persistence niceties? → MythxEngine desktop, $29 lifetime." The free tier is the engine; the paid tier is the experience.
5. **Optional/later:** hosted Storybook for `@mythxengine/glyphkit` (already public on npm) — nice brand polish, zero coupling to this extraction; do not block on it.

Decision point inside §7's license question: ship all 4 packs free, or 2 free + 2 as desktop-only flagships (distribution plan §6 option 1). Default: all 4 free for launch — content breadth is the demo's selling point and packs are cheap to make with the generation pipeline.

---

## 4. Sync strategy: one-way export script

**Status: implemented.** `scripts/export-public.sh` (this repo) with public-repo template files in `scripts/export-public/` (root package.json / turbo.json / eslint config, README + LICENSE (MIT) + CONTRIBUTING, `.github/workflows/{ci,release}.yml`, `scripts/build-mcpb.mjs`, `server.json` registry template, trimmed prompts package.json + tsup config, `.gitleaks.toml`). Mechanics as built:

1. `--dry-run-only` builds the export in a temp dir and runs every gate, no clone/commit/push; sync mode clones the public repo, wipes its worktree, re-exports, and commits `sync: export from private@<sha>`. Re-runs into the same target dir converge — the script recognizes its own previous output (overlay root package.json sentinel) and rebuilds it from scratch; any other non-empty target is refused. **Pushing is never automatic** — the script prints the push command.
2. `rsync --delete` of the 7 whole packages (types, engine, worlds, rulebook, storage, tools, mcp-server) + an explicit-file-list prompts subset (`skills.ts`, `skills/*.md`, the two skills tests, tsconfig, vitest config — langfuse-executor/index/types/generated/raw/scripts never leave), plus the plugin **relocation rule** (contents of `plugins/` minus `automaker/` to the public root; marketplace.json never rewritten) — §2.1's marketplace layout invariant. Storage needs no excludes since §1.3 landed (PR #586).
3. Template overlay from `scripts/export-public/` — no patches, pure rsync + overlay.
4. Gates, all mandatory, any failure aborts before any commit: `pnpm install && pnpm build && pnpm test && pnpm lint && pnpm typecheck` in the output (a superset of the public ci.yml steps); **gitleaks** (`--no-git`, config ships to the public repo); case-insensitive leak greps (proto-labs / api.proto / protolabs / orbis / langfuse / langchain / license-kit / license-store / OPENAI_API_KEY / GATEWAY / cc34120a, with a documented substring + per-file allowlist); file-level invariants (no docs/apps/automaker/license packages, marketplace at root, prompts trimmed). `--smoke` additionally runs `scripts/smoke-npm-tarball.mjs` from inside the output.
5. Commit to public `main` with message `sync: export from private@<sha>`, push manually. Tag triggers public CI release.

**Rejected alternatives:**

- `git subtree push` / `git filter-repo` mirror: carries or derives from private history — disqualified by §1.4, and can't express the exclude/trim rules.
- Automated bot sync on every private merge: couples public churn to private velocity, multiplies leak-review surface, and the public repo doesn't need daily updates. Manual per-release (~monthly) is the simplest sustainable cadence; revisit only if it's run >2×/month.

Direction of truth: **private monorepo is upstream, always.** Public-repo PRs get replayed into private by a maintainer, then flow back out through the next export.

---

## 5. What stays private

| Stays private                                                                                                          | Why                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `packages/license-kit`                                                                                                 | Paid-product license signing/verification — the moat                                                            |
| `packages/storage` license manager + quota                                                                             | Paid rollout schema (§1.3)                                                                                      |
| `packages/prompts` langfuse-executor, `generated/`, `raw/` agent prompts                                               | Telemetry integration + prompt IP (§1.2)                                                                        |
| `packages/agents` (LangGraph pipeline), `packages/training-export`                                                     | Canonical generation pipeline + finetuning data tooling — paid-side capability                                  |
| `apps/desktop`, `apps/web`, `apps/agent`, `apps/cms`                                                                   | The product                                                                                                     |
| `docs/license-system-spec.md`, `docs/telemetry-system-spec.md`, gateway config, Orbis references, handoffs/, projects/ | Internal/business docs                                                                                          |
| All CI secrets, gateway keys, Langfuse keys                                                                            | Public CI needs **zero secrets** — npm publish uses trusted publishing (OIDC; GAT tokens deprecated 2026-07-08) |

The public repo's threat model: nothing in it may reference `api.proto-labs.ai`, Orbis, internal Langfuse orgs, or license mechanics. The export script's gitleaks gate plus the exclude list enforce this mechanically.

---

## 6. Execution checklist (ordered)

| #   | Step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Effort                      | Notes                                                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | **Rotate burned credentials** from `cc34120a` (Cloudflare key+tunnel, Langfuse pk/sk, OpenAI key, service token); check Orbis first                                                                                                                                                                                                                                                                                                                                                                                                                                                         | **S** (½ day)               | Do immediately, independent of extraction                                                                                                                                                   |
| 1   | **KJ decisions:** repo name, LICENSE (§7), free-pack count (§3)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | **S** (zero code)           | Gates everything                                                                                                                                                                            |
| 2   | **Land `feat/adaptive-sqlite`** (in flight)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | —                           | Prerequisite for npx/mcpb; not this plan's work                                                                                                                                             |
| 3   | **Private-repo restructuring** so the export is pure rsync: prompts `/skills` subpath export + repoint `load-skill.ts` (§1.2); move license-manager/quota exports behind a separate entry or file the public copy excludes cleanly (§1.3)                                                                                                                                                                                                                                                                                                                                                   | **S–M** (½–1 day)           | Normal PRs to private main                                                                                                                                                                  |
| 4   | **Write `scripts/export-public.sh`** + exclude list + gitleaks gate; dry-run until `pnpm build && pnpm test` passes in the export output                                                                                                                                                                                                                                                                                                                                                                                                                                                    | **Done**                    | Script + `scripts/export-public/` templates landed (§4); dry-run passes all gates incl. the tarball smoke test from the export output                                                       |
| 5   | **Plugin portability:** `plugin.json` `mcpServers` → `npx -y @mythxengine/mcp-server@^0.2.0` (version-pinned — the stale 0.1.x snapshots on npm must never resolve; no `env` pin, the ≥0.2.0 server defaults to `~/.mythxengine/data` and honors a user-set `RPG_MCP_DATA_DIR`); marketplace layout per §2.1's invariant — the export relocates `plugins/` **contents** to the public root (`.claude-plugin/` + `world-builder/` as root siblings) so `"source": "./world-builder"` resolves in both repos, never rewriting the source string; update `repository` field to the public repo | **S** (½ day)               | Distribution plan §2.1                                                                                                                                                                      |
| 6   | **Create `protoLabsAI/mythx-mcp`**, first export, README + demo walkthrough + GIF                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | **M** (1 day, GIF included) | Fresh history starts here                                                                                                                                                                   |
| 7   | **Public CI:** on tag — build, test, `npm publish` (`@mythxengine/mcp-server`, tsup-bundled deps, `mcpName` field, 1–2 packs in tarball, `engines.node >= 22.13`), `mcpb pack` → attach `.mcpb` to Release                                                                                                                                                                                                                                                                                                                                                                                  | **M** (templates done)      | Workflow templates + `build-mcpb.mjs` + `server.json` ship via the export overlay (§4); first real run happens in the public repo (step 6). `npm deprecate` the 0.1.x line at first publish |
| 8   | **Smoke-test all three install paths** (distribution plan §2.5) on a clean machine                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | **S** (½ day)               | The actual finish line                                                                                                                                                                      |
| 9   | **MCP Registry listing** (`mcp-publisher`, npm + mcpb entries)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | **S** (½ day)               | Distribution plan §2.4                                                                                                                                                                      |
| 10  | Later: signed mcpb, premium pack Releases, glyphkit Storybook                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | **L**                       | Post-launch                                                                                                                                                                                 |

**Total to "minimum lovable public launch" (steps 3–9): ~5–7 dev-days** after the decisions in step 1 and the sqlite merge in step 2.

---

## 7. Flag for KJ: LICENSE choice (not decided here)

The public repo ships essentially the **entire game engine** (116 tools, all mechanics, 4 worlds) — the license is the only thing standing between "free funnel" and "free competitor kit." Options, with implications for the $29 product:

- **MIT** — maximum adoption/funnel, zero friction, registry-friendly. Anyone may fork the engine into a competing paid app (including wrapping it in their own UI — exactly what the desktop app is). Bet: the desktop app's value is UX/imagery/polish, not the engine.
- **Apache-2.0** — same permissiveness as MIT + explicit patent grant + NOTICE preservation; marginally better trademark posture ("MythxEngine" name stays protectable). Same competitor exposure as MIT.
- **BSL 1.1** (or PolyForm Noncommercial) — "source-available": free for non-production/personal use, commercial use needs a license; auto-converts to Apache-2.0 after N years. Protects the paid product directly, but: not OSI-approved, dampens contribution and registry/community optics, and some directories treat non-OSS coldly.
- **Hybrid worth considering:** MIT/Apache the _code_, license the _world packs_ separately (e.g. CC-BY-NC-4.0) — competitors can take the engine but not ship our content; content is the part with ongoing production value via the generation pipeline.

Also KJ's call: final repo name (`mythx-mcp` vs `mythxengine-oss`) and free-pack count (§3). None of steps 3–4 are blocked on these; steps 5+ are.
