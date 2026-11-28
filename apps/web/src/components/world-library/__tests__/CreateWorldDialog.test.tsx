/**
 * Component tests for CreateWorldDialog.
 *
 * Covers:
 *   - Dialog renders only when open
 *   - Submit POSTs to /api/worlds with the form values
 *   - onCreated callback fires with the server-assigned id
 *   - Server errors surface in the dialog (eg. unsluggable name)
 *   - Esc/cancel close the dialog (when not busy)
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { CreateWorldDialog } from "../CreateWorldDialog";

interface FetchCall {
  url: string;
  method: string;
  body: unknown;
}

function setupFetch(handler: (call: FetchCall) => Response | Promise<Response>) {
  const calls: FetchCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = typeof url === "string" ? url : url.toString();
      const method = init?.method ?? "GET";
      let body: unknown = undefined;
      if (init?.body && typeof init.body === "string") {
        try {
          body = JSON.parse(init.body);
        } catch {
          body = init.body;
        }
      }
      calls.push({ url: u, method, body });
      return handler({ url: u, method, body });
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

describe("CreateWorldDialog", () => {
  it("renders nothing when open is false", () => {
    render(<CreateWorldDialog open={false} onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders the form fields when open", () => {
    render(<CreateWorldDialog open={true} onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/tagline/i)).toBeInTheDocument();
  });

  it("renders Cancel as a secondary action, not a primary fill (#1209)", () => {
    render(<CreateWorldDialog open={true} onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(screen.getByRole("button", { name: /create world/i })).toHaveClass("bg-[var(--primary)]");
    expect(screen.getByRole("button", { name: /cancel/i })).not.toHaveClass("bg-[var(--primary)]");
  });

  it("has no size picker (#1086)", () => {
    render(<CreateWorldDialog open={true} onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(screen.queryByRole("group", { name: /size/i })).not.toBeInTheDocument();
    for (const size of [/small/i, /medium/i, /large/i]) {
      expect(screen.queryByRole("button", { name: size })).not.toBeInTheDocument();
    }
  });

  it("POSTs to /api/worlds with the form values and calls onCreated", async () => {
    const onCreated = vi.fn();
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "POST" && url === "/api/worlds") {
        return jsonResponse({ id: "the-ravensbridge-chronicles" }, 201);
      }
      return jsonResponse({});
    });

    render(<CreateWorldDialog open={true} onClose={vi.fn()} onCreated={onCreated} />);

    fireEvent.change(screen.getByLabelText(/name/i), {
      target: { value: "The Ravensbridge Chronicles" },
    });
    fireEvent.change(screen.getByLabelText(/tagline/i), {
      target: { value: "Salt and steel" },
    });
    fireEvent.click(screen.getByRole("button", { name: /create world/i }));

    await waitFor(() => {
      expect(calls.length).toBe(1);
      expect(calls[0].url).toBe("/api/worlds");
      expect(calls[0].method).toBe("POST");
      expect(calls[0].body).toEqual({
        name: "The Ravensbridge Chronicles",
        tagline: "Salt and steel",
      });
      // The server owns the tier (always "custom"); the dialog never
      // sends a campaign size as it once did (#1086).
      expect(calls[0].body).not.toHaveProperty("tier");
    });
    expect(onCreated).toHaveBeenCalledWith("the-ravensbridge-chronicles");
  });

  it("surfaces server error messages in the dialog", async () => {
    setupFetch(() => jsonResponse({ error: "name must contain at least one alphanumeric" }, 400));

    render(<CreateWorldDialog open={true} onClose={vi.fn()} onCreated={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "★★★" } });
    fireEvent.click(screen.getByRole("button", { name: /create world/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/alphanumeric/i);
    });
  });

  it("shows a 500 in a dialog-level alert, not on the Name field (#1078)", async () => {
    setupFetch(() => jsonResponse({ error: "Failed to create world" }, 500));

    render(<CreateWorldDialog open={true} onClose={vi.fn()} onCreated={vi.fn()} />);
    const name = screen.getByLabelText(/name/i);
    fireEvent.change(name, { target: { value: "Saltmarch" } });
    fireEvent.click(screen.getByRole("button", { name: /create world/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Failed to create world");
    expect(alert.contains(name)).toBe(false);
    expect(name.closest("div")?.contains(alert)).toBe(false);
    expect(name).not.toHaveAttribute("aria-invalid", "true");
    expect(name.getAttribute("aria-describedby") ?? "").toBe("");
  });

  it("shows a network failure in a dialog-level alert", async () => {
    setupFetch(() => Promise.reject(new TypeError("Failed to fetch")));

    render(<CreateWorldDialog open={true} onClose={vi.fn()} onCreated={vi.fn()} />);
    const name = screen.getByLabelText(/name/i);
    fireEvent.change(name, { target: { value: "Saltmarch" } });
    fireEvent.click(screen.getByRole("button", { name: /create world/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to fetch");
    expect(name).not.toHaveAttribute("aria-invalid", "true");
  });

  it("puts a name-validation issue on the Name field", async () => {
    setupFetch(() =>
      jsonResponse(
        {
          error: "name must contain at least one alphanumeric",
          issues: [{ path: "name", message: "name must contain at least one alphanumeric" }],
        },
        400
      )
    );

    render(<CreateWorldDialog open={true} onClose={vi.fn()} onCreated={vi.fn()} />);
    const name = screen.getByLabelText(/name/i);
    fireEvent.change(name, { target: { value: "★★★" } });
    fireEvent.click(screen.getByRole("button", { name: /create world/i }));

    await waitFor(() => expect(name).toHaveAttribute("aria-invalid", "true"));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("Cancel closes the dialog without firing the API", async () => {
    const onClose = vi.fn();
    const { calls } = setupFetch(() => jsonResponse({}));

    render(<CreateWorldDialog open={true} onClose={onClose} onCreated={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(calls.length).toBe(0);
  });

  it("Escape calls onClose when idle", () => {
    const onClose = vi.fn();
    render(<CreateWorldDialog open={true} onClose={onClose} onCreated={vi.fn()} />);

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not close on Escape, Cancel or the close button while a create is in flight", async () => {
    const onClose = vi.fn();
    // Never resolves: the submit stays in flight for the rest of the test.
    setupFetch(() => new Promise<Response>(() => {}));

    render(<CreateWorldDialog open={true} onClose={onClose} onCreated={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: "Saltmarch" } });
    fireEvent.click(screen.getByRole("button", { name: /create world/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /creating/i })).toBeInTheDocument();
    });

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^close$/i }));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("names the dialog by its New World title", () => {
    render(<CreateWorldDialog open={true} onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "New World" })).toBeInTheDocument();
  });
});
