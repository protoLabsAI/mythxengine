"use client";

/**
 * CrawlerFrame — layout A comp, revived for the February-vision
 * restoration (handoffs/036-feb-vision-restoration.md).
 *
 * Layout A was comped and passed over on 2026-06-10 in favour of C
 * (Terminal) on 4:3 grounds. C is the most transcript-like of the three
 * and its scene art is a 266×150 inset; A is the composed game screen
 * the Feb vision and V2's GameLoopView both describe. This comp exists
 * to settle open call C1 — does A hold at 1024×768, and does it
 * degrade to 800×600 — with real GameFrame fixtures rather than argument.
 *
 *   ┌─ scene viewport (the hero) ──────────────┐ ┌ party ┐
 *   │  location · time · turn nav overlaid     │ │       │
 *   ├─ combat tableau (pinned, combat only) ───┤ ├───────┤
 *   ├─ narration + resolution + scene band ────┤ │ world │
 *   ├──────────────────────────────────────────┴─┴───────┤
 *   │ action bar — full width                            │
 *
 * Deliberate differences from TerminalFrame, each with a reason:
 *
 * - **The image is a viewport, not an inset.** It takes the top ~55% of
 *   the left column and `object-fit: cover`s, so it fills whatever the
 *   window gives it instead of being letterboxed at a fixed 266×150.
 * - **Location, time and turn nav overlay the art** rather than eating
 *   panel chrome. At 800×600 that reclaimed chrome is the whole margin.
 * - **The combat band is pinned under the viewport**, outside the
 *   narration scroll — targeting has to stay reachable while you read.
 *   Dialogue/shop/rest bands follow their prose inside the scroll,
 *   because those choices only make sense after the line lands.
 * - **The action bar spans both columns.** Full width buys the free-text
 *   field room at the degrade size.
 * - **No image → no viewport.** `image.status === "none"` collapses the
 *   slot and narration takes the height, so a pack with no art (or a
 *   failed generation) degrades to something close to Terminal rather
 *   than to a hole in the screen.
 *
 * Prop contract is deliberately identical to TerminalFrameProps so a
 * promotion is a drop-in swap at the page.
 */

import React from "react";
import { Frame, useTypewriter } from "@mythxengine/glyphkit";
import type { GameFrame } from "@mythxengine/types";
import type { TerminalFrameProps } from "../../../apps/web/src/components/frame";
import {
  CombatBand,
  DialogueBand,
  OutcomeCard,
  ParserInput,
  PartyPanel,
  RestBand,
  ShopBand,
  WorldPanel,
} from "../../../apps/web/src/components/frame";

