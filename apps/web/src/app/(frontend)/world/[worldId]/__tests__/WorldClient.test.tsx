/**
 * WorldClient — loading, fetch-error and ready states of /world/[worldId] (#989).
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import WorldClient from "../WorldClient";

const WORLD_ID = "amber-coast";
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ worldId: WORLD_ID }),
  useRouter: () => router,
  usePathname: () => `/world/${WORLD_ID}`,
}));

// AppShell renders its children twice (mobile + desktop variants); a flat
// stub keeps queries unique. AppBar renders its actions so the Start
// Session button and Sessions menu stay assertable.
vi.mock("@/components/layouts", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AppBar: ({ actions }: { actions?: React.ReactNode }) => <header>{actions}</header>,
}));

// The real WorldBrowser reads the pack through its own fetches; the stub
// proves WorldClient hands it the right world without dragging that in.
vi.mock("@/components/world-browser/WorldBrowser", () => ({
  WorldBrowser: ({ worldId, worldName }: { worldId: string; worldName: string }) => (
    <div data-testid="world-browser">
      {worldId}:{worldName}
    </div>
  ),
}));

// next/dynamic never resolves its loader under vitest. Stand it in with
// React.lazy + Suspense so the loader still runs and the `loading`
// fallback still shows while it does.
vi.mock("next/dynamic", async () => {
  const { lazy, Suspense, createElement } = await import("react");
  type Props = { worldId: string; worldName: string };
  return {
    default: (
      loader: () => Promise<React.ComponentType<Props>>,
      opts?: { loading?: () => React.ReactNode }
    ) => {
      const Lazy = lazy(async () => ({ default: await loader() }));
      return function DynamicStub(props: Props) {
        return createElement(
          Suspense,
          { fallback: opts?.loading?.() ?? null },
          createElement(Lazy, props)
        );
      };
    },
  };
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  router.push.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("WorldClient", () => {
  it("disables Start Session while the world fetch is in flight", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {}))
    );

    render(<WorldClient />);

    expect(fetch).toHaveBeenCalledWith(`/api/worlds/${WORLD_ID}/sessions`);
    expect(screen.getByRole("button", { name: /start session/i })).toBeDisabled();
    // world is still null here, so `exists` reads true and the browser
    // mounts (showing its dynamic-import fallback) before the fetch settles.
    expect(screen.getByText("Loading world…")).toBeInTheDocument();
    expect(screen.queryByText("World Not Ready")).not.toBeInTheDocument();
  });

  it("shows WorldNotReady with the load error when the fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ error: "boom" }, 500))
    );

    render(<WorldClient />);

    expect(await screen.findByText("World Not Ready")).toBeInTheDocument();
    expect(
      screen.getByText("Could not load world data. The world may not exist.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /start session/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId("world-browser")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /create a new world/i }));
    expect(router.push).toHaveBeenCalledWith("/generate");
  });

  it("shows WorldNotReady with the not-yet-generated error when the world does not exist", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ world: null, sessions: [] }))
    );

    render(<WorldClient />);

    expect(await screen.findByText("World Not Ready")).toBeInTheDocument();
    expect(
      screen.getByText(
        "This world does not exist yet. It may still be generating, or generation may have failed."
      )
    ).toBeInTheDocument();
  });

  it("renders the world browser, sessions menu and an enabled Start Session once loaded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json({
          world: { id: WORLD_ID, name: "Amber Coast", exists: true },
          sessions: [{ id: "session-0001-abcd", name: "First Voyage" }],
        })
      )
    );

    render(<WorldClient />);

    expect(await screen.findByTestId("world-browser")).toHaveTextContent(`${WORLD_ID}:Amber Coast`);
    const start = screen.getByRole("button", { name: /start session/i });
    await waitFor(() => expect(start).toBeEnabled());
    expect(screen.queryByText("World Not Ready")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /sessions/i }));
    expect(screen.getByRole("menu")).toHaveTextContent("First Voyage");

    fireEvent.click(start);
    expect(router.push).toHaveBeenCalledWith(`/new-game?worldId=${WORLD_ID}`);
  });
});
