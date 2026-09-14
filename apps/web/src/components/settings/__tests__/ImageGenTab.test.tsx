// @vitest-environment jsdom

import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ImageGenProviderCapabilities } from "@mythxengine/types";
import { defaultImageGenSettings, ImageGenTab } from "../tabs/ImageGenTab";

const pixelgenControls: ImageGenProviderCapabilities["controls"] = {
  negativePrompt: true,
  seed: true,
  steps: true,
  cfgScale: true,
  pixelCleanup: true,
  reducePalette: true,
  maxColors: true,
  pixelUpscale: true,
  img2img: true,
};

const unsupportedControls: ImageGenProviderCapabilities["controls"] = {
  negativePrompt: false,
  seed: false,
  steps: false,
  cfgScale: false,
  pixelCleanup: false,
  reducePalette: false,
  maxColors: false,
  pixelUpscale: false,
  img2img: false,
};

function providerResponse(runtime: ImageGenProviderCapabilities): Response {
  return Response.json({ ...defaultImageGenSettings, runtime });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ImageGenTab provider capabilities", () => {
  it("shows Pixelgen controls when the runtime applies them", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        providerResponse({ provider: "pixelgen", model: null, controls: pixelgenControls })
      )
    );

    render(<ImageGenTab settings={defaultImageGenSettings} onChange={() => {}} />);

    expect(await screen.findByText(/Active provider: Pixelgen/)).toBeInTheDocument();
    expect(screen.getByText("Steps")).toBeInTheDocument();
    expect(screen.getByText("CFG scale")).toBeInTheDocument();
    expect(screen.getByText("Pixel cleanup")).toBeInTheDocument();
    expect(screen.getByText("Upscale factor")).toBeInTheDocument();
  });

  it("hides unsupported controls and explains the Images API protocol", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        providerResponse({
          provider: "images-api",
          model: "pixel-xl",
          controls: unsupportedControls,
        })
      )
    );

    render(<ImageGenTab settings={defaultImageGenSettings} onChange={() => {}} />);

    expect(await screen.findByText(/Active provider: Images API \(pixel-xl\)/)).toBeInTheDocument();
    expect(screen.queryByText("Steps")).not.toBeInTheDocument();
    expect(screen.queryByText("CFG scale")).not.toBeInTheDocument();
    expect(screen.queryByText("Pixel cleanup")).not.toBeInTheDocument();
    expect(screen.queryByText("Upscale factor")).not.toBeInTheDocument();
    expect(
      screen.getByText(/does not apply Steps, CFG, seed, negative prompt/)
    ).toBeInTheDocument();
  });

  it("keeps editable controls visible when capability lookup fails", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({}, { status: 503 }))
    );

    render(<ImageGenTab settings={defaultImageGenSettings} onChange={() => {}} />);

    expect(screen.getByText("Steps")).toBeInTheDocument();
    expect(screen.getByText("CFG scale")).toBeInTheDocument();
    expect(screen.getByText("Pixel cleanup")).toBeInTheDocument();
    expect(screen.getByText("Upscale factor")).toBeInTheDocument();
  });
});
