"use client";

/**
 * BeatReel — one turn's beats stacked in the narration frame (#863 Phase 1).
 *
 * KJ's call (2026-11-12, #863 comment 7206544838): every beat of a turn stays
 * on screen, one under another, in commit order: the stakes line, the
 * collapsed line of a resolved decision, then the prose. No auto-advance, no
 * tap-to-page.
 *
 * - **Stakes** beats are one attempt line plus GlyphKit's StakesChips.
 * - **Outcome** beats draw no roll here: the turn log's OutcomeCard
 *   shows the roll (KJ playtest 2026-11-29). What the roll
 *   cost stays in the reel as consequence lines (#1259): the push line (with
 *   any trauma), then one line per clock it ticked. They keep their
 *   live-region announcement and any collapsed decision line.
 * - **Narration** beats (and the other prose-shaped kinds: consequence,
 *   activity, reveal) are prose. `streamingText` is the narration beat still
 *   arriving; it renders last with the ▌ cursor, as FrameSurface's streaming
 *   branch does.
 * - **A resolved decision** — a beat whose `awaiting` was followed by more
 *   beats — collapses to one line under it ("Pushed · +1d6 · 2 stress"). An
 *   open decision (the last beat's `awaiting`) adds nothing here: the
 *   DecisionPanel docks in the action-bar slot. A stakes confirm needs no
 *   line of its own; the stakes line already is its collapsed form.
 *
 * Focus: with `focusedIndex` set, every other beat dims one opacity step.
 * No banner, no new colour, no per-mechanic chip or label. (No app caller
 * sets it since turn paging was removed in #1316; the chat log shows every
 * held turn in full.)
 *
 * Accessibility: one polite live region announces each committed beat (the
 * last one). Streaming text is not in it, so it is not read token by token.
 *
 * Presentational only: the page owns beats and the decision panel.
 */

import React from "react";
import { StakesChips, useReducedMotion } from "@mythxengine/glyphkit";
import type { FrameAwaiting, GameFrame, OutcomeTier } from "@mythxengine/types";
import { ConsequenceLines, PROSE, stressLabel } from "./ConsequenceLines";
import { pushBonusLabel } from "./turn-log";

// The consequence lines moved to ./ConsequenceLines (shared with TurnLog);
// re-exported so existing imports from BeatReel keep working.
export {
  CONSEQUENCE_TONE_TEXT,
  CONSEQUENCE_TONE_VAR,
  ClockTickLine,
  ConsequenceLines,
  PushTraumaLine,
  pushTraumaText,
  type ConsequenceTone,
} from "./ConsequenceLines";

/** How the player answered a decision: the panel's commit or decline button. */
export type BeatDecisionChoice = "commit" | "decline";

export interface BeatReelProps {
  /** The turn's committed beats, in commit order. */
  beats: GameFrame[];
  /** The beat being looked at. The others dim. */
  focusedIndex?: number;
  /** Prose of the narration beat still streaming in. */
  streamingText?: string;
  /**
   * The player's answer per `decisionId`, for collapsing resolved decisions.
   * A push needs none: a later outcome carrying `resolution.pushed` says it
   * was taken.
   */
  choices?: Record<string, BeatDecisionChoice>;
  /** Force reduced motion (stories); defaults to the OS preference. */
  reducedMotion?: boolean;
  className?: string;
}

const TIER_LABEL: Record<OutcomeTier, string> = {
  critical_success: "Critical success",
  success: "Success",
  partial: "Partial",
  failure: "Failure",
  critical_failure: "Critical failure",
};

/** One beat's dim state: the opacity step, and nothing else. */
const DIMMED = "opacity-40";

/** A push offer's bonus: the world's expression, else its dice count. */
function pushBonusText(bonusDice: number, label: string | undefined): string {
  if (label) return `+${label}`;
  return `+${bonusDice} ${bonusDice === 1 ? "die" : "dice"}`;
}

/**
 * The collapsed one-liner for a decision the turn has moved past. A push
 * with no answer and no later beat is still open: null, never "Accepted the
 * roll".
 * `bonusLabel` is the world's push-bonus expression (e.g. "1d4",
 * "2d4+1"); a taken push shows `+<expression>`. Without it the line counts
 * the offer's dice and names no die size.
 */
