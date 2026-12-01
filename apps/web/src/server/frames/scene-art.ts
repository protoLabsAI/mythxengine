import { SCENE_ART_GENERATION_TIMEOUT_MS } from "@/lib/frame-art";
/**
 * Scene art for the frame loop — the async half of the image contract.
 *
 * `GameFrame.image` models three states (`pending | ready | none`) and
 * docs/frame-loop-design.md has always said "narration + actions never
 * wait on the image". The projection resolves pack or world-media art
 * (`ready`) or finds none; this module generates art for a location that
 * has none, without holding up the turn. With layout A the image is the
 * hero slot, so "no art" is not a cosmetic gap.
 *
 * The flow:
 *
 *   turn resolves → `requestSceneArt` marks the frame `pending` → the
 *   executor stores the frame → `start()` generates detached → POST
 *   returns → the outcome is stored onto the frame → `FRAME_IMAGE_READY`
 *   or `FRAME_IMAGE_UNAVAILABLE` on the session chat channel → the page
 *   swaps the art in, or resolves the slot to `none` (the scene band
 *   keeps its space and shows the placeholder).
 *
 * Properties worth stating, because each is easy to get wrong:
 *
 * - **Nothing here can fail a turn.** Generation is fire-and-forget and
 *   every path is caught.
 * - **Every `pending` slot resolves.** Art lands as `ready`; an
 *   unreachable or disabled provider, a failed or timed-out generation,
 *   and one that produced no image all resolve to `none`. The surface
 *   renders `pending` as the CONJURING pulse, so a slot nothing resolves
 *   pulses forever — what every player without the developer's LAN image
 *   host used to get on every art-less location (#716). The one slot
 *   this module can't reach is one a server stopped mid-generation, so
 *   a reload never serves a stored `pending` (project.ts and the history
 *   route read it back as `none`).
 * - **Generation starts only once the frame is stored.** A provider that
 *   isn't there fails in milliseconds. An outcome that lands before the
 *   frame exists has nothing to resolve, and the frame is then stored
 *   `pending` with nothing left to settle it. A prefetch
 *   (`prefetchSceneArt`, at the turn's start and on `set_party_location`)
 *   may run earlier because it resolves no frame: it only remembers the
 *   art, which a committing frame then ships `ready` (if the location's
 *   world media still holds it) — or joins through `start()` while it is
 *   still running. A prefetch that failed is remembered for the turn, so
 *   that turn's frame settles `none` instead of failing a second time.
 * - **Late art is addressed by frame id, not turn number.** By the time a
 *   generation lands the player may have taken another turn, and the
 *   frame now sits further up the chat log. The outcome resolves the frames it belongs to in
 *   `lastFrame`/`frameHistory` and leaves everything else alone — and
 *   only a slot that is still `pending`, so a stale outcome can never
 *   overwrite one that has already settled.
 */

import {
  generateItemArtTool,
  generatePortraitTool,
  generateSceneImageTool,
  type ShowPictureKind,
  type ToolContext,
} from "@mythxengine/tools";
import { resolveWorldImage } from "@mythxengine/worlds";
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
 * Frames waiting on the generation in flight for each session/location.
 *
 * Two turns in the same location would otherwise each generate art that
 * neither has yet. The second frame joins the first's generation instead
 * — and is resolved with it, which a claim that held only a key never
 * did: the joiner was marked `pending` and never heard back.
 */
const inFlight = new Map<string, string[]>();

/**
 * Art that finished generating, per session/location, for the rest of the
 * process. A prefetch (`prefetchSceneArt`) started at the turn's start or on
 * `set_party_location` lands here, so the frame that commits for that
 * location ships `ready` at once instead of flashing `pending` first. Only
 * a prefetch's art is remembered — a generation a frame started settles
 * that frame as before. A failure is remembered separately and briefly
 * (`failedPrefetches`). Bounded so a long-lived server can't grow it
 * without limit; the oldest entry goes first, and an evicted location just
 * generates (or finds its world-media copy) again.
 *
 * World media can change under an entry — the art deleted, or replaced by
 * a newer accepted image, from the world browser or another process — so
 * a remembered world-media URL is checked against the location's current
 * media before it ships (`stillCurrent`), and dropped if it no longer is.
 */
const finished = new Map<string, string>();
const FINISHED_CAP = 500;
function rememberArt(key: string, url: string): void {
  failedPrefetches.delete(key);
  finished.delete(key);
  finished.set(key, url);
  if (finished.size > FINISHED_CAP) {
    const oldest = finished.keys().next().value;
    if (oldest !== undefined) finished.delete(oldest);
  }
}

