"use client";

/**
 * FrameSurface — the frame loop's play surface. Renders one GameFrame as
 * a composed retro screen:
 *
 *   ┌─ scene viewport (the hero) ──────────────┐ ┌ party ┐
 *   │  location · time · turn nav overlaid     │ │       │
 *   ├─ combat tableau (pinned, combat only) ───┤ ├───────┤
 *   ├─ narration + scene band ─────────────────┤ │ world │
 *   ├──────────────────────────────────────────┴─┴───────┤
 *   │ roll strip (one line, when the turn rolled)        │
 *   │ action bar — full width                            │
 *
 * This is layout **A (Crawler)** from docs/frame-loop-design.md. The June
 * 2026 pick was C (Terminal) — text-first, with the scene art as a 266×150
 * inset — chosen on the grounds that it handled the 4:3 window best. That
 * constraint turned out not to exist: `tauri.conf.json` opens at 1024×768
 * with a 960×720 floor and this page renders into a fixed 1024×768 box, so
 * the design doc's "degrade to 800×600" was unreachable. C was also the
 * most transcript-like of the three, which is the shape the whole product
 * has been trying to get away from since February. See
 * handoffs/036-feb-vision-restoration.md.
 *
 * Layout decisions worth keeping, each with a reason:
 *
 * - **The image is a viewport, not an inset.** It takes the top ~55% of the
 *   left column and `object-fit: cover`s, filling whatever the window gives
 *   it rather than being letterboxed at a fixed size.
 * - **Location, time and turn nav overlay the art** instead of consuming
 *   panel chrome.
 * - **The combat band is pinned under the viewport**, outside the narration
 *   scroll — targeting has to stay reachable while you read. Dialogue, shop
 *   and rest bands follow their prose inside the scroll, because those
 *   choices only make sense after the line lands.
 * - **The action bar spans both columns.**
 * - **No image → no viewport.** `image.status: "none"` collapses the slot
 *   and narration takes the height, so a pack without art (or a failed
 *   generation) degrades gracefully rather than leaving a hole. The
 *   location/turn line moves into the narration panel in that case — it is
 *   normally drawn on the art, and must not vanish with it.
 *
 * The component is presentational: the page owns frame fetching, turn
 * submission, and selection state.
 */

import React from "react";
import { Frame } from "@mythxengine/glyphkit";
import type { FrameResolution, FrameStressCosts, GameFrame } from "@mythxengine/types";
import { BeatReel, type BeatDecisionChoice } from "./BeatReel";
import { CombatBand } from "./bands/CombatBand";
import { DialogueBand } from "./bands/DialogueBand";
import { RestBand } from "./bands/RestBand";
import { ShopBand } from "./bands/ShopBand";
import { RollStrip } from "./RollStrip";
import { ParserInput, type ParserSubmit } from "./ParserInput";
import { PartyPanel } from "./PartyPanel";
import { WorldPanel } from "./WorldPanel";
import { useProgressiveReveal } from "./useProgressiveReveal";
import { ThinkingIndicator } from "./ThinkingIndicator";

/**
 * Turn-history navigation state — page-owned, rendered as compact ◀ ▶
 * buttons over the scene art. ArrowLeft/ArrowRight drive onPrev/onNext
 * when the text input is NOT focused.
 */
export interface FrameTurnNav {
  /** Turn number of the frame being displayed. */
  current: number;
  /** Latest (live) turn number. */
  total: number;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}

