/**
 * Generation Types
 *
 * Shared types for world generation UI components.
 */

/**
 * Status of world generation progress
 */
export interface GenerationStatus {
  phase: "idle" | "seed" | "wave1" | "wave2" | "assembly" | "complete" | "error";
  message: string;
  progress?: number;
  worldId?: string;
  error?: string;
}
