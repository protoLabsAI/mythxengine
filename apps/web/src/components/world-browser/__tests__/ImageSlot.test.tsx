/**
 * Tests for SourcebookPage.ImageSlot's click-to-edit behavior.
 *
 * Verifies:
 *   - No EntityImageEditProvider → slot is a plain figure, no role,
 *     no click handler, no hover overlay (storybook / play surfaces)
 *   - With provider → slot becomes role="button", responds to click
 *     and Enter/Space, calls openEditModal
 *   - Hover overlay is rendered only when there's an existing src
 *     (placeholder gets a "Click to add" hint instead)
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { SourcebookPage } from "../SourcebookPage";
import { EntityImageEditProvider } from "../EntityImageEditContext";

describe("SourcebookPage.ImageSlot — click-to-edit", () => {
  it("stays static (no role=button, no click handler) when no provider is mounted", () => {
    render(<SourcebookPage.ImageSlot src="/img.png" alt="captain ravens" />);
    // No accessible button — the slot is just a decorative figure.
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("becomes role=button and fires openEditModal on click when provider is mounted", () => {
    const openEditModal = vi.fn();
    render(
      <EntityImageEditProvider openEditModal={openEditModal}>
        <SourcebookPage.ImageSlot src="/img.png" alt="captain ravens" />
      </EntityImageEditProvider>
    );

    const btn = screen.getByRole("button", { name: /edit image — captain ravens/i });
    fireEvent.click(btn);
    expect(openEditModal).toHaveBeenCalledTimes(1);
  });

  it("fires openEditModal on Enter and Space keypresses", () => {
    const openEditModal = vi.fn();
    render(
      <EntityImageEditProvider openEditModal={openEditModal}>
        <SourcebookPage.ImageSlot src="/img.png" alt="captain ravens" />
      </EntityImageEditProvider>
    );

    const btn = screen.getByRole("button");
    fireEvent.keyDown(btn, { key: "Enter" });
    fireEvent.keyDown(btn, { key: " " });
    expect(openEditModal).toHaveBeenCalledTimes(2);
  });

  it("ignores other keypresses", () => {
    const openEditModal = vi.fn();
    render(
      <EntityImageEditProvider openEditModal={openEditModal}>
        <SourcebookPage.ImageSlot src="/img.png" alt="captain ravens" />
      </EntityImageEditProvider>
    );

    const btn = screen.getByRole("button");
    fireEvent.keyDown(btn, { key: "Tab" });
    fireEvent.keyDown(btn, { key: "a" });
    expect(openEditModal).not.toHaveBeenCalled();
  });

  it("renders the hover Edit overlay when src is provided", () => {
    const openEditModal = vi.fn();
    render(
      <EntityImageEditProvider openEditModal={openEditModal}>
        <SourcebookPage.ImageSlot src="/img.png" alt="captain ravens" />
      </EntityImageEditProvider>
    );

    // Overlay is opacity-0 by default and revealed via group-hover —
    // jsdom can't simulate :hover, but the element should exist in
    // the DOM and carry the "Edit" label.
    expect(screen.getByText("Edit")).toBeInTheDocument();
  });

  it("placeholder shows 'Click to add' hint instead of 'No Image' when editable", () => {
    render(
      <EntityImageEditProvider openEditModal={vi.fn()}>
        <SourcebookPage.ImageSlot alt="captain ravens" />
      </EntityImageEditProvider>
    );
    expect(screen.getByText(/click to add/i)).toBeInTheDocument();
    expect(screen.queryByText(/no image/i)).not.toBeInTheDocument();
  });

  it("placeholder shows 'No Image' when not editable", () => {
    render(<SourcebookPage.ImageSlot alt="captain ravens" />);
    expect(screen.getByText(/no image/i)).toBeInTheDocument();
    expect(screen.queryByText(/click to add/i)).not.toBeInTheDocument();
  });

  it("provider with openEditModal=null disables editing in the subtree", () => {
    render(
      <EntityImageEditProvider openEditModal={null}>
        <SourcebookPage.ImageSlot src="/img.png" alt="captain ravens" />
      </EntityImageEditProvider>
    );
    // Same as no provider — button role not rendered.
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
