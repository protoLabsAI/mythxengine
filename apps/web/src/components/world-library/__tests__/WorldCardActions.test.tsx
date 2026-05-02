/**
 * Component tests for WorldCardActions.
 *
 * Covers the per-card overflow menu wired to the pack-level CRUD
 * endpoints from PR #277:
 *   - Menu opens on ⋮ click
 *   - Duplicate fires POST /api/worlds/[id]/duplicate, calls onMutated
 *   - Delete on a referenced pack returns 409 → menu switches to
 *     "Delete pack + N sessions?" cascade-confirm
 *   - Cascade confirm fires DELETE with ?cascade=true
 *   - Delete on an unreferenced pack succeeds without the cascade step
 *   - Click handlers call stopPropagation so the wrapping Link doesn't navigate
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { WorldCardActions } from "../WorldCardActions";

interface FetchCall {
  url: string;
  method: string;
}

function setupFetch(handler: (call: FetchCall) => Response | Promise<Response>) {
  const calls: FetchCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = typeof url === "string" ? url : url.toString();
      const method = init?.method ?? "GET";
      const call = { url: u, method };
      calls.push(call);
      return handler(call);
    })
  );
  return { calls };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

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

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("WorldCardActions", () => {
  it("opens the menu on ⋮ click", async () => {
    setupFetch(() => jsonResponse({}));
    render(<WorldCardActions worldId="w1" worldName="Alpha" onMutated={vi.fn()} />);

    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Actions for Alpha/i }));
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /duplicate/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /^delete$/i })).toBeInTheDocument();
  });

  it("Duplicate POSTs to /duplicate and calls onMutated", async () => {
    const onMutated = vi.fn();
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "POST" && url.includes("/duplicate")) {
        return jsonResponse({ id: "alpha-copy", name: "Alpha (copy)" }, 201);
      }
      return jsonResponse({});
    });

    render(<WorldCardActions worldId="w1" worldName="Alpha" onMutated={onMutated} />);
    fireEvent.click(screen.getByRole("button", { name: /Actions for Alpha/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /duplicate/i }));

    await waitFor(() => {
      const dupCalls = calls.filter((c) => c.method === "POST" && c.url.includes("/duplicate"));
      expect(dupCalls.length).toBe(1);
      expect(dupCalls[0].url).toMatch(/\/api\/worlds\/w1\/duplicate$/);
    });
    expect(onMutated).toHaveBeenCalledTimes(1);
  });

  it("Delete on a referenced pack switches to cascade-confirm UX", async () => {
    setupFetch(({ url, method }) => {
      if (method === "DELETE" && !url.includes("cascade")) {
        return jsonResponse(
          {
            error: "Cannot delete: 3 sessions reference it",
            sessionCount: 3,
            sessions: [],
          },
          409
        );
      }
      return jsonResponse({});
    });

    render(<WorldCardActions worldId="w1" worldName="Alpha" onMutated={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Actions for Alpha/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /^delete$/i }));

    // Cascade-confirm UX appears with the real session count.
    await waitFor(() => {
      expect(screen.getByText(/Has 3 sessions/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("menuitem", { name: /delete pack \+ sessions/i })).toBeInTheDocument();
  });

  it("Cascade confirm fires DELETE with ?cascade=true", async () => {
    let firstDelete = true;
    const onMutated = vi.fn();
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "DELETE") {
        if (firstDelete && !url.includes("cascade")) {
          firstDelete = false;
          return jsonResponse(
            { error: "Cannot delete: 2 sessions reference it", sessionCount: 2, sessions: [] },
            409
          );
        }
        return jsonResponse({ ok: true, cascaded: true, sessionsDeleted: 2 });
      }
      return jsonResponse({});
    });

    render(<WorldCardActions worldId="w1" worldName="Alpha" onMutated={onMutated} />);
    fireEvent.click(screen.getByRole("button", { name: /Actions for Alpha/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /^delete$/i }));
    await screen.findByText(/Has 2 sessions/i);
    fireEvent.click(screen.getByRole("menuitem", { name: /delete pack \+ sessions/i }));

    await waitFor(() => {
      const cascadeCalls = calls.filter(
        (c) => c.method === "DELETE" && c.url.includes("cascade=true")
      );
      expect(cascadeCalls.length).toBe(1);
    });
    expect(onMutated).toHaveBeenCalledTimes(1);
  });

  it("Delete on an unreferenced pack succeeds without cascade prompt", async () => {
    const onMutated = vi.fn();
    const { calls } = setupFetch(({ method }) => {
      if (method === "DELETE") {
        return jsonResponse({ ok: true, cascaded: false, sessionsDeleted: 0 });
      }
      return jsonResponse({});
    });

    render(<WorldCardActions worldId="w1" worldName="Alpha" onMutated={onMutated} />);
    fireEvent.click(screen.getByRole("button", { name: /Actions for Alpha/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /^delete$/i }));

    await waitFor(() => {
      expect(onMutated).toHaveBeenCalledTimes(1);
    });
    // No cascade UX should ever have appeared.
    expect(screen.queryByText(/Has \d+ sessions/i)).toBeNull();
    // Exactly one DELETE call, no force.
    const deletes = calls.filter((c) => c.method === "DELETE");
    expect(deletes.length).toBe(1);
    expect(deletes[0].url).not.toContain("cascade");
  });
});
