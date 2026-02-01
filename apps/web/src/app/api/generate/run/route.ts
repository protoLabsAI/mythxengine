/**
 * /api/generate/run - Trigger world generation agent
 *
 * POST: { packId: string, campaignSeed: string, tier?: string }
 * Returns: { success: true }
 *
 * This endpoint triggers the world generation agent in a "fire and forget" manner.
 * The agent updates the Worlds document as it progresses, which triggers
 * WebSocket events via the event bus.
 */
import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@/payload.config";
import {
  HumanMessage,
  buildWorldGenStateGraph,
  type WorldGenGraphConfig,
} from "@rpg-mcp/agents";
import {
  SessionManager,
  WorldPackManager,
} from "@rpg-mcp/mcp-server/state";

// Import event bus for progress updates
import { getEventBus, Channels, EventTypes, getActiveChannels } from "@/server/eventBus";

/**
 * Publish progress update to event bus
 * The Worlds collection hook will also publish, but we publish directly
 * for immediate feedback
 */
async function publishProgress(
  packId: string,
  phase: string,
  progress: number,
  message: string,
  error?: string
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
      error,
    },
  });

  console.log(`[generate/run] Published ${phase} (${progress}%) to ${channel}`);
}

/**
 * Update the Worlds document in Payload
 */
async function updateWorldsDoc(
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
  const payload = await getPayload({ config });

  // Find the doc by packId
  const existing = await payload.find({
    collection: "worlds",
    where: { packId: { equals: packId } },
    limit: 1,
  });

  if (existing.docs.length === 0) {
    console.error(`[generate/run] Worlds doc not found: ${packId}`);
    return;
  }

  await payload.update({
    collection: "worlds",
    id: existing.docs[0].id,
    data,
  });
}

/**
 * Run the world generation graph
 */
async function runWorldGeneration(
  packId: string,
  campaignSeed: string,
  tier: "small" | "medium" | "large"
) {
  console.log(`[generate/run] Starting generation for ${packId}`);

  // Debug: Check event bus state
  const eventBus = getEventBus();
  const channels = getActiveChannels();
  const targetChannel = Channels.worldGen(packId);
  console.log(`[generate/run] Active channels: ${channels.join(', ') || '(none)'}`);
  console.log(`[generate/run] Target channel: ${targetChannel}`);
  console.log(`[generate/run] Subscribers on target: ${eventBus.getSubscriberCount(targetChannel)}`);

  // Create storage managers
  const sessionManager = new SessionManager();
  const worldPackManager = new WorldPackManager();

  const graphConfig: WorldGenGraphConfig = {
    sessionManager,
    worldPackManager,
  };

  // Build the graph
  const graph = buildWorldGenStateGraph(graphConfig);

  try {
    // Initial state
    await publishProgress(packId, "seed", 5, "Initializing world generation...");
    await updateWorldsDoc(packId, {
      generationPhase: "seed",
      generationProgress: 5,
    });

    // Use packId as sessionId/threadId for determinism
    const threadId = packId;

    // Stream through the graph with progress tracking
    let lastPhase = "seed";

    const stream = await graph.stream(
      {
        messages: [
          new HumanMessage(
            `Generate a complete world pack from this concept: ${campaignSeed}\n\nSession ID: ${packId}\nTier: ${tier}`
          ),
        ],
        sessionId: packId,
        campaignSeed,
        tier,
        phase: "idle",
        progress: 0,
        initialized: false,
      },
      {
        configurable: {
          thread_id: threadId,
          campaign_seed: campaignSeed,
          tier,
        },
      }
    );

    for await (const event of stream) {
      // Extract state updates from stream events
      if (event && typeof event === "object") {
        const state = event as Record<string, unknown>;

        // Check for phase changes
        const phase = state.phase as string | undefined;
        const progress = state.progress as number | undefined;
        const worldId = state.worldId as string | undefined;
        const error = state.error as string | undefined;

        if (phase && phase !== lastPhase) {
          lastPhase = phase;

          const messages: Record<string, string> = {
            seed: "Creating world foundation...",
            wave1: "Generating core content...",
            wave2: "Building narrative elements...",
            assembly: "Assembling world pack...",
            complete: "World generation complete!",
            error: "Generation failed",
          };

          await publishProgress(
            packId,
            phase,
            progress ?? 50,
            messages[phase] || "Generating...",
            error
          );

          await updateWorldsDoc(packId, {
            generationPhase: phase,
            generationProgress: progress ?? 50,
            generationError: error,
          });
        }
      }
    }

    // Mark as complete
    await publishProgress(packId, "complete", 100, "World generation complete!");
    await updateWorldsDoc(packId, {
      generationPhase: "complete",
      generationProgress: 100,
      status: "draft",
    });

    console.log(`[generate/run] Completed generation for ${packId}`);
  } catch (error) {
    console.error(`[generate/run] Error generating ${packId}:`, error);

    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    await publishProgress(packId, "error", 0, "Generation failed", errorMessage);
    await updateWorldsDoc(packId, {
      generationPhase: "error",
      generationProgress: 0,
      generationError: errorMessage,
      status: "generating", // Keep as generating so user can retry
    });
  }
}

export async function POST(request: Request) {
  try {
    // Check for required API key before doing anything
    if (!process.env.ANTHROPIC_API_KEY) {
      console.error("[generate/run] ANTHROPIC_API_KEY not set");
      return NextResponse.json(
        { error: "Server configuration error: ANTHROPIC_API_KEY not set. Add it to your .env file." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const { packId, campaignSeed, tier = "medium" } = body;

    if (!packId || typeof packId !== "string") {
      return NextResponse.json(
        { error: "packId is required" },
        { status: 400 }
      );
    }

    if (!campaignSeed || typeof campaignSeed !== "string") {
      return NextResponse.json(
        { error: "campaignSeed is required" },
        { status: 400 }
      );
    }

    // Fire and forget - run in background
    // We don't await this; the agent updates Worlds doc as it progresses
    runWorldGeneration(
      packId,
      campaignSeed,
      tier as "small" | "medium" | "large"
    ).catch((error) => {
      console.error("[generate/run] Background error:", error);
    });

    console.log(`[generate/run] Triggered generation for ${packId}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[generate/run] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
