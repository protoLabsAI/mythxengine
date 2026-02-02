/**
 * World Generation Workflow
 *
 * LangGraph-compatible workflow for world generation.
 * Uses the deterministic workflow from @rpg-mcp/agents.
 */

import { createWorldGenWorkflow } from "@rpg-mcp/agents";

// Create and export workflow for LangGraph server
export const graph = createWorldGenWorkflow();
