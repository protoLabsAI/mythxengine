/**
 * get_gm_guidance "resolution" mode teaches the same roll test as the frame
 * GM prompt (#1247, #1253): roll only when the outcome is uncertain, something
 * opposes the PC, and failure has a real consequence — never the old
 * "uncertain outcome, meaningful stakes, opposition exists" rule.
 */

import { describe, it, expect } from "vitest";
import { generateResolutionGuidance } from "../gm-guidance/helpers.js";

function expectRollTest(suggestions: string[]): void {
  const text = suggestions.join("\n");
  expect(text).toContain("Roll only when all three hold");
  expect(text).toContain("the outcome is genuinely uncertain");
  expect(text).toContain("failure would change the situation: a cost, harm, a lost chance");
  expect(text).toContain("If you can't name what failure costs, don't roll");
  expect(text).not.toContain("opposition exists");
  expect(text).not.toContain("meaningful stakes");
  expect(text).not.toContain("Are stakes meaningful");
}

describe("generateResolutionGuidance", () => {
  it("without an action, states the roll test, the no-roll list and one roll per action", () => {
    const { suggestions } = generateResolutionGuidance();
    expectRollTest(suggestions);
    const text = suggestions.join("\n");
    expect(text).toContain("No roll for: moving through a space with no hazard");
    expect(text).toContain("talking to an ally or companion");
    expect(text).toContain("routine actions of the character's trade");
    expect(text).toContain("At most one roll per player action outside combat");
    expect(text).toContain("Never roll again to retry the same action in the same turn");
  });

  it("with an unclassified action, asks what failure would cost", () => {
    const { suggestions } = generateResolutionGuidance("climb the rigging");
    expectRollTest(suggestions);
    expect(suggestions).toContain("Name what failure would cost here. If you can't, don't roll");
  });

  it("with a classified action, still leads with the roll test", () => {
    const { suggestions } = generateResolutionGuidance("search the desk");
    expectRollTest(suggestions);
    expect(suggestions[0]).toContain("Roll only when all three hold");
    expect(suggestions.join("\n")).not.toContain("If hidden, WIT test");
  });

  it.each(["search the room", "talk to the dockmaster", "attack the guard", "sneak past"])(
    "with action %j, includes the no-roll list and the one-roll rule",
    (action) => {
      const { suggestions } = generateResolutionGuidance(action);
      expectRollTest(suggestions);
      const text = suggestions.join("\n");
      expect(text).toContain("No roll for: moving through a space with no hazard");
      expect(text).toContain("looking around or examining something that isn't dangerous");
      expect(text).toContain("At most one roll per player action outside combat");
      expect(text).toContain("Never roll again to retry the same action in the same turn");
    }
  );

  it("search and talk branches roll only when failure would cost something", () => {
    for (const action of ["search the room", "look around", "persuade the clerk"]) {
      const text = generateResolutionGuidance(action).suggestions.join("\n");
      expect(text).toContain("failure would cost something");
      expect(text).not.toContain("WIT test if outcome uncertain");
      expect(text).not.toContain("If hidden, WIT test");
    }
  });
});
