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
 * The cost and the bonus dice are the world's (`frame.stressCosts`), not
 * the Blades defaults. Tier preview uses the default outcome thresholds;
 * a world that overrides them gets the true tier from the server after
 * the push (the preview is advisory, the envelope is authoritative).
 */

import { PixelSegmentBar } from "@mythxengine/glyphkit/motion";
import { Dialog } from "@mythxengine/glyphkit";
import type { CharacterSnapshot, FrameResolution, FrameStressCosts } from "@mythxengine/types";
import { DEFAULT_OUTCOME_THRESHOLDS } from "@mythxengine/types";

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

type BonusDice = NonNullable<FrameStressCosts["pushBonus"]["dice"]>;

/** Every total the bonus dice can land on, with how many ways it lands there. */
function bonusDistribution({ count, sides, modifier }: BonusDice): Map<number, number> {
  let ways = new Map<number, number>([[modifier, 1]]);
  for (let d = 0; d < count; d++) {
    const next = new Map<number, number>();
    for (const [total, n] of ways) {
      for (let face = 1; face <= sides; face++) {
        next.set(total + face, (next.get(total + face) ?? 0) + n);
      }
    }
    ways = next;
  }
  return ways;
}

/**
 * The best tier the bonus can reach from this margin, and its odds: "5 IN 6"
 * on a single die, a percentage over several.
 */
function bestReach(margin: number, dice: BonusDice): { best: Tier; odds: string } {
  const ways = bonusDistribution(dice);
  const best = tierFor(margin + dice.count * dice.sides + dice.modifier);
  let hits = 0;
  let total = 0;
  for (const [bonus, n] of ways) {
    total += n;
    if (tierFor(margin + bonus) === best) hits += n;
  }
  const odds =
    dice.count === 1 ? `${hits} IN ${dice.sides}` : `${Math.round((hits / total) * 100)}%`;
  return { best, odds };
}

export interface PushOverlayProps {
  resolution: FrameResolution;
  /** The character who rolled (frame.party entry matching actorId). */
  actor: CharacterSnapshot;
  /** The world's stress costs (frame.stressCosts): what a push spends and adds. */
  costs: FrameStressCosts;
  onPush: () => void;
  onAccept: () => void;
  /** Disables both buttons while the push request is in flight. */
  busy?: boolean;
}

export function PushOverlay({
  resolution,
  actor,
  costs,
  onPush,
  onAccept,
  busy = false,
}: PushOverlayProps) {
  // Absent for attacks: there is no margin to show, and no odds to derive from one.
  const margin = resolution.roll.margin;
  const pushCost = costs.push;
  // An actor without a tracker gets the world's fresh one on their first spend.
  const stress = actor.stress ?? costs.newTracker;
  const traumaCertain = stress.current + pushCost > stress.max;

  // Best reachable tier and its odds, when the bonus is plain dice.
  const dice = costs.pushBonus.dice;
  const reach = dice && margin !== undefined ? bestReach(margin, dice) : null;
  // An upgrade is only one the player can see: a critical failure the dice
  // can lift no further than failure still reads "FAILURE", so it isn't one.
  const improves = reach !== null && TIER_LABEL[reach.best] !== TIER_LABEL[resolution.tier];

  return (
    <Dialog
      open
      motion="none"
      closeOnEscape={false}
      closeOnOverlayClick={false}
      aria-label="Push yourself?"
      className={`z-[1000] w-[calc(100vw-2rem)] max-w-[420px] max-h-[calc(100vh-2rem)] overflow-y-auto border-pixel bg-[var(--surface)] p-4 ${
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
            The segments about to burn flash via the preview row. */}
      <div className="mb-3 flex items-center gap-2">
        <span className="font-pixel text-[length:var(--typo-label)] uppercase text-[var(--foreground-muted)]">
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
        <span className="animate-pulse font-pixel text-[length:var(--typo-label)] text-[var(--error)]">
          +{pushCost}
        </span>
      </div>

      {/* The odds, precomputed — the decision is an odds-reading moment. */}
      <div className="mb-3 border-pixel border-[var(--foreground-muted)] bg-[var(--background)] p-2 text-[11px] leading-relaxed text-[var(--foreground)]">
        <div>
          {margin !== undefined && <>MARGIN {margin >= 0 ? `+${margin}` : margin} · </>}
          PUSH ADDS +{costs.pushBonus.expression}
        </div>
        {reach &&
          (improves ? (
            <div className="text-[var(--success)]">
              {reach.odds} → {TIER_LABEL[reach.best]}
            </div>
          ) : (
            <div className="text-[var(--warning)]">
              BEST CASE: STILL {TIER_LABEL[reach.best]} — the dice can&apos;t reach a better tier
              from here
            </div>
          ))}
      </div>

      {traumaCertain && (
        <div className="mb-3 border-pixel border-[var(--error)] bg-[var(--error)]/10 p-2 font-pixel text-[length:var(--typo-label)] uppercase leading-relaxed tracking-wider text-[var(--error)]">
          ⚠ This push WILL break {actor.name} — trauma is certain
        </div>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onPush}
          className={`flex-1 border-pixel p-2 font-pixel text-[length:var(--typo-label)] uppercase tracking-widest disabled:opacity-40 ${
            traumaCertain
              ? "border-[var(--outcome-failure)] bg-[var(--outcome-failure)] text-[var(--outcome-failure-foreground)]"
              : "border-[var(--accent)] bg-[var(--primary)] text-[var(--primary-foreground)]"
          }`}
        >
          PUSH ({pushCost} STRESS)
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onAccept}
          className="flex-1 border-pixel border-[var(--foreground-muted)] bg-[var(--surface)] p-2 font-pixel text-[length:var(--typo-label)] uppercase tracking-widest text-[var(--foreground)] disabled:opacity-40"
        >
          ACCEPT THE {TIER_LABEL[resolution.tier]}
        </button>
      </div>
    </Dialog>
  );
}
