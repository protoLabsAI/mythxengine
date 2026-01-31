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
            // Agent is not available - report error to user
            console.log(
              `[/api/generate] Agent not available (${response.status})`
            );

            controller.enqueue(
              encoder.encode(
                sendSSE({
                  phase: "error",
                  message: "World generation service unavailable",
                  error: `The LangGraph agent server is not running or not accessible at ${deploymentUrl}. Please start the agent server with 'pnpm dev' in the apps/agent directory.`,
                })
              )
            );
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
          let hasError = false;
          let errorMessage = "";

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

                    // Track errors
                    if (status.phase === "error") {
                      hasError = true;
                      errorMessage = status.error || status.message;
                    }
                  }
                } catch {
                  // Ignore parse errors
                }
              }
            }
          }

          // Only send completion if no errors occurred
          if (hasError) {
            console.log(`[/api/generate] Generation ended with error: ${errorMessage}`);
            controller.enqueue(
              encoder.encode(
                sendSSE({
                  phase: "error",
                  message: "World generation failed",
                  error: errorMessage,
                })
              )
            );
          } else {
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
          }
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
  // Check for state updates from LangGraph (contains our WorldGenState)
  const stateData = event.data as Record<string, unknown> | undefined;
  const state = stateData?.state as Record<string, unknown> | undefined;

  // Check for error in state
  if (state?.phase === "error" || state?.error) {
    const errorMsg = (state.error as string) || "Unknown error during generation";
    console.log("[mapAgentEventToStatus] Error in state:", errorMsg);
    return {
      phase: "error",
      message: "Generation failed",
      error: errorMsg,
    };
  }

  // Check for error messages in the message content
  const messages = state?.messages as Array<{ content?: string }> | undefined;
  if (messages && messages.length > 0) {
    const lastMsg = messages[messages.length - 1];
    if (typeof lastMsg?.content === "string" && lastMsg.content.startsWith("Error:")) {
      return {
        phase: "error",
        message: "Generation failed",
        error: lastMsg.content,
      };
    }
  }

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

  // Check for completion - but only if not in error state
  if (event.type === "end" || event.event === "on_chain_end") {
    // Don't return complete here - let the stream handler check for errors first
    return null;
  }

  return null;
}