export interface FrameSurfaceProps {
  frame: GameFrame;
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
   * Live narration streamed from the in-flight turn. When non-empty it
   * renders in place of the current frame's typewriter narration (the
   * GM-thinking pulse shows only until the first delta arrives).
   */
  streamingText?: string;
  /**
   * Echo of the player's submitted action — rendered as a dim "> {text}"
   * line while the turn resolves.
   */
  pendingPlayerLine?: string | null;
  /**
   * Reveal the narration instantly instead of typing it out — set when the
   * player already read the text while it streamed.
   */
  instantNarration?: boolean;
  /**
   * Render the frame as a read-only past turn: the parser input is replaced
   * by a "VIEWING TURN N" banner and band selection callbacks are dropped.
   */
  readOnly?: boolean;
  /** Turn-history navigation — omit to hide the nav controls. */
  turnNav?: FrameTurnNav;
  /**
   * The turn's beats in commit order (#863 Phase 1). When non-empty they
   * render stacked in the narration frame (BeatReel) in place of the single
   * prose paragraph, and the roll strip docks the latest outcome beat's
   * resolution; `streamingText` becomes the beat still arriving.
   */
  beats?: GameFrame[];
  /** The player's answer per `decisionId`, passed to BeatReel. */
  beatChoices?: Record<string, BeatDecisionChoice>;
  /** History paging inside the reel: the beat being looked at. */
  focusedBeat?: number;
  /**
   * An open decision (the page passes a DecisionPanel). Docks in the
   * action-bar slot in place of the parser input, and every control that
   * would change state (turn paging, scene bands, the status column) is
   * locked until it is answered. The narration stays scrollable so the
   * player can reread what they are deciding on. Ignored when `readOnly`.
   */
  decision?: React.ReactNode;
  className?: string;
}

function withSceneRetry(url: string, attempt: number): string {
  const hashAt = url.indexOf("#");
  const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const hash = hashAt >= 0 ? url.slice(hashAt) : "";
  return `${base}${base.includes("?") ? "&" : "?"}scene_retry=${attempt}${hash}`;
}

/**
 * The hero slot. Returns null on `status: "none"` so the caller's flex
 * column hands the height to narration instead.
 */
