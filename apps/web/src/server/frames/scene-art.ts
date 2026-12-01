import { SCENE_ART_GENERATION_TIMEOUT_MS } from "@/lib/frame-art";
/**
 * Art the turn generates on the fly — the async half of the image contract.
 *
 * A location's scene art belongs to its world: it is made at world creation
 * (or by backfill) and the projection resolves it from pack images and world
 * media (`ready`), or finds none (`none`, and the scene band shows its still
 * placeholder). The turn never generates a location's scene —
 * `set_party_location` only accepts locations in the world pack, so every
 * place the party can stand is a world entity whose art the world owns.
 *
 * What this module generates is the intermediary picture of an actual event:
 * the image beat `show_picture` asks for (#1291). Its flow:
 *
 *   `show_picture` accepted → `requestPicture` starts generating detached →
 *   the turn commits its image beat `pending` → `settle(beatId)` → the
 *   outcome is stored onto the beat → `FRAME_IMAGE_READY` or
 *   `FRAME_IMAGE_UNAVAILABLE` on the session chat channel, by beat id.
 *
 * Properties worth stating, because each is easy to get wrong:
 *
 * - **Nothing here can fail a turn.** Generation is fire-and-forget and
 *   every path is caught.
 * - **Every `pending` picture resolves.** Art lands as `ready`; an
 *   unreachable or disabled provider, a failed or timed-out generation,
 *   and one that produced no image all resolve to `none`.
 * - **An outcome lands only once its beat is stored.** One that arrived
 *   before would have nothing to resolve, and the beat would then be stored
 *   `pending` with nothing left to settle it.
 * - **Late art is addressed by beat id, not turn number**, and only a slot
 *   that is still `pending` is written, so a stale outcome can never
 *   overwrite one that has already settled.
 */

import {
  generateItemArtTool,
  generatePortraitTool,
  type ShowPictureKind,
  type ToolContext,
} from "@mythxengine/tools";
import type { GameFrame } from "@mythxengine/types";
import type { StoredTurnBeats } from "./turn-result";
import { getEventBus, createEvent } from "../eventBus";
import {
  FrameStreamEventTypes,
  frameChatChannel,
  type FrameImageReadyPayload,
  type FrameImageUnavailablePayload,
} from "./stream-events";

/** What a `pending` slot resolves to. */
type SettledImage = { url: string; status: "ready" } | { url: null; status: "none" };

/**
 * Upper bound on how long a picture waits for art. The generation is
 * detached so a hang can't block a turn, but it CAN hold its beat
 * `pending` indefinitely. At the bound the beat resolves to `none`.
 *
 * It sits past the image client's own 30s request timeout, so a host that
 * never answers normally surfaces as that failure first; the bound covers
 * a hang anywhere else.
 */
const GENERATION_TIMEOUT_MS = SCENE_ART_GENERATION_TIMEOUT_MS;

/**
 * After two consecutive failures within one session, pause further attempts.
 *
 * With no reachable image provider every picture would ship `pending` and
 * wait out its request — for a host that never answers, the client's full
 * 30s timeout. Inside this window `show_picture` is refused straight away
 * (`pictureArtAvailable`) instead of queueing another doomed request. The
 * first picture after it tries again, so a provider started mid-session is
 * picked up without a restart.
 */
const PROVIDER_RETRY_AFTER_MS = 5 * 60_000;

/** Two consecutive failures suppress only this session, never every player.
 * Entries expire on read; prune expired sessions on new requests to bound retention. */
const providerFailures = new Map<string, { failures: number; until: number; expires: number }>();
function coolingDown(sessionId: string): boolean {
  const now = Date.now();
  for (const [id, entry] of providerFailures) {
    if (entry.expires <= now) providerFailures.delete(id);
  }
  return now < (providerFailures.get(sessionId)?.until ?? 0);
}

/** Rejects after `ms`, and cleans up its timer either way. */
function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const bound = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([work, bound]).finally(() => clearTimeout(timer));
}

/** Count one failed generation toward the session's cooldown. */
function recordProviderFailure(sessionId: string): void {
  const failures = (providerFailures.get(sessionId)?.failures ?? 0) + 1;
  const expires = Date.now() + PROVIDER_RETRY_AFTER_MS;
  providerFailures.set(sessionId, { failures, until: failures >= 2 ? expires : 0, expires });
}

function announce(sessionId: string, frameId: string, image: SettledImage): void {
  const channel = frameChatChannel(sessionId);
  const bus = getEventBus();
  if (image.status === "ready") {
    bus.publish(
      channel,
      createEvent(
        FrameStreamEventTypes.IMAGE_READY,
        channel,
        { frameId, url: image.url } satisfies FrameImageReadyPayload,
        { type: "server" },
        sessionId
      )
    );
    return;
  }
  bus.publish(
    channel,
    createEvent(
      FrameStreamEventTypes.IMAGE_UNAVAILABLE,
      channel,
      { frameId } satisfies FrameImageUnavailablePayload,
      { type: "server" },
      sessionId
    )
  );
}

// ============================================================================
// Pictures — the image beat `show_picture` asks for (#1291)
// ============================================================================

