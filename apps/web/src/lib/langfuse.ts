/**
 * Langfuse Telemetry Configuration (v5)
 */
export function getTelemetryConfig(
  functionId: string,
  metadata?: Record<string, string | number | boolean | undefined>
): {
  experimental_telemetry: {
    isEnabled: boolean;
    recordInputs?: boolean;
    recordOutputs?: boolean;
    functionId?: string;
    metadata?: Record<string, string | number | boolean>;
  };
} {
  const hasCredentials = !!(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY);

  if (!hasCredentials) {
    return { experimental_telemetry: { isEnabled: false } };
  }

  // The incognito switch (MYTHX_TRACE_CONTENT=false, see CLAUDE.md) must
  // also cover the AI SDK's own spans: without recordInputs/recordOutputs
  // false, every streamText call would export the full prompt and
  // completion even though setSpanIO/setTraceIO suppress theirs. Span
  // structure, timing and token usage still export either way.
  const recordContent = process.env.MYTHX_TRACE_CONTENT !== "false";

  return {
    experimental_telemetry: {
      isEnabled: true,
      functionId,
      ...(recordContent ? {} : { recordInputs: false, recordOutputs: false }),
      ...(metadata ? { metadata: cleanMetadata(metadata) } : {}),
    },
  };
}

function cleanMetadata(
  meta: Record<string, string | number | boolean | undefined>
): Record<string, string | number | boolean> {
  const cleaned: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v !== undefined) cleaned[k] = v;
  }
  return cleaned;
}
