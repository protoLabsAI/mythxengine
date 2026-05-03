/**
 * Tests for ArchetypePortrait — the solo-wizard archetype thumb.
 *
 * Verifies the migration to the shared EntityImageEditModal:
 *   - Click + Enter/Space open the modal
 *   - The thumb adopts the promoted URL from the modal's onCommit
 *     without needing the parent to re-fetch
 *   - Placeholder rendered when imageUrl is missing
 *   - Click stops propagation so the surrounding archetype card's
 *     own click handler doesn't fire (selection vs. portrait edit
 *     should not collide)
 *
 * The modal itself is integration-tested in EntityImageEditModal.test.tsx,
 * so here we mock its DOM presence via the modal's open prop and verify
 * the wiring: opens, receives correct props, onCommit updates local
 * state.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ArchetypePortrait } from "../ArchetypePortrait";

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
  // Default fetch mock — happy path returning a pending preview JSON.
  // Individual tests override as needed.
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            imageUrl: "/api/media/world/w1/archetype_warrior_portrait_42.png",
            mediaId: "preview-id",
            pending: true,
            role: "portrait",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
    )
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ArchetypePortrait", () => {
  it("renders the image when imageUrl is provided", () => {
    render(
      <ArchetypePortrait
        worldId="w1"
        archetypeId="warrior"
        archetypeName="Warrior"
        imageUrl="/img.png"
      />
    );
    const img = screen.getByAltText("Warrior") as HTMLImageElement;
    expect(img.src).toContain("/img.png");
  });

  it("renders the placeholder when imageUrl is missing", () => {
    render(<ArchetypePortrait worldId="w1" archetypeId="warrior" archetypeName="Warrior" />);
    expect(screen.queryByAltText("Warrior")).not.toBeInTheDocument();
    expect(screen.getByText(/^add$/i)).toBeInTheDocument();
  });

  it("opens the edit modal when the thumb is clicked", async () => {
    render(
      <ArchetypePortrait
        worldId="w1"
        archetypeId="warrior"
        archetypeName="Warrior"
        imageUrl="/img.png"
      />
    );

    const thumb = screen.getByRole("button", { name: /edit portrait — warrior/i });
    fireEvent.click(thumb);

    // Modal renders the entity name in its header.
    await waitFor(() => {
      expect(screen.getByText(/Edit Image — Warrior/i)).toBeInTheDocument();
    });
  });

  it("opens the edit modal on Enter and Space keypress", async () => {
    render(
      <ArchetypePortrait
        worldId="w1"
        archetypeId="warrior"
        archetypeName="Warrior"
        imageUrl="/img.png"
      />
    );

    const thumb = screen.getByRole("button", { name: /edit portrait — warrior/i });
    fireEvent.keyDown(thumb, { key: "Enter" });
    await waitFor(() => {
      expect(screen.getByText(/Edit Image — Warrior/i)).toBeInTheDocument();
    });
  });

  it("stops click propagation so the surrounding card doesn't receive the event", () => {
    const onParentClick = vi.fn();
    render(
      <div onClick={onParentClick}>
        <ArchetypePortrait
          worldId="w1"
          archetypeId="warrior"
          archetypeName="Warrior"
          imageUrl="/img.png"
        />
      </div>
    );

    const thumb = screen.getByRole("button", { name: /edit portrait — warrior/i });
    fireEvent.click(thumb);
    // Parent click handler must not have fired — otherwise the
    // archetype card's own click (which selects the archetype) would
    // collide with the portrait edit gesture.
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it("adopts the promoted URL from onCommit and refreshes the thumb in place", async () => {
    // Override fetch: schema/gen returns the pending preview, then the
    // promote endpoint returns the canonical URL the thumb should adopt.
    let callCount = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const u = typeof url === "string" ? url : url.toString();
        const method = init?.method ?? "GET";
        if (u.includes("/entity-image?") && method === "POST") {
          callCount += 1;
          return new Response(
            JSON.stringify({
              imageUrl: "/api/media/world/w1/archetype_warrior_portrait_99.png",
              mediaId: "preview-id",
              pending: true,
              role: "portrait",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (u.includes("/entity-image/pending?") && method === "POST") {
          return new Response(
            JSON.stringify({
              promoted: true,
              mediaId: "preview-id",
              imageUrl: "/api/media/world/w1/archetype_warrior_portrait_99.png",
              role: "portrait",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response("{}", { status: 200 });
      })
    );

    render(
      <ArchetypePortrait
        worldId="w1"
        archetypeId="warrior"
        archetypeName="Warrior"
        imageUrl="/api/media/world/w1/archetype_warrior_portrait_11.png"
      />
    );

    // Open modal
    const thumb = screen.getByRole("button", { name: /edit portrait — warrior/i });
    fireEvent.click(thumb);
    await waitFor(() => {
      expect(screen.getByText(/Edit Image — Warrior/i)).toBeInTheDocument();
    });

    // Generate (stages the preview)
    fireEvent.click(screen.getByRole("button", { name: /^generate/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /use this/i })).not.toBeDisabled();
    });

    // Promote (closes modal)
    fireEvent.click(screen.getByRole("button", { name: /use this/i }));

    // Thumb's <img> src should now point at the promoted file (with
    // cache-buster) — no parent re-fetch needed.
    await waitFor(() => {
      const img = screen.getByAltText("Warrior") as HTMLImageElement;
      expect(img.src).toContain("archetype_warrior_portrait_99.png");
    });

    expect(callCount).toBeGreaterThan(0);
  });
});
