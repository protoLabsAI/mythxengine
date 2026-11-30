// @vitest-environment jsdom
/**
 * DecisionPanel tests — the docked decision shell (#863 Phase 1). Initial
 * focus lands on the safe button whenever stress is on the line, Tab
 * stays inside the panel, Escape does nothing, Enter fires the focused
 * button, and submit/error keep the panel open with the right buttons live.
 */
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { CharacterSnapshot, FrameAwaiting } from "@mythxengine/types";
import { DecisionPanel } from "../DecisionPanel";

function actor(stress: number): CharacterSnapshot {
  return {
    id: "char-1",
    name: "Marlowe",
    hp: 7,
    maxHp: 7,
    conditions: [],
    isPlayer: true,
    portraitUrl: null,
    stress: { current: stress, max: 9 },
  };
}

const stakes: FrameAwaiting = {
  kind: "stakes_confirm",
  decisionId: "d-stakes",
  actorId: "char-1",
  attempt: "Climb the bell tower",
  stakes: { position: "risky", effect: "standard", ability: "GRIT" },
  traumaCertain: false,
};

const push: FrameAwaiting = {
  kind: "push",
  decisionId: "d-push",
  actorId: "char-1",
  bonusDice: 1,
  stressCost: 2,
  bestReachableTier: "success",
  bestReachOdds: 0.5,
  traumaCertain: false,
};

const resist: FrameAwaiting = {
  kind: "resist",
  decisionId: "d-resist",
  actorId: "char-1",
  severity: "severe",
  stressMin: 1,
  stressMax: 3,
  traumaCertain: false,
};

const bargain: FrameAwaiting = {
  kind: "bargain",
  decisionId: "d-bargain",
  actorId: "char-1",
  offer: "The door opens, but the guards hear it.",
  cost: { stress: 1 },
};

function renderPanel(
  awaiting: FrameAwaiting,
  extra: Partial<React.ComponentProps<typeof DecisionPanel>> = {}
) {
  const onCommit = vi.fn();
  const onDecline = vi.fn();
  const utils = render(
    <>
      <button>Behind the panel</button>
      <DecisionPanel
        awaiting={awaiting}
        actor={actor(3)}
        onCommit={onCommit}
        onDecline={onDecline}
        {...extra}
      />
    </>
  );
  return { ...utils, onCommit, onDecline };
}

afterEach(cleanup);

