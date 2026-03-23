/**
 * Tests for OfflineBanner component
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { OfflineBanner } from "../offline-banner";

describe("OfflineBanner", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders nothing when isOffline is false", () => {
    const { container } = render(<OfflineBanner isOffline={false} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders the banner when isOffline is true", () => {
    render(<OfflineBanner isOffline={true} />);
    expect(screen.getByRole("alert")).toBeDefined();
  });

  it("displays the offline message", () => {
    render(<OfflineBanner isOffline={true} />);
    expect(
      screen.getByText("No internet connection. Some features may not work properly.")
    ).toBeDefined();
  });

  it("renders dismiss button when onDismiss is provided", () => {
    const onDismiss = vi.fn();
    render(<OfflineBanner isOffline={true} onDismiss={onDismiss} />);
    expect(screen.getByRole("button", { name: /dismiss/i })).toBeDefined();
  });

  it("does not render dismiss button when onDismiss is not provided", () => {
    render(<OfflineBanner isOffline={true} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("calls onDismiss when dismiss button is clicked", () => {
    const onDismiss = vi.fn();
    render(<OfflineBanner isOffline={true} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole("button", { name: /dismiss/i }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('has role="alert" for accessibility', () => {
    render(<OfflineBanner isOffline={true} />);
    expect(screen.getByRole("alert")).toBeDefined();
  });

  it('has aria-live="assertive" on the banner', () => {
    render(<OfflineBanner isOffline={true} />);
    const alert = screen.getByRole("alert");
    expect(alert.getAttribute("aria-live")).toBe("assertive");
  });

  it("dismiss button has accessible aria-label", () => {
    const onDismiss = vi.fn();
    render(<OfflineBanner isOffline={true} onDismiss={onDismiss} />);
    const button = screen.getByRole("button");
    expect(button.getAttribute("aria-label")).toBe("Dismiss offline notification");
  });

  it("calls onDismiss when Escape key is pressed", () => {
    const onDismiss = vi.fn();
    render(<OfflineBanner isOffline={true} onDismiss={onDismiss} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("does not call anything on Escape when onDismiss is not provided", () => {
    // Should not throw when Escape is pressed without onDismiss
    render(<OfflineBanner isOffline={true} />);
    expect(() => {
      fireEvent.keyDown(window, { key: "Escape" });
    }).not.toThrow();
  });

  it("removes keydown listener on unmount", () => {
    const removeEventListenerSpy = vi.spyOn(window, "removeEventListener");
    const onDismiss = vi.fn();
    const { unmount } = render(<OfflineBanner isOffline={true} onDismiss={onDismiss} />);
    unmount();
    expect(removeEventListenerSpy.mock.calls.some((call: unknown[]) => call[0] === "keydown")).toBe(
      true
    );
  });

  it("banner has fixed positioning class", () => {
    render(<OfflineBanner isOffline={true} />);
    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("fixed");
  });

  it("banner has high z-index for overlay display", () => {
    render(<OfflineBanner isOffline={true} />);
    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("z-40");
  });

  it("transitions from visible to invisible when isOffline changes to false", () => {
    const { rerender, container } = render(<OfflineBanner isOffline={true} />);
    expect(container.firstChild).not.toBeNull();

    rerender(<OfflineBanner isOffline={false} />);
    expect(container.firstChild).toBeNull();
  });

  it("does not fire dismiss on non-Escape key presses", () => {
    const onDismiss = vi.fn();
    render(<OfflineBanner isOffline={true} onDismiss={onDismiss} />);
    fireEvent.keyDown(window, { key: "Enter" });
    fireEvent.keyDown(window, { key: "Space" });
    expect(onDismiss).not.toHaveBeenCalled();
  });
});