/**
 * How long a failed prefetch stands in for the same turn's commit.
 *
 * Without it a prefetch that failed left nothing behind, so the frame that
 * committed for that location generated again — a second full wait on a
 * provider that had just failed, and a second failure that opened the
 * session cooldown inside one turn. Within this window the commit settles
 * `none` instead (and consumes the entry), and a second prefetch of the
 * location skips. The next turn retries normally. Long enough to cover a
 * slow turn between its start and its commit; short enough that a
 * location is never written off for longer than a turn or two.
 */
const PREFETCH_FAILURE_TTL_MS = 5 * 60_000;

/** Failed prefetches, per session/location → when the entry expires. */
const failedPrefetches = new Map<string, number>();
function rememberFailure(key: string): void {
  failedPrefetches.delete(key);
  failedPrefetches.set(key, Date.now() + PREFETCH_FAILURE_TTL_MS);
}
/** Whether `key`'s prefetch failed within the window; prunes expired entries. */
function prefetchFailed(key: string): boolean {
  const now = Date.now();
  for (const [k, expires] of failedPrefetches) {
    if (expires <= now) failedPrefetches.delete(k);
  }
  return failedPrefetches.has(key);
}
/** Like `prefetchFailed`, but spends the entry: one commit settles on it. */
function consumePrefetchFailure(key: string): boolean {
  const failed = prefetchFailed(key);
  failedPrefetches.delete(key);
  return failed;
}

/**
 * Upper bound on how long a frame waits for art. The generation is
 * detached so a hang can't block a turn, but it CAN hold its frames
 * `pending` and its location claimed indefinitely. At the bound the
 * waiting frames resolve to `none` and the claim is released.
 *
 * It sits past the image client's own 30s request timeout, so a host that
 * never answers normally surfaces as that failure first; the bound covers
 * a hang anywhere else. If the underlying call does finish later, its art
 * is still saved to world media and the next projection of the location
 * picks it up.
 */
const GENERATION_TIMEOUT_MS = SCENE_ART_GENERATION_TIMEOUT_MS;

/**
 * After two consecutive failures within one session, pause further attempts.
 *
 * With no image provider at all — any machine that can't reach the host
 * PIXELGEN_URL names — every location without pack art would ship
 * `pending` and pulse until its request failed, which for a host that
 * never answers is the client's full 30s timeout. Inside this window
 * frames ship `none` straight away instead of queueing another doomed
 * request. The first frame after it tries again, so a provider started
 * mid-session is picked up without a restart.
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

function inFlightKey(sessionId: string, locationId: string): string {
  return `${sessionId}::${locationId}`;
}

/**
 * Whether remembered art may still ship for this location.
 *
 * Art a prefetch saved to world media is current only while the location's
 * world media still resolves to it — the same lookup `generate_scene_image`
 * uses to find a stored copy. Deleted, or replaced by a newer image, it is
 * not. A URL outside this pack's world media (a session-media fallback) has
 * no entry there to check, and a context with no world-media store has
 * nothing to check against; both stand. A failed lookup drops the entry:
 * the frame then generates, which finds the stored copy if there is one.
 */
async function stillCurrent(
  ctx: ToolContext,
  url: string,
  worldPackId: string,
  locationId: string
): Promise<boolean> {
  if (!ctx.worldMedia || !url.startsWith(`/api/media/world/${worldPackId}/`)) return true;
  try {
    const media = await ctx.worldMedia.listByEntity(worldPackId, "location", locationId);
    return resolveWorldImage({ worldId: worldPackId, media, role: "scene" })?.image.url === url;
  } catch (err) {
    console.error("[Frames] world-media check failed", { worldPackId, locationId }, err);
    return false;
  }
}

/** Rejects after `ms`, and cleans up its timer either way. */
function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const bound = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([work, bound]).finally(() => clearTimeout(timer));
}

/** The half of a scene-art request that runs once its frame is stored. */
export interface SceneArtRequest {
  /**
   * Generate — or join the generation already running for this location.
   * Call only after the frame is persisted: the outcome is written onto
   * the stored copy, and a provider that isn't there answers before a
   * frame that is still being written exists to receive it.
   */
  start(): void;
}

/**
 * Decide a frame's image slot before it is stored.
 *
 * Marks the frame `pending` and returns the request to `start()` once the
 * frame is persisted. Returns null when no art is coming: the frame
 * already has art, there is nothing to key generation off (no world pack
 * or location), or the provider failed recently — in which case the slot
 * is `none` from the start instead of pending.
 *
 * Async only to check remembered art against current world media; it
 * never generates, and never throws.
 */
