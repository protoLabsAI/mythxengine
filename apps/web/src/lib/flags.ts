/**
 * Feature flags backed by NEXT_PUBLIC_ environment variables.
 *
 * `worldGen` defaults ON — set to "false" to disable.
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
 */
export const flags = {
  worldGen: process.env.NEXT_PUBLIC_FEATURE_WORLD_GEN !== "false",
  chat: process.env.NEXT_PUBLIC_FEATURE_CHAT === "true",
  multiplayer: process.env.NEXT_PUBLIC_FEATURE_MULTIPLAYER === "true",
  dev: process.env.NEXT_PUBLIC_FEATURE_DEV === "true",
  /** Frame-loop play surface (/frame/[sessionId]) — docs/frame-loop-design.md */
  frameLoop: process.env.NEXT_PUBLIC_FEATURE_FRAME_LOOP === "true",
} as const;
