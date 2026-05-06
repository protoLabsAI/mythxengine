/**
 * Tests for ConnectionsTab — covers the row markup, the Test button +
 * health-badge state, and the Add/Edit/Delete callbacks.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ConnectionsTab } from "../tabs/ConnectionsTab";
import type { Connection } from "@mythxengine/agents/config";

function makeConnection(overrides: Partial<Connection> = {}): Connection {
  return {
    id: "c1",
    kind: "anthropic",
    name: "My Anthropic",
    apiKey: "sk-x",
    availableModels: ["claude-opus-4-7"],
    enabled: true,
    ...overrides,
  } as Connection;
}

describe("ConnectionsTab", () => {
  it("shows the empty-state hint when there are no connections", () => {
    render(<ConnectionsTab connections={[]} />);
    expect(screen.getByText(/no connections yet/i)).toBeInTheDocument();
  });

  it("renders connection name, kind label, and model count", () => {
    render(<ConnectionsTab connections={[makeConnection()]} />);
    expect(screen.getByText("My Anthropic")).toBeInTheDocument();
    expect(screen.getByText(/Anthropic · 1 model$/i)).toBeInTheDocument();
  });

  it("renders an OK health badge when health.status === 'ok'", () => {
    const conn = makeConnection({
      health: { status: "ok", latency: 142, lastCheck: "2026-05-05T00:00:00Z" },
    });
    render(<ConnectionsTab connections={[conn]} />);
    // Latency string is shown verbatim in the badge.
    expect(screen.getByLabelText(/healthy, 142ms/i)).toBeInTheDocument();
  });

  it("renders a fail badge with the upstream error in the title", () => {
    const conn = makeConnection({
      health: {
        status: "fail",
        error: "Anthropic /v1/models returned 401",
        lastCheck: "2026-05-05T00:00:00Z",
      },
    });
    render(<ConnectionsTab connections={[conn]} />);
    const badge = screen.getByLabelText(/failed: anthropic.*401/i);
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveAttribute("title", "Anthropic /v1/models returned 401");
  });

  it("calls onTest with the row id when the Test button is clicked, and toggles the testing badge", async () => {
    // Build a manually-resolvable promise so we can hold the in-flight state
    // open long enough to assert "Testing…" before letting the spinner clear.
    // A captured-let pattern + optional-chain trips TS2349 in stricter
    // configs because TS narrows the closure-captured binding to its
    // initializer type — using an explicit Promise constructor + a typed
    // resolver reference avoids the ambiguity entirely.
    let resolveOnTest: () => void = () => {};
    const pending = new Promise<void>((resolve) => {
      resolveOnTest = resolve;
    });
    const onTest = vi.fn(() => pending);
    render(<ConnectionsTab connections={[makeConnection()]} onTest={onTest} />);

    fireEvent.click(screen.getByRole("button", { name: /^test$/i }));
    // Mid-flight badge appears, button shows "Testing…"
    await waitFor(() => {
      expect(screen.getByLabelText(/^testing$/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /testing…/i })).toBeDisabled();
    expect(onTest).toHaveBeenCalledWith("c1");

    // Resolving the promise clears the in-flight state.
    resolveOnTest();
    await waitFor(() => {
      expect(screen.queryByLabelText(/^testing$/i)).toBeNull();
    });
  });

  it("hides the Delete button on built-in connections", () => {
    const builtin = makeConnection({ id: "builtin", builtin: true, name: "Built-in" });
    render(
      <ConnectionsTab
        connections={[builtin]}
        onDelete={() => {}}
        onEdit={() => {}}
        onTest={() => {}}
      />
    );
    expect(screen.queryByRole("button", { name: /delete/i })).toBeNull();
    // Edit + Test still work on built-in.
    expect(screen.getByRole("button", { name: /^edit$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^test$/i })).toBeInTheDocument();
  });
});
