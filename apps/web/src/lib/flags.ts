/**
 * Feature flags backed by NEXT_PUBLIC_ environment variables.
 *
 * `worldGen` and `frameLoop` default ON — set to "false" to disable.
 * `chat`, `multiplayer`, `dev` default OFF — set to "true" to enable.
 *
 * `dev` gates the developer-facing surface: world browsing, world detail,
 * image generation. The user-test build leaves this off so users only see
 * the solo play flow.
 *
 * Usage in .env.local:
 *   NEXT_PUBLIC_FEATURE_WORLD_GEN=false
 *   NEXT_PUBLIC_FEATURE_CHAT=true
 *   NEXT_PUBLIC_FEATURE_MULTIPLAYER=true
 *   NEXT_PUBLIC_FEATURE_DEV=true
 *   NEXT_PUBLIC_FEATURE_FRAME_LOOP=false
 */
export const flags = {
  worldGen: process.env.NEXT_PUBLIC_FEATURE_WORLD_GEN !== "false",
  chat: process.env.NEXT_PUBLIC_FEATURE_CHAT === "true",
  multiplayer: process.env.NEXT_PUBLIC_FEATURE_MULTIPLAYER === "true",
  dev: process.env.NEXT_PUBLIC_FEATURE_DEV === "true",
  /**
   * Frame-loop play surface (/frame/[sessionId]) — docs/frame-loop-design.md.
   *
   * Defaults ON: this is the play surface, and the chat SoloView it
   * replaced is legacy pending deletion. It used to default OFF while
   * nothing — not CI, not any .env, not the desktop build — ever set the
   * variable, so every production and desktop build silently shipped the
   * old chat view. Set to "false" to get the legacy surface back.
   */
  frameLoop: process.env.NEXT_PUBLIC_FEATURE_FRAME_LOOP !== "false",
} as const;

/**
 * Where a session's play surface lives.
 *
 * Six call sites used to decide this independently, and three of them
 * hardcoded `/solo/` — so Continue from the dashboard and the lobby's
 * SESSION_STARTED handoff dropped players onto the legacy chat view no
 * matter what the flag said. One helper, so enabling the frame loop
 * actually means every route into play respects it.
 */
export function sessionPlayHref(sessionId: string): string {
  return flags.frameLoop ? `/frame/${sessionId}` : `/solo/${sessionId}`;
}
