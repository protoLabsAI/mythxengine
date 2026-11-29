"use client";

/**
 * TurnLog — the play screen's chat log (#1291 M1.2), replacing BeatReel.
 *
 * Renders the typed blocks `toLogBlocks` (./turn-log) builds, one row per
 * block, grouped one `<section>` per turn. Past turns dim to
 * `--foreground-secondary`; the latest reads in `--foreground-primary`.
 *
 * - **Registry.** `TURN_LOG_RENDERERS` maps every block kind to its renderer.
 *   It is a `Record<TurnLogBlockKind, …>`, so a kind added to the union
 *   without a renderer is a compile error. This card draws player, prose,
 *   outcome, consequence and lead; image, decision, dialogue, shop, rest and
 *   combat render nothing yet (later #1291 cards fill them).
 * - **Rows.** Each row is `React.memo`, keyed by `block.key`, so a streaming
 *   delta re-renders only the live streaming row, never a settled one.
 * - **Effects** — the prose reveal, the die tumble — run only on blocks in
 *   `liveKeys` (blocks that arrived while the player watched). History
 *   renders at once and settled.
 * - **Accessibility.** The scroll container is `role="log"` with
 *   `aria-live="polite"`: settled rows are announced as they land. The
 *   streaming row is `aria-hidden`, so the narration is not read token by
 *   token (as BeatReel does); it is announced once, when its block settles.
 *   A revealing prose row carries its full text for assistive tech and hides
 *   the typing half.
 * - **Follow.** `useStickToBottom` keeps the log at the bottom while pinned;
 *   bumping `submitSignal` re-pins and jumps there.
 *
 * Presentational only: the page owns the blocks, the stream and the signal.
 */

import React from "react";
import { ScrollArea } from "@mythxengine/glyphkit";
import { ConsequenceLines } from "./ConsequenceLines";
import { OutcomeCard } from "./OutcomeCard";
import type { TurnLogBlock, TurnLogBlockKind } from "./turn-log";
import { useProgressiveReveal } from "./useProgressiveReveal";
import { useStickToBottom } from "./useStickToBottom";

export interface TurnLogProps {
  /** The log's blocks, from `toLogBlocks`, in order. */
  blocks: TurnLogBlock[];
  /** Prose of the beat still streaming in; renders last in the latest turn. */
  streamingText?: string;
  /**
   * Keys of the blocks that arrived live (this session, while watched). Only
   * these play effects — prose reveal, die tumble. Everything else is history
   * and renders settled.
   */
  liveKeys?: ReadonlySet<string>;
  /** Any number; bumping it (a submit) re-pins the log and jumps to the bottom. */
  submitSignal?: number;
  className?: string;
}

/** What a renderer gets: its block, and whether it arrived live. */
export interface TurnLogRowProps<K extends TurnLogBlockKind = TurnLogBlockKind> {
  block: Extract<TurnLogBlock, { kind: K }>;
  live: boolean;
}

/** One renderer per block kind — a missing kind is a compile error. */
export type TurnLogRegistry = {
  [K in TurnLogBlockKind]: (props: TurnLogRowProps<K>) => React.ReactNode;
};

/** Prose in the log: inherits the group's colour (so past turns dim). */
const LOG_PROSE =
  "break-words whitespace-pre-wrap text-[13px] leading-relaxed [overflow-wrap:anywhere]";

/** The past-turn dim: the secondary foreground, nothing else. */
export const TURN_LOG_PAST = "text-[var(--foreground-secondary)]";
const TURN_LOG_CURRENT = "text-[var(--foreground-primary)]";

function PlayerRow({ block }: TurnLogRowProps<"player">) {
  return (
    <p
      data-log-player
      className="font-pixel text-[length:var(--typo-label)] leading-relaxed text-[var(--primary)]"
    >
      <span aria-hidden="true">&gt; </span>
      {block.text}
    </p>
  );
}

/** A prose row that types itself out — only for prose that arrived live. */
function RevealingProse({ text }: { text: string }) {
  const { visible } = useProgressiveReveal(text);
  return (
    <p className={LOG_PROSE} data-log-prose data-revealing>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">{visible}</span>
    </p>
  );
}

function ProseRow({ block, live }: TurnLogRowProps<"prose">) {
  if (!block.text) return null;
  if (live) return <RevealingProse text={block.text} />;
  return (
    <p className={LOG_PROSE} data-log-prose>
      {block.text}
    </p>
  );
}

function OutcomeRow({ block, live }: TurnLogRowProps<"outcome">) {
  return <OutcomeCard resolution={block.resolution} animateRoll={live} />;
}

