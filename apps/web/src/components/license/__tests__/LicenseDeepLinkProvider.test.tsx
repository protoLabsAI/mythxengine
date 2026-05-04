/**
 * Unit tests for the deep-link parser + the host component's
 * event-to-modal wiring.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { parseActivationDeepLink, LICENSE_DEEP_LINK_EVENT } from "../LicenseDeepLinkProvider";
import { LicenseDeepLinkActivationHost } from "../LicenseDeepLinkActivationHost";

// jsdom doesn't ship matchMedia; the modal's PixelDialog uses it via
// the reduced-motion hook. Stub for the duration of the suite.
beforeEach(() => {
  if (typeof window !== "undefined" && !window.matchMedia) {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("parseActivationDeepLink", () => {
  it("extracts the token from mythxengine://activate?token=...", () => {
    expect(
      parseActivationDeepLink("mythxengine://activate?token=v1.eyJpZCI6Im1vY2sifQ.sigsigsig")
    ).toBe("v1.eyJpZCI6Im1vY2sifQ.sigsigsig");
  });

  it("extracts the token from the opaque-path form (mythxengine:activate?token=...)", () => {
    // Some OS link handlers pass the URL without `//` after the colon.
    expect(parseActivationDeepLink("mythxengine:activate?token=abc123")).toBe("abc123");
  });

  it("trims whitespace around the token", () => {
    expect(parseActivationDeepLink("mythxengine://activate?token=%20%20abc%20%20")).toBe("abc");
  });

  it("returns null for the wrong protocol", () => {
    expect(parseActivationDeepLink("https://activate?token=abc")).toBeNull();
    expect(parseActivationDeepLink("mythxengine2://activate?token=abc")).toBeNull();
  });

  it("returns null for the right protocol but wrong host (not 'activate')", () => {
    expect(parseActivationDeepLink("mythxengine://something-else?token=abc")).toBeNull();
  });

  it("returns null when token is missing", () => {
    expect(parseActivationDeepLink("mythxengine://activate")).toBeNull();
    expect(parseActivationDeepLink("mythxengine://activate?other=value")).toBeNull();
  });

  it("returns null for an empty token", () => {
    expect(parseActivationDeepLink("mythxengine://activate?token=")).toBeNull();
    expect(parseActivationDeepLink("mythxengine://activate?token=%20%20")).toBeNull();
  });

  it("returns null for a malformed URL string", () => {
    expect(parseActivationDeepLink("not a url at all")).toBeNull();
    expect(parseActivationDeepLink("")).toBeNull();
  });
});

describe("LicenseDeepLinkActivationHost", () => {
  it("opens the activation modal when the deep-link event fires", () => {
    render(<LicenseDeepLinkActivationHost />);

    // Modal not rendered yet (closed).
    expect(screen.queryByText(/activate license/i)).toBeNull();

    // Fire the event the provider would emit on URL receipt.
    act(() => {
      window.dispatchEvent(
        new CustomEvent(LICENSE_DEEP_LINK_EVENT, {
          detail: {
            token: "v1.test-token-payload.test-sig",
            url: "mythxengine://activate?token=v1.test-token-payload.test-sig",
          },
        })
      );
    });

    // Modal heading visible.
    expect(screen.getByText(/activate license/i)).toBeTruthy();
  });

  it("ignores events with no token in the detail", () => {
    render(<LicenseDeepLinkActivationHost />);

    act(() => {
      window.dispatchEvent(
        new CustomEvent(LICENSE_DEEP_LINK_EVENT, {
          detail: { token: "", url: "mythxengine://activate" },
        })
      );
    });

    expect(screen.queryByText(/activate license/i)).toBeNull();
  });

  it("removes its event listener on unmount (no leak)", () => {
    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");

    const { unmount } = render(<LicenseDeepLinkActivationHost />);

    const addedHandlers = addSpy.mock.calls
      .filter((c) => c[0] === (LICENSE_DEEP_LINK_EVENT as string))
      .map((c) => c[1]);
    expect(addedHandlers.length).toBeGreaterThan(0);

    unmount();

    const removedHandlers = removeSpy.mock.calls
      .filter((c) => c[0] === (LICENSE_DEEP_LINK_EVENT as string))
      .map((c) => c[1]);
    // Same function reference added + removed.
    expect(removedHandlers).toEqual(expect.arrayContaining(addedHandlers));
  });
});
