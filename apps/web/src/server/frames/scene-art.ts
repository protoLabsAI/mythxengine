/**
 * Scene art for the frame loop — the async half of the image contract.
 *
 * `GameFrame.image` has always modelled three states
 * (`pending | ready | none`) and docs/frame-loop-design.md has always said
 * "narration + actions never wait on the image". Until now only two of
 * those were reachable from the play surface: the projection resolved
 * pack art (`ready`) or gave up (`none`), and nothing ever generated art
 * for a location that had none. With layout A the image is the hero slot,
 * so "no art" is no longer a cosmetic gap.
 *
 * The flow this module adds:
 *
 *   turn resolves → frame ships with `status: "pending"` → POST returns
 *   immediately → generation runs detached → art is persisted onto the
 *   stored frame → `FRAME_IMAGE_READY` on the session chat channel →
 *   the page swaps the viewport in place.
 *
 * Two properties worth stating, because both are easy to get wrong:
 *
 * - **Nothing here can fail a turn.** Generation is fire-and-forget and
 *   every path is caught. A failed or slow generation leaves the frame
 *   `pending` forever, which the surface renders as the CONJURING pulse —
 *   degraded, never broken.
 * - **Late art is addressed by frame id, not turn number.** By the time a
 *   generation lands the player may have paged back through history, or
 *   taken another turn. The patch finds the frame it belongs to in
 *   `lastFrame`/`frameHistory` and leaves everything else alone.
 */

import { generateSceneImageTool, type ToolContext } from "@mythxengine/tools";
import type { GameFrame } from "@mythxengine/types";
import { getEventBus, createEvent } from "../eventBus";
import {
  FrameStreamEventTypes,
  frameChatChannel,
  type FrameImageReadyPayload,
} from "./stream-events";

/**
 * Sessions with a generation in flight. Guards the common double-fire:
 * two turns in the same location would otherwise each kick off a
 * generation for art neither has yet.
 */
const inFlight = new Set<string>();

/**
 * Upper bound on how long a location stays claimed. The generation is
 * detached so a hang can't block a turn — but it CAN hold its key
 * forever, and then no later turn in that location ever retries. The
 * bound releases the claim; if the underlying call does eventually
 * finish, its art is still saved to world media and the next projection
 * picks it up.
 */
const GENERATION_TIMEOUT_MS = 120_000;

function inFlightKey(sessionId: string, locationId: string): string {
  return `${sessionId}::${locationId}`;
}

/** Rejects after `ms`, and cleans up its timer either way. */
function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const bound = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([work, bound]).finally(() => clearTimeout(timer)) as Promise<T>;
}

/**
 * Patch a landed image onto the persisted frame it belongs to. Re-reads
 * the session so this never clobbers turns that resolved while art was
 * generating.
 */
async function persistImage(
  ctx: ToolContext,
  sessionId: string,
  frameId: string,
  image: GameFrame["image"]
): Promise<boolean> {
  const session = await ctx.sessions.get(sessionId);
  if (!session) return false;

  const world = (session.worldState ?? {}) as Record<string, unknown>;
  let patched = false;

  const last = world.lastFrame as GameFrame | undefined;
  if (last?.id === frameId) {
    world.lastFrame = { ...last, image };
    patched = true;
  }

  if (Array.isArray(world.frameHistory)) {
    world.frameHistory = (world.frameHistory as GameFrame[]).map((f) => {
      if (f?.id !== frameId) return f;
      patched = true;
      return { ...f, image };
    });
  }

  if (!patched) return false;
  session.worldState = world;
  await ctx.sessions.save(session);
  return true;
}

/**
 * Kick off scene-art generation for a frame that has none, and mutate the
 * frame to `pending` so the caller returns the right state.
 *
 * No-ops when the frame already has art, when there is nothing to key
 * generation off (no world pack or location), or when a generation for
 * this location is already running. Returns immediately — the caller must
 * not await the generation itself.
 */
export function requestSceneArt(
  ctx: ToolContext,
  frame: GameFrame,
  opts: { sessionId: string; worldPackId: string | null; locationId: string | null }
): void {
  const { sessionId, worldPackId, locationId } = opts;

  if (frame.image.status === "ready") return;
  if (!worldPackId || !locationId) return;

  const key = inFlightKey(sessionId, locationId);
  if (inFlight.has(key)) {
    // Art is already coming for this location — still show the pulse
    // rather than an empty slot, but don't queue a second generation.
    frame.image = { url: null, status: "pending" };
    return;
  }

  const frameId = frame.id;
  frame.image = { url: null, status: "pending" };
  inFlight.add(key);

  // Detached on purpose: the turn's POST response must not wait on art.
  void (async () => {
    try {
      // "lightning" is the per-turn tier, the same one `frame_scene`
      // uses. Calling the handler directly skips Zod's defaulting, so
      // quality is passed explicitly rather than relied upon.
      const result = (await withTimeout(
        Promise.resolve(
          generateSceneImageTool.handler({ sessionId, locationId, quality: "lightning" }, ctx)
        ),
        GENERATION_TIMEOUT_MS,
        "scene art"
      )) as { imageUrl?: string; message?: string };

      const url = result?.imageUrl;
      if (!url) {
        console.warn("[Frames] scene art produced no url", { sessionId, locationId });
        return;
      }

      const image: GameFrame["image"] = { url, status: "ready" };
      const stored = await persistImage(ctx, sessionId, frameId, image);
      if (!stored) {
        // The frame aged out of history (or the session vanished). The
        // art is still saved in world media, so the next projection of
        // this location will pick it up — nothing to announce.
        return;
      }

      const channel = frameChatChannel(sessionId);
      getEventBus().publish(
        channel,
        createEvent(
          FrameStreamEventTypes.IMAGE_READY,
          channel,
          { frameId, url } satisfies FrameImageReadyPayload,
          { type: "server" },
          sessionId
        )
      );
    } catch (err) {
      // Never surfaces to the player beyond a frame that stays pending.
      console.error("[Frames] scene art generation failed", { sessionId, locationId }, err);
    } finally {
      inFlight.delete(key);
    }
  })();
}
