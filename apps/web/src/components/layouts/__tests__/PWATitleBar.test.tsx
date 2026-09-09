/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { PWATitleBar } from "../PWATitleBar";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("does not overlay the normal AppBar when window-controls overlay is unavailable", () => {
  vi.stubGlobal("CSS", { supports: () => false });
  const { container } = render(<PWATitleBar appName="MythxEngine" />);
  expect(container.childElementCount).toBe(0);
});
