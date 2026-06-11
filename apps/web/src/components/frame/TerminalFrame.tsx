"use client";

/**
 * TerminalFrame — the frame loop's play surface (chosen direction C,
 * docs/frame-loop-design.md). Renders one GameFrame as a composed
 * retro screen:
 *
 *   ┌─ terminal panel (narration + inset scene art + scene band) ─┐ ┌ party ┐
 *   │                                                             │ ├───────┤
 *   ├─ parser input (verbs + free text, same width) ──────────────┤ └ world ┘
 *
 * Flat pixel borders, no glow. Right column splits its height 50/50
 * between PartyPanel and WorldPanel. Scene bands (combat / dialogue /
 * shop / rest) appear after the narration typewriter completes; click
 * the narration to skip. The component is presentational — the page
 * owns frame fetching, turn submission, and selection state.
 */

import React from "react";
import { Frame } from "@mythxengine/glyphkit";
import type { GameFrame } from "@mythxengine/types";
import { CombatBand } from "./bands/CombatBand";
import { DialogueBand } from "./bands/DialogueBand";
import { RestBand } from "./bands/RestBand";
import { ShopBand } from "./bands/ShopBand";
import { OutcomeCard } from "./OutcomeCard";
import { ParserInput, type ParserSubmission } from "./ParserInput";
import { PartyPanel } from "./PartyPanel";
import { useTypewriter } from "./useTypewriter";
import { WorldPanel } from "./WorldPanel";

/**
 * Turn-history navigation state — page-owned, rendered as a compact
 * `◀ TURN N / M ▶` strip above the input. ArrowLeft/ArrowRight drive
 * onPrev/onNext when the text input is NOT focused.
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

export interface TerminalFrameProps {
  frame: GameFrame;
  /** Target/selection state is page-owned so it can ride on the next turn submission. */
  targetEnemyId?: string | null;
  selectedChoiceId?: string | null;
  onTargetEnemy?: (enemyId: string) => void;
  onSelectDialogueResponse?: (responseId: string) => void;
  onSelectShopItem?: (itemId: string) => void;
  onSelectRestOption?: (optionId: string) => void;
  onSubmit?: (submission: ParserSubmission) => void;
  /** Disables input while a turn is resolving. */
  busy?: boolean;
  /**
   * Live narration streamed from the in-flight turn. When non-empty it
   * renders in place of the current frame's typewriter narration (the
   * GM-thinking pulse shows only until the first delta arrives).
   */
  streamingText?: string;
  /**
   * Echo of the player's submitted action — rendered as a dim
   * "> {text}" line in the terminal panel while the turn resolves.
   */
  pendingPlayerLine?: string | null;
  /**
   * Reveal the narration instantly instead of typing it out — set when
   * the player already read the text while it streamed.
   */
  instantNarration?: boolean;
  /**
   * Render the frame as a read-only past turn: parser input is replaced
   * by a "VIEWING TURN N" banner and band selection callbacks are
   * dropped (the player must return to the present to act).
   */
  readOnly?: boolean;
  /** Turn-history navigation — omit to hide the nav strip. */
  turnNav?: FrameTurnNav;
  className?: string;
}

function SceneInset({ image, location }: { image: GameFrame["image"]; location: string | null }) {
  if (image.status === "none") return null;
  if (image.status === "ready" && image.url) {
    return (
      <img
        src={image.url}
        alt={image.caption ?? location ?? "Scene"}
        className="mb-2 ml-3 h-[150px] border-pixel border-[var(--primary)]"
        style={{ imageRendering: "pixelated", float: "right" }}
      />
    );
  }
  return (
    <div
      className="mb-2 ml-3 flex h-[150px] w-[266px] items-center justify-center border-pixel border-[var(--primary)] bg-[var(--surface)]"
      style={{ float: "right" }}
    >
      <span className="animate-pulse font-pixel text-[8px] tracking-widest text-[var(--accent)]">
        ◆ CONJURING ◆
      </span>
    </div>
  );
}

