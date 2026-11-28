/**
 * /api/generate/run - Trigger world generation workflow
 *
 * POST: { packId: string, campaignSeed: string, tier?: string }
 * Returns: { success: true }
 *
 * This endpoint triggers the deterministic world generation workflow.
 * The workflow uses parallel execution via LangGraph's Send API for efficiency.
 * Progress updates are published to the event bus and SQLite.
 */
import { NextResponse } from "next/server";
import { getDb, getWorldMeta, updateWorldGeneration, worldExists } from "@mythxengine/storage";
import { getPackStartInputHash } from "@mythxengine/license-store";
import { z } from "zod";
import {
  createWorldGenWorkflow,
  registerProgressPublisher,
  unregisterProgressPublisher,
  withWorldGenSpan,
  withImageBakeSpan,
} from "@mythxengine/agents";
import { generateWorldImagesTool } from "@mythxengine/tools";
import type { WorldContentPack } from "@mythxengine/worlds";

import { DB_PATH } from "@/lib/data-paths";
import { createSqliteToolContext } from "@/lib/sqlite-tool-context";
import { requireLicense, paymentRequiredResponse } from "@/lib/license/server";
import { hashStartInput } from "@/lib/license/start-input-hash";

// Request body validation schema
const RunRequestSchema = z.object({
  packId: z.string().min(1, "packId is required"),
  campaignSeed: z.string().min(1, "campaignSeed is required"),
  tier: z.enum(["small", "medium", "large"]).default("medium"),
  settings: z
    .object({
      lethality: z.enum(["low", "medium", "high", "brutal"]).optional(),
      magicLevel: z.enum(["none", "rare", "common", "high"]).optional(),
      technologyLevel: z
        .enum(["primitive", "medieval", "renaissance", "industrial", "modern", "futuristic"])
        .optional(),
      supernaturalPresence: z.enum(["subtle", "common", "pervasive"]).optional(),
    })
    .optional(),
});

// Import event bus for progress updates
import { getEventBus, Channels, EventTypes, getActiveChannels } from "@/server/eventBus";

/**
 * Per-packId in-flight guard. A world generation owns a single progress
 * publisher in the per-process `progressPublishers` registry (keyed by
 * packId). A second concurrent /run for the same packId would overwrite
 * the first run's publisher, and whichever run finished first would
 * `unregisterProgressPublisher(packId)` and tear down the other run's
 * publisher mid-flight — corrupting the lifecycle. This Set lets the
 * handler reject a duplicate /run while one is already running. It lives
 * in the same process as the publisher registry it protects, so its
 * (in-memory, single-process) scope is exactly right.
 */
const generationsInFlight = new Set<string>();

/**
 * Publish progress update to event bus
 */
