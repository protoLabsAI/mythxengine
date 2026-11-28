#!/usr/bin/env tsx
/**
 * Smoke-test the protolabs/fast and protolabs/smart models via the same
 * resolution path that world-gen and the orchestrator use (llm-config.json
 * + getModelForRole).
 *
 * Run from repo root:
 *   pnpm tsx scripts/smoke-test-protolabs.ts
 */

import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = join(__dirname, "..");

// Load env from apps/web/.env where OPENAI_API_KEY (the protolabs key) lives.
try {
  process.loadEnvFile(join(REPO_ROOT, "apps/web/.env"));
} catch {
  // ignore — main() will error if key isn't present
}

// Point llm-config resolution at the same config the web app uses.
process.env.RPG_LLM_CONFIG = join(REPO_ROOT, "apps/web/llm-config.json");

import { getModelForRole, resolveTierConfig } from "@mythxengine/agents/config";

const INVOKE_TIMEOUT_MS = 30_000;

interface SmokeResult {
  role: string;
  model: string;
  baseUrl: string | undefined;
  ok: boolean;
  reply?: string;
  error?: string;
  ms?: number;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} exceeded ${ms}ms — provider may be stalled`)),
      ms
    );
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

async function smokeTestRole(role: "world-generator" | "orchestrator"): Promise<SmokeResult> {
  const tier = resolveTierConfig(role, role === "world-generator" ? "creative" : "smart");
  const model = getModelForRole(role);

  console.log(
    `\n[${role}] using ${tier.provider} model ${tier.model} via ${tier.baseUrl ?? "(default)"}`
  );

  const t0 = Date.now();
  try {
    const result = await withTimeout(
      model.invoke([
        {
          role: "user",
          content:
            "Reply with a single short sentence: name one mood-establishing sensory detail for a 1947 noir port city in perpetual rain.",
        },
      ]),
      INVOKE_TIMEOUT_MS,
      `[${role}] model.invoke`
    );
    const ms = Date.now() - t0;

    const reply =
      typeof result.content === "string"
        ? result.content
        : Array.isArray(result.content)
          ? result.content
              .map((c) => (typeof c === "string" ? c : "text" in c ? (c.text as string) : ""))
              .join("")
          : String(result.content);

    return {
      role,
      model: tier.model,
      baseUrl: tier.baseUrl,
      ok: true,
      reply: reply.trim(),
      ms,
    };
  } catch (err) {
    const ms = Date.now() - t0;
    return {
      role,
      model: tier.model,
      baseUrl: tier.baseUrl,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      ms,
    };
  }
}

async function main() {
  if (!process.env.OPENAI_API_KEY) {
    console.error(
      "OPENAI_API_KEY not set — required for protolabs (it's the openai-compatible auth header).\n" +
        "Add it to apps/web/.env."
    );
    process.exit(1);
  }

  console.log("Smoke-testing protolabs routes via llm-config.json...");
  console.log(`Config: ${process.env.RPG_LLM_CONFIG}`);
  console.log("OPENAI_API_KEY detected.");

  const results = await Promise.all([
    smokeTestRole("world-generator"), // → creative tier → protolabs/fast
    smokeTestRole("orchestrator"), // → roles.orchestrator → protolabs/smart
  ]);

  console.log("\n=== Results ===");
  for (const r of results) {
    if (r.ok) {
      console.log(`✅ [${r.role}] ${r.model} (${r.ms}ms)`);
      console.log(`   reply: ${r.reply}`);
    } else {
      console.log(`❌ [${r.role}] ${r.model} (${r.ms}ms)`);
      console.log(`   error: ${r.error}`);
    }
  }

  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
