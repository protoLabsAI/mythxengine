/**
 * GameViewport caps a fixed-ratio box's height through its width (#1057).
 *
 * @vitest-environment jsdom
 */

import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { GameViewport } from "../GameViewport";

afterEach(cleanup);

function desktopBox(): HTMLElement {
  const box = screen.getAllByText("content")[1]?.closest("div.relative.hidden");
  if (!(box instanceof HTMLElement)) throw new Error("desktop viewport box not found");
  return box;
}

describe("GameViewport maxHeight", () => {
  it("16:9 with maxHeight 400 caps the width so the box is at most 400px tall", () => {
    render(
      <GameViewport aspectRatio="16:9" maxWidth={1920} maxHeight={400}>
        content
      </GameViewport>
    );
    // 400 × 16/9 = 711.1 → 711px wide → 400px tall
    expect(desktopBox().style.maxWidth).toBe("711px");
  });

  it("4:3 with maxHeight 480 caps the width at 640", () => {
    render(
      <GameViewport aspectRatio="4:3" maxWidth={1024} maxHeight={480}>
        content
      </GameViewport>
    );
    expect(desktopBox().style.maxWidth).toBe("640px");
  });

  it("keeps maxWidth when it is the tighter bound", () => {
    render(
      <GameViewport aspectRatio="4:3" maxWidth={640} maxHeight={1080}>
        content
      </GameViewport>
    );
    expect(desktopBox().style.maxWidth).toBe("640px");
  });

  it("auto ratio still applies maxHeight directly", () => {
    render(
      <GameViewport aspectRatio="auto" maxWidth={1024} maxHeight={400}>
        content
      </GameViewport>
    );
    const box = screen.getByText("content").closest("div");
    expect(box?.style.maxHeight).toBe("400px");
  });
});
