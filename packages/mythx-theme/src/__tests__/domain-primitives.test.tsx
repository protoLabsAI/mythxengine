/**
 * Domain primitives (Batch G3) — SSR/static-render + metadata tests.
 *
 * Uses react-dom/server so the tests run in a plain node environment
 * (matching static-render.test.tsx). Interaction behavior (typewriter
 * ticks, click-to-skip) is covered by the Storybook play functions.
 */

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TypewriterText } from "../components/TypewriterText.js";
import { SegmentClock, REDACTED_CLOCK_LABEL } from "../components/SegmentClock.js";
import {
  OutcomeBadge,
  OUTCOME_TIERS,
  OUTCOME_TIER_IDS,
  isSuccessful,
  isPartialOrBetter,
  type OutcomeTier,
} from "../components/OutcomeBadge.js";
import { StakesChips, formatStakesTest } from "../components/StakesChips.js";
import { GrainVignette } from "../components/GrainVignette.js";
import { OUTCOME_CSS_VARS } from "../generator/css-generator.js";

describe("OUTCOME_TIERS metadata", () => {
  it("covers all five tiers with complete metadata", () => {
    expect(OUTCOME_TIER_IDS).toHaveLength(5);
    for (const tier of OUTCOME_TIER_IDS) {
      const meta = OUTCOME_TIERS[tier];
      expect(meta.label).toBeTruthy();
      expect(meta.shortLabel).toBeTruthy();
      expect(meta.bannerLabel).toBeTruthy();
      expect(meta.iconId).toMatch(/^ui-outcome-/);
      expect(meta.cssVar).toMatch(/^--outcome-/);
    }
  });

  it("cssVar values match the generator's token names", () => {
    expect(OUTCOME_TIERS.critical_success.cssVar).toBe(OUTCOME_CSS_VARS.criticalSuccess);
    expect(OUTCOME_TIERS.success.cssVar).toBe(OUTCOME_CSS_VARS.success);
    expect(OUTCOME_TIERS.partial.cssVar).toBe(OUTCOME_CSS_VARS.partial);
    expect(OUTCOME_TIERS.failure.cssVar).toBe(OUTCOME_CSS_VARS.failure);
    expect(OUTCOME_TIERS.critical_failure.cssVar).toBe(OUTCOME_CSS_VARS.criticalFailure);
  });

  it("outcome helper predicates match the five-tier semantics", () => {
    expect(isSuccessful("critical_success")).toBe(true);
    expect(isSuccessful("success")).toBe(true);
    expect(isSuccessful("partial")).toBe(false);
    expect(isPartialOrBetter("partial")).toBe(true);
    expect(isPartialOrBetter("failure")).toBe(false);
    expect(isPartialOrBetter("critical_failure")).toBe(false);
  });
});

describe("OutcomeBadge (static render)", () => {
  it.each(OUTCOME_TIER_IDS)("renders %s with its token and label", (tier) => {
    const html = renderToStaticMarkup(<OutcomeBadge outcome={tier} />);
    expect(html).toContain(OUTCOME_TIERS[tier].label);
    expect(html).toContain(OUTCOME_TIERS[tier].cssVar);
  });

  it("mini variant uses the short label and drops the icon", () => {
    const html = renderToStaticMarkup(<OutcomeBadge outcome="critical_success" variant="mini" />);
    expect(html).toContain("CRIT!");
    expect(html).not.toContain("Critical Success");
    expect(html).not.toContain("<svg");
  });

  it("returns null for an unknown outcome (streaming/incomplete args guard)", () => {
    const html = renderToStaticMarkup(
      <OutcomeBadge outcome={"garbage" as unknown as OutcomeTier} />
    );
    expect(html).toBe("");
  });
});

