/** @vitest-environment jsdom */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { z } from "zod";
import { WorldSituationSchema } from "@mythxengine/worlds";
import { SituationPage } from "../pages/SituationPage";
import type { ManifestLookup } from "../useWorldManifest";

// Read the shipped content, not a simplified hand-written stand-in that can
// silently drift from the world schema (the cause of this regression).
const packsDir = resolve(process.cwd(), "../../packages/mcp-server/bundled-packs/packs");
const situations = readdirSync(packsDir)
  .filter((file) => file.endsWith(".world.json"))
  .flatMap((file) => {
    const pack = z
      .object({ situations: z.record(z.string(), WorldSituationSchema) })
      .parse(JSON.parse(readFileSync(resolve(packsDir, file), "utf8")));
    return Object.values(pack.situations).map((entity) => ({ file, entity }));
  });
const lightsCameBack = situations.find(
  ({ entity }) => entity.id === "situation:the-lights-came-back"
)!.entity;

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("bundled situation rendering", () => {
  it.each(situations)(
    "renders $file / $entity.id without losing structured content",
    ({ entity }) => {
      const { container } = render(<SituationPage entity={entity} />);
      expect(screen.getByRole("heading", { name: entity.name, level: 1 })).toBeInTheDocument();
      for (const lead of entity.outgoingLeads) {
        expect(container.textContent).toContain(lead.information);
        expect(container.textContent).toContain(lead.discovery.description);
        expect(container.textContent).toContain(lead.targetSituationId);
      }
      for (const approach of entity.gmGuidance.anticipatedApproaches) {
        expect(container.textContent).toContain(approach.approach);
        expect(container.textContent).toContain(approach.response);
      }
      if (entity.clock) {
        expect(container.textContent).toContain(entity.clock.name);
        expect(container.textContent).toContain(entity.clock.doom);
      }
    }
  );

  it("links a lead to its target situation and discovery source, not the lead object", () => {
    const lead = lightsCameBack.outgoingLeads[0];
    const onNavigate = vi.fn();
    const lookup: ManifestLookup["lookup"] = (id) => {
      if (id === lead.targetSituationId) return { type: "situations", id };
      if (id === lead.discovery.sourceId) return { type: "npcs", id };
      return null;
    };
    render(<SituationPage entity={lightsCameBack} lookup={lookup} onNavigate={onNavigate} />);
    fireEvent.click(screen.getAllByRole("button", { name: lead.targetSituationId })[0]);
    expect(onNavigate).toHaveBeenLastCalledWith({ type: "situations", id: lead.targetSituationId });
    fireEvent.click(screen.getAllByRole("button", { name: lead.discovery.sourceId! })[0]);
    expect(onNavigate).toHaveBeenLastCalledWith({ type: "npcs", id: lead.discovery.sourceId });
  });

  it("shows canonical direct discovery and incoming lead fields", () => {
    const entity = WorldSituationSchema.parse({
      ...lightsCameBack,
      entryPoints: {
        incomingLeadIds: ["lead:royal-summons"],
        minimumLeadsTarget: 3,
        directDiscovery: [
          {
            method: "audience",
            description: "Attend the royal court.",
            locationId: "location:spire",
            npcId: "npc:king",
          },
        ],
      },
    });
    const { container } = render(<SituationPage entity={entity} />);
    for (const text of [
      "lead:royal-summons",
      "Attend the royal court.",
      "location:spire",
      "npc:king",
      "Target: 3 incoming leads",
    ]) {
      expect(container.textContent).toContain(text);
    }
  });
});
