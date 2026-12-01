#!/usr/bin/env npx tsx
/**
 * Generate bundled world packs from their seed prompts.
 *
 * Usage:
 *   pnpm tsx scripts/generate-bundled-packs.ts --all
 *   pnpm tsx scripts/generate-bundled-packs.ts --slug cold-salvage
 *
 * Reads the manifest at packages/mcp-server/bundled-packs/manifest.json,
 * loads each seed's prompt body from seeds/<slug>.seed.md, runs the
 * LangGraph world-gen workflow once per selected pack, writes the result
 * to packs/<slug>.world.json, and stamps manifest.generatedAt on success.
 *
 * Routing: the workflow uses getModelForRole, which reads llm-config.json
 * to resolve roles → tiers → providers. We point RPG_LLM_CONFIG at the
 * same file the web app uses (apps/web/llm-config.json), which routes
 * the world-generator role to protolabs/fast (creative tier) and the
 * orchestrator to protolabs/smart. Auth is OPENAI_API_KEY, also from
 * apps/web/.env.
 */

import { readFile, writeFile, mkdir } from "fs/promises";
import { join, dirname, resolve } from "path";
import type { ImageGenConfig } from "@mythxengine/types";
import {
  loadOfflineEnvironment,
  offlineDataDir,
  offlineImageGenConfig,
} from "./lib/offline-imagegen.js";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = join(__dirname, "..");

interface ManifestPack {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  tone: string;
  tier: "small" | "medium" | "large";
  seedFile: string;
  packFile: string;
}

interface Manifest {
  $schema?: string;
  version: string;
  generatedAt: string | null;
  packs: ManifestPack[];
}

/**
 * Strip frontmatter from a seed markdown file. Returns just the body.
 */
function extractSeedBody(markdown: string): string {
  const match = markdown.match(/^---\n[\s\S]*?\n---\n+([\s\S]+)$/);
  return (match ? match[1] : markdown).trim();
}

async function generatePack(
  pack: ManifestPack,
  options: { imageGen?: () => ImageGenConfig; repoRoot: string }
): Promise<void> {
  const { createWorldGenWorkflow } = await import("@mythxengine/agents");
  const { generateWorldImagesTool, GenerateWorldImagesInputSchema, nullEventBus } =
    await import("@mythxengine/tools");
  const { WorldMediaManager, SqliteWorldPackManager, SqliteSessionManager, getDb } =
    await import("@mythxengine/storage");
  const bundleDir = join(options.repoRoot, "packages/mcp-server/bundled-packs");
  const seedPath = join(bundleDir, pack.seedFile);
  const packPath = join(bundleDir, pack.packFile);

  console.log(`[${pack.slug}] reading seed ${pack.seedFile}`);
  const seedRaw = await readFile(seedPath, "utf-8");
  const campaignSeed = extractSeedBody(seedRaw);

  // The assembleWorldPackNode auto-prepends `world:`; strip our manifest's
  // `world:` prefix so the resulting meta.id matches the manifest exactly.
  const workflowPackId = pack.id.replace(/^world:/, "");

  console.log(`[${pack.slug}] running workflow (tier=${pack.tier}, id=${pack.id})`);
  const t0 = Date.now();
  const workflow = createWorldGenWorkflow();
  const result = await workflow.invoke(
    {
      input: {
        campaignSeed,
        tier: pack.tier,
        packId: workflowPackId,
      },
    },
    {
      configurable: {
        thread_id: workflowPackId,
      },
    }
  );

  if (result.phase === "error") {
    throw new Error(`[${pack.slug}] workflow error: ${result.error ?? "unknown"}`);
  }
  if (!result.worldPack) {
    throw new Error(`[${pack.slug}] no worldPack returned (phase: ${result.phase})`);
  }

  const textElapsedMin = ((Date.now() - t0) / 60000).toFixed(1);
  console.log(`[${pack.slug}] text gen complete (${textElapsedMin} min)`);

  // The workflow returns a pack; the host must persist it before the bulk
  // image tool can read it. Generated images live in world media.
  if (options.imageGen) {
    console.log(`[${pack.slug}] baking images (this is the long part)…`);
    const imgT0 = Date.now();
    const dataDir = offlineDataDir(options.repoRoot);
    const db = getDb(process.env.MYTHX_DB_PATH || join(dataDir, "mythx.db"));
    const { getDefaultRulesContext } = await import("@mythxengine/engine");
    const worldPacks = new SqliteWorldPackManager(db);
    await worldPacks.save(pack.id, result.worldPack);
    const context = {
      sessions: new SqliteSessionManager(db),
      worldPacks,
      worldMedia: new WorldMediaManager(dataDir),
      eventBus: nullEventBus,
      getRules: async () => getDefaultRulesContext(),
      imageGen: options.imageGen,
    };
    const bakeResult = await generateWorldImagesTool.handler(
      GenerateWorldImagesInputSchema.parse({ packId: pack.id }),
      context
    );
    const imgElapsedMin = ((Date.now() - imgT0) / 60000).toFixed(1);
    console.log(
      `[${pack.slug}] image bake: ${bakeResult.generated} generated, ` +
        `${bakeResult.cached} cached, ${bakeResult.failed} failed (${imgElapsedMin} min)`
    );
  } else {
    console.log(`[${pack.slug}] skipping image bake (--skip-images)`);
  }

  await mkdir(dirname(packPath), { recursive: true });
  await writeFile(packPath, JSON.stringify(result.worldPack, null, 2), "utf-8");
  const totalMin = ((Date.now() - t0) / 60000).toFixed(1);
  console.log(`[${pack.slug}] ✅ wrote ${pack.packFile} (${totalMin} min total)`);
}

