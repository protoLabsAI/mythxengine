/**
 * DECIDE (#863 Phase 1, S3): the decision a turn pauses on when RESOLVE
 * ends on a roll the player can push or resist.
 *
 * The offer itself is the resolution's — `pushAvailable` and `resistable`,
 * set by `resolutionsOf` from the roll envelope and the harm after it. This
 * module only turns that offer into the typed `awaiting` the paused beat
 * carries, priced from the world's stress costs on the frame.
 */
import { randomUUID } from "crypto";
import {
  DEFAULT_OUTCOME_THRESHOLDS,
  type FrameAwaiting,
  type FrameResolution,
  type FrameStressCosts,
  type GameFrame,
} from "@mythxengine/types";

type Tier = FrameResolution["tier"];
type BonusDice = NonNullable<FrameStressCosts["pushBonus"]["dice"]>;

/** Which decision a resolution offers, if any. */
export type DecisionKind = "push" | "resist";

/**
 * The decision a resolution offers. A RESIST offer wins over a push: it
 * means the harm already landed, and the consequence is what the player
 * now answers. No offer without an actor to act on.
 */
export function decisionKindOf(resolution: FrameResolution | undefined): DecisionKind | undefined {
  if (!resolution?.actorId) return undefined;
  if (resolution.resistable) return "resist";
  if (resolution.pushAvailable) return "push";
  return undefined;
}

function tierFor(margin: number): Tier {
  const t = DEFAULT_OUTCOME_THRESHOLDS;
  if (margin >= t.criticalSuccess) return "critical_success";
  if (margin >= t.success) return "success";
  if (margin >= t.partial) return "partial";
  return "failure";
}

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
 * The best tier the push bonus can reach from this margin, and the chance of
 * reaching it. Advisory, like the push overlay's preview: it reads the
 * default outcome thresholds, and the pushed envelope stays authoritative.
 * A bonus that isn't plain dice has no odds to show.
 */
function bestReach(
  resolution: FrameResolution,
  dice: BonusDice | undefined
): { tier: Tier; odds: number } {
  if (!dice) return { tier: resolution.tier, odds: 0 };
  const margin = resolution.roll.margin ?? 0;
  const tier = tierFor(margin + dice.count * dice.sides + dice.modifier);
  let hits = 0;
  let total = 0;
  for (const [bonus, n] of bonusDistribution(dice)) {
    total += n;
    if (tierFor(margin + bonus) === tier) hits += n;
  }
  return { tier, odds: total > 0 ? hits / total : 0 };
}

/**
 * The `awaiting` a paused beat carries for its resolution's offer, with a
 * fresh `decisionId`. Undefined when the resolution offers nothing, or the
 * frame has no stress costs to price the offer with.
 */
export function awaitingFor(
  resolution: FrameResolution | undefined,
  frame: Pick<GameFrame, "party" | "stressCosts">
): FrameAwaiting | undefined {
  const kind = decisionKindOf(resolution);
  const costs = frame.stressCosts;
  if (!kind || !resolution?.actorId || !costs) return undefined;
  const actorId = resolution.actorId;
  // An actor without a tracker gets the world's fresh one on their first spend.
  const stress = frame.party.find((c) => c.id === actorId)?.stress ?? costs.newTracker;

  if (kind === "resist" && resolution.resistable) {
    return {
      kind: "resist",
      decisionId: randomUUID(),
      actorId,
      severity: resolution.resistable.severity,
      stressMin: costs.resist.min,
      stressMax: costs.resist.max,
      traumaCertain: stress.current + costs.resist.min > stress.max,
    };
  }

  const dice = costs.pushBonus.dice;
  const reach = bestReach(resolution, dice);
  return {
    kind: "push",
    decisionId: randomUUID(),
    actorId,
    bonusDice: dice?.count ?? 1,
    stressCost: costs.push,
    bestReachableTier: reach.tier,
    bestReachOdds: reach.odds,
    traumaCertain: stress.current + costs.push > stress.max,
  };
}
