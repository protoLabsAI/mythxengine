/**
 * World Generation Workflow
 *
 * LangGraph-compatible workflow for world generation.
 * Uses the deterministic workflow from @mythxengine/agents.
 */

import { createWorldGenWorkflow } from "@mythxengine/agents";

// Create and export workflow for LangGraph server
export const graph = createWorldGenWorkflow();
