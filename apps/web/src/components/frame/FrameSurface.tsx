"use client";

/**
 * FrameSurface — the frame loop's play surface (#1291 M1.3): the scene over
 * the chat log.
 *
 *   ┌─ scene band — 40% of the height, max 360px ─┐
 *   │  art, cover-cropped from the centre          │
 *   │  SceneHud: location/time · clocks · party    │
 *   ├─ turn log ───────────────────────────────────┤
 *   │  > player line, prose, outcome card, leads … │
 *   │  (pinned to the bottom while you read along) │
 *   │  … and the open decision, answered in place   │
 *   ├─ docked: hints ──────────────────────────────┤
 *   ├─ action bar: combat targets (live combat), ──┤
 *   │  suggestions + parser input                  │
 *
 * The layout the PlayScreenChat comp proves
 * (stories/4-GameFrame/PlayScreenChat.stories.tsx). Decisions worth keeping,
 * each with a reason:
 *
 * - **The band always holds its space.** Pending art and art that won't come
 *   (a failed generation, a broken URL after its one retry) show the same
 *   quiet placeholder — it pulses only while art is pending, and not at all
 *   under reduced motion. A failure is never an error, and narration never
 *   waits on art.
 * - **No art configured → a plate row.** When nothing in the session has
 *   ever carried art (or the page says image generation is off), there is
 *   nothing to wait for: the band collapses to one ~40px row of the same
 *   HUD plates and the log takes the height.
 * - **The HUD is minimal.** SceneHud is the only thing on the art: no turn
 *   counter, paging arrows or labels (#863 play-surface rule; KJ: "keep the
 *   HUD minimal and clean"). There is no turn paging: the log is the
 *   history, and the surface always shows the live turn.
 * - **The log is the story.** TurnLog renders `toLogBlocks(frames,
 *   { pendingPlayerLine })`: every turn the page holds, then the player's
 *   pending line with the streamed prose under it. Blocks that land while
 *   the surface is mounted play their effects; history renders settled.
 * - **Combat targeting is pinned directly above the input**, outside the
 *   log, only while the live turn is in combat, so it stays reachable while
 *   you read. Each turn's combat state (round, who acts, enemy HP) is a
 *   read-only card in the log (#1291 M2.3). Dialogue, shop and rest are
 *   cards in the log (#1291 M2.2): only the newest turn's card answers.
 *
 * The component is presentational: the page owns frame fetching, turn
 * submission, and selection state.
 */

import React from "react";
import { useReducedMotion } from "@mythxengine/glyphkit";
import type { FrameResolution, GameFrame } from "@mythxengine/types";
import { CombatBand } from "./bands/CombatBand";
import { ParserInput, type ParserSubmit } from "./ParserInput";
import { SceneHud } from "./SceneHud";
import { ThinkingIndicator } from "./ThinkingIndicator";
import type { BeatDecisionChoice } from "./BeatReel";
import { TurnLog, type TurnLogCardState, type TurnLogDecisionState } from "./TurnLog";
import { localPlayerCharacterId, toLogBlocks, type TurnLogBlock } from "./turn-log";

