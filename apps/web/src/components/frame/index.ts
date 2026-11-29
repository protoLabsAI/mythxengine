/**
 * Frame loop play surface — renders GameFrame envelopes
 * (@mythxengine/types) as composed retro screens. Layout A (Crawler) per
 * docs/frame-loop-design.md.
 */

export { FrameSurface, type FrameSurfaceProps, type FrameTurnNav } from "./FrameSurface";
export { RollStrip } from "./RollStrip";
export { PushOverlay, type PushOverlayProps } from "./PushOverlay";
export { DecisionPanel, type DecisionPanelProps } from "./DecisionPanel";
export { BeatReel, type BeatReelProps, type BeatDecisionChoice } from "./BeatReel";
export { ParserInput, type ParserSubmission } from "./ParserInput";
export { PartyPanel } from "./PartyPanel";
export { WorldPanel } from "./WorldPanel";
export { SceneHud, type SceneHudProps } from "./SceneHud";
export { CombatBand } from "./bands/CombatBand";
export { DialogueBand } from "./bands/DialogueBand";
export { ShopBand } from "./bands/ShopBand";
export { RestBand } from "./bands/RestBand";
export { InitialsAvatar, FramePortrait } from "./InitialsAvatar";
// The typewriter hook moved into GlyphKit (ported from the old local
// ./useTypewriter); re-exported so the frame barrel keeps its surface.
export { useTypewriter } from "@mythxengine/glyphkit";
export {
  TurnLog,
  TURN_LOG_RENDERERS,
  type TurnLogDecisionState,
  type TurnLogProps,
  type TurnLogRegistry,
  type TurnLogRowProps,
} from "./TurnLog";
export { toLogBlocks, type TurnLogBlock, type TurnLogBlockKind } from "./turn-log";
