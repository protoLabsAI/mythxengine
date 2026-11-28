/**
 * LicenseActivationModal deep-link auto-submit (#1050).
 *
 * The URL-scheme host opens the modal with `initialToken`; the modal's
 * auto-submit effect must call the activation request exactly once with
 * that token, without the user clicking "Activate". A failed activation
 * is shown in the modal, not thrown, and does not re-fire the request.
 *
 * The host mounts in the root layout inside its own GlyphMotionProvider,
 * so the auto-submit path is also pinned under the motion runtime.
 *
 * @vitest-environment jsdom
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { GlyphMotionProvider } from "@mythxengine/glyphkit/motion";
import { LicenseError, type LicenseStatus } from "@mythxengine/license-kit";
import { LicenseActivationModal } from "../LicenseActivationModal";
import { activateLicense } from "@/hooks/useLicense";

vi.mock("@/hooks/useLicense", () => ({
  activateLicense: vi.fn(),
  useLicense: () => ({ isPaid: false }),
}));

const activateMock = vi.mocked(activateLicense);

const TOKEN = "v1.deep-link-token";

const PAID_STATUS: LicenseStatus = {
  tier: "lifetime",
  id: "lic-123",
  updatesUntil: "2027-11-27T00:00:00.000Z",
  expired: false,
  payload: null,
};

beforeEach(() => {
  activateMock.mockReset();
  // GlyphKit's useReducedMotion reads matchMedia, which jsdom lacks.
  if (!window.matchMedia) {
    vi.stubGlobal(
      "matchMedia",
      (): MediaQueryList =>
        ({
          matches: false,
          media: "",
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList
    );
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LicenseActivationModal auto-submit on initialToken", () => {
  it("calls the activation request once with the token, without a click", async () => {
    activateMock.mockResolvedValue(PAID_STATUS);
    const onActivated = vi.fn();

    render(
      <LicenseActivationModal
        open
        onClose={() => {}}
        initialToken={TOKEN}
        onActivated={onActivated}
      />
    );

    expect(await screen.findByText("✦ Activated")).toBeInTheDocument();
    expect(activateMock).toHaveBeenCalledTimes(1);
    expect(activateMock).toHaveBeenCalledWith(TOKEN);
    expect(onActivated).toHaveBeenCalledWith({
      licenseId: "lic-123",
      updatesUntil: "2027-11-27T00:00:00.000Z",
    });
  });

  it("auto-submits once inside a GlyphMotionProvider, as the layout host mounts it", async () => {
    activateMock.mockResolvedValue(PAID_STATUS);

    render(
      <GlyphMotionProvider>
        <LicenseActivationModal open onClose={() => {}} initialToken={TOKEN} />
      </GlyphMotionProvider>
    );

    expect(await screen.findByText("✦ Activated")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Activate license" })).toBeInTheDocument();
    expect(activateMock).toHaveBeenCalledTimes(1);
    expect(activateMock).toHaveBeenCalledWith(TOKEN);
  });

  it("shows a failed activation instead of throwing, and does not retry", async () => {
    activateMock.mockRejectedValue(new LicenseError("BAD_SIGNATURE"));

    render(<LicenseActivationModal open onClose={() => {}} initialToken={TOKEN} />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Error · BAD_SIGNATURE");
    expect(activateMock).toHaveBeenCalledTimes(1);
    expect(activateMock).toHaveBeenCalledWith(TOKEN);
    // The error status must not loop back into another auto-submit.
    await waitFor(() => expect(activateMock).toHaveBeenCalledTimes(1));
  });

  it("does not call the activation request without an initialToken", () => {
    render(<LicenseActivationModal open onClose={() => {}} />);
    expect(activateMock).not.toHaveBeenCalled();
  });
});
