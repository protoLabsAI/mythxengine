/**
 * Feature flags backed by NEXT_PUBLIC_ environment variables.
 *
 * `worldGen` and `chat` default ON — set to "false" to disable.
 * `multiplayer` defaults OFF — set to "true" to enable.
 *
 * Usage in .env.local:
 *   NEXT_PUBLIC_FEATURE_WORLD_GEN=false
 *   NEXT_PUBLIC_FEATURE_CHAT=false
 *   NEXT_PUBLIC_FEATURE_MULTIPLAYER=true
 */
export const flags = {
  worldGen: process.env.NEXT_PUBLIC_FEATURE_WORLD_GEN !== "false",
  chat: process.env.NEXT_PUBLIC_FEATURE_CHAT !== "false",
  multiplayer: process.env.NEXT_PUBLIC_FEATURE_MULTIPLAYER === "true",
} as const;
