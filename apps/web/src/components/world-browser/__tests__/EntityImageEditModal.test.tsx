/**
 * Component tests for the modal-driven entity image editor.
 *
 * Verifies:
 *   - Renders nothing when entityType has no canonical image role
 *   - Generate POSTs ?pending=true and shows the preview pane filled
 *     while leaving the Current pane unchanged
 *   - Use This (promote) POSTs to /entity-image/pending, fires onCommit,
 *     and closes
 *   - Discard DELETEs /entity-image/pending, clears the preview, leaves
 *     the modal open
 *   - Closing with an unaccepted preview silently discards before closing
 *   - Server errors surface as the alert string under the action row
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { EntityImageEditModal } from "../EntityImageEditModal";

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

describe("EntityImageEditModal", () => {
  it("renders nothing for entity types without a canonical image role", () => {
    const { container } = render(
      <EntityImageEditModal
        open
        onClose={() => {}}
        worldId="w1"
        entityType="encounters"
        entityId="the-fire"
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it("shows the current image and an empty preview pane when opened", () => {
    render(
      <EntityImageEditModal
        open
        onClose={() => {}}
        worldId="w1"
        entityType="npcs"
        entityId="captain-ravens"
        entityName="Captain Ravens"
        currentImageUrl="/api/media/world/w1/npc_captain-ravens_portrait_111.png"
      />
    );

    expect(screen.getByText(/Edit Image — Captain Ravens/i)).toBeInTheDocument();

    const current = screen.getByAltText(/Captain Ravens \(current\)/i) as HTMLImageElement;
    expect(current.src).toContain("npc_captain-ravens_portrait_111.png");

    expect(screen.getByText(/Generate or upload to preview/i)).toBeInTheDocument();
    expect(screen.queryByAltText(/Captain Ravens \(preview\)/i)).not.toBeInTheDocument();

    // Use This + Discard start disabled because there's no pending preview yet.
    expect(screen.getByRole("button", { name: /use this/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /discard/i })).toBeDisabled();
  });

  it("Generate POSTs ?pending=true and fills the preview without touching current", async () => {
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "POST" && url.includes("/entity-image?")) {
        return jsonResponse({
          imageUrl: "/api/media/world/w1/npc_captain-ravens_portrait_222.png",
          mediaId: "preview-id",
          seed: 222,
          prompt: "...",
          role: "portrait",
          pending: true,
        });
      }
      return new Response("", { status: 500 });
    });

    render(
      <EntityImageEditModal
        open
        onClose={() => {}}
        worldId="w1"
        entityType="npcs"
        entityId="captain-ravens"
        entityName="Captain Ravens"
        currentImageUrl="/api/media/world/w1/npc_captain-ravens_portrait_111.png"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^generate/i }));

    await waitFor(() => {
      const preview = screen.getByAltText(/Captain Ravens \(preview\)/i) as HTMLImageElement;
      expect(preview.src).toContain("npc_captain-ravens_portrait_222.png");
    });

    // Generate POST hit ?pending=true
    const generateCall = calls.find((c) => c.method === "POST" && c.url.includes("/entity-image?"));
    expect(generateCall?.url).toContain("type=npcs");
    expect(generateCall?.url).toContain("entityId=captain-ravens");
    expect(generateCall?.url).toContain("pending=true");

    // Current image still showing.
    const current = screen.getByAltText(/Captain Ravens \(current\)/i) as HTMLImageElement;
    expect(current.src).toContain("npc_captain-ravens_portrait_111.png");

    // Use This + Discard now enabled.
    expect(screen.getByRole("button", { name: /use this/i })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: /discard/i })).not.toBeDisabled();
  });

  it("Use This calls promote, fires onCommit, and closes", async () => {
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "POST" && url.includes("/entity-image?")) {
        return jsonResponse({
          imageUrl: "/api/media/world/w1/npc_captain-ravens_portrait_222.png",
          mediaId: "preview-id",
          pending: true,
        });
      }
      if (method === "POST" && url.includes("/entity-image/pending?")) {
        return jsonResponse({
          promoted: true,
          mediaId: "preview-id",
          imageUrl: "/api/media/world/w1/npc_captain-ravens_portrait_222.png",
          role: "portrait",
        });
      }
      return new Response("", { status: 500 });
    });

    const onCommit = vi.fn();
    const onClose = vi.fn();

    render(
      <EntityImageEditModal
        open
        onClose={onClose}
        worldId="w1"
        entityType="npcs"
        entityId="captain-ravens"
        currentImageUrl="/api/media/world/w1/npc_captain-ravens_portrait_111.png"
        onCommit={onCommit}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^generate/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /use this/i })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole("button", { name: /use this/i }));

    await waitFor(() => {
      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    const promoteCall = calls.find(
      (c) => c.method === "POST" && c.url.includes("/entity-image/pending?")
    );
    expect(promoteCall?.url).toContain("type=npcs");
    expect(promoteCall?.url).toContain("entityId=captain-ravens");
  });

  it("Discard DELETEs the pending entry, clears the preview, and stays open", async () => {
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "POST" && url.includes("/entity-image?")) {
        return jsonResponse({
          imageUrl: "/api/media/world/w1/npc_captain-ravens_portrait_222.png",
          mediaId: "preview-id",
          pending: true,
        });
      }
      if (method === "DELETE" && url.includes("/entity-image/pending?")) {
        return jsonResponse({ discarded: true });
      }
      return new Response("", { status: 500 });
    });

    const onClose = vi.fn();

    render(
      <EntityImageEditModal
        open
        onClose={onClose}
        worldId="w1"
        entityType="npcs"
        entityId="captain-ravens"
        currentImageUrl="/api/media/world/w1/npc_captain-ravens_portrait_111.png"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^generate/i }));
    await waitFor(() => {
      expect(screen.getByAltText(/preview/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /discard/i }));

    await waitFor(() => {
      // Preview pane back to its empty state.
      expect(screen.queryByAltText(/preview/i)).not.toBeInTheDocument();
      expect(screen.getByText(/Generate or upload to preview/i)).toBeInTheDocument();
    });

    // Modal didn't close — discard is in-modal cleanup, not exit.
    expect(onClose).not.toHaveBeenCalled();

    const discardCall = calls.find(
      (c) => c.method === "DELETE" && c.url.includes("/entity-image/pending?")
    );
    expect(discardCall).toBeDefined();
  });

  it("closing with an unaccepted preview silently DELETEs the pending entry", async () => {
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "POST" && url.includes("/entity-image?")) {
        return jsonResponse({
          imageUrl: "/api/media/world/w1/npc_captain-ravens_portrait_222.png",
          mediaId: "preview-id",
          pending: true,
        });
      }
      if (method === "DELETE" && url.includes("/entity-image/pending?")) {
        return jsonResponse({ discarded: true });
      }
      return new Response("", { status: 500 });
    });

    const onClose = vi.fn();

    render(
      <EntityImageEditModal
        open
        onClose={onClose}
        worldId="w1"
        entityType="npcs"
        entityId="captain-ravens"
        currentImageUrl="/api/media/world/w1/npc_captain-ravens_portrait_111.png"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^generate/i }));
    await waitFor(() => {
      expect(screen.getByAltText(/preview/i)).toBeInTheDocument();
    });

    // Header X — the canonical dismiss affordance now that the
    // redundant footer Close button is gone.
    fireEvent.click(screen.getByRole("button", { name: /^close$/i }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    // The silent discard fired before close.
    const discardCall = calls.find(
      (c) => c.method === "DELETE" && c.url.includes("/entity-image/pending?")
    );
    expect(discardCall).toBeDefined();
  });

  it("surfaces a server error message in the alert region", async () => {
    setupFetch(({ method, url }) => {
      if (method === "POST" && url.includes("/entity-image?")) {
        return jsonResponse({ error: "Image service is currently unavailable" }, 502);
      }
      return new Response("", { status: 500 });
    });

    render(
      <EntityImageEditModal
        open
        onClose={() => {}}
        worldId="w1"
        entityType="npcs"
        entityId="captain-ravens"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^generate/i }));

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(within(alert).getByText(/image service.*unavailable/i)).toBeInTheDocument();
    });
  });
});

describe("EntityImageEditModal on GlyphKit Dialog (#998)", () => {
  function renderOpen(onClose: () => void) {
    return render(
      <EntityImageEditModal
        open
        onClose={onClose}
        worldId="w1"
        entityType="npcs"
        entityId="captain-ravens"
        entityName="Captain Ravens"
      />
    );
  }

  it("is a labelled modal dialog centred by Dialog, with initial focus on the close button", async () => {
    renderOpen(() => {});
    const dialog = screen.getByRole("dialog", { name: "Edit image — Captain Ravens" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog.className).toContain("m-auto");
    expect(dialog.className).not.toMatch(/translate|shadow-2xl/);
    await waitFor(() => {
      expect(within(dialog).getByRole("button", { name: /^close$/i })).toHaveFocus();
    });
  });

  it("closes on Escape but not on an overlay click", async () => {
    const onClose = vi.fn();
    renderOpen(onClose);
    const dialog = screen.getByRole("dialog");
    const overlay = dialog.previousElementSibling;
    expect(overlay).not.toBeNull();
    if (overlay) fireEvent.click(overlay);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("ignores Escape while a generation is in flight", async () => {
    let release: (res: Response) => void = () => {};
    setupFetch(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        })
    );
    const onClose = vi.fn();
    renderOpen(onClose);

    fireEvent.click(screen.getByRole("button", { name: /^generate/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /generating/i })).toBeDisabled();
    });
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();

    release(jsonResponse({ imageUrl: "/x.png", mediaId: "m1" }));
    await waitFor(() => {
      expect(screen.getByAltText(/preview/i)).toBeInTheDocument();
    });
  });
});
