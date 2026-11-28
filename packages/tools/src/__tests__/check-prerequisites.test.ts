/**
 * checkPrerequisites — the one gate behind get_available_leads,
 * suggest_lead_opportunity and get_unrevealed_clues (#932).
 *
 * One row per prerequisite kind the three former copies handled:
 * requiredFlags, blockedByFlags, timeWindow.after / .before (leads),
 * requiredEvidence and notBefore (portable clues).
 */

import { describe, it, expect } from "vitest";
import type { GameTime } from "@mythxengine/types";
import {
  checkPrerequisites,
  type PrerequisiteCheck,
  type PrerequisiteState,
  type Prerequisites,
} from "../shared/prerequisites.js";

function at(day: number, hour: number): GameTime {
  return { day, hour, minute: 0 };
}

function state(overrides: Partial<PrerequisiteState> = {}): PrerequisiteState {
  return { flags: [], gameTime: at(2, 12), evidenceIds: [], ...overrides };
}

interface Row {
  name: string;
  prerequisites: Prerequisites | undefined;
  state: PrerequisiteState;
  expected: PrerequisiteCheck;
}

const ok: PrerequisiteCheck = { available: true };

const rows: Row[] = [
  // none
  { name: "no prerequisites", prerequisites: undefined, state: state(), expected: ok },
  { name: "empty prerequisites", prerequisites: {}, state: state(), expected: ok },

  // requiredFlags
  {
    name: "requiredFlags: all set",
    prerequisites: { requiredFlags: ["a", "b"] },
    state: state({ flags: ["a", "b", "c"] }),
    expected: ok,
  },
  {
    name: "requiredFlags: one missing",
    prerequisites: { requiredFlags: ["a", "b"] },
    state: state({ flags: ["a"] }),
    expected: { available: false, reason: "Missing required flag: b" },
  },

  // blockedByFlags
  {
    name: "blockedByFlags: none set",
    prerequisites: { blockedByFlags: ["x"] },
    state: state({ flags: ["a"] }),
    expected: ok,
  },
  {
    name: "blockedByFlags: one set",
    prerequisites: { blockedByFlags: ["x", "y"] },
    state: state({ flags: ["y"] }),
    expected: { available: false, reason: "Blocked by flag: y" },
  },

  // requiredEvidence
  {
    name: "requiredEvidence: all found",
    prerequisites: { requiredEvidence: ["ev-1", "ev-2"] },
    state: state({ evidenceIds: ["ev-2", "ev-1"] }),
    expected: ok,
  },
  {
    name: "requiredEvidence: one missing",
    prerequisites: { requiredEvidence: ["ev-1", "ev-2"] },
    state: state({ evidenceIds: ["ev-1"] }),
    expected: { available: false, reason: "Missing evidence: ev-2" },
  },
  {
    name: "requiredEvidence: no evidence supplied",
    prerequisites: { requiredEvidence: ["ev-1"] },
    state: { flags: [], gameTime: at(2, 12) },
    expected: { available: false, reason: "Missing evidence: ev-1" },
  },

  // timeWindow.after (inclusive)
  {
    name: "timeWindow.after: earlier day",
    prerequisites: { timeWindow: { after: { day: 3, hour: 8 } } },
    state: state({ gameTime: at(2, 20) }),
    expected: { available: false, reason: "Not yet available (after Day 3, 8:00)" },
  },
  {
    name: "timeWindow.after: same day, earlier hour",
    prerequisites: { timeWindow: { after: { day: 2, hour: 13 } } },
    state: state({ gameTime: at(2, 12) }),
    expected: { available: false, reason: "Not yet available (after Day 2, 13:00)" },
  },
  {
    name: "timeWindow.after: exactly at the boundary",
    prerequisites: { timeWindow: { after: { day: 2, hour: 12 } } },
    state: state({ gameTime: at(2, 12) }),
    expected: ok,
  },

  // timeWindow.before (exclusive)
  {
    name: "timeWindow.before: still before",
    prerequisites: { timeWindow: { before: { day: 2, hour: 13 } } },
    state: state({ gameTime: at(2, 12) }),
    expected: ok,
  },
  {
    name: "timeWindow.before: exactly at the boundary",
    prerequisites: { timeWindow: { before: { day: 2, hour: 12 } } },
    state: state({ gameTime: at(2, 12) }),
    expected: { available: false, reason: "No longer available (before Day 2, 12:00)" },
  },
  {
    name: "timeWindow.before: later day",
    prerequisites: { timeWindow: { before: { day: 1, hour: 23 } } },
    state: state({ gameTime: at(2, 0) }),
    expected: { available: false, reason: "No longer available (before Day 1, 23:00)" },
  },
  {
    name: "timeWindow: inside after..before",
    prerequisites: { timeWindow: { after: { day: 1, hour: 0 }, before: { day: 3, hour: 0 } } },
    state: state({ gameTime: at(2, 12) }),
    expected: ok,
  },

  // notBefore (inclusive)
  {
    name: "notBefore: earlier hour",
    prerequisites: { notBefore: { day: 2, hour: 18 } },
    state: state({ gameTime: at(2, 12) }),
    expected: { available: false, reason: "Not available until Day 2, 18:00" },
  },
  {
    name: "notBefore: exactly at the boundary",
    prerequisites: { notBefore: { day: 2, hour: 12 } },
    state: state({ gameTime: at(2, 12) }),
    expected: ok,
  },
  {
    name: "notBefore: later day",
    prerequisites: { notBefore: { day: 1, hour: 18 } },
    state: state({ gameTime: at(2, 6) }),
    expected: ok,
  },

  // order: first failing reason wins
  {
    name: "order: requiredFlags reported before blockedByFlags",
    prerequisites: { requiredFlags: ["a"], blockedByFlags: ["x"] },
    state: state({ flags: ["x"] }),
    expected: { available: false, reason: "Missing required flag: a" },
  },
  {
    name: "order: blockedByFlags reported before time window",
    prerequisites: { blockedByFlags: ["x"], timeWindow: { after: { day: 9, hour: 0 } } },
    state: state({ flags: ["x"] }),
    expected: { available: false, reason: "Blocked by flag: x" },
  },
  {
    name: "order: requiredEvidence reported before notBefore",
    prerequisites: { requiredEvidence: ["ev-1"], notBefore: { day: 9, hour: 0 } },
    state: state(),
    expected: { available: false, reason: "Missing evidence: ev-1" },
  },
];

describe("checkPrerequisites", () => {
  it.each(rows)("$name", ({ prerequisites, state: s, expected }) => {
    expect(checkPrerequisites(prerequisites, s)).toEqual(expected);
  });
});
