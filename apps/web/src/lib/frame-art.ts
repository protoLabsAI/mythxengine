import type { GameFrame } from "@mythxengine/types";

/** Detached generation bound and the longer page safety net for lost outcomes. */
export const SCENE_ART_GENERATION_TIMEOUT_MS = 45_000;
export const SCENE_ART_PENDING_TIMEOUT_MS = SCENE_ART_GENERATION_TIMEOUT_MS + 15_000;

/** Persisted pending does not prove a live request survived a server restart. */
export function withoutPendingArt(frame: GameFrame): GameFrame {
  return frame.image.status === "pending"
    ? { ...frame, image: { url: null, status: "none" } }
    : frame;
}
