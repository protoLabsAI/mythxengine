import type { GameFrame } from "@mythxengine/types";

/** Detached generation bound and the longer page safety net for lost outcomes. */
export const SCENE_ART_GENERATION_TIMEOUT_MS = 45_000;
export const SCENE_ART_PENDING_TIMEOUT_MS = SCENE_ART_GENERATION_TIMEOUT_MS + 15_000;

/**
 * Persisted pending does not prove a live request survived a server restart.
 * An image beat's picture (#1291) is read back the same way as the scene slot.
 */
export function withoutPendingArt(frame: GameFrame): GameFrame {
  let settled = frame;
  if (settled.image.status === "pending") {
    settled = { ...settled, image: { url: null, status: "none" } };
  }
  if (settled.picture?.image.status === "pending") {
    settled = { ...settled, picture: { ...settled.picture, image: { url: null, status: "none" } } };
  }
  return settled;
}
