// @vitest-environment jsdom
/**
 * CombatBand — the live targeting row pinned above the parser input
 * (#1291 M2.3). One button per enemy; clicking fires `onTarget` with that
 * enemy's id, the controlled `targetId` shows as aria-pressed, and a downed
 * enemy (or a disabled band) can't be targeted (#1328).
 */
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { FrameCombat } from "@mythxengine/types";
import { CombatBand } from "../bands/CombatBand";

const combat: FrameCombat = {
  round: 2,
  enemies: [
    {
      id: "goblin",
      name: "Goblin",
      hp: 4,
      maxHp: 7,
      tier: "minion",
      conditions: [],
      portraitUrl: null,
    },
    {
      id: "ogre",
      name: "Ogre",
      hp: 12,
      maxHp: 20,
      tier: "elite",
      conditions: ["Bleeding"],
      portraitUrl: null,
    },
    {
      id: "rat",
      name: "Rat",
      hp: 0,
      maxHp: 3,
      tier: "minion",
      conditions: [],
      portraitUrl: null,
    },
  ],
  initiative: [
    { id: "char-1", name: "Marlowe", isEnemy: false, active: true },
    { id: "goblin", name: "Goblin", isEnemy: true, active: false },
  ],
};

afterEach(cleanup);

const target = (name: RegExp) => screen.getByRole("button", { name });

describe("CombatBand", () => {
  it("renders one targeting button per enemy", () => {
    render(<CombatBand combat={combat} onTarget={() => {}} />);
    expect(screen.getAllByRole("button")).toHaveLength(3);
  });

  it("fires onTarget with the chosen enemy's id", () => {
    const onTarget = vi.fn();
    render(<CombatBand combat={combat} onTarget={onTarget} />);
    fireEvent.click(target(/Ogre/));
    expect(onTarget).toHaveBeenCalledTimes(1);
    expect(onTarget).toHaveBeenCalledWith("ogre");
    fireEvent.click(target(/Goblin/));
    expect(onTarget).toHaveBeenLastCalledWith("goblin");
  });

  it("marks only the controlled target as pressed", () => {
    const { rerender } = render(<CombatBand combat={combat} targetId="goblin" />);
    expect(target(/Goblin/)).toHaveAttribute("aria-pressed", "true");
    expect(target(/Ogre/)).toHaveAttribute("aria-pressed", "false");
    rerender(<CombatBand combat={combat} targetId="ogre" />);
    expect(target(/Goblin/)).toHaveAttribute("aria-pressed", "false");
    expect(target(/Ogre/)).toHaveAttribute("aria-pressed", "true");
  });

  it("presses nothing with no target", () => {
    render(<CombatBand combat={combat} targetId={null} />);
    for (const b of screen.getAllByRole("button")) {
      expect(b).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("disables a downed enemy so it can't be targeted", () => {
    const onTarget = vi.fn();
    render(<CombatBand combat={combat} onTarget={onTarget} />);
    const rat = target(/Rat/);
    expect(rat).toBeDisabled();
    fireEvent.click(rat);
    expect(onTarget).not.toHaveBeenCalled();
    expect(target(/Goblin/)).toBeEnabled();
  });

  it("disables every target while the band is disabled", () => {
    const onTarget = vi.fn();
    render(<CombatBand combat={combat} onTarget={onTarget} disabled />);
    for (const b of screen.getAllByRole("button")) {
      expect(b).toBeDisabled();
      fireEvent.click(b);
    }
    expect(onTarget).not.toHaveBeenCalled();
  });

  it("clicking without an onTarget handler doesn't throw", () => {
    render(<CombatBand combat={combat} />);
    expect(() => fireEvent.click(target(/Goblin/))).not.toThrow();
  });
});