export interface FrameSurfaceProps {
  /** The live frame: the scene band, HUD and action bar show it. */
  frame: GameFrame;
  /**
   * The log's frames — every committed beat the page holds, oldest first,
   * ending on `frame`'s turn. Omitted or empty: the log shows `beats`, or `frame`
   * alone.
   */
  frames?: GameFrame[];
  /**
   * The live turn's beats in commit order (#863 Phase 1). The HUD reads the
   * latest outcome beat's clock ticks from them; they are also the log's
   * fallback when `frames` is omitted.
   */
  beats?: GameFrame[];
  /**
   * Whether the session can get scene art at all. Omitted: art counts as
   * configured once any frame the surface holds has carried art or a
   * pending slot. False with no art on the frame collapses the scene band
   * to the plate row.
   */
  artConfigured?: boolean;
  /** Target/selection state is page-owned so it can ride on the next turn submission. */
  targetEnemyId?: string | null;
  selectedChoiceId?: string | null;
  onTargetEnemy?: (enemyId: string) => void;
  onSelectDialogueResponse?: (responseId: string) => void;
  onSelectShopItem?: (itemId: string) => void;
  onSelectRestOption?: (optionId: string) => void;
  onSubmit?: ParserSubmit;
  /** Controlled player draft, persisted by the page recovery layer. */
  draft?: string;
  onDraftChange?: (value: string) => void;
  /**
   * Put focus in the text input once it is usable — set after Rethink hands
   * the draft back (#577 S4).
   */
  focusInput?: boolean;
  /** Disables input while a turn is resolving. */
  busy?: boolean;
  /** Optional admission state while the turn waits for its session lock. */
  busyLabel?: string;
  /** An outcome decision blocks controls without implying a running GM turn. */
  controlsDisabled?: boolean;
  /**
   * Live narration streamed from the in-flight turn. Visible prose renders
   * as the log's last row, under the pending player line.
   */
  streamingText?: string;
  /**
   * The player's submitted action whose frame has not come back yet — the
   * log's newest "> {text}" line while the turn resolves.
   */
  pendingPlayerLine?: string | null;
  /**
   * The player already read the prose (it streamed, or this is a return to
   * a settled frame): new prose lands settled instead of typing in.
   */
  instantNarration?: boolean;
  /**
   * Bumped by the page on every submit: the log re-pins to the bottom.
   * Omitted: the surface counts its own parser submits.
   */
  submitSignal?: number;
  /**
   * A caller-rendered decision node. The play page does not pass one: it
   * passes `onDecide`, so the turn's open decision renders inline as the
   * log's live decision row, and the page locks the parser input through
   * `controlsDisabled` until the row is answered. When this node is passed
   * it takes the input's slot instead, the log drops its live decision
   * row, and the scene bands and cards lock. Either way the log stays
   * scrollable, so the player can reread what they are deciding on.
   */
  decision?: React.ReactNode;
  /**
   * Answers the turn's open decision where it stands in the log (#1291
   * M2.1b): the log's live decision row is the DecisionPanel. Omitted (the
   * page withholds it while recovering a turn), an unanswered row reads as
   * a neutral waiting line, never a settled answer. Ignored while a docked `decision` is passed.
   */
  onDecide?: (decisionId: string, choice: BeatDecisionChoice) => void;
  /** The live decision panel's state besides the party (taken from `frame`). */
  decisionState?: Omit<TurnLogDecisionState, "party">;
  /** The player's answer per `decisionId`, for the log's settled decision lines. */
  decisionChoices?: Readonly<Record<string, BeatDecisionChoice>>;
  className?: string;
}

function withSceneRetry(url: string, attempt: number): string {
  const hashAt = url.indexOf("#");
  const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const hash = hashAt >= 0 ? url.slice(hashAt) : "";
  return `${base}${base.includes("?") ? "&" : "?"}scene_retry=${attempt}${hash}`;
}

/**
 * The quiet stand-in while art is coming (pulses) or won't come (still).
 * Never an error, never a button: the band just keeps its space.
 */
function ScenePlaceholder({ pending }: { pending: boolean }) {
  const reduceMotion = useReducedMotion();
  const pulse = pending && !reduceMotion;
  return (
    <div
      data-art={pending ? "pending" : "failed"}
      data-pulse={pulse ? "true" : "false"}
      className={`absolute inset-0 flex items-center justify-center bg-[var(--surface)] ${
        pulse ? "animate-pulse" : ""
      }`}
      style={{
        backgroundImage:
          "repeating-linear-gradient(45deg, color-mix(in srgb, var(--foreground-secondary) 8%, transparent) 0 2px, transparent 2px 8px)",
      }}
    >
      {/* Only art that is still coming says so; art that won't come is the
          still, unlabelled placeholder. */}
      {pending ? (
        <span className="font-pixel text-[length:var(--typo-label)] text-[var(--foreground-secondary)]">
          conjuring…
        </span>
      ) : null}
    </div>
  );
}

/**
 * The art layer: ready art cover-cropped from the centre, else the
 * placeholder. Its caller keys it on the frame and the image, so a new slot
 * gets a fresh bounded retry without remounting anything drawn over it.
 */
function SceneArt({ image, location }: { image: GameFrame["image"]; location: string | null }) {
  const [retryAttempt, setRetryAttempt] = React.useState(0);
  const [failed, setFailed] = React.useState(false);
  const ready = image.status === "ready" && !!image.url && !failed;
  const imageUrl =
    image.url && retryAttempt > 0 ? withSceneRetry(image.url, retryAttempt) : image.url;

  const handleImageError = () => {
    // One automatic cache-busting retry covers stale browser/CDN failures.
    // A second failure settles into the still placeholder until a different
    // frame or image remounts the art layer.
    if (retryAttempt === 0) setRetryAttempt(1);
    else setFailed(true);
  };

  return ready && imageUrl ? (
    <img
      src={imageUrl}
      alt={image.caption ?? location ?? "Scene"}
      data-art="ready"
      onError={handleImageError}
      className="absolute inset-0 h-full w-full object-cover object-center [image-rendering:pixelated]"
    />
  ) : (
    <ScenePlaceholder pending={image.status === "pending"} />
  );
}

