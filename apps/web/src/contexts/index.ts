/**
 * Context exports for the web app
 *
 * These contexts provide state management for game sessions:
 * - GameStateContext: Session data, characters, combat state
 * - EventBusContext: WebSocket connection, event subscriptions
 * - DialogContext: Modal queue with resolver pattern
 * - InterruptContext: Agent interrupt requests for player input
 */

// GameState
export {
  GameStateProvider,
  useGameState,
  useGameStateValue,
  type GameState,
  type GameStateContextValue,
  type Clock,
} from "./GameStateContext";

// EventBus
export {
  EventBusProvider,
  useEventBusContext,
  useEventListener,
  type EventBusContextValue,
  type EventBusHandler,
  type ConnectionState,
} from "./EventBusContext";

// Dialog
export {
  DialogProvider,
  useDialog,
  useConfirm,
  useAlert,
  type DialogContextValue,
  type DialogOptions,
  type DialogState,
} from "./DialogContext";

// Interrupt
export {
  InterruptProvider,
  useInterrupt,
  useIsAwaitingInput,
  type InterruptContextValue,
  type InterruptRequest,
  type InterruptResponse,
  type InterruptType,
  type SelectionOption,
} from "./InterruptContext";

// Stage
export {
  StageProvider,
  useStage,
  useCurrentStage,
  useStageContent,
  type StageState,
  type StageContextValue,
} from "./StageContext";

// Settings
export {
  SettingsProvider,
  useSettings,
  useSettingsValue,
  useDisplaySettings,
  useAudioSettings,
  useAISettings,
  defaultSettings,
  defaultDisplaySettings,
  defaultAudioSettings,
  defaultAISettings,
  type SettingsState,
  type SettingsContextValue,
  type DisplaySettings,
  type AudioSettings,
  type AISettings,
} from "./SettingsContext";
