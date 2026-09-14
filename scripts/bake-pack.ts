#!/usr/bin/env npx tsx
/**
 * Bake images into a bundled world pack draft.
 *
 * Reads staging/<slug>/draft.world.json, calls pixelgen for every entity,
 * embeds results as base64 data URIs in the JSON, then writes to
 * packages/mcp-server/bundled-packs/packs/<slug>.world.json.
 *
 * Requires explicit Image Gen settings, PIXELGEN_URL, or IMAGE_API_URL.
 *
 * Usage:
 *   pnpm tsx scripts/bake-pack.ts --slug <slug>
 *   pnpm tsx scripts/bake-pack.ts --slug <slug> --skip-existing
 *   pnpm tsx scripts/bake-pack.ts --slug <slug> --entity-types archetypes,locations
 *
 * Flags:
 *   --skip-existing   Skip entities that already have an imageUrl (resume interrupted bake)
 *   --entity-types    Comma-separated list: archetypes,npcs,monsters,locations,items,factions
 *   --dry-run         Print what would be generated without calling pixelgen
 */

import { readFile, writeFile, mkdir } from "fs/promises";
import { existsSync } from "fs";
import { join, dirname, resolve } from "path";
import type { ImageGenConfig } from "@mythxengine/types";
import { loadOfflineEnvironment, offlineImageGenConfig } from "./lib/offline-imagegen.js";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = join(__dirname, "..");

// Import from source — these aren't on the public @mythxengine/tools index
const { callPixelgen } = await import("../packages/tools/src/imagegen/pixelgen-client.js");
const { compileImagePrompt, getImageNegativePrompt, extractVisualDescription } =
  await import("../packages/tools/src/imagegen/prompt-loader.js");
const { resolveStylePrefix, RESOLUTION_PRESETS } =
  await import("../packages/tools/src/imagegen/defaults.js");

// Rarity glow effects — kept in sync with generate-world-images.ts
const RARITY_EFFECTS: Record<string, string> = {
  common: "",
  uncommon: "faint green glow",
  rare: "blue magical aura",
  epic: "purple arcane energy",
  legendary: "golden radiant glow, divine light",
};

interface EntityBakeConfig {
  packKey: keyof WorldPackShape;
  template: "portrait" | "scene" | "item";
  resolution: keyof typeof RESOLUTION_PRESETS;
  label: string;
}

type WorldPackShape = {
  meta?: {
    id?: string;
    name?: string;
    tagline?: string;
    tone?: string;
    tier?: string;
    aesthetic?: { visualStyle?: string; tone?: string };
  };
  archetypes?: Record<
    string,
    {
      id: string;
      name: string;
      description?: string;
      visualDescription?: string;
      imageUrl?: string;
    }
  >;
  npcs?: Record<
    string,
    {
      id: string;
      name: string;
      description?: string;
      visualDescription?: string;
      imageUrl?: string;
    }
  >;
  monsters?: Record<
    string,
    {
      id: string;
      name: string;
      description?: string;
      visualDescription?: string;
      imageUrl?: string;
    }
  >;
  locations?: Record<
    string,
    {
      id: string;
      name: string;
      description?: string;
      visualDescription?: string;
      atmosphere?: string;
      imageUrl?: string;
    }
  >;
  items?: Record<
    string,
    {
      id: string;
      name: string;
      description?: string;
      visualDescription?: string;
      type?: string;
      rarity?: string;
      imageUrl?: string;
    }
  >;
  factions?: Record<
    string,
    {
      id: string;
      name: string;
      description?: string;
      visualDescription?: string;
      imageUrl?: string;
    }
  >;
};

const ENTITY_BAKE_CONFIGS: Record<string, EntityBakeConfig> = {
  archetypes: {
    packKey: "archetypes",
    template: "portrait",
    resolution: "portrait",
    label: "archetypes",
  },
  npcs: { packKey: "npcs", template: "portrait", resolution: "portrait", label: "npcs" },
  monsters: {
    packKey: "monsters",
    template: "portrait",
    resolution: "portrait",
    label: "monsters",
  },
  locations: { packKey: "locations", template: "scene", resolution: "scene", label: "locations" },
  items: { packKey: "items", template: "item", resolution: "icon", label: "items" },
  factions: { packKey: "factions", template: "scene", resolution: "banner", label: "factions" },
};

