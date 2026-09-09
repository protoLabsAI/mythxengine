// @vitest-environment jsdom
/**
 * PushOverlay tests — the decision must run on visible arithmetic:
 * the odds line shows the best reachable tier with its chance, the
 * trauma warning is unmissable when the cost guarantees it, and the
 * two buttons route to push/accept.
 */
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { CharacterSnapshot, FrameResolution } from "@mythxengine/types";
import { PushOverlay } from "../PushOverlay";

const resolution: FrameResolution = {
  tier: "failure",
  summary: "Marlowe failed at WIT (hard, controlled)",
  roll: { natural: 4, total: 8, margin: -2 },
  position: "controlled",
  effect: "great",
  gmMoves: [],
  clocksTicked: [],
  pushAvailable: true,
  actorId: "char-1",
};

function actor(stress: number): CharacterSnapshot {
  return {
    id: "char-1",
    name: "Marlowe",
    hp: 7,
    maxHp: 7,
    conditions: [],
    isPlayer: true,
    stress: { current: stress, max: 9 },
  };
}

afterEach(cleanup);

describe("PushOverlay", () => {
  it("contains keyboard focus until the outcome decision is made", () => {
    render(
      <>
        <button>Behind the decision</button>
        <PushOverlay resolution={resolution} actor={actor(0)} onPush={vi.fn()} onAccept={vi.fn()} />
      </>
    );
    const dialog = screen.getByRole("dialog", { name: "Push yourself?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const push = screen.getByRole("button", { name: /PUSH \(2 STRESS\)/ });
    const accept = screen.getByRole("button", { name: /ACCEPT THE FAILURE/ });
    expect(push).toHaveFocus();
    accept.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(push).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(accept).toHaveFocus();
  });
  it("shows the margin math with the best reachable tier and its odds", () => {
    render(
      <PushOverlay resolution={resolution} actor={actor(0)} onPush={vi.fn()} onAccept={vi.fn()} />
    );

    // Margin -2: bonus 2..6 reach ≥ 0 → 5 in 6 chance of SUCCESS.
    expect(screen.getByText(/MARGIN -2/)).toBeDefined();
    expect(screen.getByText(/5 IN 6 → SUCCESS/)).toBeDefined();
    expect(screen.queryByText(/trauma is certain/i)).toBeNull();
  });

  it("warns plainly when the push guarantees trauma", () => {
    render(
      <PushOverlay resolution={resolution} actor={actor(8)} onPush={vi.fn()} onAccept={vi.fn()} />
    );

    expect(screen.getByText(/WILL break Marlowe/i)).toBeDefined();
    expect(screen.getByText(/trauma is certain/i)).toBeDefined();
  });

  it("is honest when no bonus can change the tier", () => {
    render(
      <PushOverlay
        resolution={{ ...resolution, roll: { natural: 3, total: 3, margin: -11 } }}
        actor={actor(0)}
        onPush={vi.fn()}
        onAccept={vi.fn()}
      />
    );

    expect(screen.getByText(/BEST CASE: STILL FAILURE/)).toBeDefined();
  });

  it("routes the two buttons and disables them while busy", () => {
    const onPush = vi.fn();
    const onAccept = vi.fn();
    const { rerender } = render(
      <PushOverlay resolution={resolution} actor={actor(0)} onPush={onPush} onAccept={onAccept} />
    );

    fireEvent.click(screen.getByText(/PUSH \(2 STRESS\)/));
    expect(onPush).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText(/ACCEPT THE FAILURE/));
    expect(onAccept).toHaveBeenCalledTimes(1);

    rerender(
      <PushOverlay
        resolution={resolution}
        actor={actor(0)}
        onPush={onPush}
        onAccept={onAccept}
        busy
      />
    );
    fireEvent.click(screen.getByText(/PUSH \(2 STRESS\)/));
    expect(onPush).toHaveBeenCalledTimes(1);
  });
});