export async function main(args = process.argv.slice(2), repoRoot = REPO_ROOT) {
  loadOfflineEnvironment(repoRoot);
  if (!process.env.OPENAI_API_KEY) {
    console.error(
      "OPENAI_API_KEY not set — required for protolabs (it's the openai-compatible auth header). " +
        "Add it to apps/web/.env."
    );
    process.exit(1);
  }

  const slugArg = args.find((a) => a.startsWith("--slug="))?.split("=")[1];
  const slugFlag = args.indexOf("--slug");
  const slug = slugArg ?? (slugFlag !== -1 ? args[slugFlag + 1] : null);
  const all = args.includes("--all");
  const skipImages = args.includes("--skip-images");

  if (!all && !slug) {
    console.error("Usage: --all  OR  --slug <slug>  [--skip-images]");
    process.exit(1);
  }

  const manifestPath = join(repoRoot, "packages/mcp-server/bundled-packs/manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf-8")) as Manifest;
  const targets = all ? manifest.packs : manifest.packs.filter((p) => p.slug === slug);

  if (targets.length === 0) {
    console.error(
      `No packs match slug "${slug}". Available: ${manifest.packs.map((p) => p.slug).join(", ")}`
    );
    process.exit(1);
  }

  console.log(`Generating ${targets.length} pack(s): ${targets.map((p) => p.slug).join(", ")}`);
  console.log(`Each medium-tier pack takes roughly 5–10 minutes wall-clock.`);

  const imageGen = skipImages ? undefined : () => offlineImageGenConfig(repoRoot);
  imageGen?.();
  const t0 = Date.now();
  const results = await Promise.allSettled(
    targets.map((p) => generatePack(p, { imageGen, repoRoot }))
  );

  const failed = results
    .map((r, i) => ({ r, slug: targets[i].slug }))
    .filter(({ r }) => r.status === "rejected");

  if (failed.length > 0) {
    console.error(`\n❌ ${failed.length}/${targets.length} pack(s) failed:`);
    for (const { slug, r } of failed) {
      const reason = r.status === "rejected" ? r.reason : "unknown";
      console.error(`  - ${slug}: ${reason instanceof Error ? reason.message : reason}`);
    }
    process.exit(1);
  }

  // Stamp manifest with generatedAt timestamp
  manifest.generatedAt = new Date().toISOString();
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf-8");

  const totalMin = ((Date.now() - t0) / 60000).toFixed(1);
  console.log(`\n✅ All ${targets.length} pack(s) generated in ${totalMin} min total.`);
  console.log(`Manifest updated: generatedAt = ${manifest.generatedAt}`);
}

if (process.argv[1] && resolve(process.argv[1]) === __filename)
  main().catch((err) => {
    console.error("Fatal:", err);
    process.exit(1);
  });
