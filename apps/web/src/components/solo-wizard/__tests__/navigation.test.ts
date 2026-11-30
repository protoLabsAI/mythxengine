import { describe, expect, it } from "vitest";
import { canNavigateToStep, canProceed, initialWizardState, wizardReducer } from "../types";
import type { WizardState } from "../types";

const picked: WizardState = {
  ...initialWizardState,
  step: 3,
  worldId: "w1",
  worldName: "World",
  archetypeId: "a1",
  archetypeName: "Archetype",
  characterName: "   ",
};

describe("step 4 navigation with a blank name", () => {
  it("canNavigateToStep, canProceed and GO_TO_STEP all allow it", () => {
    expect(canNavigateToStep(picked, 4)).toBe(true);
    expect(canNavigateToStep({ ...picked, characterName: "" }, 4)).toBe(true);
    expect(canProceed(picked)).toBe(true);
    expect(wizardReducer(picked, { type: "GO_TO_STEP", step: 4 }).step).toBe(4);
  });

  it("still requires a world and an archetype", () => {
    expect(canNavigateToStep({ ...picked, archetypeId: null }, 4)).toBe(false);
    expect(canNavigateToStep({ ...picked, worldId: null }, 4)).toBe(false);
  });
});
