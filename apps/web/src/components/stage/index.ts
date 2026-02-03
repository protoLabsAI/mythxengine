/**
 * Stage System Components
 *
 * 16-bit RPG-inspired stage system for rendering different content types
 * (narrative, dialogue, media, combat) as classic RPG window compositions.
 */

// Types
export type {
  StageType,
  NarrativeContent,
  DialogueContent,
  MediaContent,
  RollContent,
  CombatContent,
  WelcomeContent,
  StageContent,
  StageHistoryEntry,
  StageChangeEvent,
} from "./types";

// Main stage switcher
export { MainStage } from "./MainStage";
export type { MainStageProps } from "./MainStage";

// Individual stages
export { WelcomeStage } from "./WelcomeStage";
export type { WelcomeStageProps } from "./WelcomeStage";

export { NarrativeStage } from "./NarrativeStage";
export type { NarrativeStageProps } from "./NarrativeStage";

export { DialogueStage } from "./DialogueStage";
export type { DialogueStageProps } from "./DialogueStage";

export { MediaStage } from "./MediaStage";
export type { MediaStageProps } from "./MediaStage";

export { RollStage } from "./RollStage";
export type { RollStageProps } from "./RollStage";

export { CombatStage } from "./CombatStage";
export type { CombatStageProps } from "./CombatStage";

// Command bar (renamed ActionInput)
export { CommandBar } from "./CommandBar";
export type { CommandBarProps, QuickActionDef } from "./CommandBar";
