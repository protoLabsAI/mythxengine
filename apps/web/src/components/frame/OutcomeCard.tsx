"use client";

/**
 * Outcome card — the resolution beat, staged above the narration
 * (frame-feel-report §(b)2). One card per frame: tier banner in the
 * five outcome colors, the diegetic summary, position/effect chips,
 * the suggested GM move named as a label, and clock ticks as their
 * own lines with the stage narrative. Naming the move is what teaches
 * players the grammar — "that's the partial tax", not "GM is mean".
 *
 * Tier labels and colors come from GlyphKit's outcome vocabulary
 * (`OUTCOME_TIERS` banner labels, `--outcome-*` theme tokens with the
 * status-color fallbacks this file used to hardcode); the stakes row is
 * GlyphKit's `StakesChips`. The banner treatment itself (filled
 * crit/success with the on-tier `--outcome-<tier>-foreground` text,
 * outlined partial/failure, crit-failure on the page background) stays
 * local — it's this card's presentation, not a shared primitive.
 */

import { DieFace, OUTCOME_TIERS, StakesChips, type DieFaceTone } from "@mythxengine/glyphkit";
import type { FrameResolution, FrameStressCosts } from "@mythxengine/types";

/** Banner styles per tier: crit-gold / green / amber / red / red-on-background. */
const TIER_STYLE: Record<FrameResolution["tier"], string> = {
  critical_success:
    "border-[var(--outcome-critical-success,var(--warning))] bg-[var(--outcome-critical-success,var(--warning))] text-[var(--outcome-critical-success-foreground)]",
  success:
    "border-[var(--outcome-success,var(--success))] bg-[var(--outcome-success,var(--success))] text-[var(--outcome-success-foreground)]",
  partial:
    "border-[var(--outcome-partial,var(--warning))] bg-[var(--surface)] text-[var(--outcome-partial,var(--warning))]",
  failure:
    "border-[var(--outcome-failure,var(--error))] bg-[var(--surface)] text-[var(--outcome-failure,var(--error))]",
  critical_failure:
    "border-[var(--outcome-critical-failure,var(--error))] bg-[var(--background)] text-[var(--outcome-critical-failure,var(--error))]",
};

/** The die face takes the crit tones; every other tier is neutral. */
function dieTone(tier: FrameResolution["tier"]): DieFaceTone {
  if (tier === "critical_success") return "critical-success";
  if (tier === "critical_failure") return "critical-failure";
  return "neutral";
}

function Chip({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      className={`whitespace-nowrap border-pixel px-1.5 py-0.5 font-pixel text-[8px] uppercase ${className ?? ""}`}
    >
      {children}
    </span>
  );
}

/** What a resist spends in this world: "1–3 stress", or "2 stress" when flat. */
function resistCostLabel(resist: FrameStressCosts["resist"] | undefined): string {
  if (!resist) return "stress";
  return resist.min === resist.max ? `${resist.min} stress` : `${resist.min}–${resist.max} stress`;
}

