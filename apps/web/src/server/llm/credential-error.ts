/**
 * Shared classifier for "no provider credential available" errors.
 *
 * The chat / world-gen / narrative / plain-chat routes all need to map a
 * resolver-side missing-credential error to HTTP 503 (instead of the generic
 * 500) so the client can prompt the user to add a Connection or set the
 * relevant env var. Centralizing the string match keeps the four routes
 * consistent the next time provider error strings or supported env vars
 * change.
 */
export function isCredentialResolutionError(message: string): boolean {
  return (
    message.startsWith("[ai-provider] No ") ||
    message.includes("ANTHROPIC_API_KEY") ||
    message.includes("OPENAI_API_KEY")
  );
}
