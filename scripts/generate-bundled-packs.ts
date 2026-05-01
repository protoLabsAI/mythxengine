#!/usr/bin/env npx tsx
/**
 * Generate bundled world packs from their seed prompts.
 *
 * Usage:
 *   pnpm tsx scripts/generate-bundled-packs.ts --all
 *   pnpm tsx scripts/generate-bundled-packs.ts --slug port-miriam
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
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = join(__dirname, "..");

// MUST be set before importing @mythxengine/agents — the llm-config loader
// caches its result on first read.
process.env.RPG_LLM_CONFIG ??= join(REPO_ROOT, "apps/web/llm-config.json");

// Load env from apps/web/.env (where OPENAI_API_KEY = the protolabs key).
// Uses Node 21.7+ built-in (no dotenv dep needed).
try {
  process.loadEnvFile(join(REPO_ROOT, "apps/web/.env"));
} catch {
  // File may not exist locally; main() will error clearly if API key is unset.
}

// Imported AFTER env setup so the llm-config loader sees RPG_LLM_CONFIG.
const { createWorldGenWorkflow } = await import("@mythxengine/agents");
const { generateWorldImagesTool, nullEventBus } = await import("@mythxengine/tools");
const { WorldMediaManager, SqliteWorldPackManager, getDb } = await import("@mythxengine/storage");

const BUNDLE_DIR = join(REPO_ROOT, "packages/mcp-server/bundled-packs");
const MANIFEST_PATH = join(BUNDLE_DIR, "manifest.json");
const DATA_DIR = join(REPO_ROOT, "data");
const DB_PATH = join(DATA_DIR, "mythx.db");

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

async function generatePack(pack: ManifestPack, options: { skipImages: boolean }): Promise<void> {
  const seedPath = join(BUNDLE_DIR, pack.seedFile);
  const packPath = join(BUNDLE_DIR, pack.packFile);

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

  // Image bake (inline by default — produces a fully-visual pack).
  // The workflow's assembleWorldPackNode already saved the pack to SQLite
  // via ctx.worldPacks.save; the imagegen step reads from there, generates
  // images for each entity, and writes them to data/worlds/<packId>/media/.
  if (!options.skipImages) {
    console.log(`[${pack.slug}] baking images (this is the long part)…`);
    const imgT0 = Date.now();
    // generate_world_images only touches worldPacks + worldMedia + eventBus
    // (and not sessions / getRules in any meaningful way). Build a partial
    // ctx with only the surface the tool actually needs, then cast at the
    // boundary — clearer than `sessions: null as never` and fails at compile
    // time if the tool's surface ever expands.
    const partialCtx = {
      worldPacks: new SqliteWorldPackManager(getDb(DB_PATH)),
      worldMedia: new WorldMediaManager(DATA_DIR),
      eventBus: nullEventBus,
      getRules: async () => ({ rules: {} }),
    };
    const bakeResult = await generateWorldImagesTool.handler(
      { packId: pack.id },
      partialCtx as Parameters<typeof generateWorldImagesTool.handler>[1]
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

async function main() {
  if (!process.env.OPENAI_API_KEY) {
    console.error(
      "OPENAI_API_KEY not set — required for protolabs (it's the openai-compatible auth header). " +
        "Add it to apps/web/.env."
    );
    process.exit(1);
  }

  const args = process.argv.slice(2);
  const slugArg = args.find((a) => a.startsWith("--slug="))?.split("=")[1];
  const slugFlag = args.indexOf("--slug");
  const slug = slugArg ?? (slugFlag !== -1 ? args[slugFlag + 1] : null);
  const all = args.includes("--all");
  const skipImages = args.includes("--skip-images");

  if (!all && !slug) {
    console.error("Usage: --all  OR  --slug <slug>  [--skip-images]");
    process.exit(1);
  }

  const manifest = JSON.parse(await readFile(MANIFEST_PATH, "utf-8")) as Manifest;
  const targets = all ? manifest.packs : manifest.packs.filter((p) => p.slug === slug);

  if (targets.length === 0) {
    console.error(
      `No packs match slug "${slug}". Available: ${manifest.packs.map((p) => p.slug).join(", ")}`
    );
    process.exit(1);
  }

  console.log(`Generating ${targets.length} pack(s): ${targets.map((p) => p.slug).join(", ")}`);
  console.log(`Each medium-tier pack takes roughly 5–10 minutes wall-clock.`);

  const t0 = Date.now();
  const results = await Promise.allSettled(targets.map((p) => generatePack(p, { skipImages })));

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
  await writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf-8");

  const totalMin = ((Date.now() - t0) / 60000).toFixed(1);
  console.log(`\n✅ All ${targets.length} pack(s) generated in ${totalMin} min total.`);
  console.log(`Manifest updated: generatedAt = ${manifest.generatedAt}`);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
