/**
 * Payload Tool Executor
 *
 * HTTP wrapper for executing tools via the PayloadCMS tool execution API.
 * Used by LangGraph agents to interact with the game state through
 * the centralized /api/tools/execute endpoint.
 */

export interface ExecuteToolOptions {
  /** Whether to persist state changes (default: true) */
  persist?: boolean
  /** Request timeout in milliseconds (default: 30000) */
  timeout?: number
}

export interface ExecuteToolResult<T = unknown> {
  success: boolean
  toolName: string
  sessionId?: string
  result: T
  persisted: boolean
  error?: string
}

/**
 * Execute a tool via the Payload CMS API
 *
 * @param apiBaseUrl - Base URL of the API (e.g., 'http://localhost:3000')
 * @param sessionId - Session ID for context
 * @param toolName - Name of the tool to execute
 * @param params - Tool parameters
 * @param options - Execution options
 * @returns Tool execution result
 */
export async function executePayloadTool<T = unknown>(
  apiBaseUrl: string,
  sessionId: string,
  toolName: string,
  params: Record<string, unknown>,
  options: ExecuteToolOptions = {}
): Promise<ExecuteToolResult<T>> {
  const { persist = true, timeout = 30000 } = options

  const url = `${apiBaseUrl}/api/tools/execute?persist=${persist}`

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeout)

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sessionId,
        toolName,
        params,
      }),
      signal: controller.signal,
    })

    clearTimeout(timeoutId)

    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({} as { error?: string }))
      throw new Error(
        (errorBody as { error?: string }).error || `Tool execution failed: ${response.statusText}`
      )
    }

    return (await response.json()) as ExecuteToolResult<T>
  } catch (err) {
    clearTimeout(timeoutId)

    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Tool ${toolName} timed out after ${timeout}ms`)
    }

    throw err
  }
}

/**
 * Create a tool executor bound to a specific API base URL
 *
 * @param apiBaseUrl - Base URL of the API
 * @returns Executor function
 */
export function createPayloadExecutor(apiBaseUrl: string) {
  return async <T = unknown>(
    sessionId: string,
    toolName: string,
    params: Record<string, unknown>,
    options?: ExecuteToolOptions
  ): Promise<ExecuteToolResult<T>> => {
    return executePayloadTool<T>(apiBaseUrl, sessionId, toolName, params, options)
  }
}

/**
 * Batch execute multiple tools in sequence
 *
 * @param apiBaseUrl - Base URL of the API
 * @param sessionId - Session ID for context
 * @param toolCalls - Array of tool calls to execute
 * @returns Array of results
 */
export async function batchExecuteTools(
  apiBaseUrl: string,
  sessionId: string,
  toolCalls: Array<{ toolName: string; params: Record<string, unknown> }>,
  options?: ExecuteToolOptions
): Promise<ExecuteToolResult[]> {
  const results: ExecuteToolResult[] = []

  for (const { toolName, params } of toolCalls) {
    const result = await executePayloadTool(
      apiBaseUrl,
      sessionId,
      toolName,
      params,
      options
    )
    results.push(result)
  }

  return results
}
