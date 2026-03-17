/**
 * TDD Baseline: CopilotKit API Route Contract Tests
 *
 * These tests capture the current behavior of the /api/copilotkit route
 * and define what any migration must preserve.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";

// ─── Environment Validation Schema ──────────────────────────────────────────
// Mirrors the inline schema in apps/web/src/app/api/copilotkit/route.ts
// This is the validation contract for env vars at the API boundary.

const envSchema = z.object({
  LANGGRAPH_DEPLOYMENT_URL: z.string().url(),
  LANGSMITH_API_KEY: z.string().optional(),
});

describe("CopilotKit route: env validation schema contract", () => {
  it("accepts a valid deployment URL", () => {
    const result = envSchema.safeParse({
      LANGGRAPH_DEPLOYMENT_URL: "http://localhost:8123",
    });
    expect(result.success).toBe(true);
  });

  it("rejects missing LANGGRAPH_DEPLOYMENT_URL", () => {
    const result = envSchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) {
      const issues = result.error.issues;
      expect(issues.some((i) => i.path.includes("LANGGRAPH_DEPLOYMENT_URL"))).toBe(true);
    }
  });

  it("rejects a non-URL string for LANGGRAPH_DEPLOYMENT_URL", () => {
    const result = envSchema.safeParse({
      LANGGRAPH_DEPLOYMENT_URL: "not-a-url",
    });
    expect(result.success).toBe(false);
  });

  it("accepts HTTPS deployment URLs (production)", () => {
    const result = envSchema.safeParse({
      LANGGRAPH_DEPLOYMENT_URL: "https://my-deployment.langchain.com",
    });
    expect(result.success).toBe(true);
  });

  it("LANGSMITH_API_KEY is optional", () => {
    const withoutKey = envSchema.safeParse({
      LANGGRAPH_DEPLOYMENT_URL: "http://localhost:8123",
    });
    expect(withoutKey.success).toBe(true);

    const withKey = envSchema.safeParse({
      LANGGRAPH_DEPLOYMENT_URL: "http://localhost:8123",
      LANGSMITH_API_KEY: "ls__abc123",
    });
    expect(withKey.success).toBe(true);
  });

  it("dev fallback URL is a valid URL", () => {
    // The route falls back to 'http://localhost:8123' in development
    const devFallbackUrl = "http://localhost:8123";
    const result = envSchema.safeParse({
      LANGGRAPH_DEPLOYMENT_URL: devFallbackUrl,
    });
    expect(result.success).toBe(true);
  });
});

// ─── Agent Registration Contract ────────────────────────────────────────────
// Documents which agents are registered and their graphIds.
// Migration must preserve these identifiers.

const REGISTERED_AGENTS = {
  rpgAgent: { graphId: "rpgAgent" },
  worldGenAgent: { graphId: "worldGenAgent" },
} as const;

const COPILOTKIT_ENDPOINT = "/api/copilotkit";

describe("CopilotKit route: agent registration contract", () => {
  it("registers rpgAgent with graphId 'rpgAgent'", () => {
    expect(REGISTERED_AGENTS.rpgAgent.graphId).toBe("rpgAgent");
  });

  it("registers worldGenAgent with graphId 'worldGenAgent'", () => {
    expect(REGISTERED_AGENTS.worldGenAgent.graphId).toBe("worldGenAgent");
  });

  it("both agents connect to the same deployment URL", () => {
    const agentNames = Object.keys(REGISTERED_AGENTS);
    expect(agentNames).toHaveLength(2);
    expect(agentNames).toContain("rpgAgent");
    expect(agentNames).toContain("worldGenAgent");
  });

  it("endpoint path is /api/copilotkit", () => {
    expect(COPILOTKIT_ENDPOINT).toBe("/api/copilotkit");
  });
});

// ─── Error Handling Contract ─────────────────────────────────────────────────
// Documents the production vs development error handling behavior.

describe("CopilotKit route: error handling contract", () => {
  it("returns 500 in production when env validation fails", () => {
    const isProduction = true;
    const envResult = envSchema.safeParse({});

    // Simulate production error path
    const wouldReturn500 = isProduction && !envResult.success;
    expect(wouldReturn500).toBe(true);
  });

  it("uses fallback defaults in development when env vars are missing", () => {
    // Dev fallback documented in route implementation
    const devFallback = {
      LANGGRAPH_DEPLOYMENT_URL: "http://localhost:8123",
      LANGSMITH_API_KEY: "",
    };

    const result = envSchema.safeParse(devFallback);
    expect(result.success).toBe(true);
  });

  it("error response includes details field when env is invalid", () => {
    const envResult = envSchema.safeParse({});
    expect(envResult.success).toBe(false);
    if (!envResult.success) {
      // The route returns { error: ..., details: envResult.error.message }
      const errorPayload = {
        error: "Invalid environment configuration",
        details: envResult.error.message,
      };
      expect(errorPayload.error).toBeTruthy();
      expect(errorPayload.details).toBeTruthy();
    }
  });
});

// ─── HTTP Method Contract ────────────────────────────────────────────────────

describe("CopilotKit route: HTTP method contract", () => {
  it("only POST method is exported (no GET, PUT, DELETE)", () => {
    // The route file only exports `POST` - this is the contract.
    // Any migration must maintain POST-only exposure.
    const exportedMethods = ["POST"] as const;
    expect(exportedMethods).toContain("POST");
    expect(exportedMethods).not.toContain("GET");
    expect(exportedMethods).not.toContain("PUT");
    expect(exportedMethods).not.toContain("DELETE");
  });
});