function ConsequenceRow({ block }: TurnLogRowProps<"consequence">) {
  return (
    <div className="flex flex-col gap-2">
      <ConsequenceLines
        resolution={{ pushed: block.pushed, clocksTicked: block.clocksTicked }}
        pushBonusDice={block.pushBonusDice}
      />
    </div>
  );
}

function LeadRow({ block }: TurnLogRowProps<"lead">) {
  return (
    <p data-log-lead className="flex gap-2 text-[length:var(--typo-label)] leading-relaxed">
      <span aria-hidden="true" className="text-[var(--info)]">
        ◆
      </span>
      <span>New lead: {block.lead.information}</span>
    </p>
  );
}

const renderNothing = (): React.ReactNode => null;

/**
 * The kind → renderer registry. Looked up at render time, per row, so a
 * renderer can be swapped (or spied on in tests) without touching the log.
 */
export const TURN_LOG_RENDERERS: TurnLogRegistry = {
  player: PlayerRow,
  prose: ProseRow,
  outcome: OutcomeRow,
  consequence: ConsequenceRow,
  lead: LeadRow,
  // Later #1291 cards fill these in.
  image: renderNothing,
  decision: renderNothing,
  dialogue: renderNothing,
  shop: renderNothing,
  rest: renderNothing,
  combat: renderNothing,
};

/** One settled row. Memoised: a streaming delta never re-renders it. */
const TurnLogRow = React.memo(function TurnLogRow({
  block,
  live,
}: {
  block: TurnLogBlock;
  live: boolean;
}) {
  // The union is correlated by `kind`; TS cannot narrow a computed lookup,
  // so the registry entry is widened to the row props it is keyed by.
  const Render = TURN_LOG_RENDERERS[block.kind] as (props: TurnLogRowProps) => React.ReactNode;
  if (Render === renderNothing) return null;
  return (
    <li data-log-kind={block.kind} data-log-key={block.key} className="flex flex-col gap-2">
      <Render block={block} live={live} />
    </li>
  );
});

/** The beat still streaming in: out of the live region, with a cursor. */
function StreamingRow({ text }: { text: string }) {
  const { visible } = useProgressiveReveal(text);
  return (
    <li data-log-kind="streaming" aria-hidden="true" className="flex flex-col gap-2">
      <p className={LOG_PROSE} data-streaming>
        {visible}
        <span className="motion-safe:animate-pulse">▌</span>
      </p>
    </li>
  );
}

interface TurnGroupData {
  turn: number;
  blocks: TurnLogBlock[];
}

/** Consecutive blocks sharing a `turn`, in order. */
function groupByTurn(blocks: readonly TurnLogBlock[]): TurnGroupData[] {
  const groups: TurnGroupData[] = [];
  for (const block of blocks) {
    const current = groups.at(-1);
    if (current && current.turn === block.turn) current.blocks.push(block);
    else groups.push({ turn: block.turn, blocks: [block] });
  }
  return groups;
}

export function TurnLog({
  blocks,
  streamingText,
  liveKeys,
  submitSignal,
  className,
}: TurnLogProps) {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  useStickToBottom({ scrollRef, contentRef, signal: submitSignal });

  const groups = React.useMemo(() => groupByTurn(blocks), [blocks]);
  const streaming = streamingText !== undefined && streamingText.length > 0;
  // The stream belongs to the latest turn; with no turn yet it opens one.
  const rendered = groups.length > 0 || !streaming ? groups : [{ turn: 0, blocks: [] }];

  return (
    <ScrollArea
      ref={scrollRef}
      variant="pixel"
      role="log"
      aria-live="polite"
      aria-label="Story so far"
      tabIndex={0}
      className={`min-h-0 font-mono ${className ?? ""}`}
    >
      <div ref={contentRef} className="flex flex-col gap-4">
        {rendered.map((group, i) => {
          const past = i < rendered.length - 1;
          return (
            <section
              key={group.turn}
              data-turn={group.turn}
              data-past={past ? "true" : "false"}
              className={past ? TURN_LOG_PAST : TURN_LOG_CURRENT}
            >
              <ol className="flex flex-col gap-2">
                {group.blocks.map((block) => (
                  <TurnLogRow
                    key={block.key}
                    block={block}
                    live={liveKeys?.has(block.key) ?? false}
                  />
                ))}
                {!past && streaming && <StreamingRow text={streamingText} />}
              </ol>
            </section>
          );
        })}
      </div>
    </ScrollArea>
  );
}