export async function requestSceneArt(
  ctx: ToolContext,
  frame: GameFrame,
  opts: { sessionId: string; worldPackId: string | null; locationId: string | null }
): Promise<SceneArtRequest | null> {
  const { sessionId, worldPackId, locationId } = opts;

  if (frame.image.status === "ready") return null;
  if (!worldPackId || !locationId) return null;
  const key = inFlightKey(sessionId, locationId);

  // A prefetch already finished this location's art: ship it now, with no
  // pending flash — unless world media moved on since. Still in flight,
  // the pending path below joins it.
  const prefetched = finished.get(key);
  if (prefetched) {
    if (await stillCurrent(ctx, prefetched, worldPackId, locationId)) {
      frame.image = { url: prefetched, status: "ready" };
      return null;
    }
    // Only drop the entry that was checked: a fresh prefetch may have
    // replaced it during the lookup.
    if (finished.get(key) === prefetched) finished.delete(key);
  }

  // This turn's prefetch for the location just failed: settle now rather
  // than wait on the same provider again. The next turn retries.
  if (!inFlight.has(key) && consumePrefetchFailure(key)) {
    frame.image = { url: null, status: "none" };
    return null;
  }

  if (coolingDown(sessionId)) {
    frame.image = { url: null, status: "none" };
    return null;
  }

  frame.image = { url: null, status: "pending" };
  const frameId = frame.id;
  return { start: () => startGeneration(ctx, frameId, sessionId, locationId) };
}

/**
 * Start this location's art early — at the turn's start, or as soon as the
 * party moves — so it is often finished by the time the turn's frame
 * commits. No frame waits on it: the outcome is remembered for the
 * location, and a frame that commits while it is still running joins it
 * through the ordinary pending path.
 *
 * Fire-and-forget like the rest of this module: it never throws and never
 * delays the turn, and a failure only logs (and counts toward the
 * session's cooldown, which it also respects).
 */
export function prefetchSceneArt(
  ctx: ToolContext,
  opts: { sessionId: string; worldPackId: string | null; locationId: string | null }
): void {
  const { sessionId, worldPackId, locationId } = opts;
  if (!worldPackId || !locationId) return;
  try {
    const key = inFlightKey(sessionId, locationId);
    if (finished.has(key) || inFlight.has(key)) return;
    // Failed moments ago: a retry within the same turn would only wait out
    // the same provider again.
    if (prefetchFailed(key)) return;
    if (coolingDown(sessionId)) return;
    runGeneration(ctx, key, sessionId, locationId, [], { remember: true });
  } catch (err) {
    console.error("[Frames] scene art prefetch failed to start", { sessionId, locationId }, err);
  }
}

function startGeneration(
  ctx: ToolContext,
  frameId: string,
  sessionId: string,
  locationId: string
): void {
  const key = inFlightKey(sessionId, locationId);
  const waiting = inFlight.get(key);
  if (waiting) {
    // Art is already coming for this location — wait for it too rather
    // than queue a second generation. A prefetch's list starts empty, so
    // this is how a committed frame joins one.
    waiting.push(frameId);
    return;
  }

  const frameIds = [frameId];
  // A prefetch may have finished between this frame being marked pending
  // and its storage commit allowing start(): settle it with that art.
  const prefetched = finished.get(key);
  if (prefetched) {
    void resolveFrames(ctx, sessionId, frameIds, { url: prefetched, status: "ready" });
    return;
  }
  // ...or failed in that gap: settle it as the prefetch did, without a
  // second wait on the provider.
  if (consumePrefetchFailure(key)) {
    void resolveFrames(ctx, sessionId, frameIds, { url: null, status: "none" });
    return;
  }
  // Another location may have opened the cooldown after this frame was
  // marked pending but before its storage commit allowed start().
  if (coolingDown(sessionId)) {
    void resolveFrames(ctx, sessionId, frameIds, { url: null, status: "none" });
    return;
  }
  runGeneration(ctx, key, sessionId, locationId, frameIds, { remember: false });
}

/**
 * Claim `key`, generate detached, and resolve whichever frames joined.
 * `remember` keeps the art for later frames — a prefetch's only job.
 */
function runGeneration(
  ctx: ToolContext,
  key: string,
  sessionId: string,
  locationId: string,
  frameIds: string[],
  opts: { remember: boolean }
): void {
  inFlight.set(key, frameIds);

  // Detached on purpose: the turn's POST response must not wait on art.
  // Neither step throws, so this never rejects.
  void (async () => {
    const image = await generate(ctx, sessionId, locationId);
    if (opts.remember) {
      if (image.status === "ready") rememberArt(key, image.url);
      else rememberFailure(key);
    }
    // Released before the outcome is stored, not after: a frame joining
    // during that write would be added to a list nobody reads again. Now
    // it starts a fresh request instead — which finds this art remembered
    // (a prefetch) or in the world-media cache, or fails as fast as this
    // one did.
    inFlight.delete(key);
    if (frameIds.length > 0) await resolveFrames(ctx, sessionId, frameIds, image);
  })();
}