async function publishProgress(
  packId: string,
  phase: string,
  progress: number,
  message: string,
  details?: Record<string, unknown>
) {
  const eventBus = getEventBus();
  const channel = Channels.worldGen(packId);
  const subscriberCount = eventBus.getSubscriberCount(channel);

  console.log(`[generate/run] Publishing to ${channel}, subscribers: ${subscriberCount}`);

  eventBus.publish(channel, {
    id: `worldgen_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type: EventTypes.WORLDGEN_PROGRESS,
    channel,
    timestamp: Date.now(),
    source: { type: "server" },
    payload: {
      phase,
      progress,
      message,
      worldId: packId,
      error: details?.error as string | undefined,
      ...details,
    },
  });

  console.log(`[generate/run] Published ${phase} (${progress}%) to ${channel}`);
}

/**
 * Update the world_packs row in SQLite
 */
/**
 * Persist world-pack durable state. Only `status` and `compiled` are
 * actually stored — phase / progress / errors are transient real-time
 * signals and travel via `publishProgress()` to event-bus subscribers,
 * never to SQLite. The `world_packs` schema has no phase / progress
 * columns by design.
 */
function updateWorldsDoc(
  packId: string,
  data: {
    status?: string;
    compiled?: unknown;
  }
) {
  const db = getDb(DB_PATH);
  // Keep the existence check and write atomic: a deleted row must not
  // turn a no-op UPDATE into successful world delivery.
  db.transaction(() => {
    const existing = getWorldMeta(db, packId);
    if (!existing) {
      throw new Error(`Worlds doc not found: ${packId}`);
    }

    if (data.compiled || data.status) {
      updateWorldGeneration(db, packId, {
        status: data.status,
        compiled: data.compiled ? JSON.stringify(data.compiled) : undefined,
      });
    }
  })();

  console.log(`[generate/run] Persisted world ${packId}:`, {
    status: data.status,
    hasCompiled: !!data.compiled,
  });
}

/**
 * Run the world generation workflow
 */
async function runWorldGeneration(
  packId: string,
  campaignSeed: string,
  tier: "small" | "medium" | "large",
  settings?: {
    lethality?: string;
    magicLevel?: string;
    technologyLevel?: string;
    supernaturalPresence?: string;
  }
) {
  // Wrap the entire run in an OTel parent span. All child spans
  // emitted by world-gen nodes + the image-bake step nest under this
  // one via OTel context propagation. The Langfuse OTel processor
  // (registered in apps/web/src/instrumentation.ts) ships these spans
  // to Langfuse's OTel ingest endpoint. langfuse.session.id = packId
  // groups them by world in the Langfuse UI.
  return withWorldGenSpan(packId, { "world.tier": tier }, async () => {
    return runWorldGenerationInner(packId, campaignSeed, tier, settings);
  });
}

async function runWorldGenerationInner(
  packId: string,
  campaignSeed: string,
  tier: "small" | "medium" | "large",
  settings?: {
    lethality?: string;
    magicLevel?: string;
    technologyLevel?: string;
    supernaturalPresence?: string;
  }
) {
  console.log(`[generate/run] Starting workflow for ${packId}`);

  // Debug: Check event bus state
  const eventBus = getEventBus();
  const channels = getActiveChannels();
  const targetChannel = Channels.worldGen(packId);
  console.log(`[generate/run] Active channels: ${channels.join(", ") || "(none)"}`);
  console.log(`[generate/run] Target channel: ${targetChannel}`);
  console.log(
    `[generate/run] Subscribers on target: ${eventBus.getSubscriberCount(targetChannel)}`
  );

  // Register progress publisher for this specific packId (concurrent-safe).
  // Phase + progress are real-time signals only — they go to subscribers via
  // the event bus and do NOT need to round-trip through SQLite.
  registerProgressPublisher(
    packId,
    async (
      pId: string,
      phase: string,
      progress: number,
      message: string,
      details?: Record<string, unknown>
    ) => {
      await publishProgress(pId, phase, progress, message, details);
    }
  );

  // Everything after registration runs inside the try so the finally
  // always unregisters the publisher — including when building the
  // workflow itself throws.
  try {
    // Create a new workflow instance
    const workflow = createWorldGenWorkflow();

    // Initial state update — progress is event-bus only, not persisted.
    await publishProgress(packId, "seed", 5, "Initializing world generation...");

    // Single invocation - workflow handles everything deterministically
    const result = await workflow.invoke(
      {
        input: {
          campaignSeed,
          tier,
          packId,
          ...(settings ? { settings } : {}),
        },
      },
      {
        configurable: {
          thread_id: packId,
        },
      }
    );

    // Handle result
    if (result.phase === "error") {
      const errorMsg = result.error ?? "Unknown error";
      console.error(`[generate/run] Workflow error for ${packId}:`, errorMsg);
      await publishProgress(packId, "error", 0, "Generation failed", { error: errorMsg });
      updateWorldsDoc(packId, {
        status: "generating", // Keep as generating so user can retry
      });
    } else if (result.worldPack) {
      // Workflow text content done — persist before image bake so the bake
      // tool can read the pack via ctx.worldPacks.get(packId).
      console.log(`[generate/run] Workflow completed for ${packId}`);
      const worldPack = result.worldPack as WorldContentPack;

      updateWorldsDoc(packId, {
        status: "draft",
        compiled: worldPack,
      });
      await publishProgress(packId, "imagebake", 90, "Generating images for world entities...");

      // Image bake — generates portraits/scenes/icons/banners for every entity.
      // Wrapped in its own OTel child span so the bake's wall-clock + outcome
      // (generated/cached/failed counts) show up in the Langfuse trace tree.
      // Best-effort: a bake failure does NOT block world delivery — text
      // content still ships; the world-browser falls back to placeholder
      // rendering.
      await withImageBakeSpan(packId, async (span) => {
        try {
          const ctx = createSqliteToolContext();
          const bakeResult = await generateWorldImagesTool.handler(
            {
              packId,
              entityTypes: ["archetype", "npc", "monster", "location", "item", "faction"],
            },
            ctx
          );
          span.setAttributes({
            "imagebake.generated": bakeResult.generated,
            "imagebake.cached": bakeResult.cached,
            "imagebake.failed": bakeResult.failed,
          });
          console.log(
            `[generate/run] Image bake done for ${packId}: ` +
              `${bakeResult.generated} generated, ${bakeResult.cached} cached, ` +
              `${bakeResult.failed} failed`
          );
        } catch (err) {
          // Don't rethrow — bake is best-effort. Span is marked OK so the
          // parent span doesn't go red just because images couldn't be made.
          console.warn(
            `[generate/run] Image bake failed for ${packId} (continuing without images):`,
            err instanceof Error ? err.message : err
          );
          span.setAttribute("imagebake.failed_with_error", true);
        }
      });

      // Final "complete" signal is event-bus only — no SQLite write needed
      // beyond the status:"draft" + compiled write above.
      await publishProgress(packId, "complete", 100, "World generation complete!", {
        name: worldPack.meta.name,
        contentCounts: worldPack.meta.contentCounts,
      });
    } else {
      // Unexpected state
      console.error(`[generate/run] Unexpected result state for ${packId}:`, result.phase);
      await publishProgress(packId, "error", 0, "Unexpected workflow state", {
        error: "Unexpected workflow state",
        phase: result.phase,
      });
      updateWorldsDoc(packId, {
        status: "generating",
      });
    }
  } catch (error) {
    // The raw error can carry SQLite messages, file paths, or provider
    // config — none of which belong on the client progress stream. Log
    // the detail server-side keyed by a correlation id and publish only
    // a generic message plus that id.
    const errorId = crypto.randomUUID();
    console.error(`[generate/run] Error in workflow ${packId}`, errorId, error);

    await publishProgress(packId, "error", 0, "Generation failed", {
      error: "Internal server error",
      errorId,
    });
    try {
      updateWorldsDoc(packId, {
        status: "generating", // Keep as generating so user can retry
      });
    } catch (statusError) {
      // Recovery is best-effort; retain the primary error and correlation id.
      console.error(
        `[generate/run] Failed to persist recovery status for ${packId}`,
        errorId,
        statusError
      );
    }
  } finally {
    // Clean up progress publisher for this packId
    unregisterProgressPublisher(packId);
  }
}

export async function POST(request: Request) {
  try {
    // Check for required API key before doing anything
    if (!process.env.ANTHROPIC_API_KEY) {
      console.error("[generate/run] ANTHROPIC_API_KEY not set");
      return NextResponse.json(
        {
          error: "Server configuration error: ANTHROPIC_API_KEY not set. Add it to your .env file.",
        },
        { status: 500 }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    // Validate request body with Zod
    const parseResult = RunRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: parseResult.error.issues[0]?.message ?? "Invalid request" },
        { status: 400 }
      );
    }

    const { packId, campaignSeed, tier, settings } = parseResult.data;

    // Acquire DB only after validation succeeds — no point opening a
    // connection for a malformed request that 4xxs immediately.
    const db = getDb(DB_PATH);

    if (!worldExists(db, packId)) {
      return NextResponse.json({ error: `World '${packId}' not found` }, { status: 404 });
    }

    // License gate. Paid users always pass and can /run with any
    // inputs (regenerate freely against any pack they own).
    const license = await requireLicense(request, "generate_new_world");
    if (license instanceof NextResponse) {
      // Unlicensed caller. Allow ONLY if the inputs match what was
      // captured at /api/generate/start — retries with the same
      // (campaignSeed, tier, settings) tuple work, but a demo can't
      // turn one quota slot into unlimited regenerations by varying
      // the seed. This is the second half of the demo regen-lockdown
      // (the first half is `quota_gate` on world_packs; see PR #387).
      const storedHash = getPackStartInputHash(db, packId);
      if (!storedHash) {
        // Pack wasn't created via /start (e.g. blank, duplicate,
        // import). Without a stored hash we have nothing to compare,
        // so a paid license is required to drive generation against it.
        return license;
      }
      const incomingHash = hashStartInput({ campaignSeed, tier, settings });
      if (incomingHash !== storedHash) {
        return paymentRequiredResponse("generate_new_world");
      }
      // Hash matches — demo retry of the original inputs. Allowed.
    }

    // Guard against concurrent duplicate generations for the same packId.
    // Two rapid POSTs would otherwise both reach runWorldGeneration and
    // fight over the single per-packId progress publisher (see
    // generationsInFlight above). This check-and-add runs synchronously
    // with no await before the fire below, so two concurrent requests
    // cannot both pass it.
    if (generationsInFlight.has(packId)) {
      return NextResponse.json(
        { error: `Generation already in progress for '${packId}'` },
        { status: 409 }
      );
    }
    generationsInFlight.add(packId);

    // Fire and forget - run in background. We don't await this; the agent
    // updates world_packs row as it progresses. The guard is released when
    // the run settles (resolve OR reject) so a later /run can proceed and
    // the packId never stays locked, even if the run rejects before its own
    // cleanup runs.
    runWorldGeneration(packId, campaignSeed, tier, settings)
      .catch((error) => {
        console.error("[generate/run] Background error:", error);
      })
      .finally(() => {
        generationsInFlight.delete(packId);
      });

    console.log(`[generate/run] Triggered generation for ${packId}`);

    // Return 202 Accepted to indicate async processing started
    return NextResponse.json({ accepted: true, packId }, { status: 202 });
  } catch (error) {
    // Don't leak the raw error (SQLite messages, file paths, provider
    // config) to the client. Log the detail server-side keyed by a
    // correlation id and return only that id.
    const errorId = crypto.randomUUID();
    console.error("[generate/run] Error", errorId, error);
    return NextResponse.json({ error: "Internal server error", errorId }, { status: 500 });
  }
}
