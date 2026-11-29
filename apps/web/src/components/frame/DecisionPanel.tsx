"use client";

/**
 * DecisionPanel — the one shell for every in-turn choice the phased turn
 * pauses on (#863 Phase 1): confirm the stakes, push, resist, take a
 * bargain. It renders the frame's typed `awaiting` decision.
 *
 * Never a modal (KJ decision 1, #863, 2026-11-26): it renders inline —
 * docked where the parser input sits, and in the chat log as TurnLog's live
 * `decision` block (#1291 M2.1a) — and while it is open GlyphKit's shared
 * focus trap keeps Tab inside it. Escape does nothing; the only ways out
 * are the two buttons.
 *
 * Top to bottom: the heading naming the decision (the panel's accessible
 * name), the cost previewed on the actor's own stress bar, only the
 * numbers needed to decide, then commit and decline. Initial focus is the
 * safe choice (decline) whenever stress is on the line, so a stray Enter
 * never spends it; for stakes it is Roll, unless the roll can break the
 * actor, then Rethink.
 */

import * as React from "react";
import { StakesChips, useFocusTrap } from "@mythxengine/glyphkit";
import { PixelSegmentBar } from "@mythxengine/glyphkit/motion";
import type {
  CharacterSnapshot,
  FrameAwaiting,
  FrameStressCosts,
  OutcomeTier,
} from "@mythxengine/types";

const TIER_LABEL: Record<OutcomeTier, string> = {
  critical_success: "CRITICAL SUCCESS",
  success: "SUCCESS",
  partial: "PARTIAL",
  failure: "FAILURE",
  critical_failure: "FAILURE",
};

export interface DecisionPanelProps {
  /** The decision the turn is paused on (frame.awaiting). */
  awaiting: FrameAwaiting;
  /** The character the decision acts on (frame.party entry matching awaiting.actorId). */
  actor: CharacterSnapshot;
  /** Push, roll, resist, take the bargain. */
  onCommit: () => void;
  /** Accept the roll, rethink, take the hit, refuse. */
  onDecline: () => void;
  /** The answer is in flight: both buttons disable, the panel stays open. */
  submitting?: boolean;
  /** The answer failed: shown inside the panel, buttons re-enable, focus returns to commit. */
  error?: string;
  /**
   * The tier the roll currently stands at (frame.resolution.tier). Lets a
   * push say "best case: still PARTIAL" when the bonus can't lift it.
   */
  currentTier?: OutcomeTier;
  /**
   * The world's fresh tracker (frame.stressCosts.newTracker), drawn when
   * the actor has none yet — their first spend creates it.
   */
  newTracker?: FrameStressCosts["newTracker"];
}

interface PanelContent {
  heading: string;
  commitLabel: string;
  declineLabel: string;
  /** Stress the commit spends, previewed on the bar (0 = no bar preview). */
  stressPreview: number;
  /** Whether the commit is certain to break the actor. */
  traumaCertain: boolean;
  /** Whether the decline button takes initial focus (anything that spends stress or risks trauma). */
  focusDecline: boolean;
  showBar: boolean;
  details: React.ReactNode;
}

function percent(odds: number): string {
  return `${Math.round(odds * 100)}%`;
}

