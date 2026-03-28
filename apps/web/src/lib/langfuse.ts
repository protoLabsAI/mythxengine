/**
 * Langfuse Telemetry Configuration (v5)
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

function cleanMetadata(
  meta: Record<string, string | number | boolean | undefined>
): Record<string, string | number | boolean> {
  const cleaned: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v !== undefined) cleaned[k] = v;
  }
  return cleaned;
}