export function OutcomeCard({
  resolution,
  resistCost,
  animateRoll = false,
}: {
  resolution: FrameResolution;
  /** The world's resist cost range (frame.stressCosts.resist). */
  resistCost?: FrameStressCosts["resist"];
  /**
   * Tumble the die face — only on the live beat. Replayed turns (◀▶
   * history) show the settled face. Reduced motion is handled by DieFace.
   */
  animateRoll?: boolean;
}) {
  const {
    tier,
    summary,
    testLabel,
    roll,
    position,
    effect,
    gmMoves,
    clocksTicked,
    pushed,
    resistable,
  } = resolution;
  const showMoves =
    (tier === "partial" || tier === "failure" || tier === "critical_failure") && gmMoves.length > 0;

  return (
    <div className="border-pixel border-[var(--foreground-muted)] bg-[var(--surface)]">
      {/* Tier banner */}
      <div
        className={`flex items-center justify-between gap-2 border-b-pixel px-2 py-1 font-pixel text-[10px] tracking-widest ${TIER_STYLE[tier]}`}
      >
        <span>{OUTCOME_TIERS[tier].bannerLabel}</span>
        {/* The d20 face replaces the roll text (#998): no expression,
            total or margin on the card. */}
        <DieFace
          size="sm"
          sides={20}
          value={roll.natural}
          tone={dieTone(tier)}
          tumble={animateRoll}
        />
      </div>

      <div className="flex flex-col gap-1.5 px-2 py-1.5">
        {/* Stakes line: what was tested, at what risk, for what effect */}
        <div className="flex flex-wrap items-center gap-1">
          {position && effect ? (
            <StakesChips variant="chips" stakes={{ position, effect, ability: testLabel }} />
          ) : (
            testLabel && (
              <Chip className="border-[var(--info)] text-[var(--info)]">{testLabel}</Chip>
            )
          )}
          {pushed && (
            <Chip className="border-[var(--error)] text-[var(--error)]">
              PUSHED +{pushed.bonus} · {pushed.stressCost} STRESS
            </Chip>
          )}
          {pushed?.traumaGained && (
            <Chip className="border-[var(--outcome-failure)] bg-[var(--outcome-failure)] text-[var(--outcome-failure-foreground)]">
              TRAUMA — {pushed.traumaGained}
            </Chip>
          )}
        </div>

        {/* Diegetic summary */}
        {summary && <p className="text-[12px] leading-snug text-[var(--foreground)]">{summary}</p>}

        {/* The RESIST offer (#578). The contract has carried `resistable`
            since engine 0.3.1 but nothing surfaced it, so the one moment
            the feel-report calls the heart of the loop — weighing stress
            against a consequence you can still change — was invisible.
            Naming the harm is the point: "2 harm — Dock Ganger's hook"
            is a decision; an unlabelled button is not. */}
        {resistable && (
          <div className="flex flex-wrap items-center gap-1">
            <Chip className="border-[var(--outcome-failure)] bg-[var(--outcome-failure)] text-[var(--outcome-failure-foreground)]">
              RESIST?
            </Chip>
            <span className="text-[11px] leading-snug text-[var(--foreground)]">
              {resistable.severity}
            </span>
            <span className="text-[10px] leading-snug text-[var(--foreground-muted)]">
              — spend {resistCostLabel(resistCost)} to reduce it
            </span>
          </div>
        )}

        {/* The GM move, named */}
        {showMoves && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="font-pixel text-[8px] uppercase text-[var(--foreground-muted)]">
              GM move:
            </span>
            {gmMoves.slice(0, 2).map((m) => (
              <Chip key={m.id} className="border-[var(--accent)] text-[var(--accent)]">
                {m.label}
              </Chip>
            ))}
          </div>
        )}

        {/* Clock ticks — consequences the player caused, in the beat.
            Hidden clocks arrive redacted from the server: an ominous
            unnamed advance, no stage numbers or doom text. */}
        {clocksTicked.map((c) =>
          c.hidden ? (
            <div
              key={c.clockId}
              className="border-l-2 border-[var(--foreground-muted)] pl-2 text-[11px] leading-snug text-[var(--foreground-muted)]"
            >
              <span className="animate-pulse font-pixel text-[8px] uppercase tracking-wider">
                ⏵ {c.name} ADVANCES…
              </span>
            </div>
          ) : (
            <div
              key={c.clockId}
              className={`border-l-2 pl-2 text-[11px] leading-snug ${
                c.reachedDoom
                  ? "border-[var(--error)] text-[var(--error)]"
                  : "border-[var(--warning)] text-[var(--foreground)]"
              }`}
            >
              <span className="font-pixel text-[8px] uppercase tracking-wider">
                {c.reachedDoom ? "⏵ DOOM — " : "⏵ CLOCK — "}
                {c.name} {c.reachedDoom ? "" : `${c.currentStage}/${c.totalStages}`}
              </span>
              {c.narrative && <span className="block opacity-90">{c.narrative}</span>}
            </div>
          )
        )}
      </div>
    </div>
  );
}
