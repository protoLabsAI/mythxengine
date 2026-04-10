/**
 * Feature flags backed by NEXT_PUBLIC_ environment variables.
 *
 * Default: all features enabled. Set to "false" to disable.
 *
 * Usage in .env.local:
 *   NEXT_PUBLIC_FEATURE_WORLD_GEN=false
 *   NEXT_PUBLIC_FEATURE_CHAT=false
 */
export const flags = {
  worldGen: process.env.NEXT_PUBLIC_FEATURE_WORLD_GEN !== "false",
  chat: process.env.NEXT_PUBLIC_FEATURE_CHAT !== "false",
} as const;