describe("SegmentClock (static render)", () => {
  it("renders label, count, and one segment per stage", () => {
    const html = renderToStaticMarkup(
      <SegmentClock label="Ritual" filled={4} total={6} mode="countdown" />
    );
    expect(html).toContain("Ritual");
    expect(html).toContain("4/6");
    // 6 segments: 4 filled (warning) + 2 empty
    expect(html.match(/--warning/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it("doom state shows TIME'S UP! for a complete countdown", () => {
    const html = renderToStaticMarkup(
      <SegmentClock label="Ritual" filled={6} total={6} mode="countdown" />
    );
    expect(html).toContain("TIME&#x27;S UP!");
    expect(html).toContain("animate-pixel-pulse");
  });

  it("progress mode completes with COMPLETE and success styling", () => {
    const html = renderToStaticMarkup(
      <SegmentClock label="Escape" filled={4} total={4} mode="progress" />
    );
    expect(html).toContain("COMPLETE");
    expect(html).toContain("--success");
  });

  it("paused clocks show the ⏸ marker and dim", () => {
    const html = renderToStaticMarkup(<SegmentClock label="Ritual" filled={2} total={6} paused />);
    expect(html).toContain("⏸");
    expect(html).toContain("opacity-60");
  });

  it("redacted clocks hide the label, count, fills, and doom text", () => {
    const html = renderToStaticMarkup(
      <SegmentClock label="The Betrayal" filled={3} total={4} redacted doom="You are betrayed" />
    );
    expect(html).toContain(REDACTED_CLOCK_LABEL);
    expect(html).not.toContain("The Betrayal");
    expect(html).not.toContain("3/4");
    expect(html).toContain("?/?");
    expect(html).not.toContain("You are betrayed");
  });

  it("pie variant renders the SVG ring with the count", () => {
    const html = renderToStaticMarkup(
      <SegmentClock label="Ritual" filled={2} total={6} variant="pie" />
    );
    expect(html).toContain("<svg");
    expect(html).toContain("2/6");
  });
});

describe("StakesChips (static render)", () => {
  const stakes = {
    position: "risky",
    effect: "standard",
    ability: "WIT",
    difficulty: "hard",
  } as const;

  it("inline variant renders position/effect/test with position color", () => {
    const html = renderToStaticMarkup(<StakesChips stakes={stakes} />);
    expect(html).toContain("risky");
    expect(html).toContain("standard");
    expect(html).toContain("WIT · hard");
    expect(html).toContain("--warning"); // risky
  });

  it("chips variant renders bordered pixel chips", () => {
    const html = renderToStaticMarkup(<StakesChips variant="chips" stakes={stakes} />);
    expect(html).toContain("border-pixel");
    expect(html).toContain("risky");
  });

  it("skill wins over ability in the test line", () => {
    expect(
      formatStakesTest({ position: "risky", effect: "standard", ability: "WIT", skill: "stealth" })
    ).toBe("stealth");
    expect(formatStakesTest({ position: "risky", effect: "standard" })).toBe("");
  });

  it("desperate position paints error", () => {
    const html = renderToStaticMarkup(
      <StakesChips stakes={{ position: "desperate", effect: "limited" }} />
    );
    expect(html).toContain("--error");
  });

  it.each(["inline", "chips"] as const)(
    "%s variant shows just the test line when there's no position or effect",
    (variant) => {
      // A world without position and effect frames a roll by its test alone
      const html = renderToStaticMarkup(
        <StakesChips variant={variant} stakes={{ ability: "STR", difficulty: "hard" }} />
      );
      expect(html).toContain("STR · hard");
      for (const word of ["risky", "standard", "undefined", "--warning", "--foreground-muted"]) {
        expect(html).not.toContain(word);
      }
    }
  );
});

describe("TypewriterText (static render)", () => {
  it("enabled={false} renders the full text immediately, no cursor", () => {
    const html = renderToStaticMarkup(<TypewriterText text="HELLO SAILOR" enabled={false} />);
    // Full text appears both in the visible slice and the SR copy.
    expect(html.match(/HELLO SAILOR/g)?.length).toBe(2);
    expect(html).not.toContain("▌");
  });

  it("animated render starts empty with a blinking cursor and SR copy of the full text", () => {
    const html = renderToStaticMarkup(<TypewriterText text="HELLO SAILOR" />);
    expect(html).toContain("animate-pixel-blink");
    expect(html).toContain("▌");
    expect(html).toContain("sr-only");
    // SR copy carries the full text even before any reveal ticks.
    expect(html).toContain("HELLO SAILOR");
  });

  it("respects the `as` element", () => {
    const html = renderToStaticMarkup(<TypewriterText text="x" as="p" enabled={false} />);
    expect(html).toMatch(/^<p/);
  });
});

describe("GrainVignette (static render)", () => {
  it("renders a pointer-events-none aria-hidden overlay with grain + vignette layers", () => {
    const html = renderToStaticMarkup(<GrainVignette />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("pointer-events:none");
    expect(html).toContain("radial-gradient");
    expect(html).toContain("fractalNoise");
    expect(html).toContain("--background-primary");
  });

  it("position + strength props are applied", () => {
    const html = renderToStaticMarkup(
      <GrainVignette position="absolute" vignette={0.8} grain={0.1} zIndex={50} />
    );
    expect(html).toContain("position:absolute");
    expect(html).toContain("80%");
    expect(html).toContain("opacity:0.1");
    expect(html).toContain("z-index:50");
  });
});