function SceneViewport({
  image,
  location,
  time,
  turn,
  children,
}: {
  image: GameFrame["image"];
  location: string | null;
  time?: GameFrame["time"];
  turn: number;
  children?: React.ReactNode;
}) {
  const [retryAttempt, setRetryAttempt] = React.useState(0);
  const [failed, setFailed] = React.useState(false);
  if (image.status === "none") return null;

  const imageUrl =
    image.status === "ready" && image.url && retryAttempt > 0
      ? withSceneRetry(image.url, retryAttempt)
      : image.url;

  const handleImageError = () => {
    if (retryAttempt === 0) {
      // One automatic cache-busting retry covers stale browser/CDN failures.
      // A second failure settles into a visible fallback until the player
      // explicitly retries or a different frame/image remounts the viewport.
      setRetryAttempt(1);
    } else {
      setFailed(true);
    }
  };

  return (
    // The viewport is the slot that yields when the window gets short: it
    // has a floor so it never becomes a sliver, but narration's floor wins
    // first — letting the art take what it wants crushed the prose to a
    // single line at the smallest window.
    <div className="relative min-h-[140px] flex-[1.35] border-pixel border-[var(--primary)] bg-[var(--surface)]">
      {image.status === "ready" && imageUrl && !failed ? (
        <img
          src={imageUrl}
          alt={image.caption ?? location ?? "Scene"}
          onError={handleImageError}
          className="h-full w-full object-cover"
          style={{ imageRendering: "pixelated" }}
        />
      ) : image.status === "ready" && image.url ? (
        <div
          role="status"
          className="flex h-full w-full flex-col items-center justify-center gap-3 px-4 text-center"
        >
          <span className="font-pixel text-[10px] tracking-widest text-[var(--foreground-muted)]">
            ◆ SCENE SIGNAL LOST ◆
          </span>
          <button
            type="button"
            onClick={() => {
              setFailed(false);
              setRetryAttempt((attempt) => attempt + 1);
            }}
            className="border-pixel border-[var(--primary)] bg-[var(--surface)] px-3 py-1 font-pixel text-[9px] tracking-widest text-[var(--primary)]"
          >
            RETRY IMAGE
          </button>
        </div>
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <span className="animate-pulse font-pixel text-[10px] tracking-widest text-[var(--accent)]">
            ◆ CONJURING ◆
          </span>
        </div>
      )}

      {/* Overlays sit on the art so the panels keep their height. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2">
        <span className="max-w-[60%] truncate bg-[var(--surface)]/90 px-2 py-1 font-pixel text-[9px] uppercase tracking-widest text-[var(--foreground)]">
          {location ?? "Unknown"}
        </span>
        {time && (
          <span className="bg-[var(--surface)]/90 px-2 py-1 font-pixel text-[8px] tracking-widest text-[var(--foreground-muted)]">
            {time.formatted}
          </span>
        )}
      </div>

      <div className="absolute right-2 top-2 flex items-center gap-2">
        <span className="pointer-events-none bg-[var(--surface)]/90 px-2 py-1 font-pixel text-[8px] tracking-widest text-[var(--primary)]">
          TURN {turn}
        </span>
        {children}
      </div>
    </div>
  );
}

/**
 * How long the stream may go without a new character before the turn reads
 * as "still working" again. Client-side presentation only — tune by play.
 */
export const STREAM_IDLE_MS = 600;

/**
 * The resolution the action-bar dock shows, with the resist cost priced
 * beside it. The price rides only when the roll carries a `resistable`
 * consequence (#578) — the server always sets `stressCosts`, so without the
 * gate a clean success would price a harm that never landed.
 */
function rollOf(
  frame: GameFrame,
  beats: GameFrame[] | undefined
): { resolution: FrameResolution; resistCost: FrameStressCosts["resist"] | undefined } | null {
  const source = beats
    ? [...beats].reverse().find((b) => b.beatKind === "outcome" && b.resolution)
    : frame;
  const resolution = source?.resolution;
  if (!resolution) return null;
  return {
    resolution,
    resistCost: resolution.resistable ? source.stressCosts?.resist : undefined,
  };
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

export function FrameSurface({
  frame,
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
  readOnly = false,
  turnNav,
  beats,
  beatChoices,
  focusedBeat,
  decision,
  className,
}: FrameSurfaceProps) {
  const hasBeats = !!beats && beats.length > 0;
  // A decision only docks on the live turn — a past frame keeps its banner.
  const showDecision = !readOnly && decision !== undefined && decision !== null;
  // Streaming replaces the settled narration only once VISIBLE prose
  // arrives — whitespace-only deltas must not swap the panel to a bare
  // cursor.
  const streaming = (streamingText ?? "").trim().length > 0;
  // One reveal across both phases of a beat: it starts on the first safe
  // streamed character and carries straight on into the settled frame,
  // which holds the same prose. Streamed text is always this turn's new
  // beat, so it animates even when the settled view would be instant.
  // The beat reel draws its own prose, so with beats there is nothing to
  // type out here and the bands must not wait on a hidden reveal.
  const tw = useProgressiveReveal(
    streaming ? (streamingText ?? "") : frame.narration,
    4,
    !hasBeats && (streaming || !instantNarration)
  );
  // Pips show for the whole turn, not only before the first prose: once
  // the stream goes quiet (the GM is in a tool step between beats) they
  // come back, and they stay away only while prose is visibly arriving.
  const streamIdle = useStreamIdle(streamingText ?? "", streaming);
  const proseArriving = streaming && (!streamIdle || !tw.done);
  const disabled = busy || controlsDisabled;
  // The roll to dock: the latest outcome beat's when the turn has beats,
  // else the frame's own. Hidden while the turn streams.
  const roll = streaming ? null : rollOf(frame, hasBeats ? beats : undefined);
  // While a decision is open the narration must stay readable (scrollable,
  // focusable), so the play column is not inert — only its state-changing
  // controls lock.
  const locked = disabled || showDecision;
  const bandsLocked = locked || readOnly;

  React.useEffect(() => {
    if (!turnNav || disabled || showDecision) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (
        el instanceof HTMLElement &&
        (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft" && turnNav.canPrev) {
        e.preventDefault();
        turnNav.onPrev();
      } else if (e.key === "ArrowRight" && turnNav.canNext) {
        e.preventDefault();
        turnNav.onNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [turnNav, disabled, showDecision]);

  // Past frames render their bands inert — selections are no-ops.
  const handleTargetEnemy = readOnly ? undefined : onTargetEnemy;
  const handleDialogueResponse = readOnly ? undefined : onSelectDialogueResponse;
  const handleShopItem = readOnly ? undefined : onSelectShopItem;
  const handleRestOption = readOnly ? undefined : onSelectRestOption;

  const showBands = !streaming && tw.done;
  const hasViewport = frame.image.status !== "none";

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
    !readOnly &&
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

  const playerEcho = pendingPlayerLine?.trim() ? (
    <p className="break-words whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--foreground-muted)] opacity-70 [overflow-wrap:anywhere]">
      {"> "}
      {pendingPlayerLine.trim()}
    </p>
  ) : null;

  const turnControls = turnNav ? (
    <div className="flex items-center gap-1 font-pixel text-[8px] tracking-widest">
      <button
        type="button"
        aria-label="Previous turn"
        disabled={locked || !turnNav.canPrev}
        onClick={turnNav.onPrev}
        className="border-pixel border-[var(--primary)] bg-[var(--surface)] px-1.5 py-1 text-[var(--primary)] disabled:opacity-30"
      >
        ◀
      </button>
      <span className="px-1 text-[var(--foreground-muted)]">
        TURN {turnNav.current} / {turnNav.total}
      </span>
      <button
        type="button"
        aria-label="Next turn"
        disabled={locked || !turnNav.canNext}
        onClick={turnNav.onNext}
        className="border-pixel border-[var(--primary)] bg-[var(--surface)] px-1.5 py-1 text-[var(--primary)] disabled:opacity-30"
      >
        ▶
      </button>
    </div>
  ) : null;

  return (
    <div
      className={`grid h-full min-h-0 w-full grid-cols-1 grid-rows-[minmax(280px,1fr)_auto_auto] gap-2 overflow-y-auto bg-[var(--background)] p-2 md:grid-cols-[minmax(0,1fr)_230px] md:grid-rows-[minmax(0,1fr)_auto] md:overflow-hidden ${className ?? ""}`}
    >
      {/* Main play column. On narrow/short screens it keeps the first row,
          followed immediately by the action bar; status panels reflow below
          both so they cannot squeeze narration into an unreadable strip. */}
      <div className="flex min-w-0 flex-col gap-2 md:min-h-0">
        <SceneViewport
          key={`${frame.id}:${frame.image.status}:${frame.image.url ?? ""}`}
          image={frame.image}
          location={frame.location}
          time={frame.time}
          turn={frame.turn}
        >
          {turnControls}
        </SceneViewport>

        {/* Combat tableau stays pinned — targeting must not scroll away. */}
        {showBands && frame.sceneType === "combat" && frame.combat && (
          <div className="flex-shrink-0">
            <CombatBand
              combat={frame.combat}
              targetId={targetEnemyId}
              onTarget={handleTargetEnemy}
              disabled={bandsLocked}
            />
          </div>
        )}

        {/* Floor of roughly three lines — prose is what the player is
              actually reading, so it is not squeezed out by art. */}
        <Frame variant="default" fillContent className="min-h-[124px] flex-1">
          {/* Focusable so the keyboard can scroll it — including while a
              decision is open and the player rereads the beats. */}
          <div
            role="region"
            aria-label="Narration"
            tabIndex={0}
            className="flex h-full flex-col gap-3 overflow-x-hidden overflow-y-auto font-mono"
            onClick={tw.skip}
          >
            {/* With no art there is no viewport to carry the location,
                  time and turn controls — they move in here rather than
                  disappearing with it. */}
            {!hasViewport && (
              <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--foreground-muted)]/30 pb-2">
                <span className="min-w-0 break-words font-pixel text-[9px] uppercase tracking-widest text-[var(--foreground)] [overflow-wrap:anywhere]">
                  {frame.location ?? "Unknown"}
                  <span className="ml-2 text-[var(--primary)]">TURN {frame.turn}</span>
                </span>
                <span className="flex items-center gap-2">
                  {frame.time && (
                    <span className="font-pixel text-[8px] tracking-widest text-[var(--foreground-muted)]">
                      {frame.time.formatted}
                    </span>
                  )}
                  {turnControls}
                </span>
              </div>
            )}

            {hasBeats ? (
              <>
                {streaming && playerEcho}
                <BeatReel
                  beats={beats}
                  streamingText={streaming ? streamingText : undefined}
                  choices={beatChoices}
                  focusedIndex={focusedBeat}
                />
                {!streaming && playerEcho}
              </>
            ) : null}

            {hasBeats ? null : streaming ? (
              <>
                {playerEcho}
                <p className="break-words whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--foreground)] [overflow-wrap:anywhere]">
                  {tw.visible}
                  <span className="animate-pulse">▌</span>
                </p>
              </>
            ) : (
              <>
                <p className="break-words whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--foreground)] [overflow-wrap:anywhere]">
                  {tw.visible}
                  {!tw.done && <span className="animate-pulse">▌</span>}
                </p>
                {playerEcho}
              </>
            )}

            {showBands && frame.hints.length > 0 && (
              <ul className="text-[12px] text-[var(--info)]">
                {frame.hints.map((h) => (
                  <li key={h}>· {h}</li>
                ))}
              </ul>
            )}

            {showBands && frame.sceneType === "dialogue" && frame.dialogue && (
              <DialogueBand
                dialogue={frame.dialogue}
                selectedId={selectedChoiceId}
                onRespond={handleDialogueResponse}
                disabled={bandsLocked}
              />
            )}
            {showBands && frame.sceneType === "shop" && frame.shop && (
              <ShopBand
                shop={frame.shop}
                selectedId={selectedChoiceId}
                onSelect={handleShopItem}
                disabled={bandsLocked}
              />
            )}
            {showBands && frame.sceneType === "rest" && frame.rest && (
              <RestBand
                rest={frame.rest}
                selectedId={selectedChoiceId}
                onSelect={handleRestOption}
                disabled={bandsLocked}
              />
            )}

            {busy && !proseArriving && <ThinkingIndicator label={busyLabel} />}
          </div>
        </Frame>
      </div>

      {/* Action bar is the second mobile row, ahead of the reflowed status
          panels. At desktop width it spans the play and status columns. */}
      <div className="flex min-w-0 flex-col gap-2 md:col-span-2 md:row-start-2">
        {/* The roll docks here, one fixed-height line above the controls —
            never where the art goes, and never pushing the prose down
            (KJ playtest 2026-11-28). */}
        {roll && (
          <RollStrip
            resolution={roll.resolution}
            resistCost={roll.resistCost}
            animateRoll={!turnNav || !turnNav.canNext}
          />
        )}
        {readOnly ? (
          <div className="flex flex-shrink-0 items-center justify-center border-pixel border-[var(--accent)] bg-[var(--surface)] p-3 font-pixel text-[10px] tracking-widest text-[var(--accent)]">
            VIEWING TURN {frame.turn} — ▶ TO RETURN
          </div>
        ) : showDecision ? (
          decision
        ) : (
          <ParserInput
            key={frame.id}
            actions={actions}
            allowFreeText={frame.allowFreeText}
            onSubmit={onSubmit}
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

      {/* Party/world stay beside play at the supported desktop minimum. They
          become one or two full-width rows below the action bar on smaller
          viewports, where the surface itself scrolls. */}
      <aside
        aria-label="Party and world status"
        inert={showDecision}
        className="grid min-h-0 min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 md:col-start-2 md:row-start-1 md:flex md:w-[230px] md:flex-col"
      >
        <PartyPanel
          party={frame.party}
          className="min-h-[180px] min-w-0 md:min-h-0 md:flex-[1.2]"
        />
        <WorldPanel
          clocks={frame.clocks}
          location={frame.location}
          time={frame.time}
          revealedClockIds={frame.revealedClockIds}
          // Visible clocks the docked roll ticked — hidden ticks are not in
          // frame.clocks, so they never reach the panel.
          tickedClockIds={roll?.resolution.clocksTicked
            .filter((t) => !t.hidden)
            .map((t) => t.clockId)}
          // The reveal plays on the live beat only — history paging and
          // read-only past turns show the revealed rows settled.
          animateReveal={!readOnly && focusedBeat === undefined}
          className="min-h-[180px] min-w-0 md:min-h-0 md:flex-1"
        />
      </aside>
    </div>
  );
}
