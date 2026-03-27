/**
 * Langfuse Telemetry Configuration (v5)
 *
 * Provides getTelemetryConfig() for AI SDK experimental_telemetry option.
 * The OTel span processor is registered in instrumentation.ts via @langfuse/otel.
 *
 * Graceful degradation: returns disabled config when credentials are missing.
 */

// ─── AI SDK Telemetry Config ────────────────────────────────────────────────

/**
 * Build the experimental_telemetry config for AI SDK calls (streamText, generateText, etc.).
 *
 * When Langfuse credentials are present, enables telemetry with the given functionId
 * and metadata. The LangfuseSpanProcessor in instrumentation.ts handles export.
 *
 * Usage:
 * ```ts
 * const result = streamText({
 *   model,
 *   ...getTelemetryConfig("chat-gameplay", { sessionId, phase }),
 * });
 * ```
 */
export function getTelemetryConfig(
  functionId: string,
  metadata?: Record<string, string | number | boolean | undefined>
): {
  experimental_telemetry: {
    isEnabled: boolean;
    functionId?: string;
    metadata?: Record<string, string | number | boolean>;
  };
} {
  const hasCredentials = !!(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY);

  if (!hasCredentials) {
    return { experimental_telemetry: { isEnabled: false } };
  }

  return {
    experimental_telemetry: {
      isEnabled: true,
      functionId,
      ...(metadata ? { metadata: cleanMetadata(metadata) } : {}),
    },
  };
}

/**
 * Strip undefined values from metadata to avoid serialization issues.
 */
function cleanMetadata(
  meta: Record<string, string | number | boolean | undefined>
): Record<string, string | number | boolean> {
  const cleaned: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v !== undefined) cleaned[k] = v;
  }
  return cleaned;
}
