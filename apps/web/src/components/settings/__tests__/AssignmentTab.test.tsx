/**
 * Tests for AssignmentTab — verifies the tier and role dropdowns build options
 * from the connection list and emit ConnectionModelRef updates correctly.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AssignmentTab } from "../tabs/AssignmentTab";
import type { Connection, TierRoleAssignment } from "@mythxengine/agents/config";

function makeConnection(overrides: Partial<Connection> = {}): Connection {
  return {
    id: "c1",
    kind: "anthropic",
    name: "Anthropic",
    apiKey: "sk-x",
    availableModels: ["claude-opus-4-7", "claude-sonnet-4-6"],
    enabled: true,
    ...overrides,
  } as Connection;
}

const EMPTY_ASSIGNMENT: TierRoleAssignment = { tiers: {}, roles: {} };

describe("AssignmentTab", () => {
  it("shows the empty-connections hint when none are configured", () => {
    render(<AssignmentTab connections={[]} assignment={EMPTY_ASSIGNMENT} onChange={() => {}} />);
    expect(screen.getByText(/Add a Connection/i)).toBeInTheDocument();
  });

  it("emits a tier ref when the smart dropdown changes", () => {
    const onChange = vi.fn();
    const conn = makeConnection();
    render(
      <AssignmentTab connections={[conn]} assignment={EMPTY_ASSIGNMENT} onChange={onChange} />
    );

    // Three tier dropdowns + (no role overrides until expanded). First three
    // are fast / smart / creative.
    const dropdowns = screen.getAllByRole("combobox");
    const smart = dropdowns[1]; // fast=0, smart=1, creative=2
    fireEvent.change(smart, { target: { value: "c1::claude-opus-4-7" } });

    expect(onChange).toHaveBeenCalledOnce();
    const next = onChange.mock.calls[0][0] as TierRoleAssignment;
    expect(next.tiers.smart).toEqual({ connectionId: "c1", modelId: "claude-opus-4-7" });
  });

  it("clearing a tier dropdown removes it from the assignment", () => {
    const onChange = vi.fn();
    const conn = makeConnection();
    const assignment: TierRoleAssignment = {
      tiers: { smart: { connectionId: "c1", modelId: "claude-opus-4-7" } },
      roles: {},
    };
    render(<AssignmentTab connections={[conn]} assignment={assignment} onChange={onChange} />);

    const dropdowns = screen.getAllByRole("combobox");
    fireEvent.change(dropdowns[1], { target: { value: "" } });

    const next = onChange.mock.calls[0][0] as TierRoleAssignment;
    expect(next.tiers.smart).toBeUndefined();
  });

  it("flags missing connection in the option list", () => {
    const onChange = vi.fn();
    const conn = makeConnection();
    const assignment: TierRoleAssignment = {
      // Points at a connection that no longer exists in the list (deleted)
      tiers: { smart: { connectionId: "ghost", modelId: "old-model" } },
      roles: {},
    };
    render(<AssignmentTab connections={[conn]} assignment={assignment} onChange={onChange} />);
    expect(screen.getByText(/missing connection.*old-model/i)).toBeInTheDocument();
  });

  it("Show role overrides reveals one dropdown per role", () => {
    const onChange = vi.fn();
    const conn = makeConnection();
    render(
      <AssignmentTab connections={[conn]} assignment={EMPTY_ASSIGNMENT} onChange={onChange} />
    );

    const toggle = screen.getByRole("button", { name: /show role overrides/i });
    fireEvent.click(toggle);

    // 3 tier dropdowns + 9 role dropdowns
    expect(screen.getAllByRole("combobox")).toHaveLength(12);
  });

  it("lists the gm-narrator role on the fast tier and the orchestrator on creative", () => {
    const conn = makeConnection();
    render(
      <AssignmentTab connections={[conn]} assignment={EMPTY_ASSIGNMENT} onChange={() => {}} />
    );

    fireEvent.click(screen.getByRole("button", { name: /show role overrides/i }));

    const narrator = screen.getByText("GM Narrator");
    expect(narrator).toHaveTextContent(/defaults to fast/);
    const orchestrator = screen.getByText("Orchestrator (GM)");
    expect(orchestrator).toHaveTextContent(/defaults to creative/);
  });

  it("clear-all wipes both tiers and roles", () => {
    const onChange = vi.fn();
    const conn = makeConnection();
    const assignment: TierRoleAssignment = {
      tiers: { smart: { connectionId: "c1", modelId: "claude-opus-4-7" } },
      roles: { "world-generator": { connectionId: "c1", modelId: "claude-sonnet-4-6" } },
    };
    render(<AssignmentTab connections={[conn]} assignment={assignment} onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: /clear all assignments/i }));

    expect(onChange).toHaveBeenCalledWith({ tiers: {}, roles: {} });
  });
});
