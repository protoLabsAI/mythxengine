/**
 * Stage Components
 *
 * Preserved components used by CopilotKit interactive actions.
 * The stage switching system has been removed — these components
 * are now rendered inline by CopilotKit's renderAndWaitForResponse.
 */

// Types used by CopilotKit actions
export type { DialogueContent, ShopContent, ShopItemDisplay } from "./types";

// Components used by CopilotKit actions
export { DialogueStage } from "./DialogueStage";
export type { DialogueStageProps } from "./DialogueStage";

export { ShopStage } from "./ShopStage";

// Command bar (independent of stage system)
export { CommandBar } from "./CommandBar";
export type { CommandBarProps, QuickActionDef } from "./CommandBar";