describe("DecisionPanel", () => {
  it.each([
    [stakes, "Climb the bell tower", "Roll", "Rethink"],
    [push, "Push yourself?", "Push · 2 stress", "Accept"],
    [resist, "Resist the hook?", "Resist", "Take the hit"],
    [bargain, "Take the bargain?", "Take it", "Refuse"],
  ] as const)(
    "names the %#th decision by its heading and labels both buttons",
    (a, heading, commit, decline) => {
      renderPanel(a);
      expect(screen.getByRole("region", { name: heading })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: commit })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: decline })).toBeInTheDocument();
    }
  );

  it("focuses Roll first for stakes", () => {
    renderPanel(stakes);
    expect(screen.getByRole("button", { name: "Roll" })).toHaveFocus();
  });

  it("focuses Rethink first for stakes when trauma is certain, so Enter never rolls into it", () => {
    renderPanel({ ...stakes, traumaCertain: true });
    expect(screen.getByRole("button", { name: "Rethink" })).toHaveFocus();
  });

  it("shows the test line once when the stakes carry a testLabel", () => {
    renderPanel({
      ...stakes,
      stakes: { ...stakes.stakes, ability: "GRIT", difficulty: "hard" },
      testLabel: "GRIT · hard",
    });
    expect(screen.getAllByText("GRIT · hard")).toHaveLength(1);
  });

  it("keeps the chips' own test line when there is no testLabel", () => {
    renderPanel(stakes);
    expect(screen.getAllByText("GRIT")).toHaveLength(1);
  });

  it.each([
    [push, "Accept"],
    [resist, "Take the hit"],
    [bargain, "Refuse"],
  ] as const)(
    "focuses the safe (decline) button first when stress is on the line",
    (a, decline) => {
      renderPanel(a);
      expect(screen.getByRole("button", { name: decline })).toHaveFocus();
    }
  );

  it("refocuses the new decision's safe button when the decision changes", () => {
    const { rerender, onCommit, onDecline } = renderPanel(stakes);
    expect(screen.getByRole("button", { name: "Roll" })).toHaveFocus();
    rerender(
      <DecisionPanel awaiting={push} actor={actor(3)} onCommit={onCommit} onDecline={onDecline} />
    );
    expect(screen.getByRole("button", { name: "Accept" })).toHaveFocus();
  });

  it("traps Tab inside the panel in both directions", () => {
    renderPanel(push);
    const commit = screen.getByRole("button", { name: "Push · 2 stress" });
    const decline = screen.getByRole("button", { name: "Accept" });

    // Decline is last: Tab wraps to commit, never to the page behind.
    decline.focus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab" });
    expect(commit).toHaveFocus();

    // Commit is first: Shift+Tab wraps back to decline.
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab", shiftKey: true });
    expect(decline).toHaveFocus();

    // Focus outside the panel is pulled back in on the next Tab.
    screen.getByRole("button", { name: "Behind the panel" }).focus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab" });
    expect(commit).toHaveFocus();
  });

  it("does nothing on Escape", () => {
    const { onCommit, onDecline } = renderPanel(push);
    const decline = screen.getByRole("button", { name: "Accept" });
    fireEvent.keyDown(decline, { key: "Escape" });
    expect(onCommit).not.toHaveBeenCalled();
    expect(onDecline).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Push yourself?" })).toBeInTheDocument();
    expect(decline).toHaveFocus();
  });

  it("fires the focused button's handler on Enter", () => {
    const { onCommit, onDecline } = renderPanel(push);
    // A native <button> turns Enter into a click on itself; jsdom has no
    // default activation, so press Enter on whatever holds focus and
    // perform that activation explicitly.
    const pressEnter = () => {
      const focused = document.activeElement as HTMLElement;
      if (fireEvent.keyDown(focused, { key: "Enter" })) focused.click();
    };

    // Initial focus is the safe button: a stray Enter accepts, never spends.
    pressEnter();
    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab" });
    expect(screen.getByRole("button", { name: "Push · 2 stress" })).toHaveFocus();
    pressEnter();
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("disables both buttons while submitting and stays open", () => {
    renderPanel(push, { submitting: true });
    expect(screen.getByRole("region", { name: "Push yourself?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Push · 2 stress" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Accept" })).toBeDisabled();
  });

  it("on error shows the message, re-enables the buttons and focuses commit", () => {
    const { rerender, onCommit, onDecline } = renderPanel(push, { submitting: true });
    rerender(
      <DecisionPanel
        awaiting={push}
        actor={actor(3)}
        onCommit={onCommit}
        onDecline={onDecline}
        error="The GM didn't answer."
      />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("The GM didn't answer.");
    const commit = screen.getByRole("button", { name: "Push · 2 stress" });
    expect(commit).toBeEnabled();
    expect(screen.getByRole("button", { name: "Accept" })).toBeEnabled();
    expect(commit).toHaveFocus();
  });

  it("shows the push odds and the best reachable tier", () => {
    renderPanel(push, { currentTier: "partial" });
    expect(screen.getByText(/PUSH ADDS \+1 DIE/)).toBeInTheDocument();
    expect(screen.getByText(/50% → SUCCESS/)).toBeInTheDocument();
  });

  it("says when the push cannot improve the tier", () => {
    renderPanel(
      { ...push, bestReachableTier: "partial", bestReachOdds: 1 },
      { currentTier: "partial" }
    );
    expect(screen.getByText(/BEST CASE: STILL PARTIAL/)).toBeInTheDocument();
  });

  it("treats critical failure → failure as no upgrade, since both read FAILURE (#1135)", () => {
    renderPanel(
      { ...push, bestReachableTier: "failure", bestReachOdds: 0.6 },
      { currentTier: "critical_failure" }
    );
    expect(screen.getByText(/BEST CASE: STILL FAILURE/)).toBeInTheDocument();
    expect(screen.queryByText(/→ FAILURE/)).not.toBeInTheDocument();
    expect(screen.queryByText(/60%/)).not.toBeInTheDocument();
  });

  it("shows the odds line when a push lifts a critical failure to a visibly better tier", () => {
    renderPanel(
      { ...push, bestReachableTier: "partial", bestReachOdds: 0.25 },
      { currentTier: "critical_failure" }
    );
    expect(screen.getByText(/25% → PARTIAL/)).toBeInTheDocument();
    expect(screen.queryByText(/BEST CASE: STILL/)).not.toBeInTheDocument();
  });

  it("previews the cost on the stress bar", () => {
    const { container } = renderPanel(push);
    expect(container.querySelectorAll('[data-preview="true"]')).toHaveLength(2);
  });

  it("shows resist severity and stress range, and the bargain offer without odds", () => {
    renderPanel(resist);
    expect(screen.getByText(/costs 1–3 stress/)).toBeInTheDocument();
    cleanup();
    renderPanel(bargain);
    expect(screen.getByText("The door opens, but the guards hear it.")).toBeInTheDocument();
    expect(screen.getByText(/Cost: 1 stress/)).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it("marks trauma-certain decisions with the failure tokens and one warning sentence", () => {
    renderPanel({ ...push, traumaCertain: true });
    const panel = screen.getByRole("region", { name: "Push yourself?" });
    expect(panel.className).toContain("border-[var(--outcome-failure)]");
    expect(screen.getByRole("button", { name: "Push · 2 stress" }).className).toContain(
      "text-[var(--outcome-failure-foreground)]"
    );
    expect(screen.getByText(/This will break Marlowe/)).toBeInTheDocument();
  });

  it("words stakes_confirm trauma as conditional, since the roll has not happened (#983)", () => {
    renderPanel({ ...stakes, traumaCertain: true });
    expect(screen.getByText(/If this goes badly, Marlowe breaks: trauma\./)).toBeInTheDocument();
    expect(screen.queryByText(/trauma is certain/)).not.toBeInTheDocument();
  });

  it("computes bargain trauma from the actor's stress", () => {
    render(
      <DecisionPanel
        awaiting={{ ...bargain, cost: { stress: 2 } }}
        actor={actor(8)}
        onCommit={vi.fn()}
        onDecline={vi.fn()}
      />
    );
    expect(screen.getByText(/This will break Marlowe/)).toBeInTheDocument();
  });

  it("sets DecisionPanel's own labels, trauma line and buttons at the type floor (#998)", () => {
    const floor = "text-[length:var(--typo-label)]";
    const belowFloor = /text-\[(8|9|10)px\]/;
    const atFloor = (el: HTMLElement) => {
      expect(el.className).toContain(floor);
      expect(el.className).not.toMatch(belowFloor);
    };

    renderPanel({
      ...stakes,
      testLabel: "GRIT test",
      bestReachableTier: "success",
      traumaCertain: true,
    });
    atFloor(screen.getByText("GRIT test"));
    atFloor(screen.getByText(/Best case/));
    atFloor(screen.getByText(/If this goes badly/));
    atFloor(screen.getByRole("button", { name: "Roll" }));
    atFloor(screen.getByRole("button", { name: "Rethink" }));
    cleanup();

    renderPanel(push, { error: "Could not reach the GM" });
    atFloor(screen.getByText(/Marlowe · ST 3\/9/));
    atFloor(screen.getByRole("heading", { name: "Push yourself?" }));
    atFloor(screen.getByRole("alert"));
    atFloor(screen.getByText(/PUSH ADDS/).parentElement as HTMLElement);
  });
});