export type CrawlerFrameProps = TerminalFrameProps;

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
  if (image.status === "none") return null;

  return (
    // The viewport is the slot that yields when the window gets short:
    // it has a floor so it never becomes a sliver, but narration's floor
    // is what wins first. At 800×600 with combat's pinned band, letting
    // the art take what it wants crushed the prose to a single line.
    <div className="relative min-h-[140px] flex-[1.35] border-pixel border-[var(--primary)] bg-[var(--surface)]">
      {image.status === "ready" && image.url ? (
        <img
          src={image.url}
          alt={image.caption ?? location ?? "Scene"}
          className="h-full w-full object-cover"
          style={{ imageRendering: "pixelated" }}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <span className="animate-pulse font-pixel text-[10px] tracking-widest text-[var(--accent)]">
            ◆ CONJURING ◆
          </span>
        </div>
      )}

      {/* Overlays sit on the art so the panels keep their height. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2">
        <span className="bg-[var(--surface)]/90 px-2 py-1 font-pixel text-[9px] uppercase tracking-widest text-[var(--foreground)]">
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

export function CrawlerFrame({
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
}: CrawlerFrameProps) {
  const tw = useTypewriter(frame.narration, 4, !instantNarration);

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

  const streaming = (streamingText ?? "").trim().length > 0;
  const handleTargetEnemy = readOnly ? undefined : onTargetEnemy;
  const handleDialogueResponse = readOnly ? undefined : onSelectDialogueResponse;
  const handleShopItem = readOnly ? undefined : onSelectShopItem;
  const handleRestOption = readOnly ? undefined : onSelectRestOption;

  const showBands = !streaming && tw.done;

  const playerEcho = pendingPlayerLine?.trim() ? (
    <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--foreground-muted)] opacity-70">
      {"> "}
      {pendingPlayerLine.trim()}
    </p>
  ) : null;

  return (
    <div
      className={`flex h-full w-full flex-col gap-2 bg-[var(--background)] p-2 ${className ?? ""}`}
    >
      <div className="flex min-h-0 flex-1 gap-2">
        {/* Left column: scene viewport over the narration panel. */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
          <SceneViewport
            image={frame.image}
            location={frame.location}
            time={frame.time}
            turn={frame.turn}
          >
            {turnNav && (
              <div className="flex items-center gap-1 font-pixel text-[8px] tracking-widest">
                <button
                  type="button"
                  aria-label="Previous turn"
                  disabled={!turnNav.canPrev}
                  onClick={turnNav.onPrev}
                  className="border-pixel border-[var(--primary)] bg-[var(--surface)] px-1.5 py-1 text-[var(--primary)] disabled:opacity-30"
                >
                  ◀
                </button>
                <button
                  type="button"
                  aria-label="Next turn"
                  disabled={!turnNav.canNext}
                  onClick={turnNav.onNext}
                  className="border-pixel border-[var(--primary)] bg-[var(--surface)] px-1.5 py-1 text-[var(--primary)] disabled:opacity-30"
                >
                  ▶
                </button>
              </div>
            )}
          </SceneViewport>

          {/* Combat tableau stays pinned — targeting must not scroll away. */}
          {showBands && frame.sceneType === "combat" && frame.combat && (
            <div className="flex-shrink-0">
              <CombatBand
                combat={frame.combat}
                targetId={targetEnemyId}
                onTarget={handleTargetEnemy}
              />
            </div>
          )}

          {/* Floor of roughly three lines — prose is the thing the player
              is actually reading, so it does not get squeezed out by art. */}
          <Frame variant="default" fillContent className="min-h-[124px] flex-1">
            <div className="flex h-full flex-col gap-3 overflow-y-auto font-mono" onClick={tw.skip}>
              {!streaming && frame.resolution && <OutcomeCard resolution={frame.resolution} />}

              {streaming ? (
                <>
                  {playerEcho}
                  <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--foreground)]">
                    {streamingText}
                    <span className="animate-pulse">▌</span>
                  </p>
                </>
              ) : (
                <>
                  <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--foreground)]">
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
                />
              )}
              {showBands && frame.sceneType === "shop" && frame.shop && (
                <ShopBand
                  shop={frame.shop}
                  selectedId={selectedChoiceId}
                  onSelect={handleShopItem}
                />
              )}
              {showBands && frame.sceneType === "rest" && frame.rest && (
                <RestBand
                  rest={frame.rest}
                  selectedId={selectedChoiceId}
                  onSelect={handleRestOption}
                />
              )}

              {busy && !streaming && (
                <div className="mt-auto animate-pulse font-pixel text-[9px] tracking-widest text-[var(--accent)]">
                  ◆ THE GM CONSIDERS YOUR MOVE ◆
                </div>
              )}
            </div>
          </Frame>
        </div>

        {/* Right column: party over world. */}
        <div className="flex w-[230px] flex-shrink-0 flex-col gap-2">
          <PartyPanel party={frame.party} className="min-h-0 flex-[1.2]" />
          <WorldPanel
            clocks={frame.clocks}
            location={frame.location}
            time={frame.time}
            className="min-h-0 flex-1"
          />
        </div>
      </div>

      {/* Action bar spans both columns. */}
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
  );
}
