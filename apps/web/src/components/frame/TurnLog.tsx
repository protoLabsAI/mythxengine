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
 *   without a renderer is a compile error. It draws player, prose, outcome,
 *   consequence, lead, decision, image, dialogue, shop, rest and combat.
 * - **Scene cards** (#1291 M2.2) — dialogue, shop and rest — are the frame
 *   bands (./bands) drawn in the log, after the turn's prose and before its
 *   decision. No label over them. Only the newest turn's card answers: its
 *   buttons call the `cards` callbacks, and lock while `cards.locked`. Every
 *   older card is read-only — its buttons disabled, its line already typed.
 * - **Combat** (#1291 M2.3) is a read-only card of the turn's combat state —
 *   the round, who is acting, each enemy's HP and what it lost or regained
 *   since the previous combat card — after the prose, before the decision.
 *   It has no buttons in any turn: targeting is pinned above the input
 *   (FrameSurface), not in the log.
 * - **Images** (#1291 M3.3) are a picture card: a fixed 4:3 box, at most
 *   280px wide, in a GlyphKit Card's pixel border. Pending holds the box
 *   with a quiet placeholder (its pulse is motion-safe only); ready fills it
 *   cover-cropped, alt = the picture's subject. No caption, no label. An
 *   image with no art (`none`, or art that fails to load) draws nothing — a
 *   failed image is never an error.
 * - **Decisions** (#1291 M2.1a) are answered inline, as protoagent's
 *   HitlDisplay does: only the block with `live: true` is answerable. It
 *   renders the DecisionPanel (stakes confirm, push, resist, bargain) with
 *   its focus trap, its initial focus and its inert Escape, and scrolls
 *   itself into view on mount. A live block the log can't answer (no
 *   `onDecide`) and that has no answer yet reads "Waiting on your call…".
 *   Every other decision is one settled line (BeatReel's `decisionLine`):
 *   no buttons, nothing focusable. A taken push
 *   draws no line — the consequence row's push line already says it.
 * - **Speakers.** The player line, the roll card and the decision carry a
 *   speaker gutter: the actor's 24px portrait (initials when it has none)
 *   left of the row, and the actor's name once at the top. The actor is the
 *   frame's player character, `resolution.actorId`, or `awaiting.actorId`,
 *   looked up in `party` — so an ally's roll and call read as the ally's. An
 *   unknown or missing actor draws the row bare: no gutter, no stand-in
 *   name. No "YOU"/"ALLY" label; the portrait is decorative and the name is
 *   the accessible text. Prose rows have no speaker.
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
import { Card, ScrollArea, StakesChips, useReducedMotion } from "@mythxengine/glyphkit";
import type {
  CharacterSnapshot,
  FrameAwaiting,
  FrameStressCosts,
  OutcomeTier,
} from "@mythxengine/types";
import { FramePortrait } from "./InitialsAvatar";
import { decisionLine, type BeatDecisionChoice } from "./BeatReel";
import { ConsequenceLines } from "./ConsequenceLines";
import { DecisionPanel } from "./DecisionPanel";
import { OutcomeCard } from "./OutcomeCard";
import { CombatRoundCard } from "./bands/CombatBand";
import { DialogueBand } from "./bands/DialogueBand";
import { RestBand } from "./bands/RestBand";
import { ShopBand } from "./bands/ShopBand";
import { ThinkingIndicator } from "./ThinkingIndicator";
import type { TurnLogBlock, TurnLogBlockKind } from "./turn-log";
import { useProgressiveReveal } from "./useProgressiveReveal";
import { useStickToBottom } from "./useStickToBottom";

export interface TurnLogProps {
  /** The log's blocks, from `toLogBlocks`, in order. */
  blocks: TurnLogBlock[];
  /** Prose of the beat still streaming in; renders last in the latest turn. */
  streamingText?: string;
  /**
   * The GM is working on the turn and no prose is arriving: the log's last
   * row is the thinking indicator, where the next GM line will land. Inside
   * the log, so toggling it never changes the height of anything outside.
   */
  thinking?: { label?: string };
  /**
   * The last turn failed: the log's last row is one plain line, "The GM
   * lost the thread. [Try again]", where the thinking indicator sits. It is
   * the player's way forward from every failed turn. Ignored while `thinking`.
   */
  failure?: TurnLogFailure;
  /**
   * Keys of the blocks that arrived live (this session, while watched). Only
   * these play effects — prose reveal, die tumble. Everything else is history
   * and renders settled.
   */
  liveKeys?: ReadonlySet<string>;
  /** Any number; bumping it (a submit) re-pins the log and jumps to the bottom. */
  submitSignal?: number;
  /**
   * Answers the live decision block. Without it the live block is not
   * answerable: unanswered, it renders a neutral waiting line (the page
   * withholds it while recovering a turn); answered, its settled line.
   */
  onDecide?: (decisionId: string, choice: BeatDecisionChoice) => void;
  /** What the live decision panel needs besides its block. */
  decision?: TurnLogDecisionState;
  /**
   * The player's answer per `decisionId`, for the settled lines. A push needs
   * none: a later pushed outcome in its turn says it was taken.
   */
  choices?: Readonly<Record<string, BeatDecisionChoice>>;
  /** The newest turn's dialogue / shop / rest card: its selection and callbacks. */
  cards?: TurnLogCardState;
  /**
   * The party (frame.party), for each speaker row's portrait and name.
   * Defaults to `decision.party`.
   */
  party?: readonly CharacterSnapshot[];
  className?: string;
}

/**
 * The failed-turn line. `message` replaces the default "The GM lost the
 * thread." with what went wrong, in plain player wording; `homeHref` marks a
 * failure no retry can fix (the game is gone or another player's), so the
 * line links home instead of offering Try again. `retrying` disables the
 * retry while it runs.
 */
export interface TurnLogFailure {
  onRetry: () => void;
  retrying?: boolean;
  message?: string;
  homeHref?: string;
}

/** What the newest turn's scene card answers with (FrameSurface's band callbacks). */
export interface TurnLogCardState {
  /** The selected response / item / option. */
  selectedId?: string | null;
  onDialogueResponse?: (responseId: string) => void;
  onShopItem?: (itemId: string) => void;
  onRestOption?: (optionId: string) => void;
  /** The card's buttons disable (a turn in flight, a decision open), the card stays. */
  locked?: boolean;
}

/** The live decision panel's inputs that the block itself does not carry. */
export interface TurnLogDecisionState {
  /** The party (frame.party); the panel's actor is the entry matching `awaiting.actorId`. */
  party: readonly CharacterSnapshot[];
  /** The answer is in flight: the buttons disable, the panel stays. */
  submitting?: boolean;
  /** The answer failed: shown in the panel, focus returns to commit. */
  error?: string;
  /** The tier the roll stands at (frame.resolution.tier), for the push line. */
  currentTier?: OutcomeTier;
  /** The world's fresh stress tracker (frame.stressCosts.newTracker). */
  newTracker?: FrameStressCosts["newTracker"];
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

const SpeakerContext = React.createContext<readonly CharacterSnapshot[]>([]);

/** The party member `actorId` names, or `undefined` when it is missing or unknown. */
function useSpeaker(actorId: string | undefined): CharacterSnapshot | undefined {
  const party = React.useContext(SpeakerContext);
  return actorId ? party.find((c) => c.id === actorId) : undefined;
}

/**
 * A speaker row: the actor's portrait in a 24px gutter, their name once on
 * top, the row beneath. With no known actor, the row alone.
 */
function SpeakerRow({
  actor,
  children,
}: {
  actor: CharacterSnapshot | undefined;
  children: React.ReactNode;
}) {
  if (!actor) return <>{children}</>;
  return (
    <div data-log-speaker={actor.id} className="flex items-start gap-2">
      <span aria-hidden="true" data-log-portrait className="flex-shrink-0">
        <FramePortrait url={actor.portraitUrl} name={actor.name} size={24} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span
          data-log-speaker-name
          className="font-pixel text-[length:var(--typo-label)] leading-none text-[var(--foreground-secondary)]"
        >
          {actor.name}
        </span>
        {children}
      </div>
    </div>
  );
}

function PlayerRow({ block }: TurnLogRowProps<"player">) {
  const actor = useSpeaker(block.actorId);
  return (
    <SpeakerRow actor={actor}>
      <PlayerLine text={block.text} />
    </SpeakerRow>
  );
}

function PlayerLine({ text }: { text: string }) {
  return (
    <p
      data-log-player
      className="font-pixel text-[length:var(--typo-label)] leading-relaxed text-[var(--primary)]"
    >
      <span aria-hidden="true">&gt; </span>
      {text}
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
  const actor = useSpeaker(block.resolution.actorId);
  return (
    <SpeakerRow actor={actor}>
      <OutcomeCard resolution={block.resolution} animateRoll={live} />
    </SpeakerRow>
  );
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

/** How a settled decision reads: the player's answer, or nothing (a taken push). */
interface SettledDecision {
  choice: BeatDecisionChoice | undefined;
  /** A later outcome in the turn carries the push; its push line says it. */
  pushShown: boolean;
}

interface DecisionContextValue {
  onDecide?: (decisionId: string, choice: BeatDecisionChoice) => void;
  state?: TurnLogDecisionState;
  /** Per decision block key. */
  settled: ReadonlyMap<string, SettledDecision>;
}

const DecisionContext = React.createContext<DecisionContextValue>({ settled: new Map() });

/** For each decision block: the answer it got, and whether a later row already shows a push. */
function settleDecisions(
  blocks: readonly TurnLogBlock[],
  choices: Readonly<Record<string, BeatDecisionChoice>> | undefined
): Map<string, SettledDecision> {
  const settled = new Map<string, SettledDecision>();
  blocks.forEach((block, i) => {
    if (block.kind !== "decision") return;
    let pushShown = false;
    if (block.awaiting.kind === "push") {
      for (let j = i + 1; j < blocks.length; j++) {
        const later = blocks[j];
        if (!later || later.turn !== block.turn) break;
        if (later.kind === "outcome" && later.resolution.pushed) pushShown = true;
        if (later.kind === "consequence" && later.pushed) pushShown = true;
      }
    }
    const explicit = choices?.[block.awaiting.decisionId];
    // A settled (not live) push the log shows no push for: the turn moved on
    // without one, so the roll stood. The live block's missing answer stays
    // missing — it is still open.
    const inferred = pushShown
      ? "commit"
      : !block.live && block.awaiting.kind === "push"
        ? "decline"
        : undefined;
    settled.set(block.key, { choice: explicit ?? inferred, pushShown });
  });
  return settled;
}

/** The settled one-liner: no buttons, nothing focusable. */
function SettledDecisionLine({
  awaiting,
  settled,
}: {
  awaiting: FrameAwaiting;
  settled: SettledDecision | undefined;
}) {
  if (settled?.pushShown) return null;
  // A stakes confirm's collapsed form is its stakes line: the attempt and
  // the chips (the stakes beat itself draws no row in the log).
  if (awaiting.kind === "stakes_confirm") {
    return (
      <div
        data-decision-line
        className="flex flex-wrap items-center gap-2 font-pixel text-[length:var(--typo-label)] uppercase tracking-widest text-[var(--foreground-muted)]"
      >
        <span>{awaiting.attempt}</span>
        <StakesChips variant="chips" stakes={awaiting.stakes} />
      </div>
    );
  }
  const line = decisionLine(awaiting, [], settled?.choice);
  if (!line) return null;
  return (
    <p
      data-decision-line
      className="font-pixel text-[length:var(--typo-label)] uppercase tracking-widest text-[var(--foreground-muted)]"
    >
      {line}
    </p>
  );
}

/** The answerable decision: the DecisionPanel, scrolled into view on mount. */
function LiveDecision({
  awaiting,
  actor,
  state,
  onDecide,
}: {
  awaiting: FrameAwaiting;
  actor: CharacterSnapshot;
  state: TurnLogDecisionState | undefined;
  onDecide: (decisionId: string, choice: BeatDecisionChoice) => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const reducedRef = React.useRef(reduced);
  reducedRef.current = reduced;

  // Once per decision: bring the panel into view, without moving the log
  // further than it has to. No smooth scroll under reduced motion.
  React.useEffect(() => {
    ref.current?.scrollIntoView?.({
      block: "nearest",
      behavior: reducedRef.current ? "auto" : "smooth",
    });
  }, [awaiting.decisionId]);

  return (
    <div ref={ref} data-decision-live>
      <DecisionPanel
        awaiting={awaiting}
        actor={actor}
        submitting={state?.submitting}
        error={state?.error}
        currentTier={state?.currentTier}
        newTracker={state?.newTracker}
        onCommit={() => onDecide(awaiting.decisionId, "commit")}
        onDecline={() => onDecide(awaiting.decisionId, "decline")}
      />
    </div>
  );
}

/**
 * An open decision the log can't answer here (the page withholds `onDecide`
 * while recovering a turn): a neutral line, never a settled answer.
 */
function WaitingDecisionLine({ awaiting }: { awaiting: FrameAwaiting }) {
  // A stakes confirm keeps its stakes line in view while it waits: the
  // attempt and the chips, the same as its settled form.
  if (awaiting.kind === "stakes_confirm") {
    return (
      <div
        data-decision-waiting
        className="flex flex-wrap items-center gap-2 font-pixel text-[length:var(--typo-label)] uppercase tracking-widest text-[var(--foreground-muted)]"
      >
        <span>{awaiting.attempt}</span>
        <StakesChips variant="chips" stakes={awaiting.stakes} />
        <span>Waiting on your call…</span>
      </div>
    );
  }
  return (
    <p
      data-decision-waiting
      className="font-pixel text-[length:var(--typo-label)] uppercase tracking-widest text-[var(--foreground-muted)]"
    >
      Waiting on your call…
    </p>
  );
}

function DecisionRow({ block }: TurnLogRowProps<"decision">) {
  const { onDecide, state, settled } = React.useContext(DecisionContext);
  const actor = state?.party.find((c) => c.id === block.awaiting.actorId);
  const speaker = useSpeaker(block.awaiting.actorId);
  const answer = settled.get(block.key);
  if (block.live && onDecide && actor) {
    return (
      <SpeakerRow actor={speaker}>
        <LiveDecision awaiting={block.awaiting} actor={actor} state={state} onDecide={onDecide} />
      </SpeakerRow>
    );
  }
  // Open and unanswered: wait, don't settle it.
  if (block.live && !answer?.choice && !answer?.pushShown) {
    return (
      <SpeakerRow actor={speaker}>
        <WaitingDecisionLine awaiting={block.awaiting} />
      </SpeakerRow>
    );
  }
  // A settled line that draws nothing (a taken push) draws no speaker either.
  if (answer?.pushShown) return null;
  if (
    block.awaiting.kind !== "stakes_confirm" &&
    !decisionLine(block.awaiting, [], answer?.choice)
  ) {
    return null;
  }
  return (
    <SpeakerRow actor={speaker}>
      <SettledDecisionLine awaiting={block.awaiting} settled={answer} />
    </SpeakerRow>
  );
}

/** The picture card's box: fixed 4:3, at most 280px wide, so a pending slot holds its space. */
const IMAGE_BOX = "relative aspect-[4/3] w-full max-w-[280px] overflow-hidden p-0";

function ImageRow({ block }: TurnLogRowProps<"image">) {
  const { image, subject } = block.picture;
  // The url that failed to load: a later url (art swapped in by id) gets its own try.
  const [brokenUrl, setBrokenUrl] = React.useState<string | null>(null);
  if (image.status === "none") return null;
  if (image.status === "pending") {
    return (
      <Card motion="none" data-log-image="pending" aria-hidden="true" className={IMAGE_BOX}>
        <div className="absolute inset-0 bg-[var(--surface-elevated)] motion-safe:animate-pulse" />
      </Card>
    );
  }
  // Ready with no url, or art that failed to load: no art to show.
  const url = image.url;
  if (!url || url === brokenUrl) return null;
  return (
    <Card motion="none" data-log-image="ready" className={IMAGE_BOX}>
      <img
        src={url}
        alt={subject}
        onError={() => setBrokenUrl(url)}
        className="absolute inset-0 h-full w-full object-cover [image-rendering:pixelated]"
      />
    </Card>
  );
}

interface CardContextValue {
  state?: TurnLogCardState;
  /** The newest rendered turn: only its card answers. */
  newestTurn: number | undefined;
}

const CardContext = React.createContext<CardContextValue>({ newestTurn: undefined });

/**
 * The card's selection, callbacks and lock — read-only unless the block is in
 * the newest turn AND the log was given `cards` callbacks to answer with (a
 * card with nothing to call is never enabled, #1409).
 */
function useCard(turn: number) {
  const { state, newestTurn } = React.useContext(CardContext);
  const interactive = turn === newestTurn && state !== undefined;
  return {
    interactive,
    state: interactive ? state : undefined,
    disabled: !interactive || !!state?.locked,
  };
}

function DialogueRow({ block, live }: TurnLogRowProps<"dialogue">) {
  const { interactive, state, disabled } = useCard(block.turn);
  return (
    <div data-log-card="dialogue" data-interactive={interactive ? "true" : "false"}>
      <DialogueBand
        dialogue={block.dialogue}
        selectedId={state?.selectedId}
        onRespond={state?.onDialogueResponse}
        disabled={disabled}
        reveal={live}
      />
    </div>
  );
}

function ShopRow({ block }: TurnLogRowProps<"shop">) {
  const { interactive, state, disabled } = useCard(block.turn);
  return (
    <div data-log-card="shop" data-interactive={interactive ? "true" : "false"}>
      <ShopBand
        shop={block.shop}
        selectedId={state?.selectedId}
        onSelect={state?.onShopItem}
        disabled={disabled}
      />
    </div>
  );
}

function RestRow({ block }: TurnLogRowProps<"rest">) {
  const { interactive, state, disabled } = useCard(block.turn);
  return (
    <div data-log-card="rest" data-interactive={interactive ? "true" : "false"}>
      <RestBand
        rest={block.rest}
        selectedId={state?.selectedId}
        onSelect={state?.onRestOption}
        disabled={disabled}
      />
    </div>
  );
}

/** The turn's combat state, read-only in every turn: targeting lives above the input. */
function CombatRow({ block }: TurnLogRowProps<"combat">) {
  return (
    <div data-log-card="combat">
      <CombatRoundCard combat={block.combat} hpChanges={block.hpChanges} />
    </div>
  );
}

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
  decision: DecisionRow,
  image: ImageRow,
  dialogue: DialogueRow,
  shop: ShopRow,
  rest: RestRow,
  combat: CombatRow,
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
  return (
    // `empty:hidden`: a renderer may draw nothing (a taken push's decision line).
    <li
      data-log-kind={block.kind}
      data-log-key={block.key}
      className="flex flex-col gap-2 empty:hidden"
    >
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

/** The failed turn's line: plain prose, one link-style retry (or a link home). */
function FailureRow({ failure }: { failure: TurnLogFailure }) {
  return (
    <li data-log-kind="failure" className="flex flex-col gap-2">
      <p className={LOG_PROSE}>
        {failure.message ?? "The GM lost the thread."}{" "}
        {failure.homeHref !== undefined ? (
          <a href={failure.homeHref} className="text-[var(--accent)] underline">
            Back to the title screen
          </a>
        ) : (
          <button
            type="button"
            className="text-[var(--accent)] underline disabled:text-[var(--foreground-muted)]"
            disabled={failure.retrying}
            onClick={failure.onRetry}
          >
            Try again
          </button>
        )}
      </p>
    </li>
  );
}

const EMPTY_PARTY: readonly CharacterSnapshot[] = [];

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
  thinking,
  failure,
  liveKeys,
  submitSignal,
  onDecide,
  decision,
  choices,
  cards,
  party,
  className,
}: TurnLogProps) {
  const speakers = party ?? decision?.party ?? EMPTY_PARTY;
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  useStickToBottom({ scrollRef, contentRef, signal: submitSignal });

  const groups = React.useMemo(() => groupByTurn(blocks), [blocks]);
  const settled = React.useMemo(() => settleDecisions(blocks, choices), [blocks, choices]);
  const decisionContext = React.useMemo<DecisionContextValue>(
    () => ({ onDecide, state: decision, settled }),
    [onDecide, decision, settled]
  );
  const streaming = (streamingText ?? "").trim().length > 0;
  const failed = !thinking && failure !== undefined;
  // The stream (and the thinking or failure row) belongs to the latest turn;
  // with no turn yet it opens one.
  const rendered =
    groups.length > 0 || (!streaming && !thinking && !failed) ? groups : [{ turn: 0, blocks: [] }];
  const newestTurn = rendered.at(-1)?.turn;
  const cardContext = React.useMemo<CardContextValue>(
    () => ({ state: cards, newestTurn }),
    [cards, newestTurn]
  );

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
      <SpeakerContext.Provider value={speakers}>
        <DecisionContext.Provider value={decisionContext}>
          <CardContext.Provider value={cardContext}>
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
                      {!past && streaming && <StreamingRow text={streamingText ?? ""} />}
                      {!past && thinking && (
                        <li data-log-kind="thinking">
                          <ThinkingIndicator label={thinking.label} />
                        </li>
                      )}
                      {!past && failed && failure && <FailureRow failure={failure} />}
                    </ol>
                  </section>
                );
              })}
            </div>
          </CardContext.Provider>
        </DecisionContext.Provider>
      </SpeakerContext.Provider>
    </ScrollArea>
  );
}
