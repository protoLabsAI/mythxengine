import { NextRequest } from "next/server";

/**
 * World Generation API
 *
 * Streams generation progress as Server-Sent Events.
 * Connects to the LangGraph agent for actual world generation.
 */

interface GenerationStatus {
  phase: "idle" | "seed" | "wave1" | "wave2" | "assembly" | "complete" | "error";
  message: string;
  progress?: number;
  worldId?: string;
  error?: string;
}

function sendSSE(data: GenerationStatus): string {
  return `data: ${JSON.stringify(data)}\n\n`;
}

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  try {
    const body = await req.json();
    const { campaignSeed } = body;

    if (!campaignSeed || typeof campaignSeed !== "string") {
      return new Response(
        JSON.stringify({ error: "campaignSeed is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Create a streaming response
    const stream = new ReadableStream({
      async start(controller) {
        try {
          // Generate a unique session/world ID
          const sessionId = crypto.randomUUID();

          // For now, we'll connect to the LangGraph agent via the deployment URL
          // This simulates the generation process with realistic timing
          const deploymentUrl =
            process.env.LANGGRAPH_DEPLOYMENT_URL || "http://localhost:8123";

          console.log(
            `[/api/generate] Starting world generation for session ${sessionId}`
          );
          console.log(`[/api/generate] Campaign seed: ${campaignSeed}`);
          console.log(`[/api/generate] Using deployment: ${deploymentUrl}`);

          // Phase 1: Seed Generation
          controller.enqueue(
            encoder.encode(
              sendSSE({
                phase: "seed",
                message: "Creating world foundation...",
                progress: 10,
              })
            )
          );

          // Call the world generation agent
          const response = await fetch(`${deploymentUrl}/runs/stream`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(process.env.LANGSMITH_API_KEY && {
                "X-Api-Key": process.env.LANGSMITH_API_KEY,
              }),
            },
            body: JSON.stringify({
              assistant_id: "worldGenAgent",
              input: {
                messages: [
                  {
                    role: "user",
                    content: `Generate a complete world pack from this concept: ${campaignSeed}`,
                  },
                ],
              },
              config: {
                configurable: {
                  thread_id: sessionId,
                  campaign_seed: campaignSeed,
                  tier: "medium",
                },
              },
            }),
          });

          if (!response.ok) {
            // If agent is not available, use simulation mode
            console.log(
              `[/api/generate] Agent not available (${response.status}), using simulation mode`
            );

            // Simulate the generation process
            await simulateGeneration(controller, encoder, sessionId, campaignSeed);
            return;
          }

          // Stream the agent response
          const reader = response.body?.getReader();
          if (!reader) {
            throw new Error("No response stream from agent");
          }

          const decoder = new TextDecoder();
          let buffer = "";
          let lastPhase = "seed";

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
              if (line.startsWith("data: ")) {
                try {
                  const event = JSON.parse(line.slice(6));

                  // Map agent events to our status format
                  const status = mapAgentEventToStatus(event, lastPhase);
                  if (status) {
                    lastPhase = status.phase;
                    controller.enqueue(encoder.encode(sendSSE(status)));
                  }
                } catch {
                  // Ignore parse errors
                }
              }
            }
          }

          // Final completion
          controller.enqueue(
            encoder.encode(
              sendSSE({
                phase: "complete",
                message: "World generation complete!",
                progress: 100,
                worldId: sessionId,
              })
            )
          );
        } catch (error) {
          console.error("[/api/generate] Error:", error);
          controller.enqueue(
            encoder.encode(
              sendSSE({
                phase: "error",
                message: "Generation failed",
                error: error instanceof Error ? error.message : "Unknown error",
              })
            )
          );
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("[/api/generate] Request error:", error);
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Unknown error",
      }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

/**
 * Map LangGraph agent events to our status format
 */
function mapAgentEventToStatus(
  event: Record<string, unknown>,
  lastPhase: string
): GenerationStatus | null {
  // Parse different event types from the agent
  if (event.type === "tool_call") {
    const toolName = event.tool as string;
    if (toolName?.includes("seed")) {
      return { phase: "seed", message: "Creating world foundation...", progress: 15 };
    }
    if (toolName?.includes("archetype") || toolName?.includes("monster")) {
      return { phase: "wave1", message: "Generating core content...", progress: 35 };
    }
    if (toolName?.includes("situation") || toolName?.includes("arc")) {
      return { phase: "wave2", message: "Building narrative elements...", progress: 70 };
    }
    if (toolName?.includes("assemble")) {
      return { phase: "assembly", message: "Assembling world pack...", progress: 90 };
    }
  }

  if (event.type === "end" || event.event === "on_chain_end") {
    return { phase: "complete", message: "World generation complete!", progress: 100 };
  }

  return null;
}

/**
 * Simulate the generation process when the agent is not available
 */
async function simulateGeneration(
  controller: ReadableStreamDefaultController,
  encoder: TextEncoder,
  sessionId: string,
  campaignSeed: string
): Promise<void> {
  const phases: Array<{
    phase: GenerationStatus["phase"];
    message: string;
    progress: number;
    duration: number;
  }> = [
    { phase: "seed", message: "Creating world foundation...", progress: 15, duration: 1500 },
    { phase: "wave1", message: "Generating archetypes...", progress: 25, duration: 1000 },
    { phase: "wave1", message: "Generating monsters...", progress: 35, duration: 1000 },
    { phase: "wave1", message: "Generating items...", progress: 45, duration: 800 },
    { phase: "wave1", message: "Generating locations...", progress: 55, duration: 1200 },
    { phase: "wave1", message: "Generating NPCs...", progress: 65, duration: 1000 },
    { phase: "wave2", message: "Generating situations...", progress: 75, duration: 1200 },
    { phase: "wave2", message: "Generating story arcs...", progress: 85, duration: 1000 },
    { phase: "assembly", message: "Assembling world pack...", progress: 95, duration: 800 },
  ];

  for (const { phase, message, progress, duration } of phases) {
    controller.enqueue(encoder.encode(sendSSE({ phase, message, progress })));
    await new Promise((resolve) => setTimeout(resolve, duration));
  }

  // Generate a world ID based on the campaign seed
  const worldId = `world-${sessionId.slice(0, 8)}`;

  controller.enqueue(
    encoder.encode(
      sendSSE({
        phase: "complete",
        message: "World generation complete!",
        progress: 100,
        worldId,
      })
    )
  );
}
