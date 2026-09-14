/**
 * Smoke tests for /play — the Continue (save-file) screen.
 *
 * The route was the March multiplayer lobby; handoffs/036 (WS-A) turned
 * it into the save-file screen, so the breadcrumb reads "Continue".
 *
 * Verifies the chrome wires correctly:
 *   - Breadcrumb chain Home → Continue with right semantics
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { act, render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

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
  // Sessions API returns empty list — keeps the page in its default
  // empty-state without hammering the test harness with cards.
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify({ sessions: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
    )
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Continue screen — chrome", () => {
  it("renders the Home → Continue breadcrumb chain", async () => {
    const { PlayClient } = await import("../Client");
    render(<PlayClient />);

    const nav = screen.getAllByRole("navigation", { name: /breadcrumb/i })[0];

    const home = within(nav).getByRole("link", { name: /home/i });
    expect(home).toHaveAttribute("href", "/");

    const current = within(nav).getByText("Continue");
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current.tagName).not.toBe("A");
  });

  it.each(["http", "schema"])("separates a %s failure from an empty run list", async (kind) => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        kind === "http"
          ? new Response(JSON.stringify({ error: "raw details" }), { status: 500 })
          : new Response(JSON.stringify({ sessions: "not-an-array" }), { status: 200 })
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ sessions: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    const { PlayClient } = await import("../Client");
    render(<PlayClient />);

    expect((await screen.findAllByRole("alert"))[0]).toHaveTextContent("Runs could not be loaded");
    expect(screen.queryByText("No runs yet")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[0]);
    expect((await screen.findAllByText("No runs yet"))[0]).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("ignores a response from an effect generation that was already cleaned up", async () => {
    let resolveOld!: (value: Response) => void;
    const oldResponse = new Promise<Response>((resolve) => {
      resolveOld = resolve;
    });
    const signals: AbortSignal[] = [];
    const fetcher = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.signal) signals.push(init.signal);
      if (fetcher.mock.calls.length === 1) return oldResponse;
      return Promise.resolve(
        new Response(
          JSON.stringify({
            sessions: [
              {
                id: "new-run",
                name: "Current run",
                lastActivity: "now",
                href: "/frame/new-run",
              },
            ],
          }),
          { status: 200 }
        )
      );
    });
    vi.stubGlobal("fetch", fetcher);
    const { PlayClient } = await import("../Client");
    render(
      <React.StrictMode>
        <PlayClient />
      </React.StrictMode>
    );

    expect((await screen.findAllByText("Current run"))[0]).toBeInTheDocument();
    expect(signals[0].aborted).toBe(true);
    await act(async () =>
      resolveOld(
        new Response(
          JSON.stringify({
            sessions: [
              {
                id: "old-run",
                name: "Stale run",
                lastActivity: "earlier",
                href: "/frame/old-run",
              },
            ],
          }),
          { status: 200 }
        )
      )
    );
    expect(screen.queryByText("Stale run")).not.toBeInTheDocument();
    expect(screen.getAllByText("Current run")[0]).toBeInTheDocument();
  });
});