export function TerminalFrame({
  frame,
  targetEnemyId,
  selectedChoiceId,
  onTargetEnemy,
  onSelectDialogueResponse,
  onSelectShopItem,
  onSelectRestOption,
  onSubmit,
  busy = false,
  streamingText,
  pendingPlayerLine,
  instantNarration = false,
  readOnly = false,
  turnNav,
  className,
}: TerminalFrameProps) {
  const tw = useTypewriter(frame.narration, 4, !instantNarration);

  // ArrowLeft/ArrowRight page through turn history — only when the
  // player isn't typing (text input focused → keys belong to the input).
  React.useEffect(() => {
    if (!turnNav) return;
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
  }, [turnNav]);
  // Streaming replaces the typewriter only once VISIBLE prose arrives —
  // whitespace-only deltas must not swap the panel to a bare cursor.
  const streaming = (streamingText ?? "").trim().length > 0;
  // Past frames render their bands inert — selections are no-ops.
  const handleTargetEnemy = readOnly ? undefined : onTargetEnemy;
  const handleDialogueResponse = readOnly ? undefined : onSelectDialogueResponse;
  const handleShopItem = readOnly ? undefined : onSelectShopItem;
  const handleRestOption = readOnly ? undefined : onSelectRestOption;
  const playerEcho = pendingPlayerLine?.trim() ? (
    <p
      className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--foreground-muted)] opacity-70"
      style={{ clear: "both" }}
    >
      {"> "}
      {pendingPlayerLine.trim()}
    </p>
  ) : null;

  return (
    <div className={`flex h-full w-full gap-2 bg-[var(--background)] p-2 ${className ?? ""}`}>
      {/* Left column: terminal panel + parser input, same width */}
      <div className="flex min-w-0 flex-[2.6] flex-col gap-2">
        <Frame
          variant="default"
          title={frame.location ?? "Unknown"}
          fillContent
          className="min-h-0 flex-1"
        >
          <div className="flex h-full flex-col gap-3 overflow-y-auto font-mono" onClick={tw.skip}>
            {!streaming && frame.resolution && (
              <div style={{ clear: "both" }}>
                <OutcomeCard resolution={frame.resolution} />
              </div>
            )}
            <div>
              <SceneInset image={frame.image} location={frame.location} />
              {streaming ? (
                <>
                  {playerEcho}
                  <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--foreground)]">
                    <span className="text-[var(--primary)]">TURN {frame.turn + 1} ▸ </span>
                    {streamingText}
                    <span className="animate-pulse">▌</span>
                  </p>
                </>
              ) : (
                <>
                  <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--foreground)]">
                    <span className="text-[var(--primary)]">TURN {frame.turn} ▸ </span>
                    {tw.visible}
                    {!tw.done && <span className="animate-pulse">▌</span>}
                  </p>
                  {playerEcho}
                </>
              )}
            </div>
            {!streaming && tw.done && frame.hints.length > 0 && (
              <ul className="text-[12px] text-[var(--info)]">
                {frame.hints.map((h) => (
                  <li key={h}>· {h}</li>
                ))}
              </ul>
            )}
            {!streaming && tw.done && frame.sceneType === "combat" && frame.combat && (
              <div style={{ clear: "both" }}>
                <CombatBand
                  combat={frame.combat}
                  targetId={targetEnemyId}
                  onTarget={handleTargetEnemy}
                />
              </div>
            )}
            {!streaming && tw.done && frame.sceneType === "dialogue" && frame.dialogue && (
              <div style={{ clear: "both" }}>
                <DialogueBand
                  dialogue={frame.dialogue}
                  selectedId={selectedChoiceId}
                  onRespond={handleDialogueResponse}
                />
              </div>
            )}
            {!streaming && tw.done && frame.sceneType === "shop" && frame.shop && (
              <div style={{ clear: "both" }}>
                <ShopBand
                  shop={frame.shop}
                  selectedId={selectedChoiceId}
                  onSelect={handleShopItem}
                />
              </div>
            )}
            {!streaming && tw.done && frame.sceneType === "rest" && frame.rest && (
              <div style={{ clear: "both" }}>
                <RestBand
                  rest={frame.rest}
                  selectedId={selectedChoiceId}
                  onSelect={handleRestOption}
                />
              </div>
            )}
            {busy && !streaming && (
              <div
                className="mt-auto animate-pulse font-pixel text-[9px] tracking-widest text-[var(--accent)]"
                style={{ clear: "both" }}
              >
                ◆ THE GM CONSIDERS YOUR MOVE ◆
              </div>
            )}
          </div>
        </Frame>

        {turnNav && (
          <div className="flex flex-shrink-0 items-center justify-center gap-3 font-pixel text-[9px] tracking-widest text-[var(--foreground-muted)]">
            <button
              type="button"
              aria-label="Previous turn"
              disabled={!turnNav.canPrev}
              onClick={turnNav.onPrev}
              className="border-pixel border-[var(--primary)] bg-[var(--surface)] px-2 py-1 text-[var(--primary)] disabled:opacity-30"
            >
              ◀
            </button>
            <span>
              TURN {turnNav.current} / {turnNav.total}
            </span>
            <button
              type="button"
              aria-label="Next turn"
              disabled={!turnNav.canNext}
              onClick={turnNav.onNext}
              className="border-pixel border-[var(--primary)] bg-[var(--surface)] px-2 py-1 text-[var(--primary)] disabled:opacity-30"
            >
              ▶
            </button>
          </div>
        )}

        {readOnly ? (
          <div className="flex flex-shrink-0 items-center justify-center border-pixel border-[var(--accent)] bg-[var(--surface)] p-3 font-pixel text-[10px] tracking-widest text-[var(--accent)]">
            VIEWING TURN {frame.turn} — ▶ TO RETURN
          </div>
        ) : (
          <ParserInput
            actions={frame.actions}
            allowFreeText={frame.allowFreeText}
            onSubmit={onSubmit}
            disabled={busy}
            placeholder={
              frame.sceneType === "combat" && !targetEnemyId
                ? "pick a target, or describe your move…"
                : "what do you do?"
            }
          />
        )}
      </div>

      {/* Right column: party and world split the full height evenly */}
      <div className="flex w-[250px] flex-shrink-0 flex-col gap-2">
        <PartyPanel party={frame.party} className="min-h-0 flex-1" />
        <WorldPanel
          clocks={frame.clocks}
          location={frame.location}
          time={frame.time}
          className="min-h-0 flex-1"
        />
      </div>
    </div>
  );
}
