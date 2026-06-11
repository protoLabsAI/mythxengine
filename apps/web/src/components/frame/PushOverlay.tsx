"use client";

/**
 * Push interrupt overlay — the FitD meta-currency decision, staged as
 * a modal on the frame (feel-report §(b)3). Shown when the live
 * frame's resolution has `pushAvailable`. The decision runs on visible
 * arithmetic: the stress cost previewed on the actor's own segment
 * bar, the margin math with the best reachable tier ("5 IN 6 →
 * SUCCESS"), and an unmissable warning when the push guarantees
 * trauma — Moment 4 only landed because that certainty was knowable.
 *
 * Tier preview uses the default outcome thresholds; a world that
 * overrides them gets the true tier from the server after the push
 * (the preview is advisory, the envelope is authoritative).
 */

import { PixelSegmentBar } from "@mythxengine/glyphkit/motion";
import type { CharacterSnapshot, FrameResolution } from "@mythxengine/types";
import { DEFAULT_OUTCOME_THRESHOLDS } from "@mythxengine/types";

const PUSH_COST = 2;
const PUSH_DIE = 6;

type Tier = FrameResolution["tier"];

const TIER_LABEL: Record<Tier, string> = {
  critical_success: "CRITICAL SUCCESS",
  success: "SUCCESS",
  partial: "PARTIAL",
  failure: "FAILURE",
  critical_failure: "FAILURE",
};

function tierFor(margin: number): Tier {
  const t = DEFAULT_OUTCOME_THRESHOLDS;
  if (margin >= t.criticalSuccess) return "critical_success";
  if (margin >= t.success) return "success";
  if (margin >= t.partial) return "partial";
  return "failure";
}

export interface PushOverlayProps {
  resolution: FrameResolution;
  /** The character who rolled (frame.party entry matching actorId). */
  actor: CharacterSnapshot;
  onPush: () => void;
  onAccept: () => void;
  /** Disables both buttons while the push request is in flight. */
  busy?: boolean;
}

export function PushOverlay({
  resolution,
  actor,
  onPush,
  onAccept,
  busy = false,
}: PushOverlayProps) {
  const margin = resolution.roll.margin ?? 0;
  const stress = actor.stress ?? { current: 0, max: 9 };
  const traumaCertain = stress.current + PUSH_COST > stress.max;

  // Tier per possible bonus (1..6), best case, and its odds.
  const outcomes = Array.from({ length: PUSH_DIE }, (_, i) => tierFor(margin + i + 1));
  const best = tierFor(margin + PUSH_DIE);
  const bestCount = outcomes.filter((t) => t === best).length;
  const improves = best !== resolution.tier;

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
      <div
        role="dialog"
        aria-label="Push yourself?"
        className={`w-full max-w-[420px] border-pixel bg-[var(--surface)] p-4 ${
          traumaCertain ? "border-[var(--error)]" : "border-[var(--accent)]"
        }`}
      >
        <h2
          className={`mb-3 text-center font-pixel text-[12px] tracking-widest ${
            traumaCertain ? "text-[var(--error)]" : "text-[var(--accent)]"
          }`}
        >
          ◆ PUSH YOURSELF? ◆
        </h2>

        {/* The stress purchase, on the same bar the party panel uses.
            The two segments about to burn flash via the preview row. */}
        <div className="mb-3 flex items-center gap-2">
          <span className="font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
            {actor.name} · ST {stress.current}/{stress.max}
          </span>
          <span className="text-[var(--error)]">
            <PixelSegmentBar
              value={stress.current}
              max={stress.max}
              gap={2}
              className="[&>div]:!h-2 [&>div]:!w-2"
            />
          </span>
          <span className="animate-pulse font-pixel text-[8px] text-[var(--error)]">
            +{PUSH_COST}
          </span>
        </div>

        {/* The odds, precomputed — the decision is an odds-reading moment. */}
        <div className="mb-3 border-pixel border-[var(--foreground-muted)] bg-[var(--background)] p-2 text-[11px] leading-relaxed text-[var(--foreground)]">
          <div>MARGIN {margin >= 0 ? `+${margin}` : margin} · PUSH ADDS +1d6</div>
          {improves ? (
            <div className="text-[var(--success)]">
              {bestCount} IN 6 → {TIER_LABEL[best]}
            </div>
          ) : (
            <div className="text-[var(--warning)]">
              BEST CASE: STILL {TIER_LABEL[best]} — the dice can&apos;t reach a better tier from
              here
            </div>
          )}
        </div>

        {traumaCertain && (
          <div className="mb-3 border-pixel border-[var(--error)] bg-[var(--error)]/10 p-2 font-pixel text-[9px] uppercase leading-relaxed tracking-wider text-[var(--error)]">
            ⚠ This push WILL break {actor.name} — trauma is certain
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onPush}
            className={`flex-1 border-pixel p-2 font-pixel text-[9px] uppercase tracking-widest disabled:opacity-40 ${
              traumaCertain
                ? "border-[var(--error)] bg-[var(--error)] text-black"
                : "border-[var(--accent)] bg-[var(--primary)] text-[var(--primary-foreground)]"
            }`}
          >
            PUSH ({PUSH_COST} STRESS)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onAccept}
            className="flex-1 border-pixel border-[var(--foreground-muted)] bg-[var(--surface)] p-2 font-pixel text-[9px] uppercase tracking-widest text-[var(--foreground)] disabled:opacity-40"
          >
            ACCEPT THE {TIER_LABEL[resolution.tier]}
          </button>
        </div>
      </div>
    </div>
  );
}
