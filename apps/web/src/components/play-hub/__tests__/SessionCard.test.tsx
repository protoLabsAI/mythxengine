/**
 * Component tests for SessionCard.
 *
 * The one contract that matters here after the chat SoloView surface was
 * retired (#874): a joinable card links to the live frame-loop play
 * surface via `sessionPlayHref` — never the dead
 * `/world/:worldId/session/:id` route that no longer exists under
 * apps/web/src/app. Non-joinable cards render no link at all.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { SessionCard } from "../SessionCard";
import { sessionPlayHref } from "@/lib/flags";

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

describe("SessionCard", () => {
  it("links a joinable, active, non-full session to the frame play surface", () => {
    render(<SessionCard id="session-123" name="The Dragon's Lair" status="active" joinable />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", sessionPlayHref("session-123"));
    expect(link).toHaveAttribute("href", "/frame/session-123");
  });

  it("never points at the retired /world/:id/session route", () => {
    render(<SessionCard id="session-123" name="The Dragon's Lair" status="active" joinable />);
    const href = screen.getByRole("link").getAttribute("href") ?? "";
    expect(href).not.toContain("/world/");
    expect(href).not.toContain("/session/");
  });

  it("renders exactly one interactive element (the link) when joinable — no nested click path", () => {
    const { container } = render(
      <SessionCard id="session-123" name="The Dragon's Lair" status="active" joinable />
    );
    // One navigation path: a single <a>, and nothing interactive nested inside it.
    const anchors = container.querySelectorAll("a");
    expect(anchors).toHaveLength(1);
    const link = anchors[0];
    expect(within(link as HTMLElement).queryByRole("button")).toBeNull();
    expect(link.querySelectorAll("a")).toHaveLength(0);
    // The card body is the only child of the link, so a click can't fire twice.
    expect(within(link as HTMLElement).getByText("The Dragon's Lair")).toBeInTheDocument();
  });

  it("renders no link when the session is full", () => {
    render(
      <SessionCard
        id="session-123"
        name="The Dragon's Lair"
        status="active"
        joinable
        playerCount={4}
        maxPlayers={4}
      />
    );
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("renders no link when the session is not joinable", () => {
    render(<SessionCard id="session-123" name="The Dragon's Lair" status="active" />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