function contentFor(
  awaiting: FrameAwaiting,
  stress: { current: number; max: number } | undefined,
  currentTier: OutcomeTier | undefined
): PanelContent {
  switch (awaiting.kind) {
    case "stakes_confirm":
      return {
        heading: awaiting.attempt,
        commitLabel: "Roll",
        declineLabel: "Rethink",
        stressPreview: 0,
        traumaCertain: awaiting.traumaCertain,
        // A roll that can break the actor focuses Rethink, so a stray
        // Enter never rolls into trauma.
        focusDecline: awaiting.traumaCertain,
        showBar: false,
        details: (
          <div className="flex flex-wrap items-center gap-2">
            {/* testLabel replaces the chips' own test line, so it shows once. */}
            <StakesChips variant="chips" stakes={awaiting.stakes} showTest={!awaiting.testLabel} />
            {awaiting.testLabel && (
              <span className="font-pixel text-[length:var(--typo-label)] uppercase text-[var(--info)]">
                {awaiting.testLabel}
              </span>
            )}
            {awaiting.bestReachableTier && (
              <span className="font-pixel text-[length:var(--typo-label)] uppercase text-[var(--foreground-muted)]">
                Best case {TIER_LABEL[awaiting.bestReachableTier]}
              </span>
            )}
          </div>
        ),
      };
    case "push": {
      // An upgrade is only one the player can see: a critical failure the
      // dice can lift no further than failure still reads "FAILURE" (#1135).
      const cannotImprove =
        awaiting.bestReachOdds === 0 ||
        (currentTier !== undefined &&
          TIER_LABEL[awaiting.bestReachableTier] === TIER_LABEL[currentTier]);
      const stuckAt = currentTier ?? awaiting.bestReachableTier;
      return {
        heading: "Push yourself?",
        commitLabel: `Push · ${awaiting.stressCost} stress`,
        declineLabel: "Accept",
        stressPreview: awaiting.stressCost,
        traumaCertain: awaiting.traumaCertain,
        focusDecline: true,
        showBar: true,
        details: (
          <div className="text-[length:var(--typo-label)] leading-relaxed text-[var(--foreground)]">
            <div>
              PUSH ADDS +{awaiting.bonusDice} {awaiting.bonusDice === 1 ? "DIE" : "DICE"}
            </div>
            {cannotImprove ? (
              <div className="text-[var(--warning)]">
                BEST CASE: STILL {TIER_LABEL[stuckAt]} — the dice can&apos;t reach a better tier
                from here
              </div>
            ) : (
              <div className="text-[var(--success)]">
                {percent(awaiting.bestReachOdds)} → {TIER_LABEL[awaiting.bestReachableTier]}
              </div>
            )}
          </div>
        ),
      };
    }
    case "resist":
      return {
        heading: "Resist the hook?",
        commitLabel: "Resist",
        declineLabel: "Take the hit",
        stressPreview: awaiting.stressMax,
        traumaCertain: awaiting.traumaCertain,
        focusDecline: true,
        showBar: true,
        details: (
          <div className="text-[length:var(--typo-label)] leading-relaxed text-[var(--foreground)]">
            <span className="uppercase">{awaiting.severity}</span> consequence · costs{" "}
            {awaiting.stressMin === awaiting.stressMax
              ? awaiting.stressMin
              : `${awaiting.stressMin}–${awaiting.stressMax}`}{" "}
            stress
          </div>
        ),
      };
    case "bargain": {
      const { cost } = awaiting;
      const stressCost = cost.stress ?? 0;
      const parts: string[] = [];
      if (stressCost > 0) parts.push(`${stressCost} stress`);
      if (cost.clockTicks) {
        parts.push(`${cost.clockTicks} ${cost.clockTicks === 1 ? "tick" : "ticks"} on a clock`);
      }
      return {
        heading: "Take the bargain?",
        commitLabel: "Take it",
        declineLabel: "Refuse",
        stressPreview: stressCost,
        traumaCertain:
          stress !== undefined && stressCost > 0 && stress.current + stressCost > stress.max,
        focusDecline: true,
        showBar: stressCost > 0,
        details: (
          <div className="text-[length:var(--typo-label)] leading-relaxed text-[var(--foreground)]">
            <div>{awaiting.offer}</div>
            {parts.length > 0 && (
              <div className="text-[var(--warning)]">Cost: {parts.join(" · ")}</div>
            )}
          </div>
        ),
      };
    }
  }
}

/**
 * Keyed by `decisionId`: a new decision is a fresh panel, so the trap
 * re-runs and initial focus lands on the new decision's safe button.
 */
