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
 * Requires ANTHROPIC_API_KEY (loaded from apps/web/.env).
 */

import { readFile, writeFile, mkdir } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

import { createWorldGenWorkflow } from "@rpg-mcp/agents";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = join(__dirname, "..");

// Load env from apps/web/.env (where ANTHROPIC_API_KEY is configured).
// Uses Node 21.7+ built-in (no dotenv dep needed).
try {
  process.loadEnvFile(join(REPO_ROOT, "apps/web/.env"));
} catch {
  // File may not exist locally; main() will error clearly if API key is unset.
}

const BUNDLE_DIR = join(REPO_ROOT, "packages/mcp-server/bundled-packs");
const MANIFEST_PATH = join(BUNDLE_DIR, "manifest.json");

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

async function generatePack(pack: ManifestPack): Promise<void> {
  const seedPath = join(BUNDLE_DIR, pack.seedFile);
  const packPath = join(BUNDLE_DIR, pack.packFile);

  console.log(`[${pack.slug}] reading seed ${pack.seedFile}`);
  const seedRaw = await readFile(seedPath, "utf-8");
  const campaignSeed = extractSeedBody(seedRaw);

  console.log(`[${pack.slug}] running workflow (tier=${pack.tier}, id=${pack.id})`);
  const t0 = Date.now();
  const workflow = createWorldGenWorkflow();
  const result = await workflow.invoke(
    {
      input: {
        campaignSeed,
        tier: pack.tier,
        packId: pack.id,
      },
    },
    {
      configurable: {
        thread_id: pack.id,
      },
    }
  );

  if (result.phase === "error") {
    throw new Error(`[${pack.slug}] workflow error: ${result.error ?? "unknown"}`);
  }
  if (!result.worldPack) {
    throw new Error(`[${pack.slug}] no worldPack returned (phase: ${result.phase})`);
  }

  await mkdir(dirname(packPath), { recursive: true });
  await writeFile(packPath, JSON.stringify(result.worldPack, null, 2), "utf-8");
  const elapsedMin = ((Date.now() - t0) / 60000).toFixed(1);
  console.log(`[${pack.slug}] ✅ wrote ${pack.packFile} (${elapsedMin} min)`);
}

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY not set. Add it to apps/web/.env.");
    process.exit(1);
  }

  const args = process.argv.slice(2);
  const slugArg = args.find((a) => a.startsWith("--slug="))?.split("=")[1];
  const slugFlag = args.indexOf("--slug");
  const slug = slugArg ?? (slugFlag !== -1 ? args[slugFlag + 1] : null);
  const all = args.includes("--all");

  if (!all && !slug) {
    console.error("Usage: --all  OR  --slug <slug>");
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
  const results = await Promise.allSettled(targets.map(generatePack));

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
