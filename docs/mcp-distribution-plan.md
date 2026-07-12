# MCP Server Distribution Plan

**Status:** Research / proposal. No code changes yet.
**Goal:** A user installs MythxEngine's MCP server into Claude Code or Claude Desktop in seconds.
**Research date:** 2026-06-11. All external claims cite sources at the bottom; the MCP ecosystem moves fast — re-verify before executing.

---

## TL;DR — Recommended path

| Channel               | Mechanism                                                                                                                         | Effort               | Priority |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------- | -------- |
| **Claude Code**       | Plugin with bundled MCP server (`mcpServers` in plugin.json) from a **public** marketplace repo — one install gets skills + tools | S–M                  | **1**    |
| **Claude Desktop**    | `.mcpb` bundle (node-type) attached to GitHub Releases                                                                            | M                    | **2**    |
| **Everything else**   | npm publish `@mythxengine/mcp-server` → `claude mcp add rpg -- npx -y @mythxengine/mcp-server`                                    | S (after sqlite fix) | **2**    |
| **Discovery**         | Official MCP Registry listing (`mcp-publisher`) pointing at the npm package + the `.mcpb` artifact                                | S                    | **3**    |
| **Remote/hosted MCP** | Not pursued — see §6                                                                                                              | —                    | —        |

**Keystone prerequisite:** make the server run under plain Node by teaching `packages/storage` to use `node:sqlite` when not running under Bun (§4). Every channel except "require bun" gets dramatically cheaper once that lands (~1 dev-day).

**Blocking product fact:** `protoLabsAI/mythxengine` is **private**. None of these channels work for the public until there is either (a) a public repo/mirror for the marketplace + releases, or (b) a decision to open the repo. Flagged in §7.

---

## 1. Ground truth (verified in repo, 2026-06-11)

- `packages/mcp-server` is a stdio server, `"private": true`, bin `mythxengine` → `dist/index.js`. Depends on `workspace:*` packages: types, engine, tools, worlds, **storage**.
- `packages/storage/src/sqlite/connection.ts` lazy-loads **`bun:sqlite`** via `createRequire` — server fails under Node at first DB touch. API surface in use is small and better-sqlite3-shaped: `db.prepare(...).run/get/all`, `db.exec`, and exactly **two** `db.transaction()` call sites (`act-manager.ts:258`, `story-page-manager.ts:154`). Tests already shim `bun:sqlite` → `better-sqlite3` (`src/__tests__/setup/bun-sqlite-mock.ts`), proving the surface is portable.
- Bundled packs: `packages/mcp-server/bundled-packs/packs/` = 4 packs, 2.8–3.8 MB each, **13 MB total** (raw JSON; compresses well). Imported on first run by `src/state/bundled-packs.ts`.
- Claude Code plugin exists at `plugins/world-builder` (skills: play, combat-mode, world-building-mode, etc.). Its `plugin.json` already has an `mcpServers` entry — but it **hardcodes `/Users/kj/dev/mythxengine/.../dist/index.js`**, so it only works on this machine.
- Marketplace manifest lives at `plugins/.claude-plugin/marketplace.json` — **wrong location** for public installs: Claude Code expects `.claude-plugin/marketplace.json` at the **repository root** when users run `/plugin marketplace add owner/repo` ([plugin-marketplaces docs][cc-marketplace]).
- Product strategy: $29 lifetime desktop app, offline license validation (`docs/license-system-spec.md`). Org GitHub Actions minutes are currently depleted (affects any CI-built release artifacts).

---

## 2. Channel details

### 2.1 Claude Code plugin with bundled MCP server (primary)

Verified current behavior ([plugins reference][cc-plugins], accessed 2026-06-11):

