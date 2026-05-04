#!/usr/bin/env npx tsx
/**
 * Generate a bundled world pack from a seed prompt (text only — no images).
 *
 * Output lands in packages/mcp-server/bundled-packs/staging/<slug>/draft.world.json.
 * Run bake-pack.ts afterward to generate images and promote to packs/.
 *
 * Usage:
 *   pnpm tsx scripts/generate-pack.ts --slug <slug>
 *
 * The seed file must exist at:
 *   packages/mcp-server/bundled-packs/seeds/<slug>.seed.md
 *
 * Seed frontmatter fields:
 *   id:   world:<unique-id>   — must be globally unique (use world:bundled-<slug>)
 *   name: Human-readable name
 *   tone: Short tone descriptor (e.g. "Dark Fantasy")
 *   tier: small | medium | large
 */

import { readFile, writeFile, mkdir } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = join(__dirname, "..");

process.env.RPG_LLM_CONFIG ??= join(REPO_ROOT, "apps/web/llm-config.json");

try {
  process.loadEnvFile(join(REPO_ROOT, "apps/web/.env"));
} catch {
  // File may not exist in CI; main() will error clearly if key is unset.
}

const { createWorldGenWorkflow } = await import("@mythxengine/agents");

const BUNDLE_DIR = join(REPO_ROOT, "packages/mcp-server/bundled-packs");
const STAGING_DIR = join(BUNDLE_DIR, "staging");

interface SeedMeta {
  id: string;
  name: string;
  tone: string;
  tier: "small" | "medium" | "large";
}

function parseFrontmatter(markdown: string): { meta: SeedMeta; body: string } {
  const match = markdown.match(/^---\n([\s\S]*?)\n---\n+([\s\S]+)$/);
  if (!match) throw new Error("Seed file must have YAML frontmatter (--- ... ---)");

  const meta: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const [key, ...rest] = line.split(":");
    if (key && rest.length) meta[key.trim()] = rest.join(":").trim();
  }

  if (!meta.id || !meta.name || !meta.tier) {
    throw new Error("Seed frontmatter must include: id, name, tier");
  }

  return {
    meta: meta as unknown as SeedMeta,
    body: match[2].trim(),
  };
}

async function generatePack(slug: string): Promise<void> {
  const seedPath = join(BUNDLE_DIR, "seeds", `${slug}.seed.md`);
  const outDir = join(STAGING_DIR, slug);
  const outPath = join(outDir, "draft.world.json");

  console.log(`[${slug}] reading seed…`);
  let seedRaw: string;
  try {
    seedRaw = await readFile(seedPath, "utf-8");
  } catch {
    throw new Error(
      `Seed file not found: ${seedPath}\n` +
        `Create seeds/${slug}.seed.md with YAML frontmatter (id, name, tone, tier) and a body prompt.`
    );
  }

  const { meta, body: campaignSeed } = parseFrontmatter(seedRaw);
  const workflowPackId = meta.id.replace(/^world:/, "");

  console.log(`[${slug}] running world-gen workflow (tier=${meta.tier}, id=${meta.id})…`);
  console.log(`  This takes 5–10 minutes. Grab a coffee.`);

  const t0 = Date.now();
  const workflow = createWorldGenWorkflow();
  const result = await workflow.invoke(
    {
      input: {
        campaignSeed,
        tier: meta.tier,
        packId: workflowPackId,
      },
    },
    { configurable: { thread_id: workflowPackId } }
  );

  if (result.phase === "error") {
    throw new Error(`Workflow error: ${result.error ?? "unknown"}`);
  }
  if (!result.worldPack) {
    throw new Error(`No worldPack in result (phase: ${result.phase})`);
  }

  const elapsedMin = ((Date.now() - t0) / 60000).toFixed(1);
  console.log(`[${slug}] text gen complete (${elapsedMin} min)`);

  await mkdir(outDir, { recursive: true });
  await writeFile(outPath, JSON.stringify(result.worldPack, null, 2), "utf-8");

  console.log(`[${slug}] ✅ draft written to staging/${slug}/draft.world.json`);
  console.log(`\nNext step — review the draft, then bake images:`);
  console.log(`  pnpm tsx scripts/bake-pack.ts --slug ${slug}`);
}

async function main() {
  if (!process.env.OPENAI_API_KEY) {
    console.error(
      "OPENAI_API_KEY not set — add it to apps/web/.env (it's the protolabs-compatible auth header)"
    );
    process.exit(1);
  }

  const args = process.argv.slice(2);
  const slugArg = args.find((a) => a.startsWith("--slug="))?.split("=")[1];
  const slugIdx = args.indexOf("--slug");
  const slug = slugArg ?? (slugIdx !== -1 ? args[slugIdx + 1] : null);

  if (!slug) {
    console.error("Usage: pnpm tsx scripts/generate-pack.ts --slug <slug>");
    console.error("  Seed must exist at: packages/mcp-server/bundled-packs/seeds/<slug>.seed.md");
    process.exit(1);
  }

  await generatePack(slug);
}

main().catch((err) => {
  console.error("Fatal:", err instanceof Error ? err.message : err);
  process.exit(1);
});
