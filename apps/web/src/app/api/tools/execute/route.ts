/**
 * Tool Execution API
 *
 * Executes shared tools with PayloadCMS persistence.
 * Used by LangGraph agents to interact with the game state.
 *
 * POST /api/tools/execute?persist=true
 * Body: { sessionId: string, toolName: string, params: object }
 */

import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { allSharedTools } from '@rpg-mcp/tools'
import { createPayloadToolContext } from '@/lib/payload-tool-context'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { sessionId, toolName, params } = body

    // Validate required fields
    if (!toolName) {
      return NextResponse.json(
        { error: 'Missing required field: toolName' },
        { status: 400 }
      )
    }

    // Get persist flag from query params
    const persist = req.nextUrl.searchParams.get('persist') !== 'false'

    // Initialize Payload
    const payload = await getPayload({ config })

    // Find the tool
    const tool = allSharedTools.find((t) => t.name === toolName)
    if (!tool) {
      return NextResponse.json(
        { error: `Tool not found: ${toolName}`, availableTools: allSharedTools.map((t) => t.name) },
        { status: 404 }
      )
    }

    // Create tool context with Payload backend
    const ctx = createPayloadToolContext(payload)

    // Validate input against tool schema
    const parseResult = tool.inputSchema.safeParse(params ?? {})
    if (!parseResult.success) {
      return NextResponse.json(
        {
          error: 'Invalid input parameters',
          details: parseResult.error.format(),
        },
        { status: 400 }
      )
    }

    // Execute the tool - cast to satisfy TypeScript since we validated with the schema
    console.log(`[ToolExecute] Executing ${toolName} for session ${sessionId}`)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await (tool.handler as any)(parseResult.data, ctx)

    // If persist is enabled and there's a session, the changes are already saved
    // via the session manager in the context

    return NextResponse.json({
      success: true,
      toolName,
      sessionId,
      result,
      persisted: persist,
    })
  } catch (err) {
    console.error('[ToolExecute] Error:', err)
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Unknown error',
        stack: process.env.NODE_ENV === 'development' ? (err as Error).stack : undefined,
      },
      { status: 500 }
    )
  }
}

/**
 * GET /api/tools/execute - List available tools
 */
export async function GET() {
  const tools = allSharedTools.map((t) => ({
    name: t.name,
    description: t.description,
    emits: t.emits,
  }))

  return NextResponse.json({
    count: tools.length,
    tools,
  })
}
