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
import { getDb, getWorldMeta, updateWorldGeneration } from "@rpg-mcp/storage";
import { getModel } from "@/lib/ai-provider";
import { createSqliteToolContext } from "@/lib/sqlite-tool-context";
import { z } from "zod";
import {
  createWorldGenWorkflow,
  registerProgressPublisher,
  unregisterProgressPublisher,
} from "@rpg-mcp/agents";
import type { WorldContentPack } from "@rpg-mcp/worlds";

import { DB_PATH } from "@/lib/data-paths";

// Request body validation schema
const RunRequestSchema = z.object({
  packId: z.string().min(1, "packId is required"),
  campaignSeed: z.string().min(1, "campaignSeed is required"),
  tier: z.enum(["small", "medium", "large"]).default("medium"),
});

// Import event bus for progress updates
import { getEventBus, Channels, EventTypes, getActiveChannels } from "@/server/eventBus";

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
function updateWorldsDoc(
  packId: string,
  data: {
    name?: string;
    tagline?: string;
    generationPhase?: string;
    generationProgress?: number;
    generationError?: string;
    status?: string;
    compiled?: unknown;
  }
) {
  try {
    const db = getDb(DB_PATH);

    // Check that the world exists
    const existing = getWorldMeta(db, packId);
    if (!existing) {
      console.error(`[generate/run] Worlds doc not found: ${packId}`);
      return;
    }

    // Update status and/or compiled data
    if (data.compiled || data.status) {
      updateWorldGeneration(db, packId, {
        status: data.status,
        compiled: data.compiled ? JSON.stringify(data.compiled) : undefined,
      });
    }

    console.log(`[generate/run] Updated world ${packId}:`, {
      phase: data.generationPhase,
      status: data.status,
      hasCompiled: !!data.compiled,
      compiledKeys: data.compiled ? Object.keys(data.compiled as Record<string, unknown>) : [],
    });
  } catch (err) {
    console.error(`[generate/run] Failed to update world ${packId}:`, err);
  }
}

/**
 * Generate images for all entity types in a world pack.
 * Runs after assembly — calls the generate_world_images shared tool per entity type
 * so we can publish per-type progress events.
 */
async function generateWorldImages(packId: string): Promise<void> {
  console.log(`[generate/run] Starting image generation for ${packId}...`);
  const ctx = createSqliteToolContext();

  const entityTypes = ["archetype", "npc", "monster", "location", "item", "faction"] as const;
  let totalGenerated = 0;
  let totalFailed = 0;

  for (let i = 0; i < entityTypes.length; i++) {
    const entityType = entityTypes[i];
    const pct = 95 + Math.round((i / entityTypes.length) * 4); // 95-99%
    await publishProgress(packId, "images", pct, `Generating ${entityType} images...`);

    try {
      const { generateWorldImagesTool } = await import("@rpg-mcp/tools");
      const result = await generateWorldImagesTool.handler(
        { packId, entityTypes: [entityType] },
        ctx
      );
      const r = result as { generated?: number; failed?: number };
      totalGenerated += r.generated ?? 0;
      totalFailed += r.failed ?? 0;
    } catch (err) {
      console.error(`[generate/run] Image gen failed for ${entityType}:`, err);
      totalFailed++;
    }
  }

  console.log(
    `[generate/run] Image generation complete: ${totalGenerated} generated, ${totalFailed} failed`
  );
}

/**
 * Run the world generation workflow
 */
async function runWorldGeneration(
  packId: string,
  campaignSeed: string,
  tier: "small" | "medium" | "large"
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

  // Register progress publisher for this specific packId (concurrent-safe)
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
      // Also update SQLite on significant phase changes
      if (["seed", "wave1", "wave2", "assembly", "complete", "error"].includes(phase)) {
        updateWorldsDoc(pId, {
          generationPhase: phase,
          generationProgress: progress,
          generationError: details?.error as string | undefined,
        });
      }
    }
  );

  // Create a new workflow instance
  const workflow = createWorldGenWorkflow();

  try {
    // Initial state update
    await publishProgress(packId, "seed", 5, "Initializing world generation...");
    updateWorldsDoc(packId, {
      generationPhase: "seed",
      generationProgress: 5,
    });

    // Single invocation - workflow handles everything deterministically
    const result = await workflow.invoke(
      {
        input: {
          campaignSeed,
          tier,
          packId,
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
        generationPhase: "error",
        generationProgress: 0,
        generationError: errorMsg,
        status: "generating", // Keep as generating so user can retry
      });
    } else if (result.worldPack) {
      // Success - save the world pack
      console.log(`[generate/run] Workflow completed for ${packId}`);
      const worldPack = result.worldPack as WorldContentPack;

      updateWorldsDoc(packId, {
        name: worldPack.meta.name,
        tagline: worldPack.meta.tagline,
        generationPhase: "complete",
        generationProgress: 100,
        status: "draft",
        compiled: worldPack,
      });

      // Generate images for all entity types before marking complete
      await publishProgress(packId, "assembly", 95, "Generating images...");
      try {
        await generateWorldImages(packId);
      } catch (err) {
        console.error(`[generate/run] Image generation failed for ${packId}:`, err);
        // Continue — world is still usable without images
      }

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
        generationPhase: "error",
        generationProgress: 0,
        generationError: "Unexpected workflow state",
        status: "generating",
      });
    }
  } catch (error) {
    console.error(`[generate/run] Error in workflow ${packId}:`, error);

    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    await publishProgress(packId, "error", 0, "Generation failed", { error: errorMessage });
    updateWorldsDoc(packId, {
      generationPhase: "error",
      generationProgress: 0,
      generationError: errorMessage,
      status: "generating", // Keep as generating so user can retry
    });
  } finally {
    // Clean up progress publisher for this packId
    unregisterProgressPublisher(packId);
  }
}

export async function POST(request: Request) {
  try {
    // Verify Anthropic credentials are available (env var, CLI OAuth, or Keychain)
    try {
      getModel(); // throws if no credentials found
    } catch {
      console.error("[generate/run] No Anthropic credentials found");
      return NextResponse.json(
        {
          error:
            "Server configuration error: No Anthropic credentials. Set ANTHROPIC_API_KEY, install Claude CLI, or configure OAuth.",
        },
        { status: 500 }
      );
    }

    const body = await request.json();

    // Validate request body with Zod
    const parseResult = RunRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: parseResult.error.errors[0]?.message ?? "Invalid request" },
        { status: 400 }
      );
    }

    const { packId, campaignSeed, tier } = parseResult.data;

    // Fire and forget - run in background
    // We don't await this; the agent updates world_packs row as it progresses
    runWorldGeneration(packId, campaignSeed, tier).catch((error) => {
      console.error("[generate/run] Background error:", error);
    });

    console.log(`[generate/run] Triggered generation for ${packId}`);

    // Return 202 Accepted to indicate async processing started
    return NextResponse.json({ accepted: true, packId }, { status: 202 });
  } catch (error) {
    console.error("[generate/run] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