const ALL_ENTITY_TYPES = Object.keys(ENTITY_BAKE_CONFIGS);

interface BakeStats {
  generated: number;
  skipped: number;
  failed: number;
  errors: Array<{ entityType: string; entityId: string; error: string }>;
}

async function bakeEntity(
  entity: {
    id: string;
    name: string;
    description?: string;
    visualDescription?: string;
    atmosphere?: string;
    type?: string;
    rarity?: string;
  },
  entityType: string,
  config: EntityBakeConfig,
  worldVisualStyle: string | undefined,
  worldTone: string | undefined,
  imageGen: (() => ImageGenConfig) | undefined
): Promise<string | null> {
  const visualSource =
    entity.visualDescription ??
    (entityType === "locations" ? entity.atmosphere : undefined) ??
    entity.description;

  const prompt = compileImagePrompt(config.template, {
    STYLE_PREFIX: resolveStylePrefix(undefined, worldVisualStyle),
    SUBJECT: entity.name,
    DESCRIPTION: extractVisualDescription(visualSource),
    TONE_KEYWORDS: worldTone,
    ...(entityType === "items" && entity.rarity
      ? { RARITY_EFFECT: RARITY_EFFECTS[entity.rarity] ?? "" }
      : {}),
  });
  const negativePrompt = getImageNegativePrompt(config.template);
  const { width, height } = RESOLUTION_PRESETS[config.resolution];

  if (!imageGen) {
    console.log(`  [dry-run] ${entity.name}: ${prompt.slice(0, 80)}…`);
    return null;
  }

  const seed = Math.floor(Math.random() * 2 ** 31);
  const result = await callPixelgen({ prompt, negativePrompt, width, height, seed }, imageGen());
  return `data:image/png;base64,${result.imageBuffer.toString("base64")}`;
}