/**
 * The scene band: 40% of the surface's height (max 360px), always holding
 * its space. The art layer is keyed on the frame and its image; the HUD is
 * passed in and drawn over it, so art landing never remounts the HUD (its
 * clock reveal and tick set pieces would replay).
 */
function SceneBand({
  frameId,
  image,
  location,
  children,
}: {
  frameId: string;
  image: GameFrame["image"];
  location: string | null;
  children: React.ReactNode;
}) {
  return (
    <div
      data-band="scene"
      className="relative h-[40%] max-h-[360px] shrink-0 overflow-hidden border-pixel border-[var(--primary)] bg-[var(--surface)]"
    >
      <SceneArt
        key={`${frameId}:${image.status}:${image.url ?? ""}`}
        image={image}
        location={location}
      />
      {children}
    </div>
  );
}

/**
 * How long the stream may go without a new character before the turn reads
 * as "still working" again. Client-side presentation only — tune by play.
 */
export const STREAM_IDLE_MS = 600;

/**
 * The resolution whose clock ticks the HUD stages: the latest outcome
 * beat's when the turn has beats, else the frame's own.
 */
function rollOf(frame: GameFrame, beats: GameFrame[] | undefined): FrameResolution | null {
  const source = beats
    ? [...beats].reverse().find((b) => b.beatKind === "outcome" && b.resolution)
    : frame;
  return source?.resolution ?? null;
}

/**
 * True once `text` has not changed for {@link STREAM_IDLE_MS}. A change
 * reads as active in the same render that delivers it — no extra pass.
 */
function useStreamIdle(text: string, streaming: boolean): boolean {
  const [idleText, setIdleText] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!streaming) {
      setIdleText(null);
      return;
    }
    const id = setTimeout(() => setIdleText(text), STREAM_IDLE_MS);
    return () => clearTimeout(id);
  }, [text, streaming]);
  return streaming && idleText === text;
}

/** How much of a prose block's opening must match the stream to count as read. */
const STREAMED_PREFIX = 32;

/**
 * The keys of blocks that arrived while the surface was mounted — the only
 * ones TurnLog plays effects on (prose reveal, die tumble).
 *
 * - Whatever is present on the first render is history, and so is anything
 *   that lands later for an OLDER turn than the newest one shown (a history
 *   backfill after a reconnect is not news).
 * - Prose the player already read lands settled: with `instantNarration`,
 *   or when it opens with text the stream just showed — the streamed row
 *   hands over to the committed block without typing it out again.
 * - A key, once live, stays live, so a row never flips from its animated
 *   renderer to the settled one mid-effect.
 */
function useLiveKeys(
  blocks: readonly TurnLogBlock[],
  instantProse: boolean,
  streamedText: string
): ReadonlySet<string> {
  const historyRef = React.useRef<Set<string> | null>(null);
  const liveRef = React.useRef(new Set<string>());
  const newestTurnRef = React.useRef(Number.NEGATIVE_INFINITY);
  const streamedRef = React.useRef("");
  if (streamedText.trim()) streamedRef.current = streamedText;

  if (historyRef.current === null) {
    historyRef.current = new Set(blocks.map((b) => b.key));
    for (const b of blocks) newestTurnRef.current = Math.max(newestTurnRef.current, b.turn);
  }
  const history = historyRef.current;
  const live = liveRef.current;
  const newestBefore = newestTurnRef.current;
  for (const block of blocks) {
    newestTurnRef.current = Math.max(newestTurnRef.current, block.turn);
    if (history.has(block.key) || live.has(block.key)) continue;
    const read =
      block.kind === "prose" &&
      (instantProse ||
        (block.text.trim().length > 0 &&
          streamedRef.current.includes(block.text.trim().slice(0, STREAMED_PREFIX))));
    if (read || block.turn < newestBefore) history.add(block.key);
    else live.add(block.key);
  }
  return live;
}

