/**
 * Stage System Types
 *
 * Defines the stage types and content interfaces for the 16-bit RPG stage system.
 * Each stage type corresponds to a classic RPG screen archetype.
 */

import type { OutcomeType } from "@/components/game";

/**
 * Available stage types
 *
 * | Stage | Archetype | Description |
 * |-------|-----------|-------------|
 * | welcome | Title Screen | Initial "Press Start" / begin adventure prompt |
 * | narrative | Scene Description | Location intro, atmosphere, events in PixelWindow |
 * | dialogue | Dialogue Box | Bottom-docked DialogueBox with portrait + speaker |
 * | media | Full-screen Art | Image/video with pixelated rendering |
 * | combat | Battle HUD | Party status windows + command menu + enemy display |
 * | roll | Outcome Display | Dice roll animation with result in PixelWindow |
 */
export type StageType = "welcome" | "narrative" | "dialogue" | "media" | "combat" | "roll";

/**
 * Content for narrative scenes (location descriptions, atmosphere, events)
 */
export interface NarrativeContent {
  /** Optional scene title */
  title?: string;
  /** Main narrative text */
  text: string;
  /** Current location name */
  location?: string;
}

/**
 * Content for NPC dialogue scenes
 */
export interface DialogueContent {
  /** NPC identifier */
  npcId: string;
  /** Display name of the NPC */
  npcName: string;
  /** Portrait image URL or emoji */
  portrait?: string;
  /** Dialogue text */
  text: string;
  /** Optional response choices */
  responses?: string[];
}

/**
 * Content for media display (images, videos)
 */
export interface MediaContent {
  /** URL to the media asset */
  url: string;
  /** Type of media */
  mediaType: "image" | "video";
  /** Optional caption text */
  caption?: string;
}

/**
 * Content for dice roll outcome display
 */
export interface RollContent {
  /** Dice expression (e.g., "2d6+3") */
  expression: string;
  /** Individual die results */
  rolls: number[];
  /** Sum total */
  total: number;
  /** Outcome tier */
  outcome: OutcomeType;
  /** Optional context description */
  context?: string;
}

/**
 * Content for combat stage (minimal - uses GameState for actual data)
 */
export interface CombatContent {
  /** Optional combat title/description */
  title?: string;
}

/**
 * Content for welcome stage
 */
export interface WelcomeContent {
  /** Optional custom title */
  title?: string;
  /** Optional custom subtitle */
  subtitle?: string;
}

/**
 * Union type for all stage content
 */
export type StageContent =
  | { type: "welcome"; data?: WelcomeContent }
  | { type: "narrative"; data: NarrativeContent }
  | { type: "dialogue"; data: DialogueContent }
  | { type: "media"; data: MediaContent }
  | { type: "roll"; data: RollContent }
  | { type: "combat"; data?: CombatContent };

/**
 * Entry in the stage history stack
 */
export interface StageHistoryEntry {
  /** Stage type */
  stage: StageType;
  /** Content at the time */
  content: StageContent | null;
  /** Timestamp when entered */
  timestamp: number;
}

/**
 * Event payload for STAGE_CHANGE events via EventBus
 */
export interface StageChangeEvent {
  /** Target stage type */
  stage: StageType;
  /** Content for the stage */
  content?: StageContent;
  /** Whether to push to history (default: true) */
  pushHistory?: boolean;
}
