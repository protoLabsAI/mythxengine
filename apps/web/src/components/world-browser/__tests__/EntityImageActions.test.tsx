/**
 * Component tests for the entity image action surface.
 *
 * Verifies:
 *   - Renders nothing for entity types that don't have a canonical
 *     image role (encounters/conditions/situations/arcs)
 *   - Closed state shows the "Image" button; clicking it expands to
 *     the inline action strip with Generate / Upload / Cancel
 *   - Generate POSTs to /entity-image with the right query string and
 *     calls onImageChanged on success
 *   - Upload POSTs multipart to /entity-image/upload, includes the
 *     `file` part, and calls onImageChanged on success
 *   - Server error responses surface as the error string in the strip
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { EntityImageActions } from "../EntityImageActions";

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
      // FormData passes through; pull the file part for assertions
      let body: unknown = init?.body ?? null;
      if (body instanceof FormData) {
        const file = body.get("file");
        body = { kind: "formdata", file };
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

describe("EntityImageActions", () => {
  it("renders nothing when the entity type has no canonical image role", () => {
    const { container } = render(
      <EntityImageActions
        worldId="w1"
        entityType="encounters"
        entityId="the-fire"
        onImageChanged={() => {}}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it("expands to the action strip when the Image button is clicked", () => {
    render(
      <EntityImageActions
        worldId="w1"
        entityType="npcs"
        entityId="captain-ravens"
        onImageChanged={() => {}}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /image/i }));
    expect(screen.getByRole("button", { name: /^generate/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^upload/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /cancel/i })).toBeInTheDocument();
  });

  it("Generate calls /entity-image POST and fires onImageChanged on success", async () => {
    const { calls } = setupFetch(() =>
      jsonResponse({
        imageUrl: "/api/media/world/w1/npc_captain-ravens_portrait_42.png",
        seed: 42,
        prompt: "...",
        role: "portrait",
      })
    );
    const onImageChanged = vi.fn();

    render(
      <EntityImageActions
        worldId="w1"
        entityType="npcs"
        entityId="captain-ravens"
        onImageChanged={onImageChanged}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /image/i }));
    fireEvent.click(screen.getByRole("button", { name: /^generate/i }));

    await waitFor(() => {
      expect(onImageChanged).toHaveBeenCalledTimes(1);
    });

    const call = calls.find((c) => c.url.includes("/entity-image?"));
    expect(call).toBeDefined();
    expect(call?.method).toBe("POST");
    expect(call?.url).toContain("type=npcs");
    expect(call?.url).toContain("entityId=captain-ravens");
  });

  it("Upload posts multipart to /entity-image/upload and fires onImageChanged on success", async () => {
    const { calls } = setupFetch(() =>
      jsonResponse({
        imageUrl: "/api/media/world/w1/npc_captain-ravens_portrait_abc.png",
        role: "portrait",
        sizeBytes: 8,
      })
    );
    const onImageChanged = vi.fn();

    const { container } = render(
      <EntityImageActions
        worldId="w1"
        entityType="npcs"
        entityId="captain-ravens"
        onImageChanged={onImageChanged}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /image/i }));

    // Programmatically dispatch a change event with a file rather than
    // clicking the upload button (which opens a system dialog). The
    // hidden file input is the trigger; setting `.files` and firing a
    // change matches what the browser does after the user selects a file.
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(fileInput).not.toBeNull();
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "portrait.png", {
      type: "image/png",
    });
    Object.defineProperty(fileInput!, "files", { value: [file], configurable: true });
    fireEvent.change(fileInput!);

    await waitFor(() => {
      expect(onImageChanged).toHaveBeenCalledTimes(1);
    });

    const call = calls.find((c) => c.url.includes("/entity-image/upload?"));
    expect(call).toBeDefined();
    expect(call?.method).toBe("POST");
    expect(call?.url).toContain("type=npcs");
    expect(call?.url).toContain("entityId=captain-ravens");
    // File part landed in the FormData
    const body = call?.body as { kind: string; file: File };
    expect(body.kind).toBe("formdata");
    expect(body.file).toBeInstanceOf(File);
    expect(body.file.name).toBe("portrait.png");
  });

  it("surfaces server errors inline without firing onImageChanged", async () => {
    setupFetch(() => jsonResponse({ error: "Image service is currently unavailable" }, 502));
    const onImageChanged = vi.fn();

    render(
      <EntityImageActions
        worldId="w1"
        entityType="npcs"
        entityId="captain-ravens"
        onImageChanged={onImageChanged}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /image/i }));
    fireEvent.click(screen.getByRole("button", { name: /^generate/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/unavailable/i);
    });
    expect(onImageChanged).not.toHaveBeenCalled();
  });
});
