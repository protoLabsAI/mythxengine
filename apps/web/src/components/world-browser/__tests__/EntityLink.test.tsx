/**
 * Component tests for EntityLink.
 *
 * Two key contracts:
 *   - Renders as a clickable button when the id resolves AND onNavigate
 *     is provided
 *   - Degrades to plain text otherwise (unresolved id OR no callback) —
 *     this matters because pages call EntityLink unconditionally and
 *     we don't want to render dead links during manifest loading
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { EntityLink } from "../EntityLink";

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

describe("EntityLink", () => {
  it("renders a clickable button when the id resolves", () => {
    const lookup = vi.fn(() => ({ type: "npcs" as const, id: "captain-ravens" }));
    const onNavigate = vi.fn();
    render(<EntityLink id="captain-ravens" lookup={lookup} onNavigate={onNavigate} />);
    const btn = screen.getByRole("button", { name: "captain-ravens" });
    expect(btn).toBeInTheDocument();
  });

  it("calls onNavigate with the resolved target when clicked", () => {
    const target = { type: "locations" as const, id: "harbor-district" };
    const lookup = vi.fn(() => target);
    const onNavigate = vi.fn();
    render(<EntityLink id="harbor-district" lookup={lookup} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onNavigate).toHaveBeenCalledWith(target);
  });

  it("uses label as display text when provided (id stays in the title)", () => {
    const lookup = vi.fn(() => ({ type: "npcs" as const, id: "captain-ravens" }));
    render(
      <EntityLink id="captain-ravens" label="Captain Ravens" lookup={lookup} onNavigate={vi.fn()} />
    );
    expect(screen.getByRole("button", { name: "Captain Ravens" })).toBeInTheDocument();
  });

  it("renders plain text when the id does not resolve (dangling ref)", () => {
    const lookup = vi.fn(() => null);
    const onNavigate = vi.fn();
    render(<EntityLink id="ghost-id" lookup={lookup} onNavigate={onNavigate} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("ghost-id")).toBeInTheDocument();
  });

  it("renders plain text when onNavigate is not provided (manifest loading state)", () => {
    const lookup = vi.fn(() => ({ type: "npcs" as const, id: "captain-ravens" }));
    render(<EntityLink id="captain-ravens" lookup={lookup} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("captain-ravens")).toBeInTheDocument();
  });
});
