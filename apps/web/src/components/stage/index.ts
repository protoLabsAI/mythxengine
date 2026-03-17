/**
 * Stage Components
 *
 * Preserved components used by AI SDK interactive tools.
 * The stage switching system has been removed — these components
 * are rendered inline by client-side tool rendering.
 */

// Types used by interactive tools
export type { DialogueContent, ShopContent, ShopItemDisplay } from "./types";

// Components used by interactive tools
export { DialogueStage } from "./DialogueStage";
export type { DialogueStageProps } from "./DialogueStage";

export { ShopStage } from "./ShopStage";
