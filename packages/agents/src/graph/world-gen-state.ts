/**
 * World Generation State Annotation
 *
 * Defines the state shape for the deterministic world generation workflow.
 * Uses reducers to collect results from parallel worker nodes.
 */

import { Annotation } from "@langchain/langgraph";
import type {
  WorldSeed,
  WorldArchetype,
  WorldMonster,
  WorldItem,
  WorldEncounter,
  WorldLocation,
  WorldNPC,
  NarrativeGuidance,
  WorldSituation,
  WorldArc,
  WorldFaction,
  WorldContentPack,
} from "@mythxengine/worlds";

// ============================================================================
// Phase Types
// ============================================================================

export type WorldGenPhase = "seed" | "wave1" | "wave2" | "assembly" | "complete" | "error";

// ============================================================================
// Input Configuration
// ============================================================================

export interface WorldGenWorkflowInput {
  /** The creative concept for the world */
  campaignSeed: string;
  /** Size of the world pack */
  tier: "small" | "medium" | "large";
  /** Unique identifier for this generation */
  packId: string;
}

// ============================================================================
// Worker Context (passed via Send)
// ============================================================================

export interface WorkerContext {
  /** World seed data for content generation */
  worldSeed: WorldSeed;
  /** Generation tier */
  tier: "small" | "medium" | "large";
  /** Pack ID for progress tracking */
  packId: string;
}

export interface Wave2WorkerContext extends WorkerContext {
  /** Locations from wave 1 (for situation references) */
  locations: WorldLocation[];
  /** NPCs from wave 1 (for situation actors) */
  npcs: WorldNPC[];
  /** Situations from wave 1 (for arc references) - only for arc generation */
  situations?: WorldSituation[];
}

// ============================================================================
// State Annotation
// ============================================================================

/**
 * World Generation State Annotation
 *
 * The state flows through these phases:
 * 1. seed - Generate world foundation
 * 2. wave1 - Generate core content in parallel (7 workers)
 * 3. wave2 - Generate dependent content in parallel (2 workers)
 * 4. assembly - Combine all content into final pack
 * 5. complete - Done
 */
export const WorldGenStateAnnotation = Annotation.Root({
  // =========================================================================
  // Input Configuration
  // =========================================================================

  /** Input parameters for generation */
  input: Annotation<WorldGenWorkflowInput>({
    reducer: (_, next) => next,
    default: () => ({ campaignSeed: "", tier: "medium" as const, packId: "" }),
  }),

  // =========================================================================
  // Progress Tracking
  // =========================================================================

  /** Current generation phase */
  phase: Annotation<WorldGenPhase>({
    reducer: (_, next) => next,
    default: () => "seed" as const,
  }),

  /** Progress percentage (0-100) */
  progress: Annotation<number>({
    reducer: (_, next) => next,
    default: () => 0,
  }),

  /** Error message if generation failed */
  error: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  // =========================================================================
  // Seed Output
  // =========================================================================

  /** World seed with foundation concepts */
  worldSeed: Annotation<WorldSeed | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  // =========================================================================
  // Wave 1 Content (collected via reducers from parallel workers)
  // =========================================================================

  /** Playable character archetypes */
  archetypes: Annotation<WorldArchetype[]>({
    default: () => [],
    reducer: (existing, incoming) => {
      // Handle both single arrays and nested arrays from Send
      const newItems = Array.isArray(incoming[0]) ? incoming[0] : incoming;
      return existing.concat(newItems);
    },
  }),

  /** Enemies and creatures */
  monsters: Annotation<WorldMonster[]>({
    default: () => [],
    reducer: (existing, incoming) => {
      const newItems = Array.isArray(incoming[0]) ? incoming[0] : incoming;
      return existing.concat(newItems);
    },
  }),

  /** Equipment and items */
  items: Annotation<WorldItem[]>({
    default: () => [],
    reducer: (existing, incoming) => {
      const newItems = Array.isArray(incoming[0]) ? incoming[0] : incoming;
      return existing.concat(newItems);
    },
  }),

  /** Combat and event encounters */
  encounters: Annotation<WorldEncounter[]>({
    default: () => [],
    reducer: (existing, incoming) => {
      const newItems = Array.isArray(incoming[0]) ? incoming[0] : incoming;
      return existing.concat(newItems);
    },
  }),

  /** Explorable locations */
  locations: Annotation<WorldLocation[]>({
    default: () => [],
    reducer: (existing, incoming) => {
      const newItems = Array.isArray(incoming[0]) ? incoming[0] : incoming;
      return existing.concat(newItems);
    },
  }),

  /** Non-player characters */
  npcs: Annotation<WorldNPC[]>({
    default: () => [],
    reducer: (existing, incoming) => {
      const newItems = Array.isArray(incoming[0]) ? incoming[0] : incoming;
      return existing.concat(newItems);
    },
  }),

  /** Narrative guidance for GM */
  narrative: Annotation<NarrativeGuidance | null>({
    reducer: (existing, incoming) => incoming ?? existing,
    default: () => null,
  }),

  // =========================================================================
  // Wave 2 Content (depends on Wave 1)
  // =========================================================================

  /** Alexandrian node-based situations */
  situations: Annotation<WorldSituation[]>({
    default: () => [],
    reducer: (existing, incoming) => {
      const newItems = Array.isArray(incoming[0]) ? incoming[0] : incoming;
      return existing.concat(newItems);
    },
  }),

  /** Story arcs grouping situations */
  arcs: Annotation<WorldArc[]>({
    default: () => [],
    reducer: (existing, incoming) => {
      const newItems = Array.isArray(incoming[0]) ? incoming[0] : incoming;
      return existing.concat(newItems);
    },
  }),

  /** Factions with NPCs as members and locations as territory */
  factions: Annotation<WorldFaction[]>({
    default: () => [],
    reducer: (existing, incoming) => {
      const newItems = Array.isArray(incoming[0]) ? incoming[0] : incoming;
      return existing.concat(newItems);
    },
  }),

  // =========================================================================
  // Final Output
  // =========================================================================

  /** Assembled world content pack */
  worldPack: Annotation<WorldContentPack | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
});

/** Type for the world generation state */
export type WorldGenState = typeof WorldGenStateAnnotation.State;

// ============================================================================
// Seed-Time Target Counts by Tier
// ============================================================================
//
// Inputs to the seed prompt only. The seed step pre-allocates names for
// every entity across all 9 domains; downstream wave-1/wave-2 generators
// derive their counts from the resulting manifest length, not from these
// numbers. Tier is therefore a guideline for the seed step alone.

export const SEED_TARGETS = {
  small: {
    archetypes: 3,
    locations: 4,
    npcs: 6,
    monsters: 8,
    items: 15,
    encounters: 8,
    situations: 4,
    arcs: 1,
    factions: 2,
  },
  medium: {
    archetypes: 4,
    locations: 6,
    npcs: 10,
    monsters: 12,
    items: 20,
    encounters: 12,
    situations: 6,
    arcs: 2,
    factions: 3,
  },
  large: {
    archetypes: 6,
    locations: 10,
    npcs: 16,
    monsters: 20,
    items: 30,
    encounters: 18,
    situations: 10,
    arcs: 3,
    factions: 5,
  },
} as const;
