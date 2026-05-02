/**
 * Smoke tests for the 4 newly-specialized SourcebookPages.
 *
 * Each page used to fall through to GenericPage; this PR replaces them
 * with type-specific layouts. The tests verify that:
 *   1. Each page renders its entity's name and description
 *   2. Each page surfaces the type-specific signature field that the
 *      generic fallback wouldn't have rendered with structure
 *   3. Pages tolerate missing optional fields without throwing
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ConditionPage } from "../pages/ConditionPage";
import { FactionPage } from "../pages/FactionPage";
import { SituationPage } from "../pages/SituationPage";
import { ArcPage } from "../pages/ArcPage";

beforeEach(() => {
  if (typeof window !== "undefined" && !window.matchMedia) {
    window.matchMedia = (() =>
      ({
        matches: false,
        media: "",
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as unknown as typeof window.matchMedia;
  }
});

describe("ConditionPage", () => {
  it("renders mechanics + duration + severity", () => {
    const { container } = render(
      <ConditionPage
        entity={{
          id: "poisoned",
          name: "Poisoned",
          description: "Toxic substance courses through your veins.",
          mechanics: "-2 to all checks; d4 damage at start of turn",
          duration: "rounds",
          severity: "moderate",
          cure: "Antitoxin or Constitution save (DC 12)",
        }}
      />
    );
    expect(screen.getByText(/Poisoned/i)).toBeInTheDocument();
    // DropCap splits the first character into a separate span; use
    // container.textContent for prose assertions.
    expect(container.textContent).toMatch(/Toxic substance courses/);
    expect(screen.getByText(/-2 to all checks/i)).toBeInTheDocument();
    expect(screen.getByText(/Antitoxin/i)).toBeInTheDocument();
    expect(screen.getByText(/^moderate$/i)).toBeInTheDocument();
    expect(screen.getByText(/^ROUNDS$/i)).toBeInTheDocument();
  });

  it("tolerates a minimal entity with only id+name", () => {
    expect(() => render(<ConditionPage entity={{ id: "x", name: "Bare" }} />)).not.toThrow();
    expect(screen.getByText(/Bare/i)).toBeInTheDocument();
  });
});

describe("FactionPage", () => {
  it("renders goals + territory + key members", () => {
    render(
      <FactionPage
        entity={{
          id: "old-blood",
          name: "Old Blood",
          description: "An ancient mercantile cabal.",
          goals: ["Reclaim the harbor", "Discredit the new council"],
          territory: ["harbor-district", "warehouse-7"],
          keyMembers: ["captain-ravens"],
          relationships: {
            "new-council": { attitude: "hostile", reason: "Power struggle." },
          },
        }}
      />
    );
    expect(screen.getByText(/Old Blood/i)).toBeInTheDocument();
    expect(screen.getByText(/Reclaim the harbor/i)).toBeInTheDocument();
    expect(screen.getByText(/harbor-district/i)).toBeInTheDocument();
    expect(screen.getByText(/captain-ravens/i)).toBeInTheDocument();
    expect(screen.getByText(/^hostile$/i)).toBeInTheDocument();
  });

  it("tolerates a minimal entity", () => {
    expect(() => render(<FactionPage entity={{ id: "x", name: "Bare" }} />)).not.toThrow();
  });
});

describe("SituationPage", () => {
  it("renders status + stakes + actors with default actions", () => {
    render(
      <SituationPage
        entity={{
          id: "harbor-fire",
          name: "The Harbor Fire",
          description: "Flames sweep the dockyards.",
          status: "active",
          stakes: {
            risks: ["Half the docks burn down"],
            opportunities: ["Heroic rescue glory"],
            ifIgnored: "Fire spreads; the warehouse district is lost.",
          },
          actors: [
            {
              entityId: "captain-ravens",
              agenda: "Save the docks",
              defaultAction: { now: "Organize bucket brigades", ifIgnored1Step: "Calls in favors" },
              isPrimaryAntagonist: false,
            },
          ],
          locations: { primary: ["harbor-district"] },
        }}
      />
    );
    expect(screen.getByText(/The Harbor Fire/i)).toBeInTheDocument();
    expect(screen.getByText(/^active$/i)).toBeInTheDocument();
    expect(screen.getByText(/Fire spreads/i)).toBeInTheDocument();
    expect(screen.getByText(/Save the docks/i)).toBeInTheDocument();
    expect(screen.getByText(/Organize bucket brigades/i)).toBeInTheDocument();
    expect(screen.getByText(/harbor-district/i)).toBeInTheDocument();
  });

  it("tolerates a minimal entity", () => {
    expect(() => render(<SituationPage entity={{ id: "x", name: "Bare" }} />)).not.toThrow();
  });
});

describe("ArcPage", () => {
  it("renders status + central conflict + structure + situations", () => {
    const { container } = render(
      <ArcPage
        entity={{
          id: "harbor-arc",
          name: "Harbor Arc",
          description: "The struggle for control of the docks.",
          status: "active",
          tension: {
            centralConflict: "Old families vs new merchants",
            source: "Decades of resentment",
          },
          situationIds: ["harbor-fire", "warehouse-heist"],
          structure: { type: "funnel", climax: "harbor-fire" },
          themes: ["betrayal", "redemption"],
        }}
      />
    );
    expect(screen.getByText(/Harbor Arc/i)).toBeInTheDocument();
    expect(container.textContent).toMatch(/Old families vs new merchants/);
    expect(container.textContent).toMatch(/Decades of resentment/);
    expect(screen.getAllByText(/Funnel/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/harbor-fire/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/betrayal/i)).toBeInTheDocument();
  });

  it("tolerates a minimal entity", () => {
    expect(() => render(<ArcPage entity={{ id: "x", name: "Bare" }} />)).not.toThrow();
  });
});
