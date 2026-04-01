/**
 * Langfuse tracing helper for LangChain agents
 *
 * Creates a LangfuseCallbackHandler when credentials are present,
 * returning null otherwise so callers can skip cleanly.
 */
import { CallbackHandler as LangfuseCallbackHandler } from "@langfuse/langchain";

export function createLangfuseHandler(opts: {
  name: string;
  sessionId: string;
  metadata?: Record<string, unknown>;
}): LangfuseCallbackHandler | null {
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
  const secretKey = process.env.LANGFUSE_SECRET_KEY;
  if (!publicKey || !secretKey) return null;
  return new LangfuseCallbackHandler({
    publicKey,
    secretKey,
    baseUrl: process.env.LANGFUSE_BASE_URL,
    sessionId: opts.sessionId,
    traceName: opts.name,
    metadata: opts.metadata,
  });
}
