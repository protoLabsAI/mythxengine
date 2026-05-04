# Bundled World Pack Workflow

Bundled packs ship inside the app and load instantly — no generation required at runtime. This doc covers authoring a new pack from scratch through to shipping it.

## Philosophy

Bundled packs are deliberately curated, not generated on-demand. Every pack in `packs/` was designed to be a compelling standalone experience with a specific tone and premise. Don't add a pack just because you can generate one — add it because it fills a gap in the genre spread or showcases an interesting mechanic.

## Directory Layout

```
packages/mcp-server/bundled-packs/
├── seeds/                   # Seed files (one per pack)
│   └── <slug>.seed.md
├── staging/                 # Work-in-progress drafts (gitignored content)
│   └── <slug>/
│       └── draft.world.json
├── packs/                   # Finished packs — committed to the repo
│   └── <slug>.world.json
└── manifest.json            # Index of all shipped packs
```

## Step 1 — Write a seed file

Create `seeds/<slug>.seed.md` with YAML frontmatter and a body prompt:

```markdown
---
id: world:bundled-<slug>
name: My World Name
tone: Dark Fantasy
tier: medium
---

A campaign seed prompt describing the world's premise, themes, key conflicts,
and distinctive features. Be specific — the world-gen workflow uses this as
its primary creative brief. 2–5 paragraphs is ideal.
```

**Frontmatter fields:**

| Field  | Values                       | Notes                                       |
| ------ | ---------------------------- | ------------------------------------------- |
| `id`   | `world:bundled-<slug>`       | Must be globally unique across all packs    |
| `name` | Human-readable title         | Shown in world-select UI                    |
| `tone` | Short descriptor             | e.g. "Sci-Fi Horror", "Cozy Mystery"        |
| `tier` | `small` / `medium` / `large` | Controls entity count; `medium` is standard |

**Writing a good seed:** Focus on conflict, not backstory. The generator needs to know what players _do_ and what's _at stake_, not just world lore. Include at least one distinctive mechanical or thematic hook that sets this pack apart.

## Step 2 — Generate text content

```bash
pnpm tsx scripts/generate-pack.ts --slug <slug>
```

This runs the LangGraph world-gen workflow (~5–10 min) and writes:

```
staging/<slug>/draft.world.json
```

The draft contains all entity text (archetypes, NPCs, monsters, locations, items, factions, situations, arcs) but **no images**.

**Review the draft before baking.** Open `staging/<slug>/draft.world.json` and check:

- Entity names and descriptions feel right for the tone
- No obvious generation artifacts (repeated names, broken references)
- Situations have enough nodes (aim for 3+ per arc)
- The world seed's distinctive hook actually made it into the content

If the draft needs work, you can edit it directly — it's just JSON. Or regenerate with a revised seed.

## Step 3 — Bake images

```bash
pnpm tsx scripts/bake-pack.ts --slug <slug>
```

Requires pixelgen running (default: `http://ava:7863`). Override with `PIXELGEN_URL`.

This generates images for all entity types (archetypes, NPCs, monsters, locations, items, factions), embeds them as base64 data URIs in the JSON, and writes the finished pack to:

```
packs/<slug>.world.json
```

It also upserts the pack entry in `manifest.json`.

**Useful flags:**

```bash
# Preview prompts without generating (fast, no pixelgen needed)
pnpm tsx scripts/bake-pack.ts --slug <slug> --dry-run

# Resume an interrupted bake (skips entities that already have imageUrl)
pnpm tsx scripts/bake-pack.ts --slug <slug> --skip-existing

# Regenerate only specific entity types
pnpm tsx scripts/bake-pack.ts --slug <slug> --entity-types locations,factions
```

**Bake times:** Roughly 15–20 seconds per image at pixelgen defaults. A `medium` tier pack has ~60 entities, so expect 15–20 minutes total. Run it in a tmux pane.

## Step 4 — Verify and commit

1. Spot-check a few images: open `packs/<slug>.world.json`, grab a `data:image/png;base64,...` value, and paste it into a browser address bar.
2. Load the pack in the app and walk through world-select / the entity browser.
3. Commit both the pack JSON and the updated manifest:

```bash
git add packages/mcp-server/bundled-packs/packs/<slug>.world.json \
        packages/mcp-server/bundled-packs/manifest.json
git commit -m "feat(bundled-packs): add <slug> world pack"
```

The seed file lives in `seeds/` and should also be committed — it's the source of truth for regeneration.

## Regenerating an existing pack

Text-only regen (keeps existing images):

```bash
pnpm tsx scripts/generate-pack.ts --slug <slug>
# review staging/<slug>/draft.world.json
pnpm tsx scripts/bake-pack.ts --slug <slug> --skip-existing
```

Full regen (new text + new images):

```bash
pnpm tsx scripts/generate-pack.ts --slug <slug>
pnpm tsx scripts/bake-pack.ts --slug <slug>
```

## Current shipped packs

| Slug                  | Name                                       | Tone                             | Tier   |
| --------------------- | ------------------------------------------ | -------------------------------- | ------ |
| `port-miriam`         | Port Miriam, City of Wet Ashes             | Mystery / Noir                   | medium |
| `aethelgard`          | The Ashen Sovereignty of Aethelgard        | Dark Fantasy                     | medium |
| `threshold-deep`      | Threshold Deep                             | Sci-Fi Horror                    | medium |
| `treehouse-anthology` | Treehouse Anthology — A Suburban Halloween | Suburban Gothic / Comedic Horror | medium |

> **Note:** The four packs above were generated before image baking was implemented and currently have no images. Run `bake-pack.ts` on each to backfill.

## Staging directory

`staging/` is gitignored (via `.gitkeep`). Draft world JSON files can be large (~500KB–2MB) and are scratch work — only the finished `packs/` files get committed.

## Manifest schema

`manifest.json` lists every shipped pack. The bake script upserts entries automatically. If you need to remove a pack:

1. Delete `packs/<slug>.world.json`
2. Remove the entry from `manifest.json` by hand
3. Optionally archive the seed file (don't delete it — it's source-of-truth)