export function FrameSurface({
  frame,
  frames,
  beats,
  artConfigured,
  targetEnemyId,
  selectedChoiceId,
  onTargetEnemy,
  onSelectDialogueResponse,
  onSelectShopItem,
  onSelectRestOption,
  onSubmit,
  draft,
  onDraftChange,
  focusInput = false,
  busy = false,
  busyLabel,
  controlsDisabled = false,
  streamingText,
  pendingPlayerLine,
  instantNarration = false,
  submitSignal: submitSignalProp,
  decision,
  onDecide,
  decisionState,
  decisionChoices,
  className,
}: FrameSurfaceProps) {
  const hasBeats = !!beats && beats.length > 0;
  const showDecision = decision !== undefined && decision !== null;
  // Only VISIBLE prose counts as streaming — whitespace-only deltas must not
  // open a bare cursor row in the log.
  const streaming = (streamingText ?? "").trim().length > 0;
  // Pips show for the whole turn, not only before the first prose: once the
  // stream goes quiet (the GM is in a tool step between beats) they come
  // back, and they stay away only while prose is visibly arriving.
  const streamIdle = useStreamIdle(streamingText ?? "", streaming);
  const proseArriving = streaming && !streamIdle;
  const disabled = busy || controlsDisabled;
  const bandsLocked = disabled || showDecision;
  // Without beats a streaming turn is the NEXT turn, so the settled frame's
  // ticks would be stale.
  const roll = hasBeats ? rollOf(frame, beats) : streaming ? null : rollOf(frame, undefined);

  const logFrames = React.useMemo(
    () => (frames && frames.length > 0 ? frames : hasBeats && beats ? beats : [frame]),
    [frames, hasBeats, beats, frame]
  );
  const blocks = React.useMemo(
    () =>
      toLogBlocks(logFrames, {
        pendingPlayerLine,
        pendingPlayerActorId: localPlayerCharacterId(logFrames),
      }),
    [logFrames, pendingPlayerLine]
  );
  const liveKeys = useLiveKeys(blocks, instantNarration, streamingText ?? "");
  // The docked decision IS the turn's open decision: the log must not also
  // draw it as a settled line (an unanswered push would read "Accepted the
  // roll"). Earlier, answered decisions keep their lines.
  const logBlocks = React.useMemo(
    () => (showDecision ? blocks.filter((b) => !(b.kind === "decision" && b.live)) : blocks),
    [blocks, showDecision]
  );

  const party = frame.party;
  const logDecision = React.useMemo<TurnLogDecisionState>(
    () => ({ ...decisionState, party }),
    [decisionState, party]
  );

  // Art is configured once anything the surface has held carried it. Sticky:
  // a pending slot that settles to `none` is patched in place, and must not
  // take the band's space away with it.
  const sawArtRef = React.useRef(false);
  if (
    !sawArtRef.current &&
    [frame, ...logFrames].some((f) => f.image.status === "pending" || f.image.status === "ready")
  ) {
    sawArtRef.current = true;
  }
  const showBand = frame.image.status !== "none" || (artConfigured ?? sawArtRef.current);

  // Bumped on every submit: the log re-pins to the bottom. The page owns
  // the counter when it passes one; otherwise parser submits bump our own.
  const pageCountsSubmits = submitSignalProp !== undefined;
  const [ownSubmitSignal, setOwnSubmitSignal] = React.useState(0);
  const submitSignal = submitSignalProp ?? ownSubmitSignal;
  const handleSubmit = React.useMemo<ParserSubmit | undefined>(
    () =>
      onSubmit && !pageCountsSubmits
        ? (submission) => {
            setOwnSubmitSignal((n) => n + 1);
            return onSubmit(submission);
          }
        : onSubmit,
    [onSubmit, pageCountsSubmits]
  );

  const showBands = !streaming;

  // The newest turn's dialogue / shop / rest card, in the log: the same
  // callbacks the bands had, locked while a turn streams or a decision is open.
  const cards = React.useMemo<TurnLogCardState>(
    () => ({
      selectedId: selectedChoiceId,
      onDialogueResponse: onSelectDialogueResponse,
      onShopItem: onSelectShopItem,
      onRestOption: onSelectRestOption,
      locked: bandsLocked || streaming,
    }),
    [
      selectedChoiceId,
      onSelectDialogueResponse,
      onSelectShopItem,
      onSelectRestOption,
      bandsLocked,
      streaming,
    ]
  );

  // Standing FLASHBACK affordance (#580). The feel-report calls this the
  // least discoverable mechanic in the set — it is never reachable from
  // free text alone because a player who doesn't know it exists has no
  // reason to type it. So it stands in the action bar whenever the PC can
  // actually afford it, rather than waiting for the GM to offer it.
  //
  // Exploration only: mid-combat and mid-dialogue a retroactive
  // preparation beat reads as an escape hatch rather than a flourish.
  const pc = frame.party.find((c) => c.isPlayer);
  // Not in a world that doesn't spend stress: a penalty-stress world gives
  // every character a tracker, and the GM isn't offered `flashback` there
  // (#815), so the chip would promise a beat that can't happen.
  // The cost is the world's (frame.stressCosts); a frame that doesn't
  // carry it can't price the chip, so it doesn't offer one.
  const flashbackCost = frame.stressCosts?.flashback;
  const canFlashback =
    frame.stressSpends !== false &&
    frame.sceneType === "exploration" &&
    flashbackCost !== undefined &&
    !!pc?.stress &&
    pc.stress.current + flashbackCost <= pc.stress.max;

  const actions = canFlashback
    ? [
        ...frame.actions,
        {
          id: "action:flashback",
          label: "Flashback",
          kind: "custom" as const,
          hint: `${flashbackCost} stress — you prepared for this`,
          disabled: false,
        },
      ]
    : frame.actions;

  // The HUD stages its reveal / tick set pieces only for a live frame — one
  // that lands while the surface is mounted, the same rule the log uses.
  // The frame the surface mounts with is settled history (a load, a reload,
  // a remount), and so is one the page lands as already read
  // (`instantNarration`: a refresh or a rethink). Decided once per frame id,
  // so a later prop change never restages a HUD the player already watched.
  const hudLiveRef = React.useRef<{ frameId: string; live: boolean } | null>(null);
  if (hudLiveRef.current?.frameId !== frame.id) {
    hudLiveRef.current = {
      frameId: frame.id,
      live: hudLiveRef.current !== null && !instantNarration,
    };
  }
  const animateHud = hudLiveRef.current.live;

  const hud = (
    <SceneHud
      // A new frame is a new HUD; art landing on the same frame is not.
      key={frame.id}
      location={frame.location}
      time={frame.time}
      clocks={frame.clocks}
      party={frame.party}
      revealedClockIds={frame.revealedClockIds}
      // Visible clocks the turn's roll ticked — hidden ticks are not in
      // frame.clocks, so they never reach the HUD.
      tickedClockIds={roll?.clocksTicked.filter((t) => !t.hidden).map((t) => t.clockId)}
      animateReveal={animateHud}
      variant={showBand ? "overlay" : "row"}
    />
  );

  const docked = showBands && frame.hints.length > 0;
  // The live frame is in combat and no new turn is streaming in over it.
  const targeting = showBands && frame.sceneType === "combat" && !!frame.combat;

  return (
    <div
      data-testid="frame-surface"
      className={`flex h-full min-h-0 w-full flex-col gap-2 overflow-hidden bg-[var(--background)] p-2 ${className ?? ""}`}
    >
      {showBand ? (
        <SceneBand frameId={frame.id} image={frame.image} location={frame.location}>
          {hud}
        </SceneBand>
      ) : (
        hud
      )}

      <TurnLog
        blocks={logBlocks}
        streamingText={streaming ? streamingText : undefined}
        liveKeys={liveKeys}
        submitSignal={submitSignal}
        onDecide={showDecision ? undefined : onDecide}
        decision={logDecision}
        party={party}
        choices={decisionChoices}
        cards={cards}
        className="flex-1 border-pixel border-[var(--foreground-secondary)] bg-[var(--surface)] p-3"
      />

      {busy && !proseArriving && <ThinkingIndicator label={busyLabel} />}

      {docked && (
        <div className="flex max-h-[40%] flex-shrink-0 flex-col gap-2 overflow-y-auto">
          <ul className="text-[12px] text-[var(--info)]">
            {frame.hints.map((h) => (
              <li key={h}>· {h}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex min-w-0 flex-shrink-0 flex-col gap-2" data-action-bar>
        {/* Combat targeting is pinned directly above the input, only while the
            live turn is in combat — it must not scroll away with the log. */}
        {targeting && frame.combat && (
          <div className="flex-shrink-0" data-combat-targeting>
            <CombatBand
              combat={frame.combat}
              targetId={targetEnemyId}
              onTarget={onTargetEnemy}
              disabled={bandsLocked}
            />
          </div>
        )}
        {showDecision ? (
          decision
        ) : (
          <ParserInput
            key={frame.id}
            actions={actions}
            allowFreeText={frame.allowFreeText}
            onSubmit={handleSubmit}
            value={draft}
            onValueChange={onDraftChange}
            autoFocus={focusInput}
            disabled={disabled}
            placeholder={
              frame.sceneType === "combat" && !targetEnemyId
                ? "pick a target, or describe your move…"
                : "what do you do?"
            }
          />
        )}
      </div>
    </div>
  );
}