/**
 * Whether a `show_picture` call can get art right now: an image provider is
 * configured and the session is not cooling down after failed generations.
 * Without one the executor refuses the call and adds no beat, rather than
 * committing a picture slot that can only ever settle `none`. Never throws.
 */
export function pictureArtAvailable(ctx: ToolContext, sessionId: string): boolean {
  if (!ctx.imageGen) return false;
  try {
    const config = ctx.imageGen();
    if (!config.imagesApi && !config.pixelgenUrl) return false;
  } catch (err) {
    console.warn("[Frames] image provider config unreadable; no picture", { sessionId }, err);
    return false;
  }
  return !coolingDown(sessionId);
}

/** A picture generating for an image beat. */
export interface PictureRequest {
  /**
   * Settle the picture once its beat is stored — committed in `turnBeats`
   * or held in a paused turn's `pendingTurn.beats`: the outcome is written
   * onto the stored beat, then announced by the beat's id. Generation is
   * already running; this only decides when its outcome lands, for the
   * reason the module doc gives (an outcome that arrives before the beat
   * exists has nothing to resolve). Only the first of
   * `settle`/`abandon` counts.
   */
  settle(beatId: string): void;
  /** The beat was never stored (the turn failed or paused before the roll): drop the outcome. */
  abandon(): void;
}

/**
 * Start generating `show_picture`'s art now, detached. RESOLVE goes on and
 * NARRATE streams without waiting on it; nothing it does can fail a turn,
 * and every way of not getting art settles the slot `none`.
 *
 * A character or creature gets a portrait, an object item art — both built
 * from the subject and the world's art style (the tools read the pack's
 * aesthetic), saved to session media.
 */
export function requestPicture(
  ctx: ToolContext,
  opts: { sessionId: string; subject: string; kind: ShowPictureKind }
): PictureRequest {
  const { sessionId } = opts;
  const outcome = generatePicture(ctx, opts);
  let done = false;
  return {
    settle: (beatId) => {
      if (done) return;
      done = true;
      void outcome.then((image) => resolvePicture(ctx, sessionId, beatId, image));
    },
    abandon: () => {
      done = true;
    },
  };
}

/** One picture generation to its outcome. Never rejects. */
async function generatePicture(
  ctx: ToolContext,
  opts: { sessionId: string; subject: string; kind: ShowPictureKind }
): Promise<SettledImage> {
  const { sessionId, subject, kind } = opts;
  try {
    const work: Promise<{ imageUrl?: string; message: string }> =
      kind === "object"
        ? generateItemArtTool.handler({ sessionId, name: subject }, ctx)
        : generatePortraitTool.handler(
            {
              sessionId,
              name: subject,
              description: kind === "creature" ? "a creature" : "a character",
            },
            ctx
          );
    const result = await withTimeout(work, GENERATION_TIMEOUT_MS, "picture");
    if (result.imageUrl) {
      providerFailures.delete(sessionId);
      return { url: result.imageUrl, status: "ready" };
    }
    console.warn("[Frames] picture produced no image", {
      sessionId,
      kind,
      message: result.message,
    });
  } catch (err) {
    console.error("[Frames] picture generation failed", { sessionId, kind }, err);
  }
  recordProviderFailure(sessionId);
  return { url: null, status: "none" };
}

/** Store a picture's outcome on its beat, then tell the page. */
async function resolvePicture(
  ctx: ToolContext,
  sessionId: string,
  beatId: string,
  image: SettledImage
): Promise<void> {
  try {
    if (await storePictureOutcome(ctx, sessionId, beatId, image)) {
      announce(sessionId, beatId, image);
    }
  } catch (err) {
    console.error("[Frames] could not store picture outcome", { sessionId, beatId }, err);
  }
}

/**
 * Write `image` onto the image beat `beatId`'s picture, wherever the beat is
 * stored — a committed turn's `turnBeats`, or a paused turn's
 * `pendingTurn.beats` (a resume carries it into `turnBeats` from there) —
 * and only while it is still `pending`. Compare-and-set, never
 * read-then-save: the session has usually moved on since generation
 * started, and `mutate` re-runs on a fresh read when a write intervenes. Returns whether a pending picture was resolved.
 */
async function storePictureOutcome(
  ctx: ToolContext,
  sessionId: string,
  beatId: string,
  image: SettledImage
): Promise<boolean> {
  let resolved = false;
  await ctx.sessions.mutate(sessionId, (session) => {
    resolved = false;
    const world = session.worldState ?? {};
    const resolve = (beat: GameFrame): GameFrame => {
      if (beat.id !== beatId || beat.picture?.image.status !== "pending") return beat;
      resolved = true;
      return { ...beat, picture: { ...beat.picture, image: { ...image } } };
    };
    if (world.turnBeats && typeof world.turnBeats === "object") {
      world.turnBeats = Object.fromEntries(
        Object.entries(world.turnBeats as StoredTurnBeats).map(([turn, beats]) => [
          turn,
          beats.map(resolve),
        ])
      );
    }
    if (world.pendingTurn) {
      world.pendingTurn = { ...world.pendingTurn, beats: world.pendingTurn.beats.map(resolve) };
    }
    session.worldState = world;
  });
  return resolved;
}
