/**
 * Langfuse Client & Telemetry Configuration
 *
 * Provides:
 * - getLangfuseClient() — for manual trace/generation creation (world gen, act summaries)
 * - getTelemetryConfig(functionId, metadata) — for AI SDK experimental_telemetry option
 *
 * Graceful degradation: returns null / disabled config when credentials are missing.
 */

import { Langfuse } from "langfuse";

// ─── Singleton Client ───────────────────────────────────────────────────────

let _client: Langfuse | null | undefined;

/**
 * Get the shared Langfuse client. Returns null if credentials are missing.
 */
export function getLangfuseClient(): Langfuse | null {
  if (_client !== undefined) return _client;

  const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
  const secretKey = process.env.LANGFUSE_SECRET_KEY;
  const baseUrl = process.env.LANGFUSE_BASE_URL;

  if (!publicKey || !secretKey) {
    _client = null;
    return null;
  }

  _client = new Langfuse({
    publicKey,
    secretKey,
    ...(baseUrl ? { baseUrl } : {}),
  });

  return _client;
}

// ─── AI SDK Telemetry Config ────────────────────────────────────────────────

/**
 * Build the experimental_telemetry config for AI SDK calls (streamText, generateText, etc.).
 *
 * When Langfuse credentials are present, enables telemetry with the given functionId
 * and metadata. When credentials are missing, returns a disabled config.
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