async function bakePack(
  slug: string,
  opts: { skipExisting: boolean; entityTypes: string[]; imageGen?: () => ImageGenConfig },
  bundleDir: string
): Promise<void> {
  const draftPath = join(bundleDir, "staging", slug, "draft.world.json");
  const outPath = join(bundleDir, "packs", `${slug}.world.json`);

  if (!existsSync(draftPath)) {
    throw new Error(
      `Draft not found: ${draftPath}\n` +
        `Run first: pnpm tsx scripts/generate-pack.ts --slug ${slug}`
    );
  }

  console.log(`[${slug}] loading draft…`);
  const pack = JSON.parse(await readFile(draftPath, "utf-8")) as WorldPackShape;

  const worldVisualStyle = pack.meta?.aesthetic?.visualStyle;
  const worldTone = pack.meta?.aesthetic?.tone;

  const stats: BakeStats = { generated: 0, skipped: 0, failed: 0, errors: [] };
  const entityTypesToBake = opts.entityTypes.filter((t) => t in ENTITY_BAKE_CONFIGS);

  for (const entityType of entityTypesToBake) {
    const config = ENTITY_BAKE_CONFIGS[entityType];
    const entityMap = pack[config.packKey] as
      | Record<
          string,
          {
            id: string;
            name: string;
            description?: string;
            visualDescription?: string;
            atmosphere?: string;
            type?: string;
            rarity?: string;
            imageUrl?: string;
          }
        >
      | undefined;
    if (!entityMap) {
      console.log(`[${slug}] ${config.label}: none in pack, skipping`);
      continue;
    }

    const entities = Object.values(entityMap);
    console.log(`[${slug}] ${config.label}: ${entities.length} entities`);

    for (const entity of entities) {
      if (opts.skipExisting && entity.imageUrl) {
        stats.skipped++;
        continue;
      }

      process.stdout.write(`  ${entity.name}… `);
      try {
        const dataUri = await bakeEntity(
          entity,
          entityType,
          config,
          worldVisualStyle,
          worldTone,
          opts.imageGen
        );
        if (dataUri !== null) {
          entity.imageUrl = dataUri;
          stats.generated++;
          console.log("✓");
        } else {
          stats.skipped++;
          console.log("(dry-run)");
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        stats.failed++;
        stats.errors.push({ entityType, entityId: entity.id, error: msg });
        console.log(`✗ ${msg}`);
      }
    }
  }

  if (opts.imageGen) {
    await mkdir(join(bundleDir, "packs"), { recursive: true });
    await writeFile(outPath, JSON.stringify(pack, null, 2), "utf-8");
    console.log(`\n[${slug}] ✅ baked pack written to packs/${slug}.world.json`);

    // Update manifest if this slug already has an entry
    await updateManifest(slug, pack, bundleDir);
  }

  console.log(
    `\nSummary: ${stats.generated} generated, ${stats.skipped} skipped, ${stats.failed} failed`
  );
  if (stats.errors.length > 0) {
    console.log("Failures:");
    for (const e of stats.errors) {
      console.log(`  ${e.entityType}/${e.entityId}: ${e.error}`);
    }
  }
}

async function updateManifest(
  slug: string,
  pack: WorldPackShape,
  bundleDir: string
): Promise<void> {
  let manifest: { version: string; generatedAt: string; packs: ManifestEntry[] };
  try {
    manifest = JSON.parse(await readFile(join(bundleDir, "manifest.json"), "utf-8"));
  } catch {
    manifest = { version: "0.1.0", generatedAt: new Date().toISOString(), packs: [] };
  }

  const relPackFile = `packs/${slug}.world.json`;
  const relSeedFile = `seeds/${slug}.seed.md`;
  const existing = manifest.packs.findIndex((p) => p.slug === slug);
  const entry: ManifestEntry = {
    id: pack.meta?.id ?? `world:bundled-${slug}`,
    slug,
    name: pack.meta?.name ?? slug,
    tagline: pack.meta?.tagline ?? "",
    tone: pack.meta?.tone ?? pack.meta?.aesthetic?.tone ?? "",
    tier: (pack.meta?.tier as ManifestEntry["tier"]) ?? "medium",
    seedFile: relSeedFile,
    packFile: relPackFile,
  };

  if (existing !== -1) {
    manifest.packs[existing] = entry;
  } else {
    manifest.packs.push(entry);
  }
  manifest.generatedAt = new Date().toISOString();

  await writeFile(
    join(bundleDir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
    "utf-8"
  );
  console.log(`[manifest] updated entry for ${slug}`);
}

interface ManifestEntry {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  tone: string;
  tier: "small" | "medium" | "large";
  seedFile: string;
  packFile: string;
}

export async function main(args = process.argv.slice(2), repoRoot = REPO_ROOT) {
  loadOfflineEnvironment(repoRoot);

  const slugArg = args.find((a) => a.startsWith("--slug="))?.split("=")[1];
  const slugIdx = args.indexOf("--slug");
  const slug = slugArg ?? (slugIdx !== -1 ? args[slugIdx + 1] : null);

  if (!slug) {
    console.error(
      "Usage: pnpm tsx scripts/bake-pack.ts --slug <slug> [--skip-existing] [--entity-types <types>] [--dry-run]"
    );
    process.exit(1);
  }

  const skipExisting = args.includes("--skip-existing");
  const dryRun = args.includes("--dry-run");

  const entityTypesArg =
    args.find((a) => a.startsWith("--entity-types="))?.split("=")[1] ??
    (args.indexOf("--entity-types") !== -1 ? args[args.indexOf("--entity-types") + 1] : null);
  const entityTypes = entityTypesArg
    ? entityTypesArg.split(",").map((s) => s.trim())
    : ALL_ENTITY_TYPES;

  const unknownTypes = entityTypes.filter((t) => !(t in ENTITY_BAKE_CONFIGS));
  if (unknownTypes.length > 0) {
    console.error(`Unknown entity types: ${unknownTypes.join(", ")}`);
    console.error(`Valid types: ${ALL_ENTITY_TYPES.join(", ")}`);
    process.exit(1);
  }

  const imageGen = dryRun ? undefined : () => offlineImageGenConfig(repoRoot);
  imageGen?.();
  if (dryRun) {
    console.log(`[${slug}] dry-run mode — prompts only, no pixelgen calls\n`);
  } else {
    console.log(`[${slug}] baking images with the configured provider`);
    console.log(`  Entity types: ${entityTypes.join(", ")}`);
    if (skipExisting) console.log(`  Skipping entities that already have imageUrl`);
    console.log();
  }

  await bakePack(
    slug,
    { skipExisting, entityTypes, imageGen },
    join(repoRoot, "packages/mcp-server/bundled-packs")
  );
}

if (process.argv[1] && resolve(process.argv[1]) === __filename)
  main().catch((err) => {
    console.error("Fatal:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