export function decisionLine(
  awaiting: FrameAwaiting,
  later: GameFrame[],
  choice: BeatDecisionChoice | undefined,
  bonusLabel?: string
): string | null {
  switch (awaiting.kind) {
    case "stakes_confirm":
      return null;
    case "push": {
      // No recorded answer: a later pushed outcome says it was taken, a later
      // beat without one says the roll stood. With neither the push is still
      // open, and an open decision has no settled line.
      const pushed =
        choice ??
        (later.some((b) => b.resolution?.pushed)
          ? "commit"
          : later.length > 0
            ? "decline"
            : undefined);
      if (!pushed) return null;
      return pushed === "commit"
        ? `Pushed · ${pushBonusText(awaiting.bonusDice, bonusLabel)} · ${stressLabel(awaiting.stressCost)}`
        : "Accepted the roll";
    }
    case "resist": {
      const range =
        awaiting.stressMin === awaiting.stressMax
          ? stressLabel(awaiting.stressMin)
          : `${awaiting.stressMin}–${awaiting.stressMax} stress`;
      if (choice === "commit") return `Resisted · ${awaiting.severity} · ${range}`;
      if (choice === "decline") return `Took the hit · ${awaiting.severity}`;
      return `Resist · ${awaiting.severity}`;
    }
    case "bargain": {
      const cost = [
        awaiting.cost.stress ? stressLabel(awaiting.cost.stress) : null,
        awaiting.cost.clockTicks
          ? `${awaiting.cost.clockTicks} ${awaiting.cost.clockTicks === 1 ? "tick" : "ticks"}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ");
      if (choice === "commit") return cost ? `Took the bargain · ${cost}` : "Took the bargain";
      if (choice === "decline") return "Refused the bargain";
      return "Bargain";
    }
  }
}

/** The attempt and stakes a stakes beat shows. */
function stakesOf(beat: GameFrame) {
  if (beat.awaiting?.kind === "stakes_confirm") {
    return { attempt: beat.awaiting.attempt, stakes: beat.awaiting.stakes };
  }
  return { attempt: beat.playerInput ?? beat.narration, stakes: undefined };
}

/** What the live region says when a beat commits. */
function announcementOf(beat: GameFrame): string {
  switch (beat.beatKind) {
    case "stakes":
      return stakesOf(beat).attempt;
    case "outcome":
      return beat.resolution
        ? `${TIER_LABEL[beat.resolution.tier]}. ${beat.resolution.summary}`
        : beat.narration;
    default:
      return beat.narration;
  }
}

function BeatBody({ beat, pushBonusDice }: { beat: GameFrame; pushBonusDice?: string }) {
  switch (beat.beatKind) {
    case "stakes": {
      const { attempt, stakes } = stakesOf(beat);
      return (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-pixel text-[length:var(--typo-label)] uppercase tracking-widest text-[var(--foreground)]">
            {attempt}
          </span>
          {stakes && <StakesChips variant="chips" stakes={stakes} />}
        </div>
      );
    }
    case "outcome":
      // The roll is the turn log's OutcomeCard, not in the reel (KJ playtest
      // 2026-11-29); what it cost — push, trauma, clock ticks — stays here
      // (#1259). The beat still announces
      // through the live region below.
      return beat.resolution ? (
        <ConsequenceLines resolution={beat.resolution} pushBonusDice={pushBonusDice} />
      ) : null;
    default:
      return beat.narration ? <p className={PROSE}>{beat.narration}</p> : null;
  }
}

export function BeatReel({
  beats,
  focusedIndex,
  streamingText,
  choices,
  reducedMotion,
  className,
}: BeatReelProps) {
  const prefersReduced = useReducedMotion();
  const reduced = reducedMotion ?? prefersReduced;
  const paging = focusedIndex !== undefined;
  const streaming = streamingText !== undefined;
  const last = beats.at(-1);

  return (
    <div className={`flex flex-col gap-3 font-mono ${className ?? ""}`}>
      <ol className="flex flex-col gap-3">
        {beats.map((beat, i) => {
          const later = beats.slice(i + 1);
          const resolved = beat.awaiting && (later.length > 0 || streaming);
          // A taken push shows once: the outcome carrying `resolution.pushed`
          // draws the push line with its trauma, so the decision line that
          // would say "Pushed …" again stands down.
          const pushShown =
            beat.awaiting?.kind === "push" &&
            [beat, ...later].some((b) => b.beatKind === "outcome" && b.resolution?.pushed);
          const line =
            resolved && beat.awaiting && !pushShown
              ? decisionLine(
                  beat.awaiting,
                  later,
                  // Prose streaming past the last beat means the turn moved
                  // on: an unanswered push there stood.
                  choices?.[beat.awaiting.decisionId] ??
                    (later.length === 0 && beat.awaiting.kind === "push" ? "decline" : undefined),
                  beat.awaiting.kind === "push" ? pushBonusLabel(beats, i) : undefined
                )
              : null;
          const dim = paging && i !== focusedIndex;
          return (
            <li
              key={beat.id}
              data-beat-kind={beat.beatKind ?? "narration"}
              aria-current={paging && i === focusedIndex ? "true" : undefined}
              className={`flex flex-col gap-2 ${dim ? DIMMED : ""} ${
                reduced ? "" : "motion-safe:transition-opacity motion-safe:duration-200"
              }`}
            >
              <BeatBody
                beat={beat}
                pushBonusDice={beat.resolution?.pushed ? pushBonusLabel(beats, i) : undefined}
              />
              {line && (
                <p
                  data-decision-line
                  className="font-pixel text-[length:var(--typo-label)] uppercase tracking-widest text-[var(--foreground-muted)]"
                >
                  {line}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {streaming && (
        <p className={`${PROSE} ${paging ? DIMMED : ""}`} data-streaming>
          {streamingText}
          <span aria-hidden="true" className={reduced ? "" : "motion-safe:animate-pulse"}>
            ▌
          </span>
        </p>
      )}

      <div role="status" aria-live="polite" className="sr-only">
        {last ? announcementOf(last) : ""}
      </div>
    </div>
  );
}
