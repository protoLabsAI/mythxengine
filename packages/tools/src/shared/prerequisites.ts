/**
 * Prerequisite gate shared by leads (`get_available_leads`,
 * `suggest_lead_opportunity`) and portable clues (`get_unrevealed_clues`).
 *
 * Pure: state in, verdict out. Leads use flags + a time window; clues use
 * flags, investigation evidence, and a `notBefore` time. One shape covers
 * both so every caller gets the same rules.
 */

import type { GameTime } from "@mythxengine/types";

/** A day + hour point in game time. */
export interface PrerequisiteTime {
  day: number;
  hour: number;
}

/** Every prerequisite kind a lead or clue can carry. */
export interface Prerequisites {
  /** Every flag must be set. */
  requiredFlags?: string[];
  /** Any of these flags being set blocks it. */
  blockedByFlags?: string[];
  /** Every evidence id must be on some investigation's board. */
  requiredEvidence?: string[];
  /** Available from `after` (inclusive) until `before` (exclusive). */
  timeWindow?: {
    after?: PrerequisiteTime;
    before?: PrerequisiteTime;
  };
  /** Not available before this time (inclusive start). */
  notBefore?: PrerequisiteTime;
}

/** The session state a prerequisite check reads. */
export interface PrerequisiteState {
  flags: string[];
  gameTime: GameTime;
  /** Evidence ids discovered across all investigations. */
  evidenceIds?: string[];
}

export interface PrerequisiteCheck {
  available: boolean;
  reason?: string;
}

function isBefore(time: GameTime, point: PrerequisiteTime): boolean {
  return time.day < point.day || (time.day === point.day && time.hour < point.hour);
}

/**
 * Check whether a lead's or clue's prerequisites are met. Returns the
 * first failing reason, checked in order: required flags, blocking flags,
 * required evidence, time window, notBefore.
 */
export function checkPrerequisites(
  prerequisites: Prerequisites | undefined,
  state: PrerequisiteState
): PrerequisiteCheck {
  if (!prerequisites) {
    return { available: true };
  }

  const { flags, gameTime } = state;

  if (prerequisites.requiredFlags) {
    for (const flag of prerequisites.requiredFlags) {
      if (!flags.includes(flag)) {
        return { available: false, reason: `Missing required flag: ${flag}` };
      }
    }
  }

  if (prerequisites.blockedByFlags) {
    for (const flag of prerequisites.blockedByFlags) {
      if (flags.includes(flag)) {
        return { available: false, reason: `Blocked by flag: ${flag}` };
      }
    }
  }

  if (prerequisites.requiredEvidence) {
    const evidenceIds = state.evidenceIds ?? [];
    for (const evidenceId of prerequisites.requiredEvidence) {
      if (!evidenceIds.includes(evidenceId)) {
        return { available: false, reason: `Missing evidence: ${evidenceId}` };
      }
    }
  }

  if (prerequisites.timeWindow) {
    const { after, before } = prerequisites.timeWindow;

    if (after && isBefore(gameTime, after)) {
      return {
        available: false,
        reason: `Not yet available (after Day ${after.day}, ${after.hour}:00)`,
      };
    }

    if (before && !isBefore(gameTime, before)) {
      return {
        available: false,
        reason: `No longer available (before Day ${before.day}, ${before.hour}:00)`,
      };
    }
  }

  if (prerequisites.notBefore) {
    const { day, hour } = prerequisites.notBefore;
    if (isBefore(gameTime, prerequisites.notBefore)) {
      return { available: false, reason: `Not available until Day ${day}, ${hour}:00` };
    }
  }

  return { available: true };
}
