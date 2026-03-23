/**
 * Game component exports
 *
 * UI components for game session display and interaction.
 * Uses GlyphKit motion components for pixel-perfect animations.
 */

// HP/Health display
export { HPBar, HPBarSimple, type HPBarProps } from "./HPBar";

// Dice rolling
export {
  DiceDisplay,
  DiceRollInline,
  type DiceDisplayProps,
} from "./DiceDisplay";

// Status conditions
export {
  ConditionBadge,
  ConditionList,
  type ConditionBadgeProps,
  type ConditionListProps,
} from "./ConditionBadge";

// Character cards
export {
  CharacterCard,
  CharacterCardList,
  type CharacterCardProps,
  type CharacterCardListProps,
} from "./CharacterCard";

// Combat tracker
export {
  CombatStatus,
  CombatStatusCompact,
  type CombatStatusProps,
} from "./CombatStatus";

// Time display
export {
  TimeTracker,
  TimeTrackerInline,
  type TimeTrackerProps,
} from "./TimeTracker";

// Progress clocks
export {
  ClockDisplay,
  ClockList,
  type ClockDisplayProps,
  type ClockListProps,
} from "./ClockDisplay";

// Stress tracking (FitD mechanics)
export {
  StressBar,
  StressBarCompact,
  StressControl,
  type StressBarProps,
  type StressControlProps,
  type StressTracker,
} from "./StressBar";

// Outcome display (three-tier resolution)
export {
  OutcomeBadge,
  PositionBadge,
  EffectBadge,
  PositionEffectBadge,
  isSuccessful,
  isPartialOrBetter,
  type OutcomeBadgeProps,
  type PositionBadgeProps,
  type EffectBadgeProps,
  type PositionEffectBadgeProps,
} from "./OutcomeBadge";

// Re-export types from @rpg-mcp/types
export type { OutcomeType, Position, EffectLevel } from "@rpg-mcp/types";

// Position/Effect selectors (GM tools)
export {
  PositionSelector,
  EffectSelector,
  PositionEffectSelector,
  type PositionSelectorProps,
  type EffectSelectorProps,
  type PositionEffectSelectorProps,
} from "./PositionSelector";

// GM moves and guidance
export {
  GMMoveBadge,
  GMMovesSuggestion,
  GMGuidancePanel,
  getSuggestedMoves,
  type GMMoveBadgeProps,
  type GMMovesSuggestionProps,
  type GMGuidancePanelProps,
} from "./GMMovesSuggestion";

// Re-export types from @rpg-mcp/types
export type { GMMove } from "@rpg-mcp/types";

// Full outcome display
export {
  OutcomeDisplay,
  OutcomeDisplayInline,
  type OutcomeDisplayProps,
  type OutcomeDisplayInlineProps,
  type TestOutcome,
  type RollResult,
} from "./OutcomeDisplay";

// Outcome panel (event-driven display)
export {
  OutcomePanel,
  type OutcomePanelProps,
  type OutcomePanelMode,
} from "./OutcomePanel";

// GM tools panel
export {
  GMToolsPanel,
  type GMToolsPanelProps,
  type GMQuickAction,
} from "./GMToolsPanel";

// Control mode selector (AI collaboration)
export {
  ControlModeSelector,
  ControlModeBadge,
  type ControlModeSelectorProps,
  type ControlModeBadgeProps,
  type ControlMode,
} from "./ControlModeSelector";

// AI suggestions panel (Assist mode)
export {
  AISuggestionsPanel,
  AISuggestionInline,
  type AISuggestionsPanelProps,
  type AISuggestionInlineProps,
  type AISuggestion,
} from "./AISuggestionsPanel";

// Action input (Solo mode)
export {
  ActionInput,
  type ActionInputProps,
  type QuickAction,
} from "./ActionInput";

// AI party member card (Solo mode)
export {
  AIPartyMemberCard,
  AIPartyMemberList,
  type AIPartyMemberCardProps,
  type AIPartyMemberListProps,
  type AIPartyMember,
} from "./AIPartyMemberCard";

// Situation panel (Solo mode)
export {
  SituationPanel,
  type SituationPanelProps,
} from "./SituationPanel";

// Character detail panel (Player view)
export {
  CharacterDetailPanel,
  type CharacterDetailPanelProps,
} from "./CharacterDetailPanel";

// Scene pacing panel (GM view)
export {
  ScenePacingPanel,
  type ScenePacingPanelProps,
} from "./ScenePacingPanel";

// Scene panel (persistent scene display)
export {
  ScenePanel,
  type ScenePanelProps,
  type SceneLocation,
} from "./ScenePanel";

// Character bar (persistent portrait sidebar)
export {
  CharacterBar,
  PlayerCharacterPanel,
  PartyMemberPanel,
  type CharacterBarProps,
  type PlayerCharacterPanelProps,
  type PartyMemberPanelProps,
} from "./CharacterBar";

// Turn indicator (multiplayer "your turn" banner)
export {
  TurnIndicator,
  TurnIndicatorCompact,
  type TurnIndicatorProps,
} from "./TurnIndicator";

// Turn order display (multiplayer turn order panel + bar)
export {
  TurnOrderDisplay,
  TurnOrderBarMultiplayer,
  type TurnOrderDisplayProps,
  type TurnOrderBarMultiplayerProps,
} from "./TurnOrderDisplay";
