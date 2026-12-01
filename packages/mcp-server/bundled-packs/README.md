# Bundled World Packs

One pre-generated demo world pack, Cold Salvage, ships with `@mythxengine/mcp-server` for now, so first-time users can install the server and start playing immediately, with no API key and no world-gen wait. The bundle will grow again when more worlds are ready.

## Layout

```text
bundled-packs/
├── manifest.json          # Declarative list of bundled packs (id, slug, tier, paths)
├── seeds/                 # Campaign seed prompts — the input to world-gen
│   └── cold-salvage.seed.md
└── packs/                 # Compiled world packs — the output of world-gen
    └── cold-salvage.world.json
```

Seeds are checked in. Packs are checked in (this is the value the bundle delivers — generated content). Both travel together in the repo — a seed without a pack means "needs regeneration"; a pack without a seed means "lost provenance." The npm tarball ships `manifest.json`, `packs/`, and this README; seeds stay repo-only.

Packs are regenerated from their seeds by the maintainers' world-generation pipeline upstream. That tooling is not part of this package — treat the packs here as read-only, versioned content.

## Bundling lifecycle

1. **First-run import** — when the MCP server boots, it checks the user's SQLite db for each bundled pack ID. Missing packs get imported from `packs/*.world.json`. The user's db is the source of truth for sessions and saves; bundled packs are read-only seed content.
2. **Pack updates** — _not implemented in v0._ The current importer skips any pack whose ID is already present in the user's db. Future bundle updates will require an explicit refresh signal (manifest version + tracked-import field, or a CLI command). For now: a user who wants the latest bundled version of a pack must delete the existing copy via MCP tools, then restart the server.
3. **Removing a pack** — deleting a bundled pack from the manifest does **not** delete it from existing user dbs. Bundled-pack removal is additive-only by default; users can delete packs themselves through MCP tools.

## Why one

The bundle is a single demo world for now — Cold Salvage, a working-class salvage-crew dread setting. It is small, complete, and the world the repo's tests, evals and smoke scripts run against. More worlds return to the bundle when they are ready.