- `/plugin marketplace add owner/repo` works for any GitHub repo with `.claude-plugin/marketplace.json` **at the repo root**. Git URLs (`/plugin marketplace add https://...git`) also work; private repos work only for users with git credentials (`GITHUB_TOKEN` for background auto-update).
- Plugins declare MCP servers via `mcpServers` in `plugin.json` or `.mcp.json` at plugin root. **"Plugin MCP servers start automatically when the plugin is enabled"** — so ONE install genuinely delivers skills + tools together.
- `${CLAUDE_PLUGIN_ROOT}` is substituted in `command`/`args`/`env`, e.g. `"command": "${CLAUDE_PLUGIN_ROOT}/servers/db-server"`. `npx`/`bunx` commands are equally valid.
- Plugin `source` entries in marketplace.json support `./relative` paths (resolved against the marketplace root = directory containing `.claude-plugin/`), plus `github`, `url`, and `git-subdir` (sparse clone of a monorepo subdirectory — relevant for us so installers don't clone the whole monorepo).
- Install: `/plugin install rpg@mythx-plugins` or `claude plugin install rpg@mythx-plugins`.

**Steps:**

1. Get the marketplace manifest to a public repo **root**. Plan of record ([public-repo extraction plan §2.1](./public-repo-extraction-plan.md)): the export to `protoLabsAI/mythx-mcp` relocates the _contents_ of `plugins/` to the public repo root, landing `.claude-plugin/` and `world-builder/` as root siblings, so the existing `source: "./world-builder"` resolves against the new marketplace root unchanged. Do **not** pre-rewrite the source to `./plugins/world-builder` in this repo — sources resolve against the directory containing `.claude-plugin/` (here `plugins/`), and that rewrite would break the working private directory-source install.
2. Fix `plugins/world-builder/.claude-plugin/plugin.json` `mcpServers` to a portable command. Two viable shapes:
   - `"command": "npx", "args": ["-y", "@mythxengine/mcp-server"]` — requires npm publish + the node:sqlite fix (§4). Best UX; no checkout of server code needed.
   - `"command": "${CLAUDE_PLUGIN_ROOT}/bin/mythxengine-${platform}"` — only if we go the compiled-binary route; binaries don't belong in git (60–100 MB each), so this would need an install-time download script. Not recommended.
3. Set `RPG_MCP_DATA_DIR` in the server `env` to a stable per-user location (e.g. `${HOME}/.mythxengine/data`) rather than CWD-relative `./data`.
4. User experience once live:
   ```
   /plugin marketplace add protoLabsAI/mythx-mcp
   /plugin install rpg@mythx-plugins
   ```

### 2.2 Claude Desktop: `.mcpb` bundle

Verified current state (the format was renamed `.dxt` → **`.mcpb`**; CLI is **`@anthropic-ai/mcpb`**; manifest_version 0.3) — [MCPB repo][mcpb-repo], [MANIFEST spec][mcpb-manifest], [Anthropic engineering post][dxt-post], [Claude docs][mcpb-docs]:

- `.mcpb` is a zip: `manifest.json` + server files. Install = drag into Claude Desktop Settings → Extensions (or "Browse extensions" directory for Anthropic-reviewed ones).
- Server types: `node`, `python`, `binary`, `uv`. **Claude Desktop ships its own Node runtime**, so a `node`-type bundle runs with zero user setup — this is why the node:sqlite fix matters: a node-type bundle of today's bun-dependent server would crash.
- `binary` type is fully supported (self-contained executable, `platform_overrides` for win32/darwin/linux), so a `bun build --compile` binary _can_ be bundled — at ~60 MB (macOS) to ~100 MB (Windows) per platform ([Bun executables doc][bun-compile]), likely as one `.mcpb` per platform.
- Signing: `mcpb sign` exists but is early; Claude Desktop shows a warning with "Install Anyway" for unsigned bundles ([support article][mcpb-support]). No Apple-style required program yet. Ship unsigned initially; revisit when `mcpb sign` matures (we already hold Apple Developer keys in Orbis for the desktop app — unrelated to mcpb signing today).
- `user_config` in the manifest gives a real settings UI (e.g. a `directory` field for the data dir).

**Steps (after §4 sqlite fix):**

1. Create a bundling script that produces a self-contained dir: bundle server + workspace deps to a single JS file (esbuild/tsup — workspace `workspace:*` deps must be inlined since there's no install step inside a bundle), plus `bundled-packs/`.
2. `npx @anthropic-ai/mcpb init` → fill manifest: `server.type: "node"`, `entry_point: "server/index.js"`, `mcp_config.command: "node"`, `args: ["${__dirname}/server/index.js"]`, `env: { "RPG_MCP_DATA_DIR": "${HOME}/.mythxengine/data" }`, `user_config` for data dir override, `compatibility.runtimes.node: ">=22.13"` (verify the Node version Claude Desktop currently embeds before relying on `node:sqlite`; if it embeds an older Node, fall back to the runtime-adaptive driver in §4 plus a bundled better-sqlite3 — or a binary-type bundle).
3. `npx @anthropic-ai/mcpb pack` → `mythxengine.mcpb` (~6–10 MB zipped incl. packs; JSON packs compress ~5–10x).
4. Attach to a GitHub Release on a public repo. Linkable, one-click, and doubles as the artifact for the registry listing (§2.4).

### 2.3 npm: `npx` / `bunx`

- Today: `claude mcp add rpg -- bunx @mythxengine/mcp-server` would work **only** for users with Bun installed (and only after publishing). `bunx` is not preinstalled anywhere; telling users "first install Bun" kills "seconds to install".
- After §4: `claude mcp add rpg -- npx -y @mythxengine/mcp-server` works for anyone with Node ≥22.13 (`node:sqlite` is unflagged from 22.13/23.4, RC as of 25.7 — see §4 sources).
- Publishing work: flip `"private": true`, and solve `workspace:*` deps — either publish all five workspace deps (annoying, they're internal), or **bundle them** into the published package with tsup/esbuild so the public package has only real externals (`@modelcontextprotocol/sdk`, `zod`, `lodash-es`). Bundling is the standard move and recommended.
- Packs in the npm tarball: `files` already includes `bundled-packs/packs` → ~13 MB raw, roughly 2–4 MB gzipped tarball contribution. Acceptable for npm; see §5 for the leaner option.

### 2.4 Official MCP Registry listing

Verified current process ([registry quickstart][reg-quickstart], [package types][reg-pkgtypes], accessed 2026-06-11; registry is still labeled **preview**):

- Registry hosts **metadata only** (`server.json`); artifacts live on npm/PyPI/OCI/GitHub Releases. ~9,400 servers listed as of mid-2026; Claude Code can search the public registry from the terminal, and Claude Desktop surfaces a curated extensions directory — a listing is cheap discovery, not the install mechanism itself.
- Flow: publish package first → `mcp-publisher init` → `mcp-publisher login github` → `mcp-publisher publish`. Install: prebuilt binaries or `brew install mcp-publisher`.
- Namespace auth: GitHub OAuth gives `io.github.<owner>/*`; DNS/HTTP verification unlocks a domain namespace (e.g. `ai.proto-labs/*` or `com.mythxengine/*` via TXT record).
- Ownership verification per package type: npm requires `"mcpName": "io.github.protoLabsAI/mythxengine"` in the published `package.json` (case must exactly match the org — verified the hard way on 0.2.0); **mcpb artifacts on GitHub Releases are a first-class `registryType: "mcpb"`** with a required `fileSha256` and a URL containing "mcp".
- One `server.json` can list multiple packages — list both the npm package (stdio, `npx`) and the `.mcpb` release artifact.

### 2.5 What "seconds to install" looks like when everything ships

```bash
# Claude Code (skills + tools, one command pair)
/plugin marketplace add protoLabsAI/mythx-mcp
/plugin install rpg@mythx-plugins

# Claude Code (tools only)
claude mcp add rpg -- npx -y @mythxengine/mcp-server

# Claude Desktop
# download mythxengine.mcpb from GitHub Releases → double-click / drag into Settings → Extensions
```

---

## 3. Decision: the bun:sqlite problem

| Option                                                             | Verdict                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **(a) Support `node:sqlite`** (Node ≥22.13 builtin)                | **Recommended.** Small, unlocks every channel.                                                                                                                                                                                                    |
| (b) `bun build --compile` per-platform binaries on GitHub Releases | Fallback/secondary. 60–100 MB × 3 platforms, needs CI per release (Actions minutes currently depleted), binaries can't ride npm/git nicely. Keep in pocket for a `binary`-type `.mcpb` if Claude Desktop's embedded Node turns out to be too old. |
| (c) Require Bun (`bunx`)                                           | Rejected as the public path. Fine to keep working for dev.                                                                                                                                                                                        |

**Why (a):** the storage layer's SQLite surface is deliberately tiny — one connection factory (`connection.ts`, already lazy-loading via `createRequire` precisely so non-Bun environments can import it), better-sqlite3-shaped statement usage, and two `db.transaction()` calls. `node:sqlite` (`DatabaseSync`) covers `prepare/run/get/all/exec`; `transaction()` doesn't exist and becomes explicit `BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK` in a small helper.

**Caveats:**

- `node:sqlite` is **release candidate, not yet stable** (unflagged since 22.13/23.4; RC as of v25.7, Feb 2026) — [Node docs][node-sqlite]. Acceptable for our use; pin `engines.node >= 22.13` and `npx -y` args accordingly.
- Bun's own `node:sqlite` polyfill is partial/contested ([bun discussion][bun-nodesqlite]) — so don't _switch_ to `node:sqlite` unconditionally. Make `getDbClass()` runtime-adaptive: `process.versions.bun` → `bun:sqlite`, else → `node:sqlite` behind a thin adapter normalizing the two APIs. Dev workflow (Bun) stays on the fast native driver; published artifacts run on Node.

**Effort estimate:** ~1 dev-day. Touch points: `connection.ts` (adapter + driver pick), a `transaction()` helper, 2 call sites, the exported `Database` type (becomes our own minimal interface), and the vitest shim (can now run the node path natively under Node ≥22.13 — optionally delete the better-sqlite3 mock). Risk: low; existing test suite already exercises the whole storage layer against a second driver.

---

## 4. Packaging the bundled packs (13 MB)

- **npm:** keep at most 1–2 starter packs in the tarball (pick the best demo world); fetch the rest from GitHub Releases on first run (the importer in `state/bundled-packs.ts` already tolerates missing packs). 13 MB raw is allowed but bloats every `npx` cold start.
- **`.mcpb`:** include all four — zip compression brings JSON down to ~6–10 MB total bundle; one-time download, no cold-start penalty.
- **Plugin (git):** do **not** put packs in the plugin repo if the npx path is used (the npm package/Release carries them). If the plugin ever vendors the server, use `git-subdir` sources so installs stay sparse.
- Long-term: packs-as-Releases also creates the natural slot for paid/premium packs (see §7).

---

## 5. Remote / hosted MCP — not a fit (one paragraph, as promised)

A hosted MCP server (Streamable HTTP + OAuth, listable as a claude.ai connector) is the wrong shape for this product: the server is stateful against **local** SQLite/JSON files (`RPG_MCP_DATA_DIR`), the design principle is deterministic offline play, the license spec is explicitly "fully offline after activation," and the monetization memory says **no hosted inference / minimal infra**. Hosting would mean multi-tenant session storage, auth, and an ongoing bill — all to deliver a worse version of a local-first product. Skip it; revisit only if a future multiplayer relay exists anyway and wants an MCP facade.

---

## 6. Product / licensing question — flagged for KJ, not decided here

A free MCP distribution is effectively a **free tier of the whole game engine**: all 116 tools, stress/combat/clocks, plus four full worlds — minus the desktop app's UI, image gen, and polish. Options to weigh against the $29 desktop strategy:

1. **MCP-as-funnel (likely intent):** free MCP + free starter pack(s) is the demo; the desktop app sells UX, imagery, books, persistence niceties. If so, consider shipping _fewer_ packs free and keeping flagship worlds as paid Releases or desktop-only.
2. **Feature-capped MCP:** the license spec's "same binary, license check unlocks features" pattern could extend to the MCP server (e.g. world-gen tools or pack count gated by a license env var). More code, but consistent with the existing spec.
3. **Fully free MCP, paid desktop only:** simplest, maximum top-of-funnel, accepts that power users never convert.

Also requires an explicit call on **repo visibility**: public marketplace/Releases need a public repo (mirror repo `protoLabsAI/mythx-plugins` + a public releases repo is the minimal-exposure option; open-sourcing the engine packages is the maximal one). None of the §2 channels ship until this is decided.

---

## 7. Minimum lovable publish — checklist, ordered by effort

1. **[S] Decide repo visibility + tier question (§6, §7)** — gates everything; zero code.
2. **[S] Fix plugin portability:** `plugin.json` `mcpServers` → `npx -y @mythxengine/mcp-server@^0.2.0` (version-pinned past the stale 0.1.x npm snapshots; no `env` pin — the ≥0.2.0 server defaults to `~/.mythxengine/data` and a user-set `RPG_MCP_DATA_DIR` passes through); root-level `.claude-plugin/marketplace.json` in the public repo via the extraction plan's relocation rule — the export moves `plugins/` _contents_ to the repo root so `source: "./world-builder"` resolves unchanged (extraction plan §2.1; never pre-rewrite the source string in this repo).
3. **[M] node:sqlite adapter in `packages/storage`** (§3) — ~1 day, unlocks npx/mcpb/plugin.
4. **[M] npm publish `@mythxengine/mcp-server`** — un-private, tsup-bundle workspace deps, `mcpName` field, `engines.node >= 22.13`. Smoke-test `claude mcp add rpg -- npx -y @mythxengine/mcp-server`. _Status: package-side work done (`private: false` @0.2.0, tsup publish bundle, all 4 packs ship — decided over the 1–2-starter trim; tarball smoke test at `scripts/smoke-npm-tarball.mjs`); the `npm publish` itself runs from the public repo._
5. **[S] Ship the plugin publicly** — `/plugin marketplace add protoLabsAI/mythx-mcp` → `/plugin install rpg@mythx-plugins`. **This is the "minimum lovable" finish line: one install, skills + tools.**
6. **[M] `.mcpb` for Claude Desktop** — node-type bundle, all packs, unsigned v1, GitHub Release. (Verify Claude Desktop's embedded Node version first.)
7. **[S] MCP Registry listing** — `mcp-publisher` with npm + mcpb package entries (`fileSha256`).
8. **[L, later]** Signed mcpb, premium pack Releases, license-gated features in the MCP server.

---

## Sources (accessed 2026-06-11)

- MCP Registry publish quickstart & package types (mcp-publisher, mcpName, mcpb `registryType` + `fileSha256`): [registry quickstart][reg-quickstart], [package types][reg-pkgtypes], [registry repo](https://github.com/modelcontextprotocol/registry), [registry.modelcontextprotocol.io](https://registry.modelcontextprotocol.io/)
- MCPB format (ex-.dxt), manifest 0.3, server types incl. `binary`, platform_overrides, user_config: [MANIFEST.md][mcpb-manifest], [mcpb repo][mcpb-repo], [Anthropic: Desktop Extensions][dxt-post], [Claude docs: build with MCPB][mcpb-docs], [.mcpb adoption post](https://blog.modelcontextprotocol.io/posts/2025-11-20-adopting-mcpb/), [npm: @anthropic-ai/mcpb](https://www.npmjs.com/package/@anthropic-ai/mcpb)
- Unsigned-bundle warning / "Install Anyway", extensions directory: [support: building desktop extensions][mcpb-support], [support: local MCP on Claude Desktop](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop)
- Claude Code plugins: `mcpServers` auto-start, `${CLAUDE_PLUGIN_ROOT}`, marketplace root location, `git-subdir`, private-repo auth: [plugins reference][cc-plugins], [plugin marketplaces][cc-marketplace]
- `node:sqlite` status (unflagged 22.13/23.4, RC v25.7): [Node.js SQLite docs][node-sqlite], [v22.x docs](https://nodejs.org/docs/latest-v22.x/api/sqlite.html)
- Bun: `--compile` size/targets, partial `node:sqlite` polyfill: [Bun single-file executables][bun-compile], [bun discussion #27092][bun-nodesqlite], [Bun cross-compile writeup](https://developer.mamezou-tech.com/en/blogs/2024/05/20/bun-cross-compile/)
- Registry surfacing in clients (Claude Code search, ~9,400 servers): [generect MCP guide](https://generect.com/blog/claude-mcp/), [connectors directory](https://claude.com/docs/connectors/directory)

[reg-quickstart]: https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/quickstart.mdx
[reg-pkgtypes]: https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/package-types.mdx
[mcpb-manifest]: https://github.com/anthropics/mcpb/blob/main/MANIFEST.md
[mcpb-repo]: https://github.com/modelcontextprotocol/mcpb
[dxt-post]: https://www.anthropic.com/engineering/desktop-extensions
[mcpb-docs]: https://claude.com/docs/connectors/building/mcpb
[mcpb-support]: https://support.claude.com/en/articles/12922929-building-desktop-extensions-with-mcpb
[cc-plugins]: https://code.claude.com/docs/en/plugins-reference
[cc-marketplace]: https://code.claude.com/docs/en/plugin-marketplaces
[node-sqlite]: https://nodejs.org/api/sqlite.html
[bun-compile]: https://bun.com/docs/bundler/executables
[bun-nodesqlite]: https://github.com/oven-sh/bun/discussions/27092