/**
 * Run one generation to its outcome. Never throws: every way of not
 * getting art is `none`. Only repeated failures pause that session briefly.
 */
async function generate(
  ctx: ToolContext,
  sessionId: string,
  locationId: string
): Promise<SettledImage> {
  try {
    const result = await withTimeout(
      generateSceneImageTool.handler({ sessionId, locationId }, ctx),
      GENERATION_TIMEOUT_MS,
      "scene art"
    );
    if (result.imageUrl) {
      providerFailures.delete(sessionId);
      return { url: result.imageUrl, status: "ready" };
    }
    // An unreachable or disabled provider arrives here, not in the catch:
    // the tool swallows the failed request and returns without an image.
    console.warn("[Frames] scene art produced no image", {
      sessionId,
      locationId,
      message: result.message,
    });
  } catch (err) {
    console.error("[Frames] scene art generation failed", { sessionId, locationId }, err);
  }
  recordProviderFailure(sessionId);
  return { url: null, status: "none" };
}

/** Count one failed generation toward the session's cooldown. */
function recordProviderFailure(sessionId: string): void {
  const failures = (providerFailures.get(sessionId)?.failures ?? 0) + 1;
  const expires = Date.now() + PROVIDER_RETRY_AFTER_MS;
  providerFailures.set(sessionId, { failures, until: failures >= 2 ? expires : 0, expires });
}

/**
 * Store the outcome on the waiting frames, then tell the page. Only what
 * was stored is announced, so the live view and a reload agree.
 */
async function resolveFrames(
  ctx: ToolContext,
  sessionId: string,
  frameIds: readonly string[],
  image: SettledImage
): Promise<void> {
  try {
    const resolved = await storeOutcome(ctx, sessionId, frameIds, image);
    for (const frameId of resolved) announce(sessionId, frameId, image);
  } catch (err) {
    console.error("[Frames] could not store scene art outcome", { sessionId, frameIds }, err);
  }
}

/**
 * Write `image` onto every waiting frame whose slot is still `pending`,
 * in `lastFrame` and in its `frameHistory` entry.
 *
 * Compare-and-set, never read-then-save: the session has usually moved on
 * since generation started — another turn, a push, the MCP server — and a
 * snapshot from before that must not be written back over it. `change`
 * re-runs on a fresh read when a write intervenes, which is why `resolved`
 * is rebuilt inside it.
 *
 * Returns the ids it resolved, in the order the frames started waiting.
 * Empty when the frames have aged out of history or the session is gone;
 * the art (if any) still lives in world media, so the next projection of
 * the location picks it up.
 */
async function storeOutcome(
  ctx: ToolContext,
  sessionId: string,
  frameIds: readonly string[],
  image: SettledImage
): Promise<string[]> {
  let resolved = new Set<string>();
  await ctx.sessions.mutate(sessionId, (session) => {
    resolved = new Set();
    const world = session.worldState ?? {};
    const resolve = (frame: GameFrame): GameFrame => {
      if (!frameIds.includes(frame.id) || frame.image.status !== "pending") return frame;
      resolved.add(frame.id);
      return { ...frame, image: { ...image } };
    };
    if (world.lastFrame) world.lastFrame = resolve(world.lastFrame as GameFrame);
    if (Array.isArray(world.frameHistory)) {
      world.frameHistory = (world.frameHistory as GameFrame[]).map(resolve);
    }
    // A turn's beats share its scene, so its outcome beats settle with the
    // narration beat that waited on the art.
    if (world.turnBeats && typeof world.turnBeats === "object") {
      world.turnBeats = Object.fromEntries(
        Object.entries(world.turnBeats as StoredTurnBeats).map(([turn, beats]) => [
          turn,
          beats.some((beat) => frameIds.includes(beat.id))
            ? beats.map((beat) =>
                beat.image.status === "pending" ? { ...beat, image: { ...image } } : beat
              )
            : beats,
        ])
      );
    }
    session.worldState = world;
  });
  return frameIds.filter((id) => resolved.has(id));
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
   * same reason scene art waits for its frame (an outcome that arrives
   * before the beat exists has nothing to resolve). Only the first of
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
 * and only while it is still `pending`. Compare-and-set like
 * `storeOutcome`. Returns whether a pending picture was resolved.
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
