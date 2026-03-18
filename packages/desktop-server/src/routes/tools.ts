/**
 * Tool Execution Routes
 *
 * GET    /api/tools/execute — List available tools
 * POST   /api/tools/execute — Execute a shared tool
 */

import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { allSharedTools } from "@rpg-mcp/tools";
import type { ToolContext } from "@rpg-mcp/types";

const ExecuteRequestSchema = z.object({
  sessionId: z.string().optional(),
  toolName: z.string().min(1, "toolName is required"),
  params: z.record(z.unknown()).optional().default({}),
});

export function createToolsRouter(toolContext: ToolContext): Router {
  const router = Router();

  // GET /api/tools/execute — List available tools
  router.get("/tools/execute", (_req: Request, res: Response) => {
    const tools = allSharedTools.map((t) => ({
      name: t.name,
      description: t.description,
      emits: t.emits,
    }));

    res.json({ count: tools.length, tools });
  });

  // POST /api/tools/execute — Execute a shared tool
  router.post("/tools/execute", async (req: Request, res: Response) => {
    try {
      const parseResult = ExecuteRequestSchema.safeParse(req.body);
      if (!parseResult.success) {
        res.status(400).json({
          error: "Invalid request body",
          details: parseResult.error.format(),
        });
        return;
      }

      const { sessionId, toolName, params } = parseResult.data;

      // Find the tool
      const foundTool = allSharedTools.find((t) => t.name === toolName);
      if (!foundTool) {
        res.status(404).json({
          error: `Tool not found: ${toolName}`,
          availableTools: allSharedTools.map((t) => t.name),
        });
        return;
      }

      // Validate input
      const toolInputResult = foundTool.inputSchema.safeParse(params);
      if (!toolInputResult.success) {
        res.status(400).json({
          error: "Invalid input parameters",
          details: toolInputResult.error.format(),
        });
        return;
      }

      // Execute
      console.log(`[ToolExecute] Executing ${toolName} for session ${sessionId}`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await (foundTool.handler as any)(toolInputResult.data, toolContext);

      res.json({
        success: true,
        toolName,
        sessionId,
        result,
        persisted: true,
      });
    } catch (err) {
      console.error("[ToolExecute] Error:", err);
      res.status(500).json({
        error: err instanceof Error ? err.message : "Unknown error",
      });
    }
  });

  return router;
}
