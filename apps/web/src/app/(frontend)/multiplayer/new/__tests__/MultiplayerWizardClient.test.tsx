/**
 * MultiplayerWizardClient — the single world-pick step, session creation
 * and its error path (#989). The client has no loading state of its own
 * (world loading lives in WorldSelectionStep); its in-flight state is the
 * "Creating..." submit button.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { WorldSelectionStepProps } from "@/components/solo-wizard";
import MultiplayerWizardClient from "../MultiplayerWizardClient";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/multiplayer/new",
}));

vi.mock("@/components/layouts", () => ({
  GameViewport: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ScreenFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

// WorldSelectionStep fetches the world list itself; the stub exposes one
// pickable world so the wizard's own submit flow is what's under test.
vi.mock("@/components/solo-wizard", () => ({
  WorldSelectionStep: ({ selectedWorldId, onSelect }: WorldSelectionStepProps) => (
    <button
      type="button"
      aria-pressed={selectedWorldId === "amber-coast"}
      onClick={() => onSelect("amber-coast", "Amber Coast")}
    >
      Pick Amber Coast
    </button>
  ),
}));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createLobbyButton(): HTMLElement {
  return screen.getByRole("button", { name: /create lobby|creating/i });
}

beforeEach(() => {
  router.push.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("MultiplayerWizardClient", () => {
  it("renders the choose-world step with Create Lobby disabled until a world is picked", () => {
    vi.stubGlobal("fetch", vi.fn());
    render(<MultiplayerWizardClient />);

    expect(screen.getByText("CHOOSE WORLD")).toBeInTheDocument();
    expect(createLobbyButton()).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Pick Amber Coast" }));
    expect(screen.getByRole("button", { name: "Pick Amber Coast" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(createLobbyButton()).toBeEnabled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows Creating... while the session is created, then redirects to the lobby", async () => {
    let resolve: (r: Response) => void = () => {};
    const fetchMock = vi.fn(() => new Promise<Response>((r) => (resolve = r)));
    vi.stubGlobal("fetch", fetchMock);
    render(<MultiplayerWizardClient />);

    fireEvent.click(screen.getByRole("button", { name: "Pick Amber Coast" }));
    fireEvent.click(createLobbyButton());

    expect(await screen.findByText("Creating...")).toBeInTheDocument();
    expect(createLobbyButton()).toBeDisabled();

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/sessions/create");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      name: "Amber Coast Multiplayer Game",
      displayName: "Host",
      worldPackId: "amber-coast",
    });

    resolve(json({ sessionId: "sess-42" }));
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith("/lobby/sess-42"));
  });

  it("surfaces the server's error and re-enables Create Lobby when creation fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ error: "World pack not found" }, 404))
    );
    render(<MultiplayerWizardClient />);

    fireEvent.click(screen.getByRole("button", { name: "Pick Amber Coast" }));
    fireEvent.click(createLobbyButton());

    expect(await screen.findByText("World pack not found")).toBeInTheDocument();
    expect(createLobbyButton()).toBeEnabled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("falls back to a generic error when the failure body is not JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("gateway down", { status: 502 }))
    );
    render(<MultiplayerWizardClient />);

    fireEvent.click(screen.getByRole("button", { name: "Pick Amber Coast" }));
    fireEvent.click(createLobbyButton());

    expect(await screen.findByText("Failed to create session")).toBeInTheDocument();
  });
});
