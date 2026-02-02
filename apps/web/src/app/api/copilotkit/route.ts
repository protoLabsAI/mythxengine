import {
  CopilotRuntime,
  ExperimentalEmptyAdapter,
  copilotRuntimeNextJSAppRouterEndpoint,
} from "@copilotkit/runtime";
import { LangGraphAgent } from "@copilotkit/runtime/langgraph";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

// Environment variable validation schema
const envSchema = z.object({
  LANGGRAPH_DEPLOYMENT_URL: z.string().url(),
  LANGSMITH_API_KEY: z.string().optional(),
});

// 1. You can use any service adapter here for multi-agent support. We use
//    the empty adapter since we're only using one agent.
const serviceAdapter = new ExperimentalEmptyAdapter();

// 2. Build a Next.js API route that handles the CopilotKit runtime requests.
export const POST = async (req: NextRequest) => {
  // DEBUG: Clone request to inspect body without consuming it
  const clonedReq = req.clone();
  try {
    const body = await clonedReq.json();
    console.log("[/api/copilotkit] Incoming request:");
    console.log("  - threadId:", body.threadId);
    console.log("  - runId:", body.runId);
    console.log("  - agentName:", body.agentName);
    // Log context items if present
    if (body.context) {
      console.log("  - context items:", body.context.length);
      body.context.forEach((c: { description: string; value: string }) => {
        console.log(`    - ${c.description}: ${c.value}`);
      });
    }
  } catch (err) {
    console.error("[/api/copilotkit] Could not parse request body for debugging:", err);
  }

  // Validate environment variables at the API route boundary
  const isProduction = process.env.NODE_ENV === "production";
  const envResult = envSchema.safeParse({
    LANGGRAPH_DEPLOYMENT_URL: process.env.LANGGRAPH_DEPLOYMENT_URL,
    LANGSMITH_API_KEY: process.env.LANGSMITH_API_KEY,
  });

  if (!envResult.success) {
    if (isProduction) {
      return NextResponse.json(
        {
          error: "Invalid environment configuration",
          details: envResult.error.message,
        },
        { status: 500 }
      );
    }
    // In development, use defaults but log warning
    console.warn(
      `Environment validation failed: ${envResult.error.message}. Using defaults.`
    );
  }

  const validatedEnv = envResult.success
    ? envResult.data
    : {
        LANGGRAPH_DEPLOYMENT_URL: "http://localhost:8123",
        LANGSMITH_API_KEY: "",
      };

  // Create the CopilotRuntime instance and utilize the LangGraph AG-UI
  // integration to setup the connection.
  const runtime = new CopilotRuntime({
    agents: {
      rpgAgent: new LangGraphAgent({
        deploymentUrl: validatedEnv.LANGGRAPH_DEPLOYMENT_URL,
        graphId: "rpgAgent",
        langsmithApiKey: validatedEnv.LANGSMITH_API_KEY || "",
      }),
      worldGenAgent: new LangGraphAgent({
        deploymentUrl: validatedEnv.LANGGRAPH_DEPLOYMENT_URL,
        graphId: "worldGenAgent",
        langsmithApiKey: validatedEnv.LANGSMITH_API_KEY || "",
      }),
    }
  });

  const { handleRequest } = copilotRuntimeNextJSAppRouterEndpoint({
    runtime,
    serviceAdapter,
    endpoint: "/api/copilotkit",
  });

  return handleRequest(req);
};