export function DecisionPanel(props: DecisionPanelProps) {
  return <DecisionPanelBody key={props.awaiting.decisionId} {...props} />;
}

function DecisionPanelBody({
  awaiting,
  actor,
  onCommit,
  onDecline,
  submitting = false,
  error,
  currentTier,
  newTracker,
}: DecisionPanelProps) {
  const headingId = React.useId();
  const panelRef = React.useRef<HTMLElement | null>(null);
  const commitRef = React.useRef<HTMLButtonElement | null>(null);
  const declineRef = React.useRef<HTMLButtonElement | null>(null);

  const stress = actor.stress ?? newTracker;
  const content = contentFor(awaiting, stress, currentTier);

  // Docked, not modal — but while open it owns Tab, on the same trap stack
  // as GlyphKit's Dialog. No onEscape: Escape does nothing here.
  useFocusTrap(panelRef, true, content.focusDecline ? declineRef : commitRef);

  // A failed answer hands focus back to the commit button once the buttons
  // re-enable, so the retry is one keypress away.
  React.useEffect(() => {
    if (error && !submitting) commitRef.current?.focus();
  }, [error, submitting]);

  const danger = content.traumaCertain;

  return (
    <section
      ref={panelRef}
      aria-labelledby={headingId}
      data-decision={awaiting.kind}
      data-trauma-certain={danger ? "true" : undefined}
      aria-busy={submitting || undefined}
      className={`flex flex-col gap-2 border-pixel bg-[var(--surface)] p-3 ${
        danger ? "border-[var(--outcome-failure)]" : "border-[var(--accent)]"
      }`}
    >
      <h2
        id={headingId}
        className={`font-pixel text-[length:var(--typo-label)] tracking-widest ${
          danger ? "text-[var(--outcome-failure)]" : "text-[var(--accent)]"
        }`}
      >
        {content.heading}
      </h2>

      {content.showBar && stress && (
        <div className="flex items-center gap-2">
          <span className="font-pixel text-[length:var(--typo-label)] uppercase text-[var(--foreground-muted)]">
            {actor.name} · ST {stress.current}/{stress.max}
          </span>
          <span className="text-[var(--error)]">
            <PixelSegmentBar
              value={stress.current}
              max={stress.max}
              preview={content.stressPreview}
              gap={2}
              className="[&>div]:!h-2 [&>div]:!w-2"
            />
          </span>
        </div>
      )}

      {content.details}

      {danger && (
        <p className="font-pixel text-[length:var(--typo-label)] uppercase leading-relaxed tracking-wider text-[var(--outcome-failure)]">
          {awaiting.kind === "stakes_confirm"
            ? `If this goes badly, ${actor.name} breaks: trauma.`
            : `This will break ${actor.name} — trauma is certain.`}
        </p>
      )}

      {error && !submitting && (
        <p role="alert" className="text-[length:var(--typo-label)] text-[var(--error)]">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <button
          ref={commitRef}
          type="button"
          disabled={submitting}
          onClick={onCommit}
          className={`flex-1 border-pixel p-2 font-pixel text-[length:var(--typo-label)] uppercase tracking-widest disabled:opacity-40 ${
            danger
              ? "border-[var(--outcome-failure)] bg-[var(--outcome-failure)] text-[var(--outcome-failure-foreground)]"
              : "border-[var(--accent)] bg-[var(--primary)] text-[var(--primary-foreground)]"
          }`}
        >
          {content.commitLabel}
        </button>
        <button
          ref={declineRef}
          type="button"
          disabled={submitting}
          onClick={onDecline}
          className="flex-1 border-pixel border-[var(--foreground-muted)] bg-[var(--surface)] p-2 font-pixel text-[length:var(--typo-label)] uppercase tracking-widest text-[var(--foreground)] disabled:opacity-40"
        >
          {content.declineLabel}
        </button>
      </div>
    </section>
  );
}
